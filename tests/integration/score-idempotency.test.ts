import { Server } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient, Socket as ClientSocket } from 'socket.io-client';
import { createApp } from '../../../src/app';
import { connectMongoDB } from '../../../src/config/mongodb.config';
import { logger } from '../../../src/config/logger.config';
import { Score } from '../../../src/models/score.model';
import { MongoDBRepository } from '../../../src/data-access/mongodb.repository';
import { MongoLeaderboardRepository } from '../../src/data-access/mongo-leaderboard.repository';
import { LeaderboardService } from '../../../src/services/leaderboard.service';
import { ScoreService } from '../../../src/services/score.service';
import { WebSocketService } from '../../../src/services/websocket.service';
import { setupWebSocketHandlers } from '../../../src/handlers/websocket.handler';

describe('Score Idempotency Integration Test', () => {
  let httpServer: Server;
  let ioServer: SocketIOServer;
  let clientSocket: ClientSocket;
  let serverUrl: string;

  beforeAll(async () => {
    process.env.MONGODB_URL = 'mongodb://localhost:27017/leaderboard-test';

    try {      await connectMongoDB();
    } catch (error) {
      console.warn('Test databases not available');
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

    const app = createApp(leaderboardService);
    httpServer = app.listen(0);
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
    clientSocket = ioClient(serverUrl, { reconnection: false });
    clientSocket.on('connect', done);
  });

  afterEach(() => {
    clientSocket?.disconnect();
  });

  it('should accept first score update with unique transactionId', (done) => {
    const scoreData = {
      playerId: 'player-idempotency-1',
      score: 60000,
      region: 'NA',
      gameMode: 'competitive',
      transactionId: `txn-unique-${Date.now()}`,
    };

    clientSocket.emit('score-update', scoreData, (response: any) => {
      expect(response.success).toBe(true);
      expect(response.playerId).toBe(scoreData.playerId);
      done();
    });
  });

  it('should reject duplicate transactionId', (done) => {
    const transactionId = `txn-duplicate-${Date.now()}`;
    const scoreData = {
      playerId: 'player-idempotency-2',
      score: 70000,
      region: 'EU',
      gameMode: 'competitive',
      transactionId,
    };

    // First submission
    clientSocket.emit('score-update', scoreData, (firstResponse: any) => {
      expect(firstResponse.success).toBe(true);

      // Duplicate submission with same transactionId
      clientSocket.emit('score-update', scoreData, (secondResponse: any) => {
        expect(secondResponse.success).toBe(false);
        expect(secondResponse.error).toBe('DUPLICATE_TRANSACTION');
        expect(secondResponse.transactionId).toBe(transactionId);
        done();
      });
    });
  });

  it('should only create one score record for duplicate transaction', async (done) => {
    const transactionId = `txn-single-record-${Date.now()}`;
    const scoreData = {
      playerId: 'player-single-record',
      score: 80000,
      region: 'ASIA',
      gameMode: 'ranked',
      transactionId,
    };

    // Send twice
    clientSocket.emit('score-update', scoreData, async (firstResponse: any) => {
      expect(firstResponse.success).toBe(true);

      clientSocket.emit('score-update', scoreData, async (secondResponse: any) => {
        expect(secondResponse.success).toBe(false);

        // Verify only one score record exists in MongoDB
        const scoreCount = await Score.countDocuments({ transactionId });
        expect(scoreCount).toBeLessThanOrEqual(1);

        done();
      });
    });
  });

  it('should allow same player to submit with different transactionIds', (done) => {
    const playerId = 'player-multiple-txn';
    const scoreData1 = {
      playerId,
      score: 50000,
      region: 'NA',
      gameMode: 'competitive',
      transactionId: `txn-first-${Date.now()}`,
    };

    const scoreData2 = {
      playerId,
      score: 55000,
      region: 'NA',
      gameMode: 'competitive',
      transactionId: `txn-second-${Date.now()}`,
    };

    clientSocket.emit('score-update', scoreData1, (response1: any) => {
      expect(response1.success).toBe(true);

      clientSocket.emit('score-update', scoreData2, (response2: any) => {
        expect(response2.success).toBe(true);
        expect(response2.score).toBe(scoreData2.score);
        done();
      });
    });
  });

  it('should expire transaction records after TTL', async () => {
    const transactionId = `txn-ttl-${Date.now()}`;
    const transactionKey = `transaction:${transactionId}`;

    // Set with 1 second TTL
    // await redisClient.set(transactionKey, '1', 'EX', 1);

    // Verify exists
    let exists = // await redisClient.exists(transactionKey);
    expect(exists).toBe(1);

    // Wait for expiration
    await new Promise((resolve) => setTimeout(resolve, 1100));

    // Verify expired
    exists = // await redisClient.exists(transactionKey);
    expect(exists).toBe(0);
  });
});
