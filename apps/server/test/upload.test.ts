import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { join, resolve } from 'node:path';
import { existsSync, rmSync } from 'node:fs';

process.env.NODE_ENV = 'test';

import { cleanupExpiredFiles, server } from '../src/index';
import { HISTORY_TTL_MS, store } from '../src/store';

const TEST_UPLOAD_DIR = resolve(process.env.UPLOAD_DIR || join(import.meta.dir, '../uploads'));
const testRoomId = 'test-upload-room';

describe('File Upload, Download, and Expiration Cleanup', () => {
  beforeAll(() => {
    store.clear();
  });

  afterAll(() => {
    server.stop(true);
    rmSync(join(TEST_UPLOAD_DIR, testRoomId), { recursive: true, force: true });
  });

  it('should reject upload if missing file or roomId', async () => {
    const formData = new FormData();
    formData.append('roomId', testRoomId);

    const req = new Request(`http://127.0.0.1:${server.port}/upload`, {
      method: 'POST',
      body: formData,
    });

    const res = await server.fetch(req);
    expect(res.status).toBe(400);
    expect(await res.text()).toBe('Missing roomId or file');
  });

  it('should reject upload with path traversal roomId', async () => {
    const formData = new FormData();
    formData.append('roomId', '../escape');
    formData.append('file', new File(['x'], 'bad.txt', { type: 'text/plain' }));

    const req = new Request(`http://127.0.0.1:${server.port}/upload`, {
      method: 'POST',
      body: formData,
    });

    const res = await server.fetch(req);
    expect(res.status).toBe(400);
  });

  it('should successfully upload a file and save to disk', async () => {
    const formData = new FormData();
    formData.append('roomId', testRoomId);

    const fileContent = 'Hello World Upload';
    const file = new File([fileContent], 'test.txt', { type: 'text/plain' });
    formData.append('file', file);

    const req = new Request(`http://127.0.0.1:${server.port}/upload`, {
      method: 'POST',
      body: formData,
    });

    const res = await server.fetch(req);
    expect(res.status).toBe(200);

    const json = (await res.json()) as { success: boolean; url: string };
    expect(json.success).toBe(true);
    expect(json.url).toBe(`/files/${testRoomId}/test.txt`);

    const destPath = join(TEST_UPLOAD_DIR, testRoomId, 'test.txt');
    expect(existsSync(destPath)).toBe(true);

    const historyItems = store.getHistory(testRoomId);
    expect(historyItems).toHaveLength(1);

    const entry = historyItems[0]!;
    expect(entry.text).toBe('test.txt');
    expect(entry.file).toBeDefined();
    expect(entry.file?.name).toBe('test.txt');
    expect(entry.file?.size).toBe(fileContent.length);
    expect(entry.file?.url).toBe(`/files/${testRoomId}/test.txt`);
  });

  it('should serve the uploaded file', async () => {
    const req = new Request(`http://127.0.0.1:${server.port}/files/${testRoomId}/test.txt`);
    const res = await server.fetch(req);

    expect(res.status).toBe(200);
    const content = await res.text();
    expect(content).toBe('Hello World Upload');
  });

  it('should return 404 for non-existent file', async () => {
    const req = new Request(`http://127.0.0.1:${server.port}/files/${testRoomId}/not-found.txt`);
    const res = await server.fetch(req);

    expect(res.status).toBe(404);
  });

  it('should delete uploaded room files automatically once 24 hours elapse', async () => {
    const futureNow = Date.now() + HISTORY_TTL_MS + 1000;
    const removed = await cleanupExpiredFiles(futureNow, TEST_UPLOAD_DIR);

    expect(removed).toContain(testRoomId);
    expect(existsSync(join(TEST_UPLOAD_DIR, testRoomId))).toBe(false);
  });
});
