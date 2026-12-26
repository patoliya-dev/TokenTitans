import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { listen, tempDir } from './helpers.js';

test('AC6: data is still there after a restart', async (t) => {
  const dbPath = join(tempDir(t), 'nested', 'app.db');
  const first = await listen(dbPath);
  const { id: categoryId } = (await first.request('POST', '/categories', { name: 'Work' })).body;
  const { id } = (await first.request('POST', '/todos', { title: 'a', categoryId })).body;
  await first.request('POST', `/todos/${id}/subtasks`, { title: 's' });
  const categories = (await first.request('GET', '/categories')).body;
  const todos = (await first.request('GET', '/todos')).body;
  await first.close();

  const second = await listen(dbPath);
  t.after(second.close);
  assert.deepEqual((await second.request('GET', '/categories')).body, categories);
  assert.deepEqual((await second.request('GET', '/todos')).body, todos);
  assert.equal(todos.data[0].subtasks.length, 1);
});
