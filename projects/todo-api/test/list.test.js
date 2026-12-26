import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertError, startApp } from './helpers.js';

const NOW = () => new Date('2030-06-15T23:59:59.999Z');

async function seed(request, todos) {
  for (const todo of todos) {
    assert.equal((await request('POST', '/todos', todo)).status, 201);
  }
}

async function list(request, query = '') {
  const { status, body } = await request('GET', `/todos?${query}`);
  assert.equal(status, 200);
  return body;
}

const titles = (body) => body.data.map((todo) => todo.title);

test('AC6: every invalid value returns its parameter message', async (t) => {
  const { request } = await startApp(t);
  const cases = {
    'Invalid status. Allowed values: TODO, IN_PROGRESS, DONE': [
      'status=DOING',
      'status=',
      'status=TODO&status=DONE',
    ],
    'Invalid priority. Allowed values: LOW, MEDIUM, HIGH': [
      'priority=URGENT',
      'priority=',
      'priority=LOW&priority=LOW',
    ],
    'Invalid overdue. Allowed values: true, false': [
      'overdue=yes',
      'overdue=TRUE',
      'overdue=',
      'overdue=true&overdue=true',
    ],
    'Invalid sort. Allowed values: createdAt, dueDate, priority': [
      'sort=title',
      'sort=duedate',
      'sort=',
      'sort=toString',
      'sort=priority&sort=priority',
    ],
    'Invalid order. Allowed values: asc, desc': [
      'order=up',
      'order=ASC',
      'order=',
      'order=asc&order=desc',
    ],
    'Invalid page. Use a number from 1': [
      'page=0',
      'page=-1',
      'page=1.5',
      'page=abc',
      'page=',
      'page=1e3',
      'page=1&page=2',
    ],
    'Invalid limit. Use a number from 1 to 100': [
      'limit=0',
      'limit=101',
      'limit=1.5',
      'limit=abc',
      'limit=',
      'limit=99999999999999999999',
      'limit=1&limit=1',
    ],
  };
  for (const [message, queries] of Object.entries(cases)) {
    for (const query of queries) {
      assertError(await request('GET', `/todos?${query}`), 400, message);
    }
  }
});

test('AC6: the first invalid parameter in the fixed order decides the message', async (t) => {
  const { request } = await startApp(t);
  const invalid = [
    ['status', 'Invalid status. Allowed values: TODO, IN_PROGRESS, DONE'],
    ['priority', 'Invalid priority. Allowed values: LOW, MEDIUM, HIGH'],
    ['overdue', 'Invalid overdue. Allowed values: true, false'],
    ['sort', 'Invalid sort. Allowed values: createdAt, dueDate, priority'],
    ['order', 'Invalid order. Allowed values: asc, desc'],
    ['page', 'Invalid page. Use a number from 1'],
    ['limit', 'Invalid limit. Use a number from 1 to 100'],
  ];
  for (const [index, [, message]] of invalid.entries()) {
    const query = invalid.slice(index).map(([name]) => `${name}=x`).reverse().join('&');
    assertError(await request('GET', `/todos?${query}`), 400, message);
  }
});

test('AC1: each filter works alone and unknown parameters are ignored', async (t) => {
  const { request } = await startApp(t);
  const { id } = (await request('POST', '/categories', { name: 'Work' })).body;
  await seed(request, [
    { title: 'done', status: 'DONE' },
    { title: 'high', priority: 'HIGH' },
    { title: 'work', categoryId: id },
  ]);
  for (const [query, title] of [
    ['status=DONE', 'done'],
    ['priority=HIGH', 'high'],
    [`categoryId=${id}`, 'work'],
  ]) {
    const body = await list(request, query);
    assert.deepEqual([titles(body), body.total], [[title], 1]);
  }
  assert.equal((await list(request, 'color=red&status[]=x')).total, 3);
});

test('AC2: status and priority ignore case', async (t) => {
  const { request } = await startApp(t);
  await seed(request, [
    { title: 'match', status: 'IN_PROGRESS', priority: 'HIGH' },
    { title: 'other' },
  ]);
  const expected = await list(request, 'status=IN_PROGRESS&priority=HIGH');
  assert.deepEqual(titles(expected), ['match']);
  assert.deepEqual(await list(request, 'status=in_progress&priority=High'), expected);
});

test('AC7: a category that does not exist matches nothing', async (t) => {
  const { request } = await startApp(t);
  const { id } = (await request('POST', '/categories', { name: 'Work' })).body;
  await seed(request, [{ title: 'a', categoryId: id }, { title: 'b' }]);
  for (const query of [
    'categoryId=999999',
    'categoryId=abc',
    'categoryId=',
    `categoryId=${id}&categoryId=${id}`,
  ]) {
    assert.deepEqual(await list(request, query), { data: [], total: 0, page: 1, limit: 20 });
  }
});

test('AC1: search matches title or description without regard to case', async (t) => {
  const { request } = await startApp(t);
  await seed(request, [
    { title: 'Prepare DEMO' },
    { title: 'other', description: 'the demo script' },
    { title: 'unrelated', description: null },
  ]);
  assert.deepEqual(titles(await list(request, 'search=DeMo')), ['Prepare DEMO', 'other']);
  assert.deepEqual(titles(await list(request, 'search=demo&search=unrelated')), [
    'Prepare DEMO',
    'other',
  ]);
  assert.equal((await list(request, 'search=')).total, 3);
  assert.equal((await list(request, 'search=null')).total, 0);
});

