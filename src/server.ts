import dotenv from 'dotenv';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app';
import { connectMongoDB } from './config/mongodb.config';
import { logger } from './config/logger.config';
import { setupWebSocketHandlers } from './handlers/websocket.handler';
import { MongoLeaderboardRepository } from './data-access/mongo-leaderboard.repository';
import { MongoDBRepository } from './data-access/mongodb.repository';
import { ScoreService } from './services/score.service';
import { LeaderboardService } from './services/leaderboard.service';
import { WebSocketService } from './services/websocket.service';
import { ResetService } from './services/reset.service';
import { getAllowedOrigins } from './config/cors.config';
import { verifyJwtToken } from './middleware/auth.middleware';

// Load environment variables
dotenv.config();

const PORT = parseInt(process.env.PORT || '3000', 10);
const NODE_ENV = process.env.NODE_ENV || 'development';
const DAILY_RESET_HOUR = parseInt(process.env.DAILY_RESET_HOUR || '0', 10); // Default: midnight UTC

const startServer = async (): Promise<void> => {
  try {
    logger.info('Starting Real-Time Leaderboard System', {
      nodeVersion: process.version,
      environment: NODE_ENV,
      port: PORT,
    });

    // Connect to MongoDB
    logger.info('Connecting to MongoDB...');
    await connectMongoDB();

    // Initialize repositories
    const leaderboardRepository = new MongoLeaderboardRepository(logger);
    const mongoDBRepository = new MongoDBRepository(logger);

    // Initialize services
    const leaderboardService = new LeaderboardService(
      leaderboardRepository,
      logger
    );
    const scoreService = new ScoreService(
      leaderboardRepository,
      mongoDBRepository,
      logger
    );
    const resetService = new ResetService(
      leaderboardRepository,
      mongoDBRepository,
      logger,
      DAILY_RESET_HOUR
    );

    // Schedule daily leaderboard resets (User Story 5 - T094)
    logger.info('Scheduling daily leaderboard reset', {
      resetHour: DAILY_RESET_HOUR,
      nextResetTime: resetService.calculateNextResetTime().toISOString(),
    });
    resetService.scheduleReset();

    logger.info('MongoDB leaderboard repository initialized');

    // Create Express app with leaderboard service and MongoDB repository
    const app = createApp(leaderboardService, mongoDBRepository);

    // Create HTTP server
    const httpServer = createServer(app);

    // Initialize Socket.IO server
    const io = new SocketIOServer(httpServer, {
      cors: {
        origin: getAllowedOrigins(),
        methods: ['GET', 'POST'],
        credentials: true,
      },
      pingTimeout: 60000,
      pingInterval: 25000,
    });

    // Enforce JWT on WebSocket handshake
    io.use((socket, next) => {
      try {
        const secret = process.env.JWT_SECRET;
        const headerToken = (socket.handshake.headers.authorization as string | undefined)?.replace(
          /^Bearer\s+/i,
          ''
        );
        const token = (socket.handshake.auth as any)?.token || headerToken;

        if (!secret) return next(new Error('JWT secret not configured'));
        if (!token) return next(new Error('UNAUTHORIZED'));

        const payload = verifyJwtToken(token, secret);
        if (!payload) return next(new Error('INVALID_TOKEN'));

        socket.data.auth = payload;
        socket.data.playerId = payload.playerId;
        socket.data.correlationId =
          (socket.handshake.auth as any)?.correlationId || payload.jti || payload.sub || socket.id;
        return next();
      } catch (err) {
        return next(new Error('INVALID_TOKEN'));
      }
    });

    // Initialize WebSocket service
    const websocketService = new WebSocketService(
      io,
      leaderboardService,
      logger
    );

    // Set WebSocket service in ScoreService (for broadcasting updates)
    scoreService.setWebSocketService(websocketService);

    // Setup WebSocket handlers
    logger.info('Setting up WebSocket handlers...');
    setupWebSocketHandlers(
      io,
      scoreService,
      leaderboardService,
      websocketService,
      logger
    );
    logger.info('WebSocket handlers registered');

    // Start HTTP server
    httpServer.listen(PORT, () => {
      logger.info(`Server listening on port ${PORT}`, {
        environment: NODE_ENV,
        processId: process.pid,
      });
    });

    // Graceful shutdown
    const gracefulShutdown = async (signal: string): Promise<void> => {
      logger.info(`${signal} received, starting graceful shutdown`);

      // Cancel scheduled reset (User Story 5 - T094)
      resetService.cancelScheduledReset();

      // Close Socket.IO server
      io.close(() => {
        logger.info('Socket.IO server closed');
      });

      httpServer.close(async () => {
        logger.info('HTTP server closed');

        try {
          const { disconnectMongoDB } = require('./config/mongodb.config');

          await disconnectMongoDB();
          logger.info('All connections closed successfully');
          process.exit(0);
        } catch (error) {
          logger.error('Error during graceful shutdown', { error });
          process.exit(1);
        }
      });

      // Force shutdown after 30 seconds
      setTimeout(() => {
        logger.error('Forced shutdown after timeout');
        process.exit(1);
      }, 30000);
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // Handle uncaught exceptions
    process.on('uncaughtException', (error: Error) => {
      logger.error('Uncaught exception', { error: error.message, stack: error.stack });
      process.exit(1);
    });

    process.on('unhandledRejection', (reason: unknown) => {
      logger.error('Unhandled rejection', { reason });
      process.exit(1);
    });
  } catch (error) {
    logger.error('Failed to start server', { error });
    process.exit(1);
  }
};

// Start the server
startServer().catch((error) => {
  logger.error('Fatal error during startup', { error });
  process.exit(1);
});
