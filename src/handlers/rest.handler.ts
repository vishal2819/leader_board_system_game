import { Router, Request, Response } from 'express';
import { getMongoDBStatus } from '../config/mongodb.config';
import { getMetrics } from '../config/metrics.config';
import { logger } from '../config/logger.config';
import { LeaderboardService } from '../services/leaderboard.service';
import { MongoDBRepository } from '../data-access/mongodb.repository';
import { Region } from '../models/player.model';
import { GameMode } from '../models/score.model';
import { ValidationError } from '../utils/error.util';
import Joi from 'joi';
import { authMiddleware } from '../middleware/auth.middleware';

export function createRestRouter(
  leaderboardService: LeaderboardService,
  mongoDBRepository?: MongoDBRepository
): Router {
  const router = Router();

  // Protect all API routes with JWT (health/metrics remain public)
  router.use('/api', authMiddleware(true));

  // Health check endpoint
  router.get('/health', async (req: Request, res: Response) => {
    try {
      const mongoStatus = await getMongoDBStatus();

      const health = {
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        mongodb: mongoStatus,
        memory: {
          used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
          total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
        },
        cpu: process.cpuUsage(),
      };

      const statusCode = mongoStatus === 'connected' ? 200 : 503;

      res.status(statusCode).json(health);
    } catch (error) {
      logger.error('Health check failed', { error, correlationId: req.correlationId });
      res.status(503).json({
        status: 'error',
        timestamp: new Date().toISOString(),
        message: 'Health check failed',
      });
    }
  });

// Prometheus metrics endpoint
router.get('/metrics', async (req: Request, res: Response) => {
  try {
    const metrics = await getMetrics();
    res.set('Content-Type', 'text/plain; version=0.0.4');
    res.send(metrics);
  } catch (error) {
    logger.error('Metrics endpoint error', { error, correlationId: req.correlationId });
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to retrieve metrics',
    });
  }
});

// Root endpoint
router.get('/', (_req: Request, res: Response) => {
  res.json({
    service: 'Real-Time Leaderboard System',
    version: '1.0.0',
    status: 'running',
    endpoints: {
      health: '/health',
      metrics: '/metrics',
    },
  });
});

// Leaderboard query endpoint
router.get('/api/leaderboard/:region/:mode', async (req: Request, res: Response) => {
  try {
    const { region, mode } = req.params;
    const topNParam = req.query.topN;

    // Validate query parameters
    const querySchema = Joi.object({
      topN: Joi.number().integer().min(1).max(1000).default(10),
    });

    const { error: queryError, value: queryValue } = querySchema.validate({ topN: topNParam });

    if (queryError) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_QUERY_PARAMS',
          message: queryError.message,
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const topN = queryValue.topN;

    // Validate region and game mode
    const validRegions = ['NA', 'EU', 'ASIA'];
    const validGameModes = ['competitive', 'casual', 'ranked'];

    if (!validRegions.includes(region)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_REGION',
          message: `Region must be one of: ${validRegions.join(', ')}`,
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (!validGameModes.includes(mode)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_GAME_MODE',
          message: `Game mode must be one of: ${validGameModes.join(', ')}`,
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // Fetch leaderboard
    const leaderboard = await leaderboardService.getTopN(
      region as Region,
      mode as GameMode,
      topN,
      'rest'
    );

    res.status(200).json({
      success: true,
      data: leaderboard,
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: error.message,
          details: error.errors,
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    logger.error('Leaderboard query failed', {
      error: error instanceof Error ? error.message : String(error),
      correlationId: req.correlationId,
    });

    res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Failed to retrieve leaderboard',
      },
      timestamp: new Date().toISOString(),
    });
  }
});

// Historical leaderboard endpoint (User Story 5 - T100)
router.get('/api/leaderboard/history/:date/:region/:mode', async (req: Request, res: Response) => {
  try {
    if (!mongoDBRepository) {
      res.status(501).json({
        success: false,
        error: {
          code: 'NOT_IMPLEMENTED',
          message: 'Historical leaderboard feature not available',
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const { date, region, mode } = req.params;

    // Validate date parameter (YYYY-MM-DD format)
    const dateSchema = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required();
    const { error: dateError } = dateSchema.validate(date);

    if (dateError) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_DATE',
          message: 'Date must be in YYYY-MM-DD format',
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // Parse date to midnight UTC
    const queryDate = new Date(date);
    queryDate.setUTCHours(0, 0, 0, 0);

    if (isNaN(queryDate.getTime())) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_DATE',
          message: 'Invalid date value',
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // Validate region and game mode
    const validRegions = ['NA', 'EU', 'ASIA'];
    const validGameModes = ['competitive', 'casual', 'ranked'];

    if (!validRegions.includes(region)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_REGION',
          message: `Region must be one of: ${validRegions.join(', ')}`,
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (!validGameModes.includes(mode)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_GAME_MODE',
          message: `Game mode must be one of: ${validGameModes.join(', ')}`,
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    // Fetch historical leaderboard
    const historical = await mongoDBRepository.getHistoricalLeaderboard(
      queryDate,
      region as Region,
      mode as GameMode
    );

    if (!historical) {
      res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: `No historical data found for ${date}`,
        },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    logger.info('Historical leaderboard retrieved', {
      date,
      region,
      gameMode: mode,
      entriesCount: historical.entries.length,
      correlationId: req.correlationId,
    });

    res.status(200).json({
      success: true,
      data: {
        date: historical.date,
        region: historical.region,
        gameMode: historical.gameMode,
        entries: historical.entries,
        totalEntries: historical.entries.length,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error('Historical leaderboard query failed', {
      error: error instanceof Error ? error.message : String(error),
      correlationId: req.correlationId,
    });

    res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Failed to retrieve historical leaderboard',
      },
      timestamp: new Date().toISOString(),
    });
  }
});

  return router;
}
