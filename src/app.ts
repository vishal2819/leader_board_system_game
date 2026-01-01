import express, { Request, Response, NextFunction, Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { correlationIdMiddleware } from './utils/correlation-id.util';
import { createChildLogger } from './config/logger.config';
import { BaseError, isOperationalError } from './utils/error.util';
import { createRestRouter } from './handlers/rest.handler';
import { LeaderboardService } from './services/leaderboard.service';
import { MongoDBRepository } from './data-access/mongodb.repository';
import { sanitizeMiddleware } from './middleware/sanitize.middleware';
import { buildCorsOptions } from './config/cors.config';

export const createApp = (
  leaderboardService: LeaderboardService,
  mongoDBRepository?: MongoDBRepository
): Express => {
  const app = express();

  // Security middleware
  app.use(helmet());
  app.use(cors(buildCorsOptions()));

  // Body parsing middleware
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Basic sanitization against script injection
  app.use(sanitizeMiddleware);

  // Compression middleware
  app.use(compression());

  // Correlation ID middleware (must be before logging)
  app.use(correlationIdMiddleware);

  // Request logging middleware
  app.use((req: Request, res: Response, next: NextFunction) => {
    const childLogger = createChildLogger(req.correlationId || 'unknown');
    childLogger.info('Incoming request', {
      method: req.method,
      url: req.url,
      ip: req.ip,
    });

    const startTime = Date.now();

    res.on('finish', () => {
      const duration = Date.now() - startTime;
      childLogger.info('Request completed', {
        method: req.method,
        url: req.url,
        statusCode: res.statusCode,
        duration,
      });
    });

    next();
  });

  // Routes
  const restRouter = createRestRouter(leaderboardService, mongoDBRepository);
  app.use('/', restRouter);

  // 404 handler
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      error: 'Not Found',
      message: `Route ${req.method} ${req.url} not found`,
    });
  });

  // Error handling middleware
  app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
    const childLogger = createChildLogger(req.correlationId || 'unknown');

    if (err instanceof BaseError) {
      childLogger.error('Operational error', {
        name: err.name,
        message: err.message,
        statusCode: err.statusCode,
        stack: err.stack,
      });

      return res.status(err.statusCode).json({
        error: err.name,
        message: err.message,
        ...err.toJSON(),
        correlationId: req.correlationId,
      });
    }

    // Unknown/unexpected errors
    childLogger.error('Unexpected error', {
      message: err.message,
      stack: err.stack,
    });

    return res.status(500).json({
      error: 'Internal Server Error',
      message: isOperationalError(err) ? err.message : 'An unexpected error occurred',
      correlationId: req.correlationId,
    });
  });

  return app;
};
