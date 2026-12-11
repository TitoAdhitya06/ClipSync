import type { Server, ServerWebSocket } from 'bun';
import {
  MessageType,
  type ClipboardMessage,
  type ClipboardEntry,
  type HistoryMessage,
  type ErrorMessage,
  type FileSharedMessage,
} from '@clipboard-lokal/shared';
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { existsSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { hostname, networkInterfaces } from 'node:os';
import { HISTORY_TTL_MS, store } from './store';

const IS_TEST = process.env.NODE_ENV === 'test';
const PORT = IS_TEST ? 0 : Number(process.env.PORT ?? process.env.WS_PORT ?? 3000);
const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR || join(import.meta.dir, '../uploads'));
const PUBLIC_DIR = resolve(process.env.PUBLIC_DIR || join(import.meta.dir, '../../web/.output/public'));
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

type WebSocketData = {
  roomId?: string;
  joinedAt?: number;
};

function isValidSegment(value: string): boolean {
  return Boolean(value) && !value.includes('..') && !value.includes('/') && !value.includes('\\') && !value.includes('\0');
}

function getLocalIp(): string {
  const nets = networkInterfaces();
  let fallbackIp = 'localhost';

  for (const name of Object.keys(nets)) {
    const lower = name.toLowerCase();
    const isVirtual =
      lower.includes('wsl') ||
      lower.includes('vbox') ||
      lower.includes('vmware') ||
      lower.includes('docker') ||
      lower.includes('vethernet');

    for (const net of nets[name] || []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      if (!isVirtual) return net.address;
      if (fallbackIp === 'localhost') fallbackIp = net.address;
    }
  }

  return fallbackIp;
}

function serveStatic(pathname: string): Response | null {
  if (!existsSync(PUBLIC_DIR)) return null;

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    return new Response('Bad Request', { status: 400 });
  }

  const relativePath = decodedPath.replace(/^\/+/, '');
  if (relativePath) {
    const candidate = resolve(PUBLIC_DIR, relativePath);
    if (candidate.startsWith(PUBLIC_DIR) && existsSync(candidate) && statSync(candidate).isFile()) {
      const headers: Record<string, string> = {};
      if (relativePath.startsWith('_nuxt/')) {
        headers['Cache-Control'] = 'public, max-age=31536000, immutable';
      }
      return new Response(Bun.file(candidate), { headers });
    }
  }

  // SPA fallback for client-side routes (skip paths with file extensions)
  const lastSegment = relativePath.split('/').pop() || '';
  if (lastSegment.includes('.')) {
    return new Response('Not Found', { status: 404 });
  }

  const spaEntry = existsSync(join(PUBLIC_DIR, '200.html'))
    ? join(PUBLIC_DIR, '200.html')
    : join(PUBLIC_DIR, 'index.html');

  if (existsSync(spaEntry)) {
    return new Response(Bun.file(spaEntry), {
      headers: { 'Cache-Control': 'no-cache' },
    });
  }

  return null;
}

export const server = Bun.serve<WebSocketData>({
  port: PORT,
  hostname: IS_TEST ? '127.0.0.1' : '0.0.0.0',

  fetch(req: Request, server: Server<WebSocketData>) {
    const url = new URL(req.url);

    if (req.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      if (
        server.upgrade(req, {
          data: {
            joinedAt: Date.now(),
          },
        })
      ) {
        return;
      }
      return new Response('WebSocket upgrade failed', { status: 400 });
    }

    if (url.pathname === '/health') {
      return new Response('OK', { status: 200 });
    }

    if (url.pathname === '/ip') {
      return new Response(
        JSON.stringify({
          ip: getLocalIp(),
          hostname: hostname(),
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
          },
        },
      );
    }

    if (url.pathname === '/upload' && req.method === 'POST') {
      return handleUpload(req);
    }

    if (url.pathname.startsWith('/files/') && req.method === 'GET') {
      return handleFileDownload(url.pathname);
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      const staticRes = serveStatic(url.pathname);
      if (staticRes) return staticRes;
    }

    return new Response('Not Found', { status: 404 });
  },

  websocket: {
    idleTimeout: 300,

    message(ws: ServerWebSocket<WebSocketData>, message: string | Buffer) {
      const raw = typeof message === 'string' ? message : message.toString();
      if (raw === 'ping') {
        ws.send('pong');
        return;
      }

      try {
        const msg = JSON.parse(raw) as ClipboardMessage;

        switch (msg.type) {
          case MessageType.Join: {
            const { roomId } = msg;
            if (!isValidSegment(roomId)) {
              sendError(ws, 'invalid room');
              return;
            }
            ws.data.roomId = roomId;
            ws.subscribe(`clipboard:${roomId}`);

            const history = store.getHistory(roomId);
            const response: HistoryMessage = {
              type: MessageType.History,
              roomId,
              payload: history,
            };
            ws.send(JSON.stringify(response));
            break;
          }

          case MessageType.Paste: {
            const { roomId, payload } = msg;

            if (ws.data.roomId !== roomId) {
              sendError(ws, 'invalid room');
              return;
            }

            const entry: ClipboardEntry = {
              text: payload,
              ts: Date.now(),
            };

            const history = store.appendEntry(roomId, entry);
            const response: HistoryMessage = {
              type: MessageType.History,
              roomId,
              payload: history,
            };
            server.publish(`clipboard:${roomId}`, JSON.stringify(response));
            break;
          }

          case MessageType.Sync: {
            const { roomId } = msg;
            if (!isValidSegment(roomId)) {
              sendError(ws, 'invalid room');
              return;
            }

            const history = store.getHistory(roomId);
            const response: HistoryMessage = {
              type: MessageType.History,
              roomId,
              payload: history,
            };
            ws.send(JSON.stringify(response));
            break;
          }
        }
      } catch (err) {
        console.error('[ws] Invalid message:', err);
      }
    },

    close(ws: ServerWebSocket<WebSocketData>) {
      if (ws.data.roomId) {
        ws.unsubscribe(`clipboard:${ws.data.roomId}`);
      }
    },
  },
});

