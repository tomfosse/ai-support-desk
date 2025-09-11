export class NotFoundError extends Error {
  constructor(readonly resource: string) {
    super(`${resource} not found`);
  }
}

export class ConflictError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}
