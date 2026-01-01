import { Request, Response, NextFunction } from 'express';
import { rateLimitMiddleware } from '../../../src/middleware/rate-limit.middleware';
import { RateLimitError } from '../../../src/utils/error.util';

// Mock MongoLeaderboardRepository
jest.mock('../../../src/data-access/mongo-leaderboard.repository');

jest.mock('../../../src/config/metrics.config', () => ({
  rateLimitCounter: {
    inc: jest.fn(),
  },
}));

jest.mock('../../../src/config/logger.config', () => ({
  logger: {
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

describe('Rate Limit Middleware', () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockReq = {
      body: {},
      query: {},
      params: {},
      correlationId: 'test-correlation-id',
    };
    mockRes = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    mockNext = jest.fn();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should skip rate limiting if no playerId provided', async () => {
    await rateLimitMiddleware(mockReq as Request, mockRes as Response, mockNext);
    
    expect(mockNext).toHaveBeenCalled();
    expect(mockRes.status).not.toHaveBeenCalled();
  });

  it('should pass if player is within rate limit', async () => {
    mockReq.body = { playerId: 'player-123' };
    
    const { MongoLeaderboardRepository } = require('../../../src/data-access/mongo-leaderboard.repository');
    MongoLeaderboardRepository.mockImplementation(() => ({
      checkRateLimit: jest.fn().mockResolvedValue(false),
    }));

    await rateLimitMiddleware(mockReq as Request, mockRes as Response, mockNext);
    
    expect(mockNext).toHaveBeenCalled();
    expect(mockRes.status).not.toHaveBeenCalled();
  });

  it('should block if player exceeds rate limit', async () => {
    mockReq.body = { playerId: 'player-123' };
    
    const { MongoLeaderboardRepository } = require('../../../src/data-access/mongo-leaderboard.repository');
    MongoLeaderboardRepository.mockImplementation(() => ({
      checkRateLimit: jest.fn().mockResolvedValue(true),
    }));

    await rateLimitMiddleware(mockReq as Request, mockRes as Response, mockNext);
    
    expect(mockRes.status).toHaveBeenCalledWith(429);
    expect(mockRes.json).toHaveBeenCalled();
    expect(mockNext).not.toHaveBeenCalled();
  });

  it('should fail open on error', async () => {
    mockReq.body = { playerId: 'player-123' };
    
    const { MongoLeaderboardRepository } = require('../../../src/data-access/mongo-leaderboard.repository');
    MongoLeaderboardRepository.mockImplementation(() => ({
      checkRateLimit: jest.fn().mockRejectedValue(new Error('MongoDB unavailable')),
    }));

    await rateLimitMiddleware(mockReq as Request, mockRes as Response, mockNext);
    
    expect(mockNext).toHaveBeenCalled();
    expect(mockRes.status).not.toHaveBeenCalled();
  });
});
    mockReq.body = { playerId: 'player-123' };
    mockMulti.exec.mockResolvedValue([
      [null, 0], // zremrangebyscore
      [null, 'OK'], // zadd
      [null, 50], // zcard - 50 requests
      [null, 1], // expire
    ]);

    await rateLimitMiddleware(mockReq as Request, mockRes as Response, mockNext);

    expect(mockRes.setHeader).toHaveBeenCalledWith('X-RateLimit-Limit', '100');
    expect(mockRes.setHeader).toHaveBeenCalledWith('X-RateLimit-Remaining', '50');
    expect(mockNext).toHaveBeenCalledWith();
  });

  it('should reject if request count exceeds limit', async () => {
    mockReq.body = { playerId: 'player-123' };
    mockMulti.exec.mockResolvedValue([
      [null, 0],
      [null, 'OK'],
      [null, 101], // zcard - 101 requests (exceeds limit of 100)
      [null, 1],
    ]);

    await rateLimitMiddleware(mockReq as Request, mockRes as Response, mockNext);

    expect(mockNext).toHaveBeenCalledWith(expect.any(RateLimitError));
    const error = (mockNext as jest.Mock).mock.calls[0][0] as RateLimitError;
    expect(error.statusCode).toBe(429);
  });

  it('should skip rate limiting if no playerId is provided', async () => {
    mockReq.body = {};

    await rateLimitMiddleware(mockReq as Request, mockRes as Response, mockNext);

    expect(mockNext).toHaveBeenCalledWith();
    expect(mockMulti.exec).not.toHaveBeenCalled();
  });

  it('should extract playerId from query params', async () => {
    mockReq.query = { playerId: 'player-456' };
    mockMulti.exec.mockResolvedValue([
      [null, 0],
      [null, 'OK'],
      [null, 10],
      [null, 1],
    ]);

    await rateLimitMiddleware(mockReq as Request, mockRes as Response, mockNext);

    expect(mockNext).toHaveBeenCalledWith();
  });

  it('should extract playerId from route params', async () => {
    mockReq.params = { playerId: 'player-789' };
    mockMulti.exec.mockResolvedValue([
      [null, 0],
      [null, 'OK'],
      [null, 20],
      [null, 1],
    ]);

    await rateLimitMiddleware(mockReq as Request, mockRes as Response, mockNext);

    expect(mockNext).toHaveBeenCalledWith();
  });

  it('should handle MongoDB errors gracefully', async () => {
    mockReq.body = { playerId: 'player-123' };
    mockMulti.exec.mockRejectedValue(new Error('MongoDB connection error'));

    await rateLimitMiddleware(mockReq as Request, mockRes as Response, mockNext);

    // Should not block the request
    expect(mockNext).toHaveBeenCalledWith();
  });

  it('should handle null result from MongoDB multi', async () => {
    mockReq.body = { playerId: 'player-123' };
    mockMulti.exec.mockResolvedValue(null);

    await rateLimitMiddleware(mockReq as Request, mockRes as Response, mockNext);

    // Should not block the request
    expect(mockNext).toHaveBeenCalledWith();
  });
});
