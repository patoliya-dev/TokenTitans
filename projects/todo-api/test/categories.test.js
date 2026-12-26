import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertError, startApp } from './helpers.js';

test('AC1: categories are created and listed oldest first', async (t) => {
  const { request } = await startApp(t);
  assert.deepEqual((await request('GET', '/categories')).body, { data: [] });

  const work = await request('POST', '/categories', { name: 'Work' });
  assert.equal(work.status, 201);
  assert.equal(typeof work.body.id, 'string');
  assert.equal(work.body.name, 'Work');
  const home = await request('POST', '/categories', { name: 'Home' });

  const list = await request('GET', '/categories');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body, { data: [work.body, home.body] });
});

test('AC5: a missing, blank or non-string name creates nothing', async (t) => {
  const { request } = await startApp(t);
  for (const body of [{}, { name: null }, { name: '' }, { name: '   ' }, { name: 5 }]) {
    assertError(await request('POST', '/categories', body), 400, 'Category name is required');
  }
  assert.deepEqual((await request('GET', '/categories')).body, { data: [] });
});

test('AC5: a name is unique ignoring case, including non-ASCII letters', async (t) => {
  const { request } = await startApp(t);
  await request('POST', '/categories', { name: 'Work' });
  await request('POST', '/categories', { name: 'Éte' });
  for (const name of ['wORK', 'éTE']) {
    assertError(await request('POST', '/categories', { name }), 409, 'Category already exists');
  }
  assert.equal((await request('GET', '/categories')).body.data.length, 2);
});

test('AC5: letters with several forms of one case are duplicates', async (t) => {
  const { request } = await startApp(t);
  for (const [first, second] of [['ΟΔΟΣ', 'οδοσ'], ['Straße', 'STRAẞE']]) {
    assert.equal((await request('POST', '/categories', { name: first })).status, 201);
    assertError(
      await request('POST', '/categories', { name: second }),
      409,
      'Category already exists',
    );
  }
});

test('AC1: an unused category is deleted', async (t) => {
  const { request } = await startApp(t);
  const { body } = await request('POST', '/categories', { name: 'Work' });
  const response = await request('DELETE', `/categories/${body.id}`);
  assert.equal(response.status, 204);
  assert.equal(response.body, null);
  assert.deepEqual((await request('GET', '/categories')).body, { data: [] });
});

test('AC5: deleting an unknown or malformed category id returns 404', async (t) => {
  const { request } = await startApp(t);
  await request('POST', '/categories', { name: 'Work' });
  for (const id of ['999', 'abc', '01', '1.0', '99999999999999999999']) {
    assertError(await request('DELETE', `/categories/${id}`), 404, 'Category not found');
  }
});

test('AC4: a category in use cannot be deleted until it is freed', async (t) => {
  const { request } = await startApp(t);
  const { id: categoryId } = (await request('POST', '/categories', { name: 'Work' })).body;
  const first = (await request('POST', '/todos', { title: 'a', categoryId, status: 'DONE' })).body;
  const second = (await request('POST', '/todos', { title: 'b', categoryId })).body;

  assertError(await request('DELETE', `/categories/${categoryId}`), 409, 'Category is in use');
  assert.equal((await request('GET', '/categories')).body.data.length, 1);

  await request('DELETE', `/todos/${first.id}`);
  await request('PATCH', `/todos/${second.id}`, { categoryId: null });
  assert.equal((await request('DELETE', `/categories/${categoryId}`)).status, 204);
});
