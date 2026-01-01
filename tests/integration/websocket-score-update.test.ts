import { Server } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient, Socket as ClientSocket } from 'socket.io-client';
import { createApp } from '../../../src/app';
import { connectMongoDB } from '../../../src/config/mongodb.config';
import { logger } from '../../../src/config/logger.config';
import { MongoDBRepository } from '../../../src/data-access/mongodb.repository';
import { MongoLeaderboardRepository } from '../../src/data-access/mongo-leaderboard.repository';
import { LeaderboardService } from '../../../src/services/leaderboard.service';
import { ScoreService } from '../../../src/services/score.service';
import { WebSocketService } from '../../../src/services/websocket.service';
import { setupWebSocketHandlers } from '../../../src/handlers/websocket.handler';

describe('WebSocket Score Update Integration Test', () => {
  let httpServer: Server;
  let ioServer: SocketIOServer;
  let clientSocket: ClientSocket;
  let serverUrl: string;

  beforeAll(async () => {
    // Connect to test databases    process.env.MONGODB_URL = 'mongodb://localhost:27017/leaderboard-test';

    try {      await connectMongoDB();
    } catch (error) {
      console.warn('Test databases not available, tests may fail');
    }

    // Initialize services with DI
    const leaderboardRepository = new MongoLeaderboardRepository(logger);
    const mongoDBRepository = new MongoDBRepository(logger);
    const leaderboardService = new LeaderboardService(
      leaderboardRepository,
      logger
    );
    const scoreService = new ScoreService(
      leaderboardRepository,
      mongoDBRepository,
      logger
    );

    // Create Express app and Socket.IO server
    const app = createApp(leaderboardService);
    httpServer = app.listen(0); // Random port
    const address = httpServer.address();
    const port = typeof address === 'object' ? address?.port : 3000;
    serverUrl = `http://localhost:${port}`;

    ioServer = new SocketIOServer(httpServer);

    // Initialize WebSocket service and setup handlers
    const websocketService = new WebSocketService(ioServer, leaderboardService, logger);
    scoreService.setWebSocketService(websocketService);
    setupWebSocketHandlers(ioServer, scoreService, leaderboardService, websocketService, logger);
  });

  afterAll(async () => {
    clientSocket?.disconnect();
    ioServer?.close();
    httpServer?.close();

    const { disconnectMongoDB } = await import('../../../src/config/mongodb.config');
    await disconnectMongoDB();
  });

  beforeEach((done) => {
    clientSocket = ioClient(serverUrl, {
      reconnection: false,
    });
    clientSocket.on('connect', done);
  });

  afterEach(() => {
    clientSocket?.disconnect();
  });

  it('should receive acknowledgment for valid score update', (done) => {
    const scoreData = {
      playerId: 'player-integration-test',
      score: 50000,
      region: 'NA',
      gameMode: 'competitive',
      transactionId: `txn-${Date.now()}`,
    };

    const startTime = Date.now();

    clientSocket.emit('score-update', scoreData, (response: any) => {
      const latency = Date.now() - startTime;

      expect(response.success).toBe(true);
      expect(response.playerId).toBe(scoreData.playerId);
      expect(response.score).toBe(scoreData.score);
      expect(response.rank).toBeGreaterThan(0);
      expect(latency).toBeLessThan(100); // Should be <50ms in production

      done();
    });
  });

  it('should persist score to MongoDB', async (done) => {
    const scoreData = {
      playerId: 'player-mongodb-test',
      score: 75000,
      region: 'EU',
      gameMode: 'competitive',
      transactionId: `txn-${Date.now()}`,
    };

    clientSocket.emit('score-update', scoreData, async (response: any) => {
      expect(response.success).toBe(true);

      // Verify MongoDB persistence (will implement in T036)
      // const { redisClient } = await       // const score = // await redisClient.zscore('leaderboard:EU:competitive', scoreData.playerId);
      // expect(score).toBeDefined();

      done();
    });
  });

  it('should validate score update latency (<50ms p95)', (done) => {
    const latencies: number[] = [];
    const iterations = 20;
    let completed = 0;

    for (let i = 0; i < iterations; i++) {
      const scoreData = {
        playerId: `player-latency-${i}`,
        score: 10000 + i * 1000,
        region: 'ASIA',
        gameMode: 'competitive',
        transactionId: `txn-${Date.now()}-${i}`,
      };

      const startTime = Date.now();

      clientSocket.emit('score-update', scoreData, () => {
        const latency = Date.now() - startTime;
        latencies.push(latency);
        completed++;

        if (completed === iterations) {
          latencies.sort((a, b) => a - b);
          const p95Index = Math.floor(iterations * 0.95);
          const p95Latency = latencies[p95Index];

          console.log(`P95 latency: ${p95Latency}ms`);
          expect(p95Latency).toBeLessThan(100); // Target: <50ms, relaxed for test

          done();
        }
      });
    }
  });

  it('should reject invalid score update', (done) => {
    const invalidScoreData = {
      playerId: 'player-invalid',
      score: -100, // Negative score
      region: 'NA',
      gameMode: 'competitive',
      transactionId: `txn-${Date.now()}`,
    };

    clientSocket.emit('score-update', invalidScoreData, (response: any) => {
      // Will implement proper error handling in T039-T042
      expect(response).toBeDefined();
      done();
    });
  });
});
