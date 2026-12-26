import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertError, startApp, tick } from './helpers.js';

async function withSubtask(t) {
  const { request } = await startApp(t);
  const { id } = (await request('POST', '/todos', { title: 'a' })).body;
  const todo = (await request('POST', `/todos/${id}/subtasks`, { title: 'Slides' })).body;
  const path = `/todos/${id}/subtasks/${todo.subtasks[0].id}`;
  return { request, todo, path };
}

test('AC1: adding a subtask returns the todo with done false', async (t) => {
  const { request } = await startApp(t);
  const created = (await request('POST', '/todos', { title: 'a' })).body;
  await tick();
  const response = await request('POST', `/todos/${created.id}/subtasks`, {
    title: 'Slides',
    done: true,
  });
  assert.equal(response.status, 201);
  const [subtask] = response.body.subtasks;
  assert.equal(typeof subtask.id, 'string');
  assert.deepEqual({ ...subtask, id: undefined }, { id: undefined, title: 'Slides', done: false });
  assert.ok(response.body.updatedAt > created.updatedAt);
});

test('AC3: PATCH on a subtask changes only the sent fields', async (t) => {
  const { request, todo, path } = await withSubtask(t);
  await tick();
  const checked = await request('PATCH', path, { done: true });
  assert.equal(checked.status, 200);
  assert.deepEqual(checked.body.subtasks, [{ ...todo.subtasks[0], done: true }]);
  assert.ok(checked.body.updatedAt > todo.updatedAt);

  const renamed = await request('PATCH', path, { title: 'Deck' });
  assert.deepEqual(renamed.body.subtasks, [{ ...todo.subtasks[0], title: 'Deck', done: true }]);
});

test('AC1: deleting a subtask removes it and updates the todo', async (t) => {
  const { request, todo, path } = await withSubtask(t);
  await tick();
  const response = await request('DELETE', path);
  assert.equal(response.status, 204);
  assert.equal(response.body, null);
  const read = (await request('GET', `/todos/${todo.id}`)).body;
  assert.deepEqual(read.subtasks, []);
  assert.ok(read.updatedAt > todo.updatedAt);
});

test('AC5: invalid subtask input changes nothing', async (t) => {
  const { request, todo, path } = await withSubtask(t);
  const add = `/todos/${todo.id}/subtasks`;
  assertError(await request('POST', add, {}), 400, 'Title is required');
  for (const title of ['', '  ', null, 7]) {
    assertError(await request('POST', add, { title }), 400, 'Title is required');
    assertError(await request('PATCH', path, { title }), 400, 'Title is required');
  }
  const long = 'a'.repeat(101);
  const tooLong = 'Title must be 100 characters or less';
  assertError(await request('POST', add, { title: long }), 400, tooLong);
  assertError(await request('PATCH', path, { title: long }), 400, tooLong);
  for (const done of ['true', 1, null]) {
    assertError(await request('PATCH', path, { title: 'x', done }), 400, 'Invalid request body');
  }
  assert.deepEqual((await request('GET', `/todos/${todo.id}`)).body, todo);
});

test('AC5: unknown todos and subtasks are not found', async (t) => {
  const { request, todo, path } = await withSubtask(t);
  const other = (await request('POST', '/todos', { title: 'b' })).body;
  for (const id of ['999', 'abc']) {
    const base = `/todos/${id}/subtasks`;
    assertError(await request('POST', base, { title: 'x' }), 404, 'Todo not found');
    assertError(await request('PATCH', `${base}/1`, { done: true }), 404, 'Todo not found');
    assertError(await request('DELETE', `${base}/1`), 404, 'Todo not found');
  }
  const foreign = `/todos/${other.id}/subtasks/${todo.subtasks[0].id}`;
  for (const wrong of [`/todos/${todo.id}/subtasks/999`, `/todos/${todo.id}/subtasks/abc`, foreign]) {
    assertError(await request('PATCH', wrong, { done: true }), 404, 'Subtask not found');
    assertError(await request('DELETE', wrong), 404, 'Subtask not found');
  }
  assert.equal((await request('PATCH', path, {})).body.subtasks[0].done, false);
});
