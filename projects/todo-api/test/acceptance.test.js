import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertError, startApp, tempDir, tick } from './helpers.js';

const SERVER = fileURLToPath(new URL('../src/server.js', import.meta.url));

test('AC1: hostile, empty and NUL text is stored and returned as sent', async (t) => {
  const { request } = await startApp(t);
  const values = ["'); DROP TABLE todos; --", '100%_"quoted"', 'a\u0000b', ' padded '];
  for (const value of values) {
    const category = await request('POST', '/categories', { name: value });
    assert.equal(category.status, 201);
    const todo = (await request('POST', '/todos', { title: value, description: value })).body;
    const added = await request('POST', `/todos/${todo.id}/subtasks`, { title: value });
    assert.deepEqual(
      [added.body.title, added.body.description, added.body.subtasks[0].title],
      [value, value, value],
    );
  }
  const names = (await request('GET', '/categories')).body.data.map((c) => c.name);
  assert.deepEqual(names, values);

  const empty = (await request('POST', '/todos', { title: 'a', description: '' })).body;
  assert.equal((await request('GET', `/todos/${empty.id}`)).body.description, '');
});

test('AC5: a duplicate name containing NUL is rejected, a different suffix is not', async (t) => {
  const { request } = await startApp(t);
  await request('POST', '/categories', { name: 'a\u0000b' });
  assertError(
    await request('POST', '/categories', { name: 'A\u0000B' }),
    409,
    'Category already exists',
  );
  assert.equal((await request('POST', '/categories', { name: 'a\u0000c' })).status, 201);
});

test('AC5: names differing only in Greek letter case are duplicates', async (t) => {
  const { request } = await startApp(t);
  assert.equal((await request('POST', '/categories', { name: 'οδοσ' })).status, 201);
  assertError(
    await request('POST', '/categories', { name: 'ΟΔΟΣ' }),
    409,
    'Category already exists',
  );
});

test('AC5: a body of exactly 100 KB is accepted and one byte more is not', async (t) => {
  const { request } = await startApp(t);
  const overhead = JSON.stringify({ title: 'a', description: '' }).length;
  const body = (size) => ({ title: 'a', description: 'x'.repeat(size - overhead) });
  assert.equal((await request('POST', '/todos', body(102400))).status, 201);
  assertError(await request('POST', '/todos', body(102401)), 413, 'Request body too large');
});

test('AC5: a subtask title of 100 characters is accepted', async (t) => {
  const { request } = await startApp(t);
  const { id } = (await request('POST', '/todos', { title: 'a' })).body;
  const response = await request('POST', `/todos/${id}/subtasks`, { title: 'a'.repeat(100) });
  assert.equal(response.status, 201);
});

test('AC5: field errors come before business rules', async (t) => {
  const { request } = await startApp(t);
  const { id } = (await request('POST', '/todos', { title: 'a' })).body;
  await request('POST', `/todos/${id}/subtasks`, { title: 's' });
  assertError(
    await request('PATCH', `/todos/${id}`, { status: 'DONE', priority: 'URGENT' }),
    400,
    'Invalid priority. Allowed values: LOW, MEDIUM, HIGH',
  );
  const done = (await request('POST', '/todos', { title: 'b', status: 'DONE' })).body;
  assertError(
    await request('POST', `/todos/${done.id}/subtasks`, { title: ' ' }),
    400,
    'Title is required',
  );
});

test('AC4: moving a todo to another category frees the old one', async (t) => {
  const { request } = await startApp(t);
  const old = (await request('POST', '/categories', { name: 'Old' })).body;
  const next = (await request('POST', '/categories', { name: 'New' })).body;
  const todo = (await request('POST', '/todos', { title: 'a', categoryId: old.id })).body;
  await tick();
  const moved = await request('PATCH', `/todos/${todo.id}`, { categoryId: next.id });
  assert.equal(moved.body.categoryId, next.id);
  assert.equal((await request('DELETE', `/categories/${old.id}`)).status, 204);
  assertError(await request('DELETE', `/categories/${next.id}`), 409, 'Category is in use');
});

async function freePort() {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  return port;
}

async function startProcess(t, env) {
  const child = spawn(process.execPath, [SERVER], { env: { ...process.env, ...env } });
  t.after(() => child.kill('SIGKILL'));
  const [output] = await once(child.stdout, 'data');
  assert.match(String(output), /listening/);
  return child;
}

test('AC6: data survives stopping and starting the server process', async (t) => {
  const port = await freePort();
  const env = { PORT: String(port), DB_PATH: join(tempDir(t), 'app.db') };
  const url = `http://127.0.0.1:${port}/todos`;

  const first = await startProcess(t, env);
  const created = await fetch(url, { method: 'POST', body: '{"title":"kept"}' });
  assert.equal(created.status, 201);
  const todo = await created.json();
  first.kill('SIGTERM');
  await once(first, 'exit');

  await startProcess(t, env);
  assert.deepEqual(await (await fetch(url)).json(), { data: [todo], total: 1, page: 1, limit: 20 });
});
