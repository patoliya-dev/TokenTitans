import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Append only: an applied migration is never edited.
const migrations = [
  `
  CREATE TABLE categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE
  );
  CREATE TABLE todos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT,
    status TEXT NOT NULL,
    priority TEXT NOT NULL,
    due_date TEXT,
    category_id INTEGER REFERENCES categories (id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE subtasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    todo_id INTEGER NOT NULL REFERENCES todos (id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX subtasks_todo_id ON subtasks (todo_id);
  `,
];

export function openDatabase(path) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { timeout: 5000 });
  db.exec('PRAGMA foreign_keys = ON');
  db.function('contains_text', { deterministic: true }, containsText);
  migrate(db);
  return db;
}

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// node:sqlite cuts TEXT off at a NUL character, so repositories read user text as a blob.
export function text(blob) {
  return blob === null ? null : Buffer.from(blob).toString();
}

// SQLite's LIKE and lower() fold only ASCII letters.
// Final sigma is folded too: lowercasing picks it by position, so a partial word would not match.
const fold = (blob) => text(blob).toLowerCase().replaceAll('ς', 'σ');

function containsText(haystack, needle) {
  return Number(haystack !== null && fold(haystack).includes(fold(needle)));
}

function migrate(db) {
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  migrations.slice(version).forEach((sql, index) => {
    transaction(db, () => {
      db.exec(sql);
      db.exec(`PRAGMA user_version = ${version + index + 1}`);
    });
  });
}
