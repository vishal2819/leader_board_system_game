import { Server as SocketIOServer, Socket } from 'socket.io';
import { ScoreService } from '../services/score.service';
import { LeaderboardService } from '../services/leaderboard.service';
import { WebSocketService } from '../services/websocket.service';
import winston from 'winston';
import { activeConnectionsGauge, errorCounter } from '../config/metrics.config';
import {
  ValidationError,
  DuplicateTransactionError,
  AnomalyDetectedError,
} from '../utils/error.util';
import Joi from 'joi';

// Joi schemas for validation
const scoreUpdateSchema = Joi.object({
  playerId: Joi.string().required(),
  playerName: Joi.string().optional(),
  score: Joi.number().integer().min(0).required(),
  region: Joi.string().valid('NA', 'EU', 'ASIA').required(),
  gameMode: Joi.string().valid('competitive', 'casual', 'ranked').required(),
  transactionId: Joi.string().required(),
});

const queryLeaderboardSchema = Joi.object({
  region: Joi.string().valid('NA', 'EU', 'ASIA').required(),
  gameMode: Joi.string().valid('competitive', 'casual', 'ranked').required(),
  topN: Joi.number().integer().min(1).max(1000).default(10),
});

const subscribeLeaderboardSchema = Joi.object({
  region: Joi.string().valid('NA', 'EU', 'ASIA').required(),
  gameMode: Joi.string().valid('competitive', 'casual', 'ranked').required(),
});

/**
 * Setup WebSocket handlers for the Socket.IO server
 */
export function setupWebSocketHandlers(
  io: SocketIOServer,
  scoreService: ScoreService,
  leaderboardService: LeaderboardService,
  websocketService: WebSocketService,
  logger: winston.Logger
): void {
  io.on('connection', (socket: Socket) => {
    activeConnectionsGauge.inc();
    logger.info('Client connected', {
      socketId: socket.id,
      transport: socket.conn.transport.name,
    });

    // Join personal room for rank-update notifications
    // Client should send their playerId when connecting
    socket.on('identify', (data: { playerId: string }) => {
      if (data && data.playerId) {
        socket.join(data.playerId);
        logger.info('Player identified and joined personal room', {
          socketId: socket.id,
          playerId: data.playerId,
        });
      }
    });

    // Handle score updates
    socket.on('score-update', async (data: any, callback: Function) => {
      await handleScoreUpdate(socket, data, callback, scoreService, logger);
    });

    // Handle leaderboard queries
    socket.on('query-leaderboard', async (data: any, callback: Function) => {
      await handleLeaderboardQuery(
        socket,
        data,
        callback,
        leaderboardService,
        logger
      );
    });

    // Handle leaderboard subscriptions
    socket.on('subscribe-leaderboard', async (data: any, callback: Function) => {
      await handleSubscribeLeaderboard(
        socket,
        data,
        callback,
        websocketService,
        logger
      );
    });

    // Handle leaderboard unsubscriptions
    socket.on('unsubscribe-leaderboard', async (data: any, callback: Function) => {
      await handleUnsubscribeLeaderboard(
        socket,
        data,
        callback,
        websocketService,
        logger
      );
    });

    // Handle disconnection
    socket.on('disconnect', async (reason: string) => {
      activeConnectionsGauge.dec();
      logger.info('Client disconnected', {
        socketId: socket.id,
        reason,
      });

      // Clean up all subscriptions for this socket
      await websocketService.unsubscribeAll(socket);
    });

    // Handle errors
    socket.on('error', (error: Error) => {
      errorCounter.inc({ error_type: 'socket_error' });
      logger.error('Socket error', {
        socketId: socket.id,
        error: error.message,
      });
    });
  });

  logger.info('WebSocket handlers registered');
}

/**
 * Handle score update event
 */
