import type { ClipboardEntry } from '@clipboard-lokal/shared';

export const MAX_HISTORY = 50;
export const HISTORY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

interface RoomBucket {
  entries: ClipboardEntry[];
  expiresAt: number;
}

export class MemoryClipboardStore {
  private rooms = new Map<string, RoomBucket>();
  private readonly maxHistory: number;
  private readonly ttlMs: number;

  constructor(maxHistory = MAX_HISTORY, ttlMs = HISTORY_TTL_MS) {
    this.maxHistory = maxHistory;
    this.ttlMs = ttlMs;
  }

  getHistory(roomId: string, now = Date.now()): ClipboardEntry[] {
    const bucket = this.rooms.get(roomId);
    if (!bucket) return [];

    if (now >= bucket.expiresAt) {
      this.rooms.delete(roomId);
      return [];
    }

    return [...bucket.entries];
  }

  appendEntry(roomId: string, entry: ClipboardEntry, now = Date.now()): ClipboardEntry[] {
    const existing = this.rooms.get(roomId);
    const activeEntries = existing && now < existing.expiresAt ? existing.entries : [];

    activeEntries.push(entry);
    if (activeEntries.length > this.maxHistory) {
      activeEntries.splice(0, activeEntries.length - this.maxHistory);
    }

    this.rooms.set(roomId, {
      entries: activeEntries,
      expiresAt: now + this.ttlMs,
    });

    return [...activeEntries];
  }

  hasActiveRoom(roomId: string, now = Date.now()): boolean {
    const bucket = this.rooms.get(roomId);
    if (!bucket) return false;

    if (now >= bucket.expiresAt) {
      this.rooms.delete(roomId);
      return false;
    }

    return true;
  }

  getRemainingTtlMs(roomId: string, now = Date.now()): number {
    const bucket = this.rooms.get(roomId);
    if (!bucket) return 0;

    const remaining = bucket.expiresAt - now;
    if (remaining <= 0) {
      this.rooms.delete(roomId);
      return 0;
    }

    return remaining;
  }

  pruneExpiredRooms(now = Date.now()): string[] {
    const expired: string[] = [];
    for (const [roomId, bucket] of this.rooms.entries()) {
      if (now >= bucket.expiresAt) {
        this.rooms.delete(roomId);
        expired.push(roomId);
      }
    }
    return expired;
  }

  clear(): void {
    this.rooms.clear();
  }
}

export const store = new MemoryClipboardStore();
