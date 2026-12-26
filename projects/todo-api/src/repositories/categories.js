import { text } from '../db.js';

const SELECT = 'SELECT id, CAST(name AS BLOB) AS name FROM categories';

const toCategory = (row) => ({ id: String(row.id), name: text(row.name) });

export function categoryRepository(db) {
  return {
    insert(name, nameKey) {
      const { lastInsertRowid } = db
        .prepare('INSERT INTO categories (name, name_key) VALUES (?, ?)')
        .run(name, nameKey);
      return { id: String(lastInsertRowid), name };
    },
    list: () => db.prepare(`${SELECT} ORDER BY id`).all().map(toCategory),
    exists: (id) => db.prepare('SELECT 1 FROM categories WHERE id = ?').get(id) !== undefined,
    nameTaken: (nameKey) =>
      db.prepare('SELECT 1 FROM categories WHERE name_key = ?').get(nameKey) !== undefined,
    remove: (id) => db.prepare('DELETE FROM categories WHERE id = ?').run(id),
  };
}
