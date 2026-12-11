import { describe, it, expect, afterAll, beforeEach } from 'bun:test';
import {
  MessageType,
  type JoinMessage,
  type PasteMessage,
  type SyncMessage,
  type ClipboardMessage,
} from '@clipboard-lokal/shared';

process.env.NODE_ENV = 'test';

import { server } from '../src/index';
import { HISTORY_TTL_MS, store } from '../src/store';

const getWsUrl = () => `ws://127.0.0.1:${server.port}/ws`;

describe('WebSocket Server', () => {
  beforeEach(() => {
    store.clear();
  });

  afterAll(() => {
    server.stop(true);
  });

  it('should allow joining a room and receive empty history', async () => {
    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(getWsUrl());

      ws.onopen = () => {
        const joinMsg: JoinMessage = {
          type: MessageType.Join,
          roomId: 'test-room-join',
        };
        ws.send(JSON.stringify(joinMsg));
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as ClipboardMessage;
        if (msg.type === MessageType.History) {
          expect(msg.roomId).toBe('test-room-join');
          expect(msg.payload).toEqual([]);
          ws.close();
          resolve();
        } else {
          reject(new Error(`Unexpected message type: ${msg.type}`));
        }
      };

      ws.onerror = reject;
    });
  });

  it('should respond to ping heartbeat with pong', async () => {
    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(getWsUrl());

      ws.onopen = () => {
        ws.send('ping');
      };

      ws.onmessage = (event) => {
        expect(event.data).toBe('pong');
        ws.close();
        resolve();
      };

      ws.onerror = reject;
    });
  });

  it('should handle paste and broadcast history, enforce 50-entry cap, and set 24h TTL', async () => {
    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(getWsUrl());
      let messageCount = 0;

      ws.onopen = () => {
        const joinMsg: JoinMessage = {
          type: MessageType.Join,
          roomId: 'test-room-paste',
        };
        ws.send(JSON.stringify(joinMsg));
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as ClipboardMessage;
        if (msg.type !== MessageType.History) return;

        if (messageCount === 0) {
          for (let i = 0; i < 50; i++) {
            store.appendEntry('test-room-paste', { text: `Item ${i}`, ts: Date.now() });
          }

          const pasteMsg: PasteMessage = {
            type: MessageType.Paste,
            roomId: 'test-room-paste',
            payload: 'Item 51',
          };
          ws.send(JSON.stringify(pasteMsg));
          messageCount++;
          return;
        }

        if (messageCount === 1) {
          expect(msg.payload).toHaveLength(50);
          expect(msg.payload[0]?.text).toBe('Item 1');
          expect(msg.payload[49]?.text).toBe('Item 51');

          const ttl = store.getRemainingTtlMs('test-room-paste');
          expect(ttl).toBeGreaterThan(0);
          expect(ttl).toBeLessThanOrEqual(HISTORY_TTL_MS);

          ws.close();
          resolve();
        }
      };

      ws.onerror = reject;
    });
  });

  it('should handle sync message', async () => {
    store.appendEntry('test-room-sync', { text: 'Sync item', ts: Date.now() });

    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(getWsUrl());
      let messageCount = 0;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: MessageType.Join, roomId: 'test-room-sync' }));
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as ClipboardMessage;
        if (msg.type !== MessageType.History) return;

        if (messageCount === 0) {
          messageCount++;
          const syncMsg: SyncMessage = {
            type: MessageType.Sync,
            roomId: 'test-room-sync',
          };
          ws.send(JSON.stringify(syncMsg));
          return;
        }

        if (messageCount === 1) {
          expect(msg.payload).toHaveLength(1);
          expect(msg.payload[0]?.text).toBe('Sync item');
          ws.close();
          resolve();
        }
      };

      ws.onerror = reject;
    });
  });

  it('should expire room history automatically after 24 hours', () => {
    const start = Date.now();
    store.appendEntry('expiring-room', { text: 'Temporary text', ts: start }, start);

    expect(store.getHistory('expiring-room', start + HISTORY_TTL_MS - 1000)).toHaveLength(1);
    expect(store.getHistory('expiring-room', start + HISTORY_TTL_MS)).toEqual([]);
    expect(store.hasActiveRoom('expiring-room', start + HISTORY_TTL_MS)).toBe(false);
  });

  it('should reject paste to a room the client has not joined', async () => {
    return new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(getWsUrl());

      ws.onopen = () => {
        const pasteMsg: PasteMessage = {
          type: MessageType.Paste,
          roomId: 'unjoined-room',
          payload: 'Unauthorized',
        };
        ws.send(JSON.stringify(pasteMsg));
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as ClipboardMessage;
        if (msg.type === MessageType.Error) {
          expect(msg.payload).toBe('invalid room');
          ws.close();
          resolve();
        } else {
          reject(new Error(`Expected error message, got: ${msg.type}`));
        }
      };

      ws.onerror = reject;
    });
  });
});
