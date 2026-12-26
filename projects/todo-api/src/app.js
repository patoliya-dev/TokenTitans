import express from 'express';
import { errorHandler, notFound } from './errors.js';
import { categoryRepository } from './repositories/categories.js';
import { subtaskRepository } from './repositories/subtasks.js';
import { todoRepository } from './repositories/todos.js';
import { categoryRoutes } from './routes/categories.js';
import { todoRoutes } from './routes/todos.js';
import { categoryService } from './services/categories.js';
import { subtaskService } from './services/subtasks.js';
import { todoService } from './services/todos.js';

export function createApp(db, { now = () => new Date() } = {}) {
  const categories = categoryRepository(db);
  const todos = todoRepository(db);
  const subtasks = subtaskRepository(db);
  const todoActions = todoService({ todos, subtasks, categories, now });

  const app = express();
  app.disable('x-powered-by');
  app.use('/categories', categoryRoutes(categoryService({ categories, todos })));
  app.use('/todos', todoRoutes(todoActions, subtaskService({ db, todos, subtasks, todoActions })));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
