import express from 'express';
import { AppError, messages } from './errors.js';

const STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];
const MAX_TITLE_LENGTH = 100;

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
