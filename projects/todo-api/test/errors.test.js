import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertError, startApp, tempDir } from './helpers.js';

const WRITE_ENDPOINTS = [
  ['POST', '/categories'],
  ['POST', '/todos'],
  ['PATCH', '/todos/1'],
  ['POST', '/todos/1/subtasks'],
  ['PATCH', '/todos/1/subtasks/1'],
];

test('AC5: unknown routes return 404 Not found', async (t) => {
  const { request } = await startApp(t);
  const response = await request('GET', '/nope');
  assertError(response, 404, 'Not found');
  assert.equal(response.headers.get('x-powered-by'), null);
  assertError(await request('PUT', '/todos'), 404, 'Not found');
  assertError(await request('GET', '/todos/%ZZ'), 404, 'Not found');
});

test('AC5: a body that is not a JSON object is rejected', async (t) => {
  const { request } = await startApp(t);
  for (const [method, path] of WRITE_ENDPOINTS) {
    for (const body of ['{bad', '[]', '"text"', 'null', '1', '', undefined]) {
      assertError(await request(method, path, body), 400, 'Invalid request body');
    }
  }
});

test('AC5: a body over 100 KB returns 413', async (t) => {
  const { request } = await startApp(t);
  const response = await request('POST', '/todos', { title: 'a', description: 'x'.repeat(102400) });
  assertError(response, 413, 'Request body too large');
});

test('AC5: an unexpected failure returns 500 without details', async (t) => {
  const { request } = await startApp(t);
  t.mock.method(DatabaseSync.prototype, 'prepare', () => {
    throw new Error('secret detail');
  });
  const log = t.mock.method(console, 'error', () => {});
  assertError(await request('GET', '/categories'), 500, 'Internal server error');
  assert.equal(log.mock.callCount(), 1);
});

for (const port of ['0', '65536', 'abc', '80.5', '']) {
  test(`AC7: PORT "${port}" prints one line and exits with code 1`, async (t) => {
    const server = fileURLToPath(new URL('../src/server.js', import.meta.url));
    const env = { ...process.env, PORT: port, DB_PATH: join(tempDir(t), 'app.db') };
    const { code, stderr } = await new Promise((resolve) => {
      execFile(process.execPath, [server], { env, timeout: 10000 }, (error, _, stderr) =>
        resolve({ code: error?.code, stderr }),
      );
    });
    assert.equal(code, 1);
    assert.equal(stderr, 'PORT must be a whole number from 1 to 65535\n');
  });
}