async function handleScoreUpdate(
  socket: Socket,
  data: any,
  callback: Function,
  scoreService: ScoreService,
  logger: winston.Logger
): Promise<void> {
  const startTime = Date.now();
  const socketId = socket.id;

  try {
    logger.info('Received score-update event', {
      socketId,
      data,
    });

    // Validate request
    const { error, value } = scoreUpdateSchema.validate(data);
    if (error) {
      const errors: Record<string, string> = {};
      error.details.forEach((detail) => {
        errors[detail.path.join('.')] = detail.message;
      });

      throw new ValidationError('Score update validation failed', errors);
    }

    // Process score update
    const result = await scoreService.updateScore(value);

    // Send success response
    const response = {
      success: true,
      playerId: result.playerId,
      score: result.score,
      rank: result.rank,
      region: result.region,
      gameMode: result.gameMode,
      timestamp: result.timestamp.toISOString(),
    };

    callback?.(response);

    const latency = Date.now() - startTime;
    logger.info('Score update successful', {
      socketId,
      playerId: result.playerId,
      newRank: result.rank,
      latency: `${latency}ms`,
    });
  } catch (error) {
    const latency = Date.now() - startTime;

    // Validation error
    if (error instanceof ValidationError) {
      const errorResponse = {
        success: false,
        error: 'VALIDATION_ERROR',
        message: error.message,
        details: error.errors,
        timestamp: new Date().toISOString(),
      };

      callback?.(errorResponse);

      logger.warn('Score update validation failed', {
        socketId,
        errors: error.errors,
        latency,
      });

      errorCounter.labels({ error_type: 'validation_error' }).inc();
      return;
    }

    // Duplicate transaction error
    if (error instanceof DuplicateTransactionError) {
      const errorResponse = {
        success: false,
        error: 'DUPLICATE_TRANSACTION',
        message: error.message,
        transactionId: error.transactionId,
        timestamp: new Date().toISOString(),
      };

      callback?.(errorResponse);

      logger.warn('Duplicate transaction detected', {
        socketId,
        transactionId: error.transactionId,
        latency,
      });

      errorCounter.labels({ error_type: 'duplicate_transaction' }).inc();
      return;
    }

    // Anomaly detected
    if (error instanceof AnomalyDetectedError) {
      const errorResponse = {
        success: false,
        error: 'ANOMALY_DETECTED',
        message: error.message,
        reason: error.reason,
        timestamp: new Date().toISOString(),
      };

      callback?.(errorResponse);

      logger.warn('Anomalous score detected and blocked', {
        socketId,
        reason: error.reason,
        latency,
      });

      errorCounter.labels({ error_type: 'anomaly_detected' }).inc();
      return;
    }

    // Generic error
    const errorResponse = {
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'Failed to update score',
      timestamp: new Date().toISOString(),
    };

    callback?.(errorResponse);

    logger.error('Unexpected error in score update', {
      socketId,
      error: error instanceof Error ? error.message : String(error),
      latency,
    });

    errorCounter.labels({ error_type: 'score_update_failed' }).inc();
  }
}

/**
 * Handle leaderboard query event
 */
async function handleLeaderboardQuery(
  socket: Socket,
  data: any,
  callback: Function,
  leaderboardService: LeaderboardService,
  logger: winston.Logger
): Promise<void> {
  const startTime = Date.now();
  const socketId = socket.id;

  try {
    logger.info('Received query-leaderboard event', {
      socketId,
      data,
    });

    // Validate request
    const { error, value } = queryLeaderboardSchema.validate(data);
    if (error) {
      const errors: Record<string, string> = {};
      error.details.forEach((detail) => {
        errors[detail.path.join('.')] = detail.message;
      });

      throw new ValidationError('Leaderboard query validation failed', errors);
    }

    // Query leaderboard
    const leaderboard = await leaderboardService.getTopN(
      value.region,
      value.gameMode,
      value.topN,
      'websocket'
    );

    // Send success response
    const response = {
      success: true,
      region: value.region,
      gameMode: value.gameMode,
      topN: value.topN,
      entries: leaderboard.entries,
      totalPlayers: leaderboard.totalPlayers,
      timestamp: leaderboard.timestamp,
    };

    callback?.(response);

    const latency = Date.now() - startTime;
    logger.info('Leaderboard query successful', {
      socketId,
      region: value.region,
      gameMode: value.gameMode,
      entryCount: leaderboard.entries.length,
      latency: `${latency}ms`,
    });
  } catch (error) {
    const latency = Date.now() - startTime;

    // Validation error
    if (error instanceof ValidationError) {
      const errorResponse = {
        success: false,
        error: 'VALIDATION_ERROR',
        message: error.message,
        details: error.errors,
        timestamp: new Date().toISOString(),
      };

      callback?.(errorResponse);

      logger.warn('Leaderboard query validation failed', {
        socketId,
        errors: error.errors,
        latency,
      });

      errorCounter.labels({ error_type: 'validation_error' }).inc();
      return;
    }

    // Generic error
    const errorResponse = {
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'Failed to retrieve leaderboard',
      timestamp: new Date().toISOString(),
    };

    callback?.(errorResponse);

    logger.error('Unexpected error in leaderboard query', {
      socketId,
      error: error instanceof Error ? error.message : String(error),
      latency,
    });

    errorCounter.labels({ error_type: 'leaderboard_query_failed' }).inc();
  }
}

/**
 * Handle subscribe to leaderboard event
 */
