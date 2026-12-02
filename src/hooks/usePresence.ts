import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../firebase';
import type { OnlineResourceInfo, PresenceRecord } from '../types';

export interface LocalDeviceFileEntry {
  resourceKey: string;
  ownerUid: string;
  file: Blob;
  objectUrl: string;
  fileName: string;
  mimeType: string;
}

export interface ResolvedDeviceFileState {
  online: boolean;
  previewUrl: string | null;
  fileName: string;
  mimeType: string;
  isOwnerViewing: boolean;
  wsAvailable: boolean;
}

const IDB_NAME = 'alnas_device_files_db';
const IDB_STORE = 'files';
const IDB_VERSION = 1;
const PRESENCE_STALE_MS = 120_000;
const HEARTBEAT_INTERVAL_MS = 25_000;

interface StoredFileRow {
  resourceKey: string;
  ownerUid: string;
  blob: Blob;
  fileName: string;
  mimeType: string;
  savedAt: number;
}

function openFilesDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const idb = req.result;
        if (!idb.objectStoreNames.contains(IDB_STORE)) {
          idb.createObjectStore(IDB_STORE, { keyPath: 'resourceKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveFileToIdb(row: StoredFileRow): Promise<void> {
  const idb = await openFilesDb();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(row);
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        resolve();
      };
    } catch {
      idb.close();
      resolve();
    }
  });
}

async function loadAllFilesFromIdb(): Promise<StoredFileRow[]> {
  const idb = await openFilesDb();
  if (!idb) return [];
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as StoredFileRow[]) : [];
        idb.close();
        resolve(rows);
      };
      req.onerror = () => {
        idb.close();
        resolve([]);
      };
    } catch {
      idb.close();
      resolve([]);
    }
  });
}

