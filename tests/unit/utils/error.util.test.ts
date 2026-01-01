import {
  BaseError,
  ValidationError,
  RateLimitError,
  AuthenticationError,
  NotFoundError,
  DuplicateTransactionError,
  isOperationalError,
} from '../../../src/utils/error.util';

describe('Error Utility', () => {
  describe('BaseError', () => {
    it('should create error with correct properties', () => {
      const error = new BaseError('Test error', 400);

      expect(error.message).toBe('Test error');
      expect(error.statusCode).toBe(400);
      expect(error.isOperational).toBe(true);
      expect(error.timestamp).toBeInstanceOf(Date);
      expect(error.name).toBe('BaseError');
    });

    it('should serialize to JSON correctly', () => {
      const error = new BaseError('Test error', 500, false);
      const json = error.toJSON();

      expect(json).toEqual({
        name: 'BaseError',
        message: 'Test error',
        statusCode: 500,
        timestamp: error.timestamp.toISOString(),
      });
    });
  });

  describe('ValidationError', () => {
    it('should create validation error with errors object', () => {
      const errors = { field1: 'error1', field2: 'error2' };
      const error = new ValidationError('Validation failed', errors);

      expect(error.statusCode).toBe(400);
      expect(error.errors).toEqual(errors);
    });

    it('should serialize with errors', () => {
      const errors = { email: 'Invalid email' };
      const error = new ValidationError('Validation failed', errors);
      const json = error.toJSON();

      expect(json.errors).toEqual(errors);
    });
  });

  describe('RateLimitError', () => {
    it('should create rate limit error with retry-after', () => {
      const error = new RateLimitError('Too many requests', 60);

      expect(error.statusCode).toBe(429);
      expect(error.retryAfter).toBe(60);
    });

    it('should serialize with retryAfter', () => {
      const error = new RateLimitError('Rate limited', 30);
      const json = error.toJSON();

      expect(json.retryAfter).toBe(30);
    });
  });

  describe('AuthenticationError', () => {
    it('should create auth error with default message', () => {
      const error = new AuthenticationError();

      expect(error.statusCode).toBe(401);
      expect(error.message).toBe('Authentication required');
    });
  });

  describe('NotFoundError', () => {
    it('should create 404 error with default message', () => {
      const error = new NotFoundError();

      expect(error.statusCode).toBe(404);
      expect(error.message).toBe('Resource not found');
    });
  });

  describe('DuplicateTransactionError', () => {
    it('should create duplicate transaction error', () => {
      const transactionId = 'txn-123';
      const error = new DuplicateTransactionError(transactionId);

      expect(error.statusCode).toBe(409);
      expect(error.transactionId).toBe(transactionId);
      expect(error.message).toBe('Duplicate transaction detected');
    });

    it('should serialize with transactionId', () => {
      const error = new DuplicateTransactionError('txn-456');
      const json = error.toJSON();

      expect(json.transactionId).toBe('txn-456');
    });
  });

  describe('isOperationalError', () => {
    it('should return true for operational BaseError', () => {
      const error = new BaseError('Test', 400, true);
      expect(isOperationalError(error)).toBe(true);
    });

    it('should return false for non-operational BaseError', () => {
      const error = new BaseError('Test', 500, false);
      expect(isOperationalError(error)).toBe(false);
    });

    it('should return false for generic Error', () => {
      const error = new Error('Generic error');
      expect(isOperationalError(error)).toBe(false);
    });
  });
});
