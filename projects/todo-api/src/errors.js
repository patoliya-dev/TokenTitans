export const messages = {
  notFound: 'Not found',
  invalidBody: 'Invalid request body',
  bodyTooLarge: 'Request body too large',
  internal: 'Internal server error',
  categoryNameRequired: 'Category name is required',
  categoryExists: 'Category already exists',
  categoryNotFound: 'Category not found',
  categoryInUse: 'Category is in use',
  categoryMissing: 'Category does not exist',
  todoNotFound: 'Todo not found',
  subtaskNotFound: 'Subtask not found',
  titleRequired: 'Title is required',
  titleTooLong: 'Title must be 100 characters or less',
  invalidStatus: 'Invalid status. Allowed values: TODO, IN_PROGRESS, DONE',
  invalidPriority: 'Invalid priority. Allowed values: LOW, MEDIUM, HIGH',
  invalidDueDate: 'Invalid due date. Use YYYY-MM-DD',
  invalidOverdue: 'Invalid overdue. Allowed values: true, false',
  invalidSort: 'Invalid sort. Allowed values: createdAt, dueDate, priority',
  invalidOrder: 'Invalid order. Allowed values: asc, desc',
  invalidPage: 'Invalid page. Use a number from 1',
  invalidLimit: 'Invalid limit. Use a number from 1 to 100',
  subtasksOpen: 'Complete all subtasks first',
  todoDone: 'Todo is already done',
};

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function notFound() {
  throw new AppError(404, messages.notFound);
}

function toAppError(error) {
  if (error instanceof AppError) return error;
  if (error.type === 'entity.too.large') return new AppError(413, messages.bodyTooLarge);
  // body-parser errors carry a type; the router's URIError for a bad path escape does not.
  if (error.type && error.status < 500) return new AppError(400, messages.invalidBody);
  if (error instanceof URIError) return new AppError(404, messages.notFound);
  console.error(error);
  return new AppError(500, messages.internal);
}

// Express recognises an error handler by its four parameters.
export function errorHandler(error, req, res, next) {
  const { status, message } = toAppError(error);
  res.status(status).json({ error: message });
}