test('AC2: search ignores the case of non-English letters', async (t) => {
  const { request } = await startApp(t);
  await seed(request, [{ title: 'Écrire' }, { title: 'ΟΔΟΣΑ' }, { title: 'x' }]);
  const search = async (term) => titles(await list(request, `search=${encodeURIComponent(term)}`));
  assert.deepEqual(await search('écrire'), ['Écrire']);
  assert.deepEqual(await search('É'), ['Écrire']);
  assert.deepEqual(await search('ΟΔΟΣ'), ['ΟΔΟΣΑ']);
});

test('AC1: search takes every character literally', async (t) => {
  const { request } = await startApp(t);
  await seed(request, [
    { title: '100%' },
    { title: 'a_b' },
    { title: "it's" },
    { title: 'nul\u0000tail' },
    { title: 'plain', description: 'x\u0000hidden' },
    { title: ' lead' },
  ]);
  for (const [term, expected] of [
    ['%', ['100%']],
    ['_', ['a_b']],
    ["'", ["it's"]],
    ['\u0000tail', ['nul\u0000tail']],
    ['hidden', ['plain']],
    [' ', [' lead']],
  ]) {
    assert.deepEqual(titles(await list(request, `search=${encodeURIComponent(term)}`)), expected);
  }
});

test('AC1: overdue keeps unfinished todos due before the current UTC date', async (t) => {
  const { request } = await startApp(t, { now: NOW });
  await seed(request, [
    { title: 'yesterday', dueDate: '2030-06-14' },
    { title: 'today', dueDate: '2030-06-15' },
    { title: 'finished', dueDate: '2030-06-14', status: 'DONE' },
    { title: 'started', dueDate: '2000-01-01', status: 'IN_PROGRESS' },
    { title: 'undated' },
  ]);
  assert.deepEqual(titles(await list(request, 'overdue=true')), ['yesterday', 'started']);
  assert.deepEqual(await list(request, 'overdue=false'), await list(request));
});

test('AC1: a todo must match all filters combined', async (t) => {
  const { request } = await startApp(t, { now: NOW });
  const { id } = (await request('POST', '/categories', { name: 'Work' })).body;
  const match = {
    title: 'demo match',
    status: 'TODO',
    priority: 'HIGH',
    categoryId: id,
    dueDate: '2000-01-01',
  };
  await seed(request, [
    match,
    { ...match, title: 'demo status', status: 'IN_PROGRESS' },
    { ...match, title: 'demo priority', priority: 'LOW' },
    { ...match, title: 'demo category', categoryId: null },
    { ...match, title: 'search' },
    { ...match, title: 'demo later', dueDate: '2999-01-01' },
  ]);
  const body = await list(
    request,
    `status=TODO&priority=HIGH&categoryId=${id}&search=demo&overdue=true`,
  );
  assert.deepEqual([titles(body), body.total], [['demo match'], 1]);
});

const SORTABLE = [
  { title: 'a', priority: 'MEDIUM', dueDate: '2999-01-01' },
  { title: 'b', priority: 'HIGH' },
  { title: 'c', priority: 'LOW', dueDate: '2000-01-01' },
  { title: 'd', priority: 'HIGH', dueDate: '2999-01-01' },
  { title: 'e', priority: 'LOW' },
  { title: 'f', priority: 'MEDIUM', dueDate: '2000-01-01' },
];

async function assertOrders(t, expected) {
  const { request } = await startApp(t);
  await seed(request, SORTABLE);
  for (const [query, order] of Object.entries(expected)) {
    assert.equal(titles(await list(request, query)).join(''), order, query);
  }
}

test('AC3: priority sorts by rank with ties in creation order', (t) =>
  assertOrders(t, { 'sort=priority': 'ceafbd', 'sort=priority&order=desc': 'bdafce' }));

test('AC4: due date sorts both ways with undated todos last', (t) =>
  assertOrders(t, { 'sort=dueDate': 'cfadbe', 'sort=dueDate&order=desc': 'adcfbe' }));

test('AC5: creation order can be reversed', (t) =>
  assertOrders(t, {
    'sort=createdAt': 'abcdef',
    'sort=createdAt&order=desc': 'fedcba',
    'order=desc': 'fedcba',
  }));

test('AC5: pages are cut after filtering and sorting', async (t) => {
  const { request } = await startApp(t);
  await seed(request, SORTABLE);
  const body = await list(request, 'priority=high&sort=dueDate&order=desc&page=2&limit=1');
  assert.deepEqual([titles(body), body.total, body.page, body.limit], [['b'], 2, 2, 1]);
  assert.deepEqual(titles(await list(request, 'sort=priority&page=2&limit=4')), ['b', 'd']);
});

test('AC5: pages, past the end and limit bounds', async (t) => {
  const { request } = await startApp(t);
  await seed(request, Array.from({ length: 5 }, (_, index) => ({ title: `${index + 1}` })));
  const third = await list(request, 'limit=2&page=3');
  assert.deepEqual([titles(third), third.total, third.page, third.limit], [['5'], 5, 3, 2]);
  for (const page of ['4', '9007199254740991', '99999999999999999999', '9'.repeat(400)]) {
    const body = await list(request, `limit=100&page=${page}`);
    assert.deepEqual([body.data, body.total], [[], 5]);
    assert.equal(body.page, Math.min(Number(page), Number.MAX_SAFE_INTEGER));
  }

  await seed(request, Array.from({ length: 96 }, (_, index) => ({ title: `more ${index}` })));
  for (const [query, size] of [['', 20], ['limit=1', 1], ['limit=100', 100]]) {
    const body = await list(request, query);
    assert.deepEqual([body.data.length, body.total], [size, 101]);
  }
});
