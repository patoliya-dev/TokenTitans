import { Router } from 'express';
import { jsonBody } from '../validation.js';

export function categoryRoutes(categories) {
  const router = Router();
  router.post('/', jsonBody, (req, res) => {
    res.status(201).json(categories.create(req.body));
  });
  router.get('/', (req, res) => {
    res.json({ data: categories.list() });
  });
  router.delete('/:id', (req, res) => {
    categories.remove(req.params.id);
    res.status(204).end();
  });
  return router;
}
