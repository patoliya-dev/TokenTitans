import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';

export function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'todo-api-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export async function listen(dbPath, options) {
  const db = openDatabase(dbPath);
  const server = createApp(db, options).listen(0);
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  async function request(method, path, body) {
    const raw = typeof body === 'string' || body === undefined ? body : JSON.stringify(body);
    const response = await fetch(base + path, {
      method,
      body: raw,
      headers: { 'content-type': 'application/json' },
    });
    const content = await response.text();
    return {
      status: response.status,
      body: content ? JSON.parse(content) : null,
      headers: response.headers,
    };
  }

  async function close() {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
    db.close();
  }

  return { request, close };
}

export async function startApp(t, options) {
  const app = await listen(join(tempDir(t), 'app.db'), options);
  t.after(app.close);
  return app;
}

export function assertError(response, status, message) {
  assert.deepEqual(
    { status: response.status, body: response.body },
    { status, body: { error: message } },
  );
}

// Timestamps have millisecond precision, so let the clock move before an update.
export const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
