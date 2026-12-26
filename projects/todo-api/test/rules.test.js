import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertError, startApp } from './helpers.js';

async function setUp(t, done) {
  const { request } = await startApp(t);
  const { id } = (await request('POST', '/todos', { title: 'a' })).body;
  const added = (await request('POST', `/todos/${id}/subtasks`, { title: 's' })).body;
  const todoPath = `/todos/${id}`;
  const subtaskPath = `${todoPath}/subtasks/${added.subtasks[0].id}`;
  if (done) await request('PATCH', subtaskPath, { done: true });
  return { request, todoPath, subtaskPath };
}

test('AC4: DONE is rejected while a subtask is open and nothing changes', async (t) => {
  const { request, todoPath } = await setUp(t, false);
  const before = (await request('GET', todoPath)).body;
  const response = await request('PATCH', todoPath, { title: 'b', status: 'DONE' });
  assertError(response, 409, 'Complete all subtasks first');
  assert.deepEqual((await request('GET', todoPath)).body, before);
});

test('AC4: DONE is allowed when every subtask is done or there are none', async (t) => {
  const { request, todoPath } = await setUp(t, true);
  const finished = await request('PATCH', todoPath, { status: 'DONE' });
  assert.equal(finished.status, 200);
  assert.equal(finished.body.status, 'DONE');

  const { id } = (await request('POST', '/todos', { title: 'empty' })).body;
  assert.equal((await request('PATCH', `/todos/${id}`, { status: 'DONE' })).status, 200);
});

for (const status of ['TODO', 'IN_PROGRESS']) {
  test(`AC4: a DONE todo stays complete until moved to ${status}`, async (t) => {
    const { request, todoPath, subtaskPath } = await setUp(t, true);
    const before = (await request('PATCH', todoPath, { status: 'DONE' })).body;

    const add = () => request('POST', `${todoPath}/subtasks`, { title: 'new' });
    const reopen = () => request('PATCH', subtaskPath, { title: 'x', done: false });
    assertError(await add(), 409, 'Todo is already done');
    assertError(await reopen(), 409, 'Todo is already done');
    assert.deepEqual((await request('GET', todoPath)).body, before);

    assert.equal((await request('PATCH', subtaskPath, { title: 'renamed' })).status, 200);

    await request('PATCH', todoPath, { status });
    assert.equal((await reopen()).status, 200);
    assert.equal((await add()).status, 201);
  });
}

test('AC4: a subtask of a DONE todo can be deleted', async (t) => {
  const { request, todoPath, subtaskPath } = await setUp(t, true);
  await request('PATCH', todoPath, { status: 'DONE' });
  assert.equal((await request('DELETE', subtaskPath)).status, 204);
});
