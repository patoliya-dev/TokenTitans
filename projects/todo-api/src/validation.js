import express from 'express';
import { AppError, messages } from './errors.js';

const STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];
const MAX_TITLE_LENGTH = 100;
const OVERDUE_VALUES = ['true', 'false'];
const SORTS = ['createdAt', 'dueDate', 'priority'];
const ORDERS = ['asc', 'desc'];
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function check(valid, message) {
  if (!valid) throw new AppError(400, message);
}

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBlank(value) {
  return typeof value !== 'string' || value.trim() === '';
}

export const jsonBody = [
  express.json({
    type: () => true,
    limit: '100kb',
    // The parser would otherwise turn an empty body into {}.
    verify: (req, res, buffer) => check(buffer.length > 0, messages.invalidBody),
  }),
  (req, res, next) => {
    check(isObject(req.body), messages.invalidBody);
    next();
  },
];

export function parseId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function categoryName(value) {
  check(!isBlank(value), messages.categoryNameRequired);
  return value;
}

export function title(value) {
  check(!isBlank(value), messages.titleRequired);
  check([...value].length <= MAX_TITLE_LENGTH, messages.titleTooLong);
  return value;
}

export function description(value) {
  check(value === null || typeof value === 'string', messages.invalidBody);
  return value;
}

export function status(value) {
  check(STATUSES.includes(value), messages.invalidStatus);
  return value;
}

export function priority(value) {
  check(PRIORITIES.includes(value), messages.invalidPriority);
  return value;
}

export function dueDate(value) {
  if (value === null) return null;
  check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), messages.invalidDueDate);
  // Date rolls 2026-02-30 over into March, so a real date must survive the round trip.
  const date = new Date(`${value}T00:00:00Z`);
  check(!Number.isNaN(date.getTime()) && date.toISOString().startsWith(value), messages.invalidDueDate);
  return value;
}

export function categoryId(value, exists) {
  if (value === null) return null;
  const id = parseId(value);
  check(id !== null && exists(id), messages.categoryMissing);
  return id;
}

export function done(value) {
  check(typeof value === 'boolean', messages.invalidBody);
  return value;
}

const upperCase = (value) => (typeof value === 'string' ? value.toUpperCase() : value);

function oneOf(allowed, message) {
  return (value) => {
    check(allowed.includes(value), message);
    return value;
  };
}

const overdue = oneOf(OVERDUE_VALUES, messages.invalidOverdue);
const sort = oneOf(SORTS, messages.invalidSort);
const order = oneOf(ORDERS, messages.invalidOrder);

function page(value) {
  check(typeof value === 'string' && /^[1-9]\d*$/.test(value), messages.invalidPage);
  // Any page past the end is valid, so one too large to count exactly is capped, not rejected.
  return Math.min(Number(value), Number.MAX_SAFE_INTEGER);
}

function limit(value) {
  const number = parseId(value);
  check(number !== null && number <= MAX_LIMIT, messages.invalidLimit);
  return number;
}

// Returns only the known parameters. Order matters: the first invalid one decides the message.
export function listQuery(query) {
  const read = (name, validator, fallback) =>
    Object.hasOwn(query, name) ? validator(query[name]) : fallback;
  const filters = {
    status: read('status', (value) => status(upperCase(value))),
    priority: read('priority', (value) => priority(upperCase(value))),
    overdue: read('overdue', overdue) === 'true',
    sort: read('sort', sort, 'createdAt'),
    order: read('order', order, 'asc'),
    page: read('page', page, 1),
    limit: read('limit', limit, DEFAULT_LIMIT),
  };
  // A category that cannot exist is null, which matches nothing; only absence removes the filter.
  filters.categoryId = read('categoryId', parseId);
  // A repeated search uses its first value; an empty one is no filter.
  filters.search = [query.search].flat()[0] || undefined;
  return filters;
}
