import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ClientMeta = {
  clientId: string;
  uid: string | null;
  online: boolean;
  resources: Set<string>;
};

const BLOCKED_DECENCY_TERMS = [
  'nude',
  'nudity',
  'porn',
  'xxx',
  'nsfw',
  'gore',
  'beheading',
  'explicit sex',
  'fuck',
  'shit',
  'bitch',
];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const clients = new Map<WebSocket, ClientMeta>();
  const socketsById = new Map<string, WebSocket>();
  const resourceOwners = new Map<string, { uid: string; clientId: string; fileName: string; mimeType: string }>();

  function buildSnapshot() {
    const onlineUids = new Set<string>();
    const onlineResources: Array<{ resourceKey: string; uid: string; fileName: string; mimeType: string }> = [];

    for (const meta of clients.values()) {
      if (meta.uid && meta.online) {
        onlineUids.add(meta.uid);
      }
    }

    for (const [resourceKey, info] of resourceOwners.entries()) {
      const ownerSocket = socketsById.get(info.clientId);
      const ownerMeta = ownerSocket ? clients.get(ownerSocket) : undefined;
      if (ownerMeta && ownerMeta.online) {
        onlineResources.push({
          resourceKey,
          uid: info.uid,
          fileName: info.fileName,
          mimeType: info.mimeType,
        });
      }
    }

    return JSON.stringify({
      type: 'presence:snapshot',
      onlineUids: Array.from(onlineUids),
      onlineResources,
    });
  }

  function broadcastSnapshot() {
    const payload = buildSnapshot();
    for (const socket of clients.keys()) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(payload);
      }
    }
  }

  wss.on('connection', (socket) => {
    const clientId = `ws_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const meta: ClientMeta = {
      clientId,
      uid: null,
      online: true,
      resources: new Set<string>(),
    };
    clients.set(socket, meta);
    socketsById.set(clientId, socket);

    socket.send(buildSnapshot());

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'presence:register') {
          meta.uid = typeof msg.uid === 'string' ? msg.uid : null;
          meta.online = typeof msg.online === 'boolean' ? msg.online : true;
          const incomingResources = Array.isArray(msg.resources) ? msg.resources : [];
          for (const prevKey of meta.resources) {
            const currentOwner = resourceOwners.get(prevKey);
            if (currentOwner && currentOwner.clientId === meta.clientId) {
              resourceOwners.delete(prevKey);
            }
          }
          meta.resources.clear();

          for (const item of incomingResources) {
            if (item && typeof item === 'object') {
              const rec = item as Record<string, unknown>;
              const resourceKey = typeof rec.resourceKey === 'string' ? rec.resourceKey : '';
              const fileName = typeof rec.fileName === 'string' ? rec.fileName : 'linked-file';
              const mimeType = typeof rec.mimeType === 'string' ? rec.mimeType : 'application/octet-stream';
              if (resourceKey && meta.uid) {
                meta.resources.add(resourceKey);
                resourceOwners.set(resourceKey, {
                  uid: meta.uid,
                  clientId: meta.clientId,
                  fileName,
                  mimeType,
                });
              }
            }
          }
          broadcastSnapshot();
        } else if (type === 'presence:toggle') {
          meta.online = Boolean(msg.online);
          broadcastSnapshot();
        } else if (type === 'file:request') {
          const resourceKey = typeof msg.resourceKey === 'string' ? msg.resourceKey : '';
          const requestId = typeof msg.requestId === 'string' ? msg.requestId : '';
          const owner = resourceOwners.get(resourceKey);
          if (owner && requestId) {
            const ownerSocket = socketsById.get(owner.clientId);
            const ownerMeta = ownerSocket ? clients.get(ownerSocket) : undefined;
            if (ownerSocket && ownerMeta?.online && ownerSocket.readyState === WebSocket.OPEN) {
              ownerSocket.send(
                JSON.stringify({
                  type: 'file:serve',
                  resourceKey,
                  requestId,
                  requesterClientId: meta.clientId,
                })
              );
            } else {
              socket.send(
                JSON.stringify({
                  type: 'file:unavailable',
                  resourceKey,
                  requestId,
                })
              );
            }
          }
        } else if (type === 'file:payload') {
          const requesterClientId = typeof msg.requesterClientId === 'string' ? msg.requesterClientId : '';
          const requesterSocket = socketsById.get(requesterClientId);
          if (requesterSocket && requesterSocket.readyState === WebSocket.OPEN) {
            requesterSocket.send(
              JSON.stringify({
                type: 'file:payload',
                requestId: msg.requestId,
                resourceKey: msg.resourceKey,
                dataUrl: msg.dataUrl,
                mimeType: msg.mimeType,
                fileName: msg.fileName,
              })
            );
          }
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    socket.on('close', () => {
      for (const key of meta.resources) {
        const owner = resourceOwners.get(key);
        if (owner && owner.clientId === meta.clientId) {
          resourceOwners.delete(key);
        }
      }
      clients.delete(socket);
      socketsById.delete(clientId);
      broadcastSnapshot();
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'alnas-stand' });
  });

  app.post('/api/moderate-check', (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.toLowerCase() : '';
    const linkUrl = typeof req.body?.linkUrl === 'string' ? req.body.linkUrl.toLowerCase() : '';
    const combined = `${title} ${linkUrl}`;
    const flagged = BLOCKED_DECENCY_TERMS.find((term) => combined.includes(term));
    if (flagged) {
      res.status(400).json({
        allowed: false,
        reason: 'Submission violates platform decency guidelines (no nudity, violence, or profanity).',
      });
      return;
    }
    res.json({ allowed: true });
  });

  app.post('/api/evaluate-response', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in server environment settings.',
      });
      return;
    }

    const contentTitle =
      typeof req.body?.contentTitle === 'string' ? req.body.contentTitle.trim().slice(0, 140) : '';
    const evaluationCriteria =
      typeof req.body?.evaluationCriteria === 'string'
        ? req.body.evaluationCriteria.trim().slice(0, 1000)
        : '';
    const responseKind =
      typeof req.body?.responseKind === 'string' ? req.body.responseKind.trim().slice(0, 40) : '';
    const summaryText =
      typeof req.body?.summaryText === 'string' ? req.body.summaryText.trim().slice(0, 1500) : '';
    const locationText =
      typeof req.body?.locationText === 'string' ? req.body.locationText.trim().slice(0, 200) : '';
    const mediaUrl =
      typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl.trim().slice(0, 500) : '';

    if (!summaryText) {
      res.status(400).json({ error: 'Missing response text to evaluate.' });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt = [
        `Evaluate this community response on Alnas Stand.`,
        `Content Title: ${contentTitle || 'Untitled'}`,
        evaluationCriteria ? `Creator Evaluation Criteria: ${evaluationCriteria}` : '',
        `Response Type: ${responseKind || 'comment'}`,
        `Response Submission: ${summaryText}`,
        locationText ? `Location: ${locationText}` : '',
        mediaUrl ? `Attached Link: ${mediaUrl}` : '',
        `Provide a concise score out of 10 (e.g. "9/10") and 1-2 sentences of constructive evaluation feedback.`,
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a concise, objective reviewer helping creators evaluate community responses against their stated criteria.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              score: {
                type: Type.STRING,
                description: 'Short rubric score such as 9/10 or 92/100.',
              },
              feedback: {
                type: Type.STRING,
                description: 'Concise 1-2 sentence evaluation feedback.',
              },
            },
            required: ['score', 'feedback'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as { score?: string; feedback?: string };
      res.json({
        ok: true,
        score: String(parsed.score || '').slice(0, 50),
        feedback: String(parsed.feedback || '').slice(0, 1000),
      });
    } catch (err) {
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: err instanceof Error ? err.message : 'AI evaluation request failed.',
      });
    }
  });

  const aliradaTriggerLog: Array<Record<string, unknown>> = [];

  app.post('/api/alirada/trigger', (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    const txId = typeof body?.tx_id === 'string' ? body.tx_id.trim().slice(0, 128) : '';
    const clientUid = typeof body?.client_uid === 'string' ? body.client_uid.trim().slice(0, 128) : '';
    const targetUid = typeof body?.target_uid === 'string' ? body.target_uid.trim().slice(0, 128) : '';
    const serviceType = typeof body?.service_type === 'string' ? body.service_type.trim().slice(0, 80) : '';
    const points = typeof body?.points === 'number' ? body.points : Number(body?.points || 0) || 0;

    if (!txId) {
      res.status(400).json({ ok: false, error: 'Missing tx_id in Alirada widget trigger payload.' });
      return;
    }

    const entry = {
      tx_id: txId,
      service_type: serviceType,
      client_uid: clientUid,
      target_uid: targetUid,
      points,
      recordedAt: new Date().toISOString(),
    };
    aliradaTriggerLog.unshift(entry);
    if (aliradaTriggerLog.length > 200) aliradaTriggerLog.length = 200;

    res.json({ ok: true, ...entry });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Alnas Stand server running on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Alnas Stand server:', err);
  process.exit(1);
});
