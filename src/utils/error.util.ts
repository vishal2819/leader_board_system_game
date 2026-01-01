export class BaseError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly timestamp: Date;

  constructor(message: string, statusCode: number, isOperational = true) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.timestamp = new Date();
    Error.captureStackTrace(this);
  }

  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
      statusCode: this.statusCode,
      timestamp: this.timestamp.toISOString(),
    };
  }
}

export class ValidationError extends BaseError {
  public readonly errors: Record<string, string> | string;

  constructor(message: string | Record<string, string>, errors: Record<string, string> = {}) {
    // If message is an object, use it as errors and generate message from it
    if (typeof message === 'object') {
      const errorMessages = Object.entries(message).map(([key, val]) => `${key}: ${val}`).join(', ');
      super(errorMessages || 'Validation failed', 400);
      this.errors = message;
    } else {
      super(message, 400);
      this.errors = errors;
    }
  }

  toJSON(): Record<string, unknown> {
    return {
      ...super.toJSON(),
      errors: this.errors,
    };
  }
}

export class RateLimitError extends BaseError {
  public readonly retryAfter: number; // seconds

  constructor(message: string, retryAfter: number) {
    super(message, 429);
    this.retryAfter = retryAfter;
  }

  toJSON(): Record<string, unknown> {
    return {
      ...super.toJSON(),
      retryAfter: this.retryAfter,
    };
  }
}

export class AuthenticationError extends BaseError {
  constructor(message: string = 'Authentication required') {
    super(message, 401);
  }
}

export class NotFoundError extends BaseError {
  constructor(message: string = 'Resource not found') {
    super(message, 404);
  }
}

export class DuplicateTransactionError extends BaseError {
  public readonly transactionId: string;

  constructor(message: string, transactionId: string) {
    super(message, 409);
    this.transactionId = transactionId;
  }

  toJSON(): Record<string, unknown> {
    return {
      ...super.toJSON(),
      transactionId: this.transactionId,
    };
  }
}

export class AnomalyDetectedError extends BaseError {
  public readonly reason: string;

  constructor(message: string, reason: string) {
    super(message, 409);
    this.reason = reason;
  }

  toJSON(): Record<string, unknown> {
    return {
      ...super.toJSON(),
      reason: this.reason,
    };
  }
}

export const isOperationalError = (error: Error): boolean => {
  if (error instanceof BaseError) {
    return error.isOperational;
  }
  return false;
};
