import { Request, Response, NextFunction } from 'express';
import { MongoLeaderboardRepository } from '../data-access/mongo-leaderboard.repository';
import { RateLimitError } from '../utils/error.util';
import { rateLimitCounter } from '../config/metrics.config';
import { logger } from '../config/logger.config';

const maxRequests = parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100', 10);
const windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000', 10);
const windowSeconds = Math.ceil(windowMs / 1000);

// Create singleton instance of leaderboard repository for rate limiting
const leaderboardRepository = new MongoLeaderboardRepository(logger);

export const rateLimitMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // Extract playerId from request body or query params
    const playerId = req.body?.playerId || req.query?.playerId || req.params?.playerId;

    if (!playerId) {
      // If no playerId, skip rate limiting (will be caught by validation middleware)
      return next();
    }

    // Check rate limit using MongoDB
    const limitExceeded = await leaderboardRepository.checkRateLimit(
      playerId,
      maxRequests,
      windowMs
    );

    // Set rate limit headers
    res.setHeader('X-RateLimit-Limit', maxRequests.toString());
    res.setHeader('X-RateLimit-Reset', new Date(Date.now() + windowMs).toISOString());

    if (limitExceeded) {
      rateLimitCounter.inc({ playerId });
      logger.warn('Rate limit exceeded', {
        playerId,
        maxRequests,
        correlationId: req.correlationId,
      });
      return next(new RateLimitError('Rate limit exceeded', windowSeconds));
    }

    next();
  } catch (error) {
    // If rate limiting fails, log but don't block the request (fail open)
    logger.error('Rate limit middleware error', {
      error,
      correlationId: req.correlationId,
    });
    next();
  }
};
