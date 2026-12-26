import { AppError, messages } from '../errors.js';
import * as validate from '../validation.js';

// Order matters: the first invalid field decides the error message.
const FIELDS = ['title', 'description', 'status', 'priority', 'dueDate', 'categoryId'];

const DEFAULTS = {
  description: null,
  status: 'TODO',
  priority: 'MEDIUM',
  dueDate: null,
  categoryId: null,
};

export function todoService({ todos, subtasks, categories, now }) {
  const readFields = (body, names) =>
    Object.fromEntries(
      names.map((name) => [name, validate[name](body[name], categories.exists)]),
    );

  function findTodo(rawId) {
    const id = validate.parseId(rawId);
    const todo = id === null ? undefined : todos.find(id);
    if (!todo) throw new AppError(404, messages.todoNotFound);
    return { ...todo, subtasks: subtasks.listFor(id) };
  }

  return {
    findTodo,
    create(body) {
      const names = FIELDS.filter((name) => name === 'title' || Object.hasOwn(body, name));
      const fields = { ...DEFAULTS, ...readFields(body, names) };
      return findTodo(String(todos.insert(fields, new Date().toISOString())));
    },
    list(query) {
      const { overdue, ...options } = validate.listQuery(query);
      const overdueBefore = overdue ? now().toISOString().slice(0, 10) : undefined;
      const { rows, total } = todos.list({ ...options, overdueBefore });
      const byTodo = subtasks.listByTodo();
      const data = rows.map((todo) => ({ ...todo, subtasks: byTodo.get(todo.id) ?? [] }));
      return { data, total, page: options.page, limit: options.limit };
    },
    update(rawId, body) {
      const todo = findTodo(rawId);
      const sent = FIELDS.filter((name) => Object.hasOwn(body, name));
      const changes = readFields(body, sent);
      if (changes.status === 'DONE' && todo.subtasks.some((subtask) => !subtask.done)) {
        throw new AppError(409, messages.subtasksOpen);
      }
      todos.update(Number(todo.id), { ...todo, ...changes }, new Date().toISOString());
      return findTodo(todo.id);
    },
    remove(rawId) {
      todos.remove(Number(findTodo(rawId).id));
    },
  };
}