function sendError(ws: ServerWebSocket<WebSocketData>, payload: string) {
  const errMsg: ErrorMessage = {
    type: MessageType.Error,
    payload,
  };
  ws.send(JSON.stringify(errMsg));
}

async function handleUpload(req: Request): Promise<Response> {
  try {
    const formData = await req.formData();
    const roomId = formData.get('roomId');
    const file = formData.get('file');

    if (typeof roomId !== 'string' || !roomId || !(file instanceof File)) {
      return new Response('Missing roomId or file', { status: 400 });
    }

    if (!isValidSegment(roomId)) {
      return new Response('Invalid roomId', { status: 400 });
    }

    if (file.size > MAX_FILE_SIZE) {
      return new Response('File too large', { status: 413 });
    }

    const filename = basename(file.name);
    if (!isValidSegment(filename)) {
      return new Response('Invalid filename', { status: 400 });
    }

    const roomDir = join(UPLOAD_DIR, roomId);
    await mkdir(roomDir, { recursive: true });

    const destPath = join(roomDir, filename);
    await Bun.write(destPath, file);

    if (file.size > 5 * 1024 * 1024) {
      Bun.gc(false);
    }

    const fileUrl = `/files/${encodeURIComponent(roomId)}/${encodeURIComponent(filename)}`;
    const entry: ClipboardEntry = {
      text: filename,
      ts: Date.now(),
      file: {
        name: filename,
        size: file.size,
        url: fileUrl,
      },
    };

    const history = store.appendEntry(roomId, entry);

    const historyMsg: HistoryMessage = {
      type: MessageType.History,
      roomId,
      payload: history,
    };
    server.publish(`clipboard:${roomId}`, JSON.stringify(historyMsg));

    const fileSharedMsg: FileSharedMessage = {
      type: MessageType.FileShared,
      roomId,
      payload: entry,
    };
    server.publish(`clipboard:${roomId}`, JSON.stringify(fileSharedMsg));

    return new Response(JSON.stringify({ success: true, url: fileUrl }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[upload error]', err);
    return new Response('Upload failed', { status: 500 });
  }
}

async function handleFileDownload(pathname: string): Promise<Response> {
  const parts = pathname.split('/');
  if (parts.length < 4) return new Response('Not Found', { status: 404 });

  let roomId: string;
  let filename: string;
  try {
    roomId = decodeURIComponent(parts[2] || '');
    filename = decodeURIComponent(parts.slice(3).join('/'));
  } catch {
    return new Response('Bad Request', { status: 400 });
  }

  if (!isValidSegment(roomId) || !isValidSegment(filename)) {
    return new Response('Not Found', { status: 404 });
  }

  const filePath = join(UPLOAD_DIR, roomId, filename);
  const file = Bun.file(filePath);

  if (!(await file.exists())) {
    return new Response('File not found', { status: 404 });
  }

  return new Response(file);
}

export async function cleanupExpiredFiles(now = Date.now(), uploadDir = UPLOAD_DIR): Promise<string[]> {
  const removed: string[] = [];
  const prunedRooms = new Set(store.pruneExpiredRooms(now));

  if (!existsSync(uploadDir)) return removed;

  const rooms = await readdir(uploadDir);
  for (const roomId of rooms) {
    if (store.hasActiveRoom(roomId, now)) continue;

    const roomDir = join(uploadDir, roomId);
    if (!prunedRooms.has(roomId)) {
      const dirStat = await stat(roomDir);
      let newestMtime = dirStat.mtimeMs;

      if (dirStat.isDirectory()) {
        const files = await readdir(roomDir);
        for (const f of files) {
          const fileStat = await stat(join(roomDir, f));
          if (fileStat.mtimeMs > newestMtime) newestMtime = fileStat.mtimeMs;
        }
      }

      if (now - newestMtime < HISTORY_TTL_MS) continue;
    }

    await rm(roomDir, { recursive: true, force: true });
    removed.push(roomId);
    if (!IS_TEST) {
      console.log(`[cleanup] Deleted expired files for room ${roomId}`);
    }
  }

  return removed;
}

if (!IS_TEST) {
  const pidFile = resolve(import.meta.dir, '../.clipsync.pid');
  try {
    writeFileSync(pidFile, String(process.pid), 'utf8');
  } catch {
    // Non-fatal if pid file cannot be written
  }

  const removePidFile = () => {
    try {
      unlinkSync(pidFile);
    } catch {
      // Ignore missing or locked pid file on exit
    }
  };

  process.on('exit', removePidFile);
  process.on('SIGINT', () => {
    removePidFile();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    removePidFile();
    process.exit(0);
  });

  cleanupExpiredFiles().catch((err) => {
    console.error('[cleanup startup error]', err);
  });

  const cleanupTimer = setInterval(() => {
    cleanupExpiredFiles().catch((err) => {
      console.error('[cleanup error]', err);
    });
  }, CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();

  const localIp = getLocalIp();
  console.log(`[server] ClipSync running on http://localhost:${server.port}`);
  console.log(`[server] LAN access: http://${localIp}:${server.port} or http://${hostname()}.local:${server.port}`);
}
