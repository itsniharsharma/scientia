// `code` is a stable, machine-readable reason the client can act on (the
// message is for people and may change); `details` carries data for it.
export interface AppErrorOptions {
  cause?: unknown;
  code?: string;
  details?: Record<string, unknown>;
}

export class AppError extends Error {
  public readonly code?: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    public readonly statusCode: number,
    message: string,
    options?: AppErrorOptions,
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'AppError';
    this.code = options?.code;
    this.details = options?.details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, message);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message: string, options?: AppErrorOptions) {
    super(409, message, options);
    this.name = 'ConflictError';
  }
}

export class UnprocessableError extends AppError {
  constructor(message: string, options?: AppErrorOptions) {
    super(422, message, options);
    this.name = 'UnprocessableError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(401, message);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(403, message);
    this.name = 'ForbiddenError';
  }
}
