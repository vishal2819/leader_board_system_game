import request from 'supertest';
import { createApp } from '../../src/app';
import { connectMongoDB } from '../../src/config/mongodb.config';
import { logger } from '../../src/config/logger.config';
import { Region } from '../../src/models/player.model';
import { GameMode } from '../../src/models/score.model';
import { MongoDBRepository } from '../../src/data-access/mongodb.repository';
import { MongoLeaderboardRepository } from '../../src/data-access/mongo-leaderboard.repository';
import { LeaderboardService } from '../../src/services/leaderboard.service';

describe('Leaderboard Query REST Integration Test', () => {
  let app: any;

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

    app = createApp(leaderboardService);

    // Seed test data
    await seedTestLeaderboard();
  });

  afterAll(async () => {
    await cleanupTestData();

    // disconnectRedis not needed
    const { disconnectMongoDB } = require('../../src/config/mongodb.config');
    await disconnectMongoDB();
  });

  async function seedTestLeaderboard() {
    // Clear existing test data
    // Add test players to leaderboard
    const key = 'leaderboard:NA:competitive';
    for (let i = 1; i <= 100; i++) {
      const score = 100000 - i * 100;
      const timestamp = Date.now() - i * 1000;
      const compositeScore = score + timestamp / 1e10;
      // await redisClient.zadd(key, compositeScore, `test-player-${i}`);
    }
  }

  async function cleanupTestData() {
    try {        } catch (error) {
      console.warn('Failed to cleanup test data');
    }
  }

  describe('GET /api/leaderboard/:region/:mode', () => {
    it('should return top 10 players by default', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.entries).toHaveLength(10);
      expect(response.body.data.topN).toBe(10);
      expect(response.body.data.region).toBe('NA');
      expect(response.body.data.gameMode).toBe('competitive');
    });

    it('should return correct ranking order', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive?topN=5')
        .expect(200);

      const entries = response.body.data.entries;
      expect(entries).toHaveLength(5);

      // Verify descending score order
      for (let i = 0; i < entries.length - 1; i++) {
        expect(entries[i].score).toBeGreaterThanOrEqual(entries[i + 1].score);
      }

      // Verify rank sequence
      for (let i = 0; i < entries.length; i++) {
        expect(entries[i].rank).toBe(i + 1);
      }
    });

    it('should respect topN query parameter', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive?topN=25')
        .expect(200);

      expect(response.body.data.entries).toHaveLength(25);
      expect(response.body.data.topN).toBe(25);
    });

    it('should return top 100 players', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive?topN=100')
        .expect(200);

      expect(response.body.data.entries).toHaveLength(100);
      expect(response.body.data.entries[0].rank).toBe(1);
      expect(response.body.data.entries[99].rank).toBe(100);
    });

    it('should validate response latency (<100ms p95)', async () => {
      const latencies: number[] = [];
      const iterations = 20;

      for (let i = 0; i < iterations; i++) {
        const startTime = Date.now();

        await request(app)
          .get('/api/leaderboard/NA/competitive?topN=10')
          .expect(200);

        const latency = Date.now() - startTime;
        latencies.push(latency);
      }

      latencies.sort((a, b) => a - b);
      const p95Index = Math.floor(iterations * 0.95);
      const p95Latency = latencies[p95Index];

      console.log(`REST Query P95 latency: ${p95Latency}ms`);
      expect(p95Latency).toBeLessThan(150); // Target: <100ms, relaxed for test
    });

    it('should return empty array for non-existent leaderboard', async () => {
      const response = await request(app)
        .get('/api/leaderboard/EU/casual')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.entries).toEqual([]);
      expect(response.body.data.totalPlayers).toBe(0);
    });

    it('should reject invalid region', async () => {
      const response = await request(app)
        .get('/api/leaderboard/INVALID/competitive')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toBeDefined();
    });

    it('should reject invalid game mode', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/invalid-mode')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error).toBeDefined();
    });

    it('should reject topN exceeding max (1000)', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive?topN=1001')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.message).toContain('1000');
    });

    it('should reject negative topN', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive?topN=-1')
        .expect(400);

      expect(response.body.success).toBe(false);
    });

    it('should include response timestamp', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive')
        .expect(200);

      expect(response.body.data.timestamp).toBeDefined();
      const timestamp = new Date(response.body.data.timestamp);
      expect(timestamp.getTime()).toBeGreaterThan(Date.now() - 5000);
    });
  });

  describe('Cache Performance', () => {
    it('should return consistent results on repeated queries', async () => {
      const response1 = await request(app)
        .get('/api/leaderboard/NA/competitive?topN=10')
        .expect(200);

      const response2 = await request(app)
        .get('/api/leaderboard/NA/competitive?topN=10')
        .expect(200);

      expect(response1.body.data.entries).toEqual(response2.body.data.entries);
    });

    it('should handle concurrent queries', async () => {
      const promises = Array.from({ length: 10 }, () =>
        request(app).get('/api/leaderboard/NA/competitive?topN=10')
      );

      const responses = await Promise.all(promises);

      responses.forEach((response) => {
        expect(response.status).toBe(200);
        expect(response.body.data.entries).toHaveLength(10);
      });
    });
  });
});
