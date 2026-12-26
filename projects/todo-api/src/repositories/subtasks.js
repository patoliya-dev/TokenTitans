import { text } from '../db.js';

const SELECT = 'SELECT id, todo_id, CAST(title AS BLOB) AS title, done FROM subtasks';

const toSubtask = (row) => ({ id: String(row.id), title: text(row.title), done: row.done === 1 });

export function subtaskRepository(db) {
  return {
    insert: (todoId, title) =>
      db.prepare('INSERT INTO subtasks (todo_id, title) VALUES (?, ?)').run(todoId, title),
    listFor: (todoId) =>
      db.prepare(`${SELECT} WHERE todo_id = ? ORDER BY id`).all(todoId).map(toSubtask),
    listByTodo() {
      const rows = db.prepare(`${SELECT} ORDER BY id`).all();
      const byTodo = Map.groupBy(rows, (row) => String(row.todo_id));
      return new Map([...byTodo].map(([todoId, group]) => [todoId, group.map(toSubtask)]));
    },
    find(todoId, id) {
      const row = db.prepare(`${SELECT} WHERE todo_id = ? AND id = ?`).get(todoId, id);
      return row && toSubtask(row);
    },
    update: (id, { title, done }) =>
      db.prepare('UPDATE subtasks SET title = ?, done = ? WHERE id = ?').run(title, Number(done), id),
    remove: (id) => db.prepare('DELETE FROM subtasks WHERE id = ?').run(id),
  };
}
