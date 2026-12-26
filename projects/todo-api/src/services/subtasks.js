import { transaction } from '../db.js';
import { AppError, messages } from '../errors.js';
import * as validate from '../validation.js';

export function subtaskService({ db, todos, subtasks, todoActions }) {
  function requireSubtask(todo, rawId) {
    const id = validate.parseId(rawId);
    const subtask = id === null ? undefined : subtasks.find(Number(todo.id), id);
    if (!subtask) throw new AppError(404, messages.subtaskNotFound);
    return subtask;
  }

  function rejectIfDone(todo) {
    if (todo.status === 'DONE') throw new AppError(409, messages.todoDone);
  }

  function writeAndTouch(todo, write) {
    transaction(db, () => {
      write();
      todos.touch(Number(todo.id), new Date().toISOString());
    });
  }

  return {
    add(todoId, body) {
      const todo = todoActions.findTodo(todoId);
      const title = validate.title(body.title);
      rejectIfDone(todo);
      writeAndTouch(todo, () => subtasks.insert(Number(todo.id), title));
      return todoActions.findTodo(todo.id);
    },
    update(todoId, subtaskId, body) {
      const todo = todoActions.findTodo(todoId);
      const subtask = requireSubtask(todo, subtaskId);
      const changes = {};
      if (Object.hasOwn(body, 'title')) changes.title = validate.title(body.title);
      if (Object.hasOwn(body, 'done')) changes.done = validate.done(body.done);
      if (changes.done === false) rejectIfDone(todo);
      writeAndTouch(todo, () => subtasks.update(Number(subtask.id), { ...subtask, ...changes }));
      return todoActions.findTodo(todo.id);
    },
    remove(todoId, subtaskId) {
      const todo = todoActions.findTodo(todoId);
      const subtask = requireSubtask(todo, subtaskId);
      writeAndTouch(todo, () => subtasks.remove(Number(subtask.id)));
    },
  };
}
