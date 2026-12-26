import { Router } from 'express';
import { jsonBody } from '../validation.js';

export function todoRoutes(todos, subtasks) {
  const router = Router();
  router.post('/', jsonBody, (req, res) => {
    res.status(201).json(todos.create(req.body));
  });
  router.get('/', (req, res) => {
    res.json(todos.list(req.query));
  });
  router.get('/:id', (req, res) => {
    res.json(todos.findTodo(req.params.id));
  });
  router.patch('/:id', jsonBody, (req, res) => {
    res.json(todos.update(req.params.id, req.body));
  });
  router.delete('/:id', (req, res) => {
    todos.remove(req.params.id);
    res.status(204).end();
  });
  router.post('/:id/subtasks', jsonBody, (req, res) => {
    res.status(201).json(subtasks.add(req.params.id, req.body));
  });
  router.patch('/:id/subtasks/:subtaskId', jsonBody, (req, res) => {
    res.json(subtasks.update(req.params.id, req.params.subtaskId, req.body));
  });
  router.delete('/:id/subtasks/:subtaskId', (req, res) => {
    subtasks.remove(req.params.id, req.params.subtaskId);
    res.status(204).end();
  });
  return router;
}
