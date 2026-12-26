import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertError, startApp, tick } from './helpers.js';

const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

test('AC2: unsent fields get their defaults', async (t) => {
  const { request } = await startApp(t);
  const response = await request('POST', '/todos', {
    title: 'Prepare demo',
    priority: 'HIGH',
    dueDate: '2026-12-31',
  });
  assert.equal(response.status, 201);
  const { id, createdAt, updatedAt, ...rest } = response.body;
  assert.equal(typeof id, 'string');
  assert.match(createdAt, UTC);
  assert.equal(updatedAt, createdAt);
  assert.deepEqual(rest, {
    title: 'Prepare demo',
    description: null,
    status: 'TODO',
    priority: 'HIGH',
    dueDate: '2026-12-31',
    categoryId: null,
    subtasks: [],
  });

  const minimal = (await request('POST', '/todos', { title: 'Only title' })).body;
  assert.deepEqual(
    [minimal.status, minimal.priority, minimal.dueDate, minimal.subtasks],
    ['TODO', 'MEDIUM', null, []],
  );
});

test('AC1: sent fields are stored and app-set or unknown fields ignored', async (t) => {
  const { request } = await startApp(t);
  const { id: categoryId } = (await request('POST', '/categories', { name: 'Work' })).body;
  const sent = {
    title: ' spaced\u0000title ',
    description: 'Details',
    status: 'IN_PROGRESS',
    priority: 'LOW',
    dueDate: '2028-02-29',
    categoryId,
  };
  const { body, status } = await request('POST', '/todos', {
    ...sent,
    id: '99',
    createdAt: '2000-01-01T00:00:00.000Z',
    updatedAt: '2000-01-01T00:00:00.000Z',
    subtasks: [{ title: 'x' }],
    extra: true,
  });
  assert.equal(status, 201);
  const { id, createdAt, updatedAt, subtasks, ...rest } = body;
  assert.deepEqual(rest, sent);
  assert.notEqual(id, '99');
  assert.notEqual(createdAt, '2000-01-01T00:00:00.000Z');
  assert.equal(updatedAt, createdAt);
  assert.deepEqual(subtasks, []);

  const read = await request('GET', `/todos/${id}`);
  assert.equal(read.status, 200);
  assert.deepEqual(read.body, body);
});

test('AC1: the list is in creation order with its total', async (t) => {
  const { request } = await startApp(t);
  assert.deepEqual((await request('GET', '/todos')).body, { data: [], total: 0, page: 1, limit: 20 });
  for (const title of ['one', 'two', 'three']) await request('POST', '/todos', { title });
  const first = (await request('GET', '/todos')).body.data[0];
  await request('PATCH', `/todos/${first.id}`, { priority: 'HIGH' });
  await request('POST', `/todos/${first.id}/subtasks`, { title: 'step' });

  const { status, body } = await request('GET', '/todos');
  assert.equal(status, 200);
  assert.equal(body.total, 3);
  assert.deepEqual(body.data.map((todo) => todo.title), ['one', 'two', 'three']);
  assert.deepEqual(body.data.map((todo) => todo.subtasks.length), [1, 0, 0]);
});

test('AC5: an unknown or malformed todo id returns Todo not found', async (t) => {
  const { request } = await startApp(t);
  await request('POST', '/todos', { title: 'a' });
  for (const id of ['999', 'abc', '0', '01', '1e0']) {
    assertError(await request('GET', `/todos/${id}`), 404, 'Todo not found');
    assertError(await request('PATCH', `/todos/${id}`, { title: '' }), 404, 'Todo not found');
    assertError(await request('DELETE', `/todos/${id}`), 404, 'Todo not found');
  }
});

test('AC3: PATCH changes only the sent fields and updates updatedAt', async (t) => {
  const { request } = await startApp(t);
  const created = (
    await request('POST', '/todos', { title: 'a', description: 'd', dueDate: '2026-01-01' })
  ).body;

  await tick();
  const patched = await request('PATCH', `/todos/${created.id}`, { priority: 'HIGH' });
  assert.equal(patched.status, 200);
  const { updatedAt, ...rest } = patched.body;
  const { updatedAt: before, ...original } = created;
  assert.deepEqual(rest, { ...original, priority: 'HIGH' });
  assert.ok(updatedAt > before);

  await tick();
  const empty = await request('PATCH', `/todos/${created.id}`, {});
  assert.ok(empty.body.updatedAt > updatedAt);
});

test('AC3: null clears the optional fields', async (t) => {
  const { request } = await startApp(t);
  const { id: categoryId } = (await request('POST', '/categories', { name: 'Work' })).body;
  const { id } = (
    await request('POST', '/todos', {
      title: 'a',
      description: 'd',
      dueDate: '2026-01-01',
      categoryId,
    })
  ).body;
  const { body } = await request('PATCH', `/todos/${id}`, {
    description: null,
    dueDate: null,
    categoryId: null,
  });
  assert.deepEqual([body.description, body.dueDate, body.categoryId], [null, null, null]);
});

test('AC3: a rejected PATCH leaves the todo unchanged', async (t) => {
  const { request } = await startApp(t);
  const created = (await request('POST', '/todos', { title: 'a' })).body;
  const response = await request('PATCH', `/todos/${created.id}`, {
    title: 'b',
    priority: 'URGENT',
  });
  assertError(response, 400, 'Invalid priority. Allowed values: LOW, MEDIUM, HIGH');
  assert.deepEqual((await request('GET', `/todos/${created.id}`)).body, created);
});

test('AC1: deleting a todo removes it and its subtasks', async (t) => {
  const { request } = await startApp(t);
  const { id } = (await request('POST', '/todos', { title: 'a' })).body;
  const { subtasks } = (await request('POST', `/todos/${id}/subtasks`, { title: 's' })).body;

  const response = await request('DELETE', `/todos/${id}`);
  assert.equal(response.status, 204);
  assert.equal(response.body, null);
  assertError(await request('GET', `/todos/${id}`), 404, 'Todo not found');

  const other = (await request('POST', '/todos', { title: 'b' })).body;
  assert.notEqual(other.id, id);
  assertError(
    await request('DELETE', `/todos/${other.id}/subtasks/${subtasks[0].id}`),
    404,
    'Subtask not found',
  );
});
