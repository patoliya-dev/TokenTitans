import { text } from '../db.js';

const SELECT = `
  SELECT id, CAST(title AS BLOB) AS title, CAST(description AS BLOB) AS description,
    status, priority, due_date, category_id, created_at, updated_at
  FROM todos`;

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
    list: () => db.prepare(`${SELECT} ORDER BY id`).all().map(toTodo),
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
