import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertError, startApp } from './helpers.js';

const TITLE_REQUIRED = 'Title is required';
const STATUS = 'Invalid status. Allowed values: TODO, IN_PROGRESS, DONE';
const PRIORITY = 'Invalid priority. Allowed values: LOW, MEDIUM, HIGH';
const DUE_DATE = 'Invalid due date. Use YYYY-MM-DD';
const CATEGORY = 'Category does not exist';

const INVALID = [
  ['title', [null, '', '   ', 5, ['a']], TITLE_REQUIRED],
  ['title', ['a'.repeat(101)], 'Title must be 100 characters or less'],
  ['description', [5, false, {}, []], 'Invalid request body'],
  ['status', ['DOING', 'done', null, 1], STATUS],
  ['priority', ['URGENT', 'high', null], PRIORITY],
  [
    'dueDate',
    ['31-12-2026', '2026-02-30', '2026-13-01', '2027-02-29', '2026-01-01T00:00:00Z', '', 20261231],
    DUE_DATE,
  ],
  ['categoryId', ['999', 'abc', '', 1, false, ['1']], CATEGORY],
];

for (const [field, values, message] of INVALID) {
  test(`AC5: invalid ${field} gives "${message}" on create and update`, async (t) => {
    const { request } = await startApp(t);
    await request('POST', '/categories', { name: 'Work' });
    const todo = (await request('POST', '/todos', { title: 'a' })).body;
    for (const value of values) {
      const body = { title: 'b', [field]: value };
      assertError(await request('POST', '/todos', body), 400, message);
      assertError(await request('PATCH', `/todos/${todo.id}`, { [field]: value }), 400, message);
    }
    assert.deepEqual((await request('GET', '/todos')).body, { data: [todo], total: 1, page: 1, limit: 20 });
  });
}

test('AC5: a missing title is rejected on create', async (t) => {
  const { request } = await startApp(t);
  assertError(await request('POST', '/todos', {}), 400, TITLE_REQUIRED);
});

test('AC5: a title of 100 characters is accepted, counting code points', async (t) => {
  const { request } = await startApp(t);
  for (const title of ['a'.repeat(100), '\u{1F600}'.repeat(100)]) {
    assert.equal((await request('POST', '/todos', { title })).status, 201);
  }
});

test('AC5: the first invalid field in order decides the message', async (t) => {
  const { request } = await startApp(t);
  const body = { categoryId: '9', priority: 'X', status: 'X', title: 'a' };
  assertError(await request('POST', '/todos', body), 400, STATUS);
});
