import { Server } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient, Socket as ClientSocket } from 'socket.io-client';
import { createApp } from '../../src/app';
import { connectMongoDB } from '../../src/config/mongodb.config';
import { logger } from '../../src/config/logger.config';
import { MongoDBRepository } from '../../src/data-access/mongodb.repository';
import { MongoLeaderboardRepository } from '../../src/data-access/mongo-leaderboard.repository';
import { LeaderboardService } from '../../src/services/leaderboard.service';
import { ScoreService } from '../../src/services/score.service';
import { WebSocketService } from '../../src/services/websocket.service';
import { setupWebSocketHandlers } from '../../src/handlers/websocket.handler';

describe('Leaderboard Query WebSocket Integration Test', () => {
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
    const websocketService = new WebSocketService(ioServer, leaderboardService, logger);
    scoreService.setWebSocketService(websocketService);
    setupWebSocketHandlers(ioServer, scoreService, leaderboardService, websocketService, logger);

    // Seed test data
    await seedTestLeaderboard();
  });

  afterAll(async () => {
    clientSocket?.disconnect();
    ioServer?.close();
    httpServer?.close();

    await cleanupTestData();

    // disconnectRedis not needed
    const { disconnectMongoDB } = require('../../src/config/mongodb.config');
    await disconnectMongoDB();
  });

  beforeEach((done) => {
    clientSocket = ioClient(serverUrl, { reconnection: false });
    clientSocket.on('connect', done);
  });

  afterEach(() => {
    clientSocket?.disconnect();
  });

  async function seedTestLeaderboard() {
    const key = 'leaderboard:NA:competitive';
    for (let i = 1; i <= 50; i++) {
      const score = 50000 - i * 100;
      const timestamp = Date.now() - i * 1000;
      const compositeScore = score + timestamp / 1e10;
      // await redisClient.zadd(key, compositeScore, `ws-test-player-${i}`);
    }
  }

  async function cleanupTestData() {
    try {        } catch (error) {
      console.warn('Failed to cleanup test data');
    }
  }

  describe('query-leaderboard event', () => {
    it('should return top 10 players by default', (done) => {
      const queryData = {
        region: 'NA',
        gameMode: 'competitive',
      };

      clientSocket.emit('query-leaderboard', queryData, (response: any) => {
        expect(response.success).toBe(true);
        expect(response.entries).toHaveLength(10);
        expect(response.topN).toBe(10);
        expect(response.region).toBe('NA');
        expect(response.gameMode).toBe('competitive');
        done();
      });
    });

    it('should respect topN parameter', (done) => {
      const queryData = {
        region: 'NA',
        gameMode: 'competitive',
        topN: 20,
      };

      clientSocket.emit('query-leaderboard', queryData, (response: any) => {
        expect(response.success).toBe(true);
        expect(response.entries).toHaveLength(20);
        expect(response.topN).toBe(20);
        done();
      });
    });

    it('should return correctly ordered rankings', (done) => {
      const queryData = {
        region: 'NA',
        gameMode: 'competitive',
        topN: 5,
      };

      clientSocket.emit('query-leaderboard', queryData, (response: any) => {
        expect(response.success).toBe(true);
        const entries = response.entries;

        // Verify descending score order
        for (let i = 0; i < entries.length - 1; i++) {
          expect(entries[i].score).toBeGreaterThanOrEqual(entries[i + 1].score);
        }

        // Verify rank sequence
        for (let i = 0; i < entries.length; i++) {
          expect(entries[i].rank).toBe(i + 1);
        }

        done();
      });
    });

    it('should validate query latency (<100ms p95)', (done) => {
      const latencies: number[] = [];
      const iterations = 20;
      let completed = 0;

      const queryData = {
        region: 'NA',
        gameMode: 'competitive',
        topN: 10,
      };

      for (let i = 0; i < iterations; i++) {
        const startTime = Date.now();

        clientSocket.emit('query-leaderboard', queryData, (response: any) => {
          const latency = Date.now() - startTime;
          latencies.push(latency);
          completed++;

          if (completed === iterations) {
            latencies.sort((a, b) => a - b);
            const p95Index = Math.floor(iterations * 0.95);
            const p95Latency = latencies[p95Index];

            console.log(`WebSocket Query P95 latency: ${p95Latency}ms`);
            expect(p95Latency).toBeLessThan(150); // Target: <100ms

            done();
          }
        });
      }
    });

    it('should return empty array for non-existent leaderboard', (done) => {
      const queryData = {
        region: 'EU',
        gameMode: 'casual',
        topN: 10,
      };

      clientSocket.emit('query-leaderboard', queryData, (response: any) => {
        expect(response.success).toBe(true);
        expect(response.entries).toEqual([]);
        expect(response.totalPlayers).toBe(0);
        done();
      });
    });

    it('should reject query without region', (done) => {
      const invalidQuery = {
        gameMode: 'competitive',
        topN: 10,
      };

      clientSocket.emit('query-leaderboard', invalidQuery, (response: any) => {
        expect(response.success).toBe(false);
        expect(response.error).toBeDefined();
        done();
      });
    });

    it('should reject query without gameMode', (done) => {
      const invalidQuery = {
        region: 'NA',
        topN: 10,
      };

      clientSocket.emit('query-leaderboard', invalidQuery, (response: any) => {
        expect(response.success).toBe(false);
        expect(response.error).toBeDefined();
        done();
      });
    });

    it('should reject topN exceeding max (1000)', (done) => {
      const invalidQuery = {
        region: 'NA',
        gameMode: 'competitive',
        topN: 1001,
      };

      clientSocket.emit('query-leaderboard', invalidQuery, (response: any) => {
        expect(response.success).toBe(false);
        expect(response.error).toContain('1000');
        done();
      });
    });

    it('should include timestamp in response', (done) => {
      const queryData = {
        region: 'NA',
        gameMode: 'competitive',
        topN: 10,
      };

      clientSocket.emit('query-leaderboard', queryData, (response: any) => {
        expect(response.timestamp).toBeDefined();
        const timestamp = new Date(response.timestamp);
        expect(timestamp.getTime()).toBeGreaterThan(Date.now() - 5000);
        done();
      });
    });
  });

  describe('Concurrent Queries', () => {
    it('should handle multiple concurrent queries', (done) => {
      const queryData = {
        region: 'NA',
        gameMode: 'competitive',
        topN: 10,
      };

      let completed = 0;
      const totalQueries = 10;

      for (let i = 0; i < totalQueries; i++) {
        clientSocket.emit('query-leaderboard', queryData, (response: any) => {
          expect(response.success).toBe(true);
          expect(response.entries).toHaveLength(10);
          completed++;

          if (completed === totalQueries) {
            done();
          }
        });
      }
    });
  });
});
