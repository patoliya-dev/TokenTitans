import { text } from '../db.js';

const SELECT = `
  SELECT id, CAST(title AS BLOB) AS title, CAST(description AS BLOB) AS description,
    status, priority, due_date, category_id, created_at, updated_at
  FROM todos`;

// Sort columns and directions come only from these allow-lists, never from the request itself.
const DIRECTIONS = { asc: 'ASC', desc: 'DESC' };
const ORDER_BY = {
  // Ids follow creation order and, unlike createdAt, do not depend on the clock.
  createdAt: (direction) => `id ${direction}`,
  dueDate: (direction) => `due_date IS NULL, due_date ${direction}, id`,
  priority: (direction) =>
    `CASE priority WHEN 'LOW' THEN 1 WHEN 'MEDIUM' THEN 2 WHEN 'HIGH' THEN 3 END ${direction}, id`,
};

function whereClause({ status, priority, categoryId, search, overdueBefore }) {
  const conditions = [];
  const values = [];
  const add = (condition, ...bound) => {
    conditions.push(condition);
    values.push(...bound);
  };
  if (status !== undefined) add('status = ?', status);
  if (priority !== undefined) add('priority = ?', priority);
  if (categoryId !== undefined) add('category_id = ?', categoryId);
  if (search !== undefined) {
    const term = Buffer.from(search);
    add(
      '(contains_text(CAST(title AS BLOB), ?) OR contains_text(CAST(description AS BLOB), ?))',
      term,
      term,
    );
  }
  if (overdueBefore !== undefined) add("due_date < ? AND status <> 'DONE'", overdueBefore);
  const sql = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
  return { sql, values };
}

const toTodo = (row) => ({
  id: String(row.id),
  title: text(row.title),
  description: text(row.description),
  status: row.status,
  priority: row.priority,
  dueDate: row.due_date,
  categoryId: row.category_id === null ? null : String(row.category_id),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export function todoRepository(db) {
  return {
    insert(fields, now) {
      const { lastInsertRowid } = db
        .prepare(
          `INSERT INTO todos
            (title, description, status, priority, due_date, category_id, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          fields.title,
          fields.description,
          fields.status,
          fields.priority,
          fields.dueDate,
          fields.categoryId,
          now,
          now,
        );
      return Number(lastInsertRowid);
    },
    list({ sort, order, page, limit, ...filters }) {
      const where = whereClause(filters);
      const { total } = db
        .prepare(`SELECT COUNT(*) AS total FROM todos${where.sql}`)
        .get(...where.values);
      const offset = (page - 1) * limit;
      // A huge page gives an offset SQLite cannot bind exactly, and it has no rows anyway.
      if (offset >= total) return { rows: [], total };
      const orderBy = ORDER_BY[sort](DIRECTIONS[order]);
      const rows = db
        .prepare(`${SELECT}${where.sql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
        .all(...where.values, limit, offset);
      return { rows: rows.map(toTodo), total };
    },
    find(id) {
      const row = db.prepare(`${SELECT} WHERE id = ?`).get(id);
      return row && toTodo(row);
    },
    update(id, fields, now) {
      db.prepare(
        `UPDATE todos SET title = ?, description = ?, status = ?, priority = ?,
          due_date = ?, category_id = ?, updated_at = ?
        WHERE id = ?`,
      ).run(
        fields.title,
        fields.description,
        fields.status,
        fields.priority,
        fields.dueDate,
        fields.categoryId,
        now,
        id,
      );
    },
    touch: (id, now) => db.prepare('UPDATE todos SET updated_at = ? WHERE id = ?').run(now, id),
    remove: (id) => db.prepare('DELETE FROM todos WHERE id = ?').run(id),
    usesCategory: (categoryId) =>
      db.prepare('SELECT 1 FROM todos WHERE category_id = ?').get(categoryId) !== undefined,
  };
}
