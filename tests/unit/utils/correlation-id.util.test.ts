import { Request, Response, NextFunction } from 'express';
import {
  generateCorrelationId,
  correlationIdMiddleware,
  getCorrelationId,
} from '../../../src/utils/correlation-id.util';

describe('Correlation ID Utility', () => {
  describe('generateCorrelationId', () => {
    it('should generate a valid UUID v4', () => {
      const id = generateCorrelationId();
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
    });

    it('should generate unique IDs', () => {
      const id1 = generateCorrelationId();
      const id2 = generateCorrelationId();
      expect(id1).not.toBe(id2);
    });
  });

  describe('correlationIdMiddleware', () => {
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let mockNext: NextFunction;

    beforeEach(() => {
      mockReq = {
        headers: {},
      };
      mockRes = {
        setHeader: jest.fn(),
      };
      mockNext = jest.fn();
    });

    it('should generate new correlation ID if not provided in header', () => {
      correlationIdMiddleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockReq.correlationId).toBeDefined();
      expect(mockReq.correlationId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
      expect(mockRes.setHeader).toHaveBeenCalledWith('X-Correlation-ID', mockReq.correlationId);
      expect(mockNext).toHaveBeenCalled();
    });

    it('should use correlation ID from header if provided', () => {
      const existingId = 'test-correlation-id';
      mockReq.headers = { 'x-correlation-id': existingId };

      correlationIdMiddleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockReq.correlationId).toBe(existingId);
      expect(mockRes.setHeader).toHaveBeenCalledWith('X-Correlation-ID', existingId);
      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe('getCorrelationId', () => {
    it('should return correlation ID from request', () => {
      const mockReq = {
        correlationId: 'test-id',
      } as Request;

      expect(getCorrelationId(mockReq)).toBe('test-id');
    });

    it('should generate new ID if not present in request', () => {
      const mockReq = {} as Request;
      const id = getCorrelationId(mockReq);

      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
    });
  });
});
