import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertError, startApp, tick } from './helpers.js';

async function create(request, todo) {
  const { status, body } = await request('POST', '/todos', todo);
  assert.equal(status, 201);
  return body;
}

async function list(request, query = '') {
  const { status, body } = await request('GET', `/todos?${query}`);
  assert.equal(status, 200);
  return body;
}

const titles = (body) => body.data.map((todo) => todo.title);

test('AC1: an updated todo keeps its place and the default page is stated', async (t) => {
  const { request } = await startApp(t);
  const first = await create(request, { title: 'one' });
  const second = await create(request, { title: 'two' });
  const third = await create(request, { title: 'three' });
  await tick();
  const updated = (await request('PATCH', `/todos/${first.id}`, { priority: 'HIGH' })).body;
  assert.deepEqual(await list(request), {
    data: [updated, second, third],
    total: 3,
    page: 1,
    limit: 20,
  });
});

test('AC1: each listed todo carries its own subtasks after filtering, sorting and paging', async (t) => {
  const { request } = await startApp(t);
  const low = await create(request, { title: 'low', priority: 'LOW' });
  const high = await create(request, { title: 'high', priority: 'HIGH' });
  for (const [todo, title] of [[low, 'l1'], [high, 'h1'], [high, 'h2']]) {
    assert.equal((await request('POST', `/todos/${todo.id}/subtasks`, { title })).status, 201);
  }
  for (const [query, id] of [
    ['priority=HIGH', high.id],
    ['sort=priority&order=desc&limit=1', high.id],
    ['sort=priority&order=desc&limit=1&page=2', low.id],
    ['search=low', low.id],
  ]) {
    const full = (await request('GET', `/todos/${id}`)).body;
    assert.deepEqual((await list(request, query)).data, [full], query);
  }
});

test('AC1: overdue uses the current date when no clock is given', async (t) => {
  const { request } = await startApp(t);
  await create(request, { title: 'past', dueDate: '2000-01-01' });
  await create(request, { title: 'future', dueDate: '2999-01-01' });
  assert.deepEqual(titles(await list(request, 'overdue=true')), ['past']);
});

test('AC1: a todo becomes overdue at UTC midnight after its due date', async (t) => {
  let instant = '2030-06-15T23:59:59.999Z';
  const { request } = await startApp(t, { now: () => new Date(instant) });
  await create(request, { title: 'due', dueDate: '2030-06-15' });
  assert.equal((await list(request, 'overdue=true')).total, 0);
  instant = '2030-06-16T00:00:00.000Z';
  assert.deepEqual(titles(await list(request, 'overdue=true')), ['due']);
});

test('AC1, AC5: total counts every match, not only the page', async (t) => {
  const { request } = await startApp(t);
  for (const title of ['demo 1', 'other', 'demo 2', 'demo 3']) await create(request, { title });
  const body = await list(request, 'search=demo&limit=2&page=2');
  assert.deepEqual([titles(body), body.total], [['demo 3'], 3]);
});

test('AC1, AC7: SQL text and backslashes in parameters are only data', async (t) => {
  const { request } = await startApp(t);
  const injection = "x' OR 1=1; DROP TABLE todos;--";
  await create(request, { title: injection });
  await create(request, { title: 'back\\slash' });
  const encoded = encodeURIComponent(injection);
  assert.deepEqual(titles(await list(request, `search=${encoded}`)), [injection]);
  assert.deepEqual(titles(await list(request, `search=${encodeURIComponent('\\')}`)), [
    'back\\slash',
  ]);
  assert.equal((await list(request, `categoryId=${encodeURIComponent('1 OR 1=1')}`)).total, 0);
  assertError(
    await request('GET', `/todos?sort=${encoded}`),
    400,
    'Invalid sort. Allowed values: createdAt, dueDate, priority',
  );
  assert.equal((await list(request)).total, 2);
});

test('AC7: ids that can name no category match nothing', async (t) => {
  const { request } = await startApp(t);
  await create(request, { title: 'uncategorised' });
  for (const id of ['0', '-1', '1.0', 'null', '99999999999999999999']) {
    const body = await list(request, `categoryId=${id}`);
    assert.deepEqual([body.data, body.total], [[], 0], id);
  }
});