async function handleSubscribeLeaderboard(
  socket: Socket,
  data: any,
  callback: Function,
  websocketService: WebSocketService,
  logger: winston.Logger
): Promise<void> {
  const startTime = Date.now();
  const socketId = socket.id;

  try {
    logger.info('Received subscribe-leaderboard event', {
      socketId,
      data,
    });

    // Validate request
    const { error, value } = subscribeLeaderboardSchema.validate(data);
    if (error) {
      const errors: Record<string, string> = {};
      error.details.forEach((detail) => {
        errors[detail.path.join('.')] = detail.message;
      });

      throw new ValidationError('Subscribe leaderboard validation failed', errors);
    }

    // Subscribe to leaderboard updates
    const currentLeaderboard = await websocketService.subscribeToLeaderboard(
      socket,
      value.region,
      value.gameMode
    );

    // Send success response with current leaderboard state
    const response = {
      success: true,
      region: value.region,
      gameMode: value.gameMode,
      currentLeaderboard: {
        entries: currentLeaderboard.entries,
        totalPlayers: currentLeaderboard.totalPlayers,
        timestamp: currentLeaderboard.timestamp,
      },
    };

    callback?.(response);

    const latency = Date.now() - startTime;
    logger.info('Subscription successful', {
      socketId,
      region: value.region,
      gameMode: value.gameMode,
      subscriberCount: websocketService.getActiveSubscriberCount(
        value.region,
        value.gameMode
      ),
      latency: `${latency}ms`,
    });
  } catch (error) {
    const latency = Date.now() - startTime;

    // Validation error
    if (error instanceof ValidationError) {
      const errorResponse = {
        success: false,
        error: 'VALIDATION_ERROR',
        message: error.message,
        details: error.errors,
        timestamp: new Date().toISOString(),
      };

      callback?.(errorResponse);

      logger.warn('Subscribe leaderboard validation failed', {
        socketId,
        errors: error.errors,
        latency,
      });

      errorCounter.labels({ error_type: 'validation_error' }).inc();
      return;
    }

    // Generic error
    const errorResponse = {
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'Failed to subscribe to leaderboard',
      timestamp: new Date().toISOString(),
    };

    callback?.(errorResponse);

    logger.error('Unexpected error in subscribe leaderboard', {
      socketId,
      error: error instanceof Error ? error.message : String(error),
      latency,
    });

    errorCounter.labels({ error_type: 'subscription_failed' }).inc();
  }
}

/**
 * Handle unsubscribe from leaderboard event
 */
async function handleUnsubscribeLeaderboard(
  socket: Socket,
  data: any,
  callback: Function,
  websocketService: WebSocketService,
  logger: winston.Logger
): Promise<void> {
  const startTime = Date.now();
  const socketId = socket.id;

  try {
    logger.info('Received unsubscribe-leaderboard event', {
      socketId,
      data,
    });

    // Validate request
    const { error, value } = subscribeLeaderboardSchema.validate(data);
    if (error) {
      const errors: Record<string, string> = {};
      error.details.forEach((detail) => {
        errors[detail.path.join('.')] = detail.message;
      });

      throw new ValidationError('Unsubscribe leaderboard validation failed', errors);
    }

    // Unsubscribe from leaderboard updates
    await websocketService.unsubscribeFromLeaderboard(
      socket,
      value.region,
      value.gameMode
    );

    // Send success response
    const response = {
      success: true,
      region: value.region,
      gameMode: value.gameMode,
      message: 'Successfully unsubscribed from leaderboard',
    };

    callback?.(response);

    const latency = Date.now() - startTime;
    logger.info('Unsubscription successful', {
      socketId,
      region: value.region,
      gameMode: value.gameMode,
      latency: `${latency}ms`,
    });
  } catch (error) {
    const latency = Date.now() - startTime;

    // Validation error
    if (error instanceof ValidationError) {
      const errorResponse = {
        success: false,
        error: 'VALIDATION_ERROR',
        message: error.message,
        details: error.errors,
        timestamp: new Date().toISOString(),
      };

      callback?.(errorResponse);

      logger.warn('Unsubscribe leaderboard validation failed', {
        socketId,
        errors: error.errors,
        latency,
      });

      errorCounter.labels({ error_type: 'validation_error' }).inc();
      return;
    }

    // Generic error
    const errorResponse = {
      success: false,
      error: 'INTERNAL_ERROR',
      message: 'Failed to unsubscribe from leaderboard',
      timestamp: new Date().toISOString(),
    };

    callback?.(errorResponse);

    logger.error('Unexpected error in unsubscribe leaderboard', {
      socketId,
      error: error instanceof Error ? error.message : String(error),
      latency,
    });

    errorCounter.labels({ error_type: 'unsubscription_failed' }).inc();
  }
}