export function useDevicePresence(currentUid: string | null) {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('alnas_device_online');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [onlineUids, setOnlineUids] = useState<Set<string>>(new Set());
  const [fsPresenceMap, setFsPresenceMap] = useState<Map<string, PresenceRecord>>(new Map());
  const [onlineResources, setOnlineResources] = useState<Map<string, OnlineResourceInfo>>(new Map());
  const [localFiles, setLocalFiles] = useState<Map<string, LocalDeviceFileEntry>>(new Map());
  const [relayedDataUrls, setRelayedDataUrls] = useState<Map<string, string>>(new Map());

  const wsRef = useRef<WebSocket | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const localFilesRef = useRef<Map<string, LocalDeviceFileEntry>>(localFiles);
  localFilesRef.current = localFiles;
  const isOnlineRef = useRef<boolean>(isOnline);
  isOnlineRef.current = isOnline;
  const uidRef = useRef<string | null>(currentUid);
  uidRef.current = currentUid;
  const pendingRequestsRef = useRef<Set<string>>(new Set());

  const publishFirestorePresence = useCallback(
    async (onlineOverride?: boolean, keysOverride?: string[]) => {
      if (!isFirebaseConfigured || !db || !uidRef.current) return;
      const uid = uidRef.current;
      const online = typeof onlineOverride === 'boolean' ? onlineOverride : isOnlineRef.current;
      const resourceKeys = (
        keysOverride ?? Array.from(localFilesRef.current.keys())
      ).slice(0, 50);
      try {
        await setDoc(doc(db, 'presence', uid), {
          uid,
          online,
          resourceKeys,
          updatedAtMs: Date.now(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking fallback when unverified or offline
      }
    },
    []
  );

  const sendRegister = useCallback((ws: WebSocket | null) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const resources = Array.from(localFilesRef.current.values()).map((entry) => ({
      resourceKey: entry.resourceKey,
      fileName: entry.fileName,
      mimeType: entry.mimeType,
    }));
    ws.send(
      JSON.stringify({
        type: 'presence:register',
        uid: uidRef.current,
        online: isOnlineRef.current,
        resources,
      })
    );
  }, []);

  // 1. Rehydrate device-linked files persisted in IndexedDB
  useEffect(() => {
    let active = true;
    loadAllFilesFromIdb().then((rows) => {
      if (!active || rows.length === 0) return;
      setLocalFiles((prev) => {
        const next = new Map(prev);
        for (const row of rows) {
          if (!next.has(row.resourceKey) && row.blob) {
            next.set(row.resourceKey, {
              resourceKey: row.resourceKey,
              ownerUid: row.ownerUid,
              file: row.blob,
              objectUrl: URL.createObjectURL(row.blob),
              fileName: row.fileName,
              mimeType: row.mimeType || 'application/octet-stream',
            });
          }
        }
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [currentUid]);

  // 2. Subscribe to Firestore presence collection (works across static GitHub Pages & full-stack)
  useEffect(() => {
    if (!isFirebaseConfigured || !db) return;
    const unsub = onSnapshot(
      query(collection(db, 'presence'), where('uid', '>', '')),
      (snap) => {
        const nextMap = new Map<string, PresenceRecord>();
        for (const d of snap.docs) {
          const data = d.data() as PresenceRecord;
          if (data?.uid) {
            nextMap.set(data.uid, data);
          }
        }
        setFsPresenceMap(nextMap);
      },
      () => {
        // Ignore if rules/offline transient error
      }
    );
    return () => unsub();
  }, []);

  // 3. Publish & heartbeat own presence to Firestore
  useEffect(() => {
    if (!currentUid) return;
    publishFirestorePresence();
    const timer = window.setInterval(() => {
      publishFirestorePresence();
    }, HEARTBEAT_INTERVAL_MS);

    const handleOnlineBrowser = () => {
      publishFirestorePresence();
    };
    window.addEventListener('online', handleOnlineBrowser);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', handleOnlineBrowser);
    };
  }, [currentUid, isOnline, localFiles, publishFirestorePresence]);

  // 4. Same-browser multi-tab BroadcastChannel relay
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('alnas_device_relay');
    channelRef.current = ch;

    ch.onmessage = (event) => {
      const msg = event.data as Record<string, unknown> | null;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'file:added') {
        const resourceKey = typeof msg.resourceKey === 'string' ? msg.resourceKey : '';
        if (!resourceKey) return;
        loadAllFilesFromIdb().then((rows) => {
          const match = rows.find((r) => r.resourceKey === resourceKey);
          if (!match) return;
          setLocalFiles((prev) => {
            const next = new Map(prev);
            const existing = next.get(resourceKey);
            if (existing) URL.revokeObjectURL(existing.objectUrl);
            next.set(resourceKey, {
              resourceKey: match.resourceKey,
              ownerUid: match.ownerUid,
              file: match.blob,
              objectUrl: URL.createObjectURL(match.blob),
              fileName: match.fileName,
              mimeType: match.mimeType || 'application/octet-stream',
            });
            return next;
          });
        });
      }
    };

    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, []);

  // 5. Full-stack WebSocket relay for cross-device peer file streaming
  useEffect(() => {
    let active = true;
    let reconnectTimer: number | undefined;

    const configuredWsUrl = (import.meta.env.VITE_WS_URL || '').trim();
    const isStaticPagesHost =
      typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io');

    if (isStaticPagesHost && !configuredWsUrl) {
      return;
    }

    function connect() {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = configuredWsUrl || `${protocol}//${window.location.host}/ws`;
      let opened = false;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        opened = true;
        setWsConnected(true);
        sendRegister(ws);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as Record<string, unknown>;
          if (msg.type === 'presence:snapshot') {
            const uids = Array.isArray(msg.onlineUids) ? (msg.onlineUids as string[]) : [];
            const resList = Array.isArray(msg.onlineResources)
              ? (msg.onlineResources as OnlineResourceInfo[])
              : [];
            setOnlineUids(new Set(uids));
            const nextMap = new Map<string, OnlineResourceInfo>();
            for (const r of resList) {
              nextMap.set(r.resourceKey, r);
            }
            setOnlineResources(nextMap);
          } else if (msg.type === 'file:serve') {
            const resourceKey = typeof msg.resourceKey === 'string' ? msg.resourceKey : '';
            const requestId = typeof msg.requestId === 'string' ? msg.requestId : '';
            const requesterClientId =
              typeof msg.requesterClientId === 'string' ? msg.requesterClientId : '';
            const entry = localFilesRef.current.get(resourceKey);
            if (entry && entry.file.size <= 12 * 1024 * 1024 && isOnlineRef.current) {
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string' && ws.readyState === WebSocket.OPEN) {
                  ws.send(
                    JSON.stringify({
                      type: 'file:payload',
                      requestId,
                      requesterClientId,
                      resourceKey,
                      dataUrl: reader.result,
                      mimeType: entry.mimeType,
                      fileName: entry.fileName,
                    })
                  );
                }
              };
              reader.readAsDataURL(entry.file);
            }
          } else if (msg.type === 'file:payload') {
            const resourceKey = typeof msg.resourceKey === 'string' ? msg.resourceKey : '';
            const dataUrl = typeof msg.dataUrl === 'string' ? msg.dataUrl : '';
            if (resourceKey && dataUrl) {
              pendingRequestsRef.current.delete(resourceKey);
              setRelayedDataUrls((prev) => {
                const next = new Map(prev);
                next.set(resourceKey, dataUrl);
                return next;
              });
            }
          } else if (msg.type === 'file:unavailable') {
            const resourceKey = typeof msg.resourceKey === 'string' ? msg.resourceKey : '';
            if (resourceKey) {
              pendingRequestsRef.current.delete(resourceKey);
            }
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setWsConnected(false);
        if (opened || !configuredWsUrl) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    }

    connect();

    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [sendRegister]);

  useEffect(() => {
    sendRegister(wsRef.current);
  }, [currentUid, isOnline, localFiles, sendRegister]);

  const registerLocalFile = useCallback((resourceKey: string, file: File) => {
    const objectUrl = URL.createObjectURL(file);
    const mimeType = file.type || 'application/octet-stream';
    const ownerUid = uidRef.current || '';

    setLocalFiles((prev) => {
      const next = new Map(prev);
      const existing = next.get(resourceKey);
      if (existing) {
        URL.revokeObjectURL(existing.objectUrl);
      }
      next.set(resourceKey, {
        resourceKey,
        ownerUid,
        file,
        objectUrl,
        fileName: file.name,
        mimeType,
      });
      return next;
    });

    // Persist in IndexedDB so linked device files survive page reloads
    saveFileToIdb({
      resourceKey,
      ownerUid,
      blob: file,
      fileName: file.name,
      mimeType,
      savedAt: Date.now(),
    }).then(() => {
      channelRef.current?.postMessage({ type: 'file:added', resourceKey });
    });

    const nextKeys = Array.from(new Set([...localFilesRef.current.keys(), resourceKey]));
    publishFirestorePresence(undefined, nextKeys);

    return objectUrl;
  }, [publishFirestorePresence]);

  const toggleOnline = useCallback(() => {
    setIsOnline((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('alnas_device_online', String(next));
      } catch {
        // Ignore storage errors
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'presence:toggle', online: next }));
      }
      publishFirestorePresence(next);
      return next;
    });
  }, [publishFirestorePresence]);

  const requestRemoteFile = useCallback((resourceKey: string, force = false) => {
    if (localFilesRef.current.has(resourceKey)) return;
    if (!force && pendingRequestsRef.current.has(resourceKey)) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    pendingRequestsRef.current.add(resourceKey);
    wsRef.current.send(
      JSON.stringify({
        type: 'file:request',
        resourceKey,
        requestId: `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      })
    );
  }, []);

  const resolveDeviceFileState = useCallback(
    (resourceKey: string, ownerUid: string): ResolvedDeviceFileState => {
      const isOwner = Boolean(currentUid && currentUid === ownerUid);
      const fsRec = fsPresenceMap.get(ownerUid);
      const fsOwnerOnline = Boolean(
        fsRec && fsRec.online && Date.now() - Number(fsRec.updatedAtMs || 0) < PRESENCE_STALE_MS
      );
      const wsOwnerOnline = onlineUids.has(ownerUid);
      const ownerOnline = isOwner ? isOnline : wsOwnerOnline || fsOwnerOnline;

      const localEntry = localFiles.get(resourceKey);
      const remoteInfo = onlineResources.get(resourceKey);
      const relayed = relayedDataUrls.get(resourceKey) || null;

      if (!ownerOnline) {
        return {
          online: false,
          previewUrl: null,
          fileName: localEntry?.fileName || remoteInfo?.fileName || '',
          mimeType: localEntry?.mimeType || remoteInfo?.mimeType || '',
          isOwnerViewing: isOwner,
          wsAvailable: wsConnected,
        };
      }

      if (localEntry) {
        return {
          online: true,
          previewUrl: localEntry.objectUrl,
          fileName: localEntry.fileName,
          mimeType: localEntry.mimeType,
          isOwnerViewing: isOwner,
          wsAvailable: wsConnected,
        };
      }

      if (relayed) {
        return {
          online: true,
          previewUrl: relayed,
          fileName: remoteInfo?.fileName || '',
          mimeType: remoteInfo?.mimeType || '',
          isOwnerViewing: isOwner,
          wsAvailable: wsConnected,
        };
      }

      return {
        online: true,
        previewUrl: null,
        fileName: remoteInfo?.fileName || '',
        mimeType: remoteInfo?.mimeType || '',
        isOwnerViewing: isOwner,
        wsAvailable: wsConnected,
      };
    },
    [
      currentUid,
      isOnline,
      fsPresenceMap,
      localFiles,
      onlineResources,
      onlineUids,
      relayedDataUrls,
      wsConnected,
    ]
  );

  return {
    isOnline,
    wsConnected,
    onlineUids,
    onlineResources,
    localFiles,
    toggleOnline,
    registerLocalFile,
    requestRemoteFile,
    resolveDeviceFileState,
  };
}
