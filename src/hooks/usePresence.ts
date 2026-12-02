import { useCallback, useEffect, useRef, useState } from 'react';
import type { OnlineResourceInfo } from '../types';

export interface LocalDeviceFileEntry {
  resourceKey: string;
  file: File;
  objectUrl: string;
  fileName: string;
  mimeType: string;
}

export function useDevicePresence(currentUid: string | null) {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [onlineUids, setOnlineUids] = useState<Set<string>>(new Set());
  const [onlineResources, setOnlineResources] = useState<Map<string, OnlineResourceInfo>>(new Map());
  const [localFiles, setLocalFiles] = useState<Map<string, LocalDeviceFileEntry>>(new Map());
  const [relayedDataUrls, setRelayedDataUrls] = useState<Map<string, string>>(new Map());

  const wsRef = useRef<WebSocket | null>(null);
  const localFilesRef = useRef<Map<string, LocalDeviceFileEntry>>(localFiles);
  localFilesRef.current = localFiles;
  const isOnlineRef = useRef<boolean>(isOnline);
  isOnlineRef.current = isOnline;
  const uidRef = useRef<string | null>(currentUid);
  uidRef.current = currentUid;
  const pendingRequestsRef = useRef<Set<string>>(new Set());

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
    setLocalFiles((prev) => {
      const next = new Map(prev);
      const existing = next.get(resourceKey);
      if (existing) {
        URL.revokeObjectURL(existing.objectUrl);
      }
      next.set(resourceKey, {
        resourceKey,
        file,
        objectUrl,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
      });
      return next;
    });
    return objectUrl;
  }, []);

  const toggleOnline = useCallback(() => {
    setIsOnline((prev) => {
      const next = !prev;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'presence:toggle', online: next }));
      }
      return next;
    });
  }, []);

  const requestRemoteFile = useCallback((resourceKey: string) => {
    if (localFilesRef.current.has(resourceKey)) return;
    if (pendingRequestsRef.current.has(resourceKey)) return;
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
    (resourceKey: string, ownerUid: string) => {
      const localEntry = localFiles.get(resourceKey);
      const isOwner = Boolean(currentUid && currentUid === ownerUid);
      if (localEntry) {
        if (isOwner && !isOnline) {
          return { online: false, previewUrl: null as string | null, fileName: localEntry.fileName, mimeType: localEntry.mimeType };
        }
        return {
          online: true,
          previewUrl: localEntry.objectUrl,
          fileName: localEntry.fileName,
          mimeType: localEntry.mimeType,
        };
      }

      const remoteInfo = onlineResources.get(resourceKey);
      if (remoteInfo) {
        const relayed = relayedDataUrls.get(resourceKey) || null;
        return {
          online: true,
          previewUrl: relayed,
          fileName: remoteInfo.fileName,
          mimeType: remoteInfo.mimeType,
        };
      }

      // If owner is online on the platform and it's a device file in their session
      const ownerOnline = onlineUids.has(ownerUid);
      return {
        online: ownerOnline && Boolean(remoteInfo),
        previewUrl: null as string | null,
        fileName: '',
        mimeType: '',
      };
    },
    [currentUid, isOnline, localFiles, onlineResources, onlineUids, relayedDataUrls]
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
