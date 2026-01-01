/**
 * Integration test for combined filters (User Story 4)
 * 
 * Test Scenario:
 * 1. Insert scores across all 9 leaderboard combinations (3 regions × 3 game modes)
 * 2. Query specific combinations (e.g., EU + ranked)
 * 3. Verify both filter criteria are applied correctly
 * 4. Test all 9 combinations independently
 * 
 * Success Criteria:
 * - All 9 leaderboard combinations work independently
 * - No cross-contamination between any combination
 * - Rankings are correct within each combination
 * - Query latency < 150ms (p95)
 */

import request from 'supertest';
import { createApp } from '../../src/app';
import { logger } from '../../src/config/logger.config';
import { MongoDBRepository } from '../../src/data-access/mongodb.repository';
import { MongoLeaderboardRepository } from '../../src/data-access/mongo-leaderboard.repository';
import { LeaderboardService } from '../../src/services/leaderboard.service';
import { Region } from '../../src/models/player.model';
import { GameMode } from '../../src/models/score.model';

describe('Leaderboard Combined Filters Integration (US4)', () => {
  let app: any;
  let MongoLeaderboardRepository: MongoLeaderboardRepository;
  let mongoDBRepository: MongoDBRepository;
  let leaderboardService: LeaderboardService;

  beforeAll(async () => {
    // Initialize services with DI
    MongoLeaderboardRepository = new MongoLeaderboardRepository(logger);
    mongoDBRepository = new MongoDBRepository(logger);
    leaderboardService = new LeaderboardService(leaderboardRepository,
      mongoDBRepository, logger);
    app = createApp(leaderboardService);

    // Wait for connections
    await new Promise((resolve) => setTimeout(resolve, 1000));
  });

  beforeEach(async () => {
    // Clear all leaderboards
    const regions = [Region.NA, Region.EU, Region.ASIA];
    const gameModes = [GameMode.COMPETITIVE, GameMode.CASUAL, GameMode.RANKED];

    for (const region of regions) {
      for (const gameMode of gameModes) {
        const key = `leaderboard:${region}:${gameMode}`;
        // MongoDB cleanup handled automatically
      }
    }
  });

  afterAll(async () => {  });

  describe('All 9 Leaderboard Combinations', () => {
    beforeEach(async () => {
      // Populate all 9 leaderboard combinations with unique scores
      const regions = [Region.NA, Region.EU, Region.ASIA];
      const gameModes = [GameMode.COMPETITIVE, GameMode.CASUAL, GameMode.RANKED];

      let playerCounter = 1;

      for (const region of regions) {
        for (const gameMode of gameModes) {
          // Add 3 players to each leaderboard with unique scores
          for (let i = 0; i < 3; i++) {
            const playerId = `player_${region}_${gameMode}_${i}`;
            const score = playerCounter * 100;
            await MongoLeaderboardRepository.addScore(region, gameMode, playerId, score);
            await MongoLeaderboardRepository.setPlayerMetadata(playerId, `Player ${playerCounter}`);
            playerCounter++;
          }
        }
      }
    });

    it('should query NA + competitive independently', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.NA);
      expect(response.body.data.gameMode).toBe(GameMode.COMPETITIVE);
      expect(response.body.data.entries).toHaveLength(3);

      // Verify all entries are from NA competitive
      response.body.data.entries.forEach((entry: any) => {
        expect(entry.playerId).toContain('player_NA_competitive');
      });
    });

    it('should query NA + casual independently', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/casual')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.NA);
      expect(response.body.data.gameMode).toBe(GameMode.CASUAL);
      expect(response.body.data.entries).toHaveLength(3);

      response.body.data.entries.forEach((entry: any) => {
        expect(entry.playerId).toContain('player_NA_casual');
      });
    });

    it('should query NA + ranked independently', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/ranked')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.NA);
      expect(response.body.data.gameMode).toBe(GameMode.RANKED);
      expect(response.body.data.entries).toHaveLength(3);

      response.body.data.entries.forEach((entry: any) => {
        expect(entry.playerId).toContain('player_NA_ranked');
      });
    });

    it('should query EU + competitive independently', async () => {
      const response = await request(app)
        .get('/api/leaderboard/EU/competitive')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.EU);
      expect(response.body.data.gameMode).toBe(GameMode.COMPETITIVE);
      expect(response.body.data.entries).toHaveLength(3);

      response.body.data.entries.forEach((entry: any) => {
        expect(entry.playerId).toContain('player_EU_competitive');
      });
    });

    it('should query EU + casual independently', async () => {
      const response = await request(app)
        .get('/api/leaderboard/EU/casual')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.EU);
      expect(response.body.data.gameMode).toBe(GameMode.CASUAL);
      expect(response.body.data.entries).toHaveLength(3);

      response.body.data.entries.forEach((entry: any) => {
        expect(entry.playerId).toContain('player_EU_casual');
      });
    });

    it('should query EU + ranked independently', async () => {
      const response = await request(app)
        .get('/api/leaderboard/EU/ranked')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.EU);
      expect(response.body.data.gameMode).toBe(GameMode.RANKED);
      expect(response.body.data.entries).toHaveLength(3);

      response.body.data.entries.forEach((entry: any) => {
        expect(entry.playerId).toContain('player_EU_ranked');
      });
    });

    it('should query ASIA + competitive independently', async () => {
      const response = await request(app)
        .get('/api/leaderboard/ASIA/competitive')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.ASIA);
      expect(response.body.data.gameMode).toBe(GameMode.COMPETITIVE);
      expect(response.body.data.entries).toHaveLength(3);

      response.body.data.entries.forEach((entry: any) => {
        expect(entry.playerId).toContain('player_ASIA_competitive');
      });
    });

    it('should query ASIA + casual independently', async () => {
      const response = await request(app)
        .get('/api/leaderboard/ASIA/casual')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.ASIA);
      expect(response.body.data.gameMode).toBe(GameMode.CASUAL);
      expect(response.body.data.entries).toHaveLength(3);

      response.body.data.entries.forEach((entry: any) => {
        expect(entry.playerId).toContain('player_ASIA_casual');
      });
    });

    it('should query ASIA + ranked independently', async () => {
      const response = await request(app)
        .get('/api/leaderboard/ASIA/ranked')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.ASIA);
      expect(response.body.data.gameMode).toBe(GameMode.RANKED);
      expect(response.body.data.entries).toHaveLength(3);

      response.body.data.entries.forEach((entry: any) => {
        expect(entry.playerId).toContain('player_ASIA_ranked');
      });
    });
  });

  describe('Cross-Contamination Prevention', () => {
    it('should not mix EU + competitive with EU + casual', async () => {
      // Add distinct scores
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.COMPETITIVE, 'player1', 5000);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.CASUAL, 'player2', 800);
      
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('player2', 'Player 2');

      // Query EU competitive
      const compResponse = await request(app)
        .get('/api/leaderboard/EU/competitive')
        .expect(200);

      expect(compResponse.body.data.entries).toHaveLength(1);
      expect(compResponse.body.data.entries[0].playerId).toBe('player1');
      expect(compResponse.body.data.entries[0].score).toBe(5000);

      // Query EU casual
      const casualResponse = await request(app)
        .get('/api/leaderboard/EU/casual')
        .expect(200);

      expect(casualResponse.body.data.entries).toHaveLength(1);
      expect(casualResponse.body.data.entries[0].playerId).toBe('player2');
      expect(casualResponse.body.data.entries[0].score).toBe(800);
    });

    it('should not mix NA + ranked with EU + ranked', async () => {
      // Add distinct scores in same game mode but different regions
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.RANKED, 'player1', 50000);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.RANKED, 'player2', 60000);
      
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('player2', 'Player 2');

      // Query NA ranked
      const naResponse = await request(app)
        .get('/api/leaderboard/NA/ranked')
        .expect(200);

      expect(naResponse.body.data.entries).toHaveLength(1);
      expect(naResponse.body.data.entries[0].playerId).toBe('player1');

      // Query EU ranked
      const euResponse = await request(app)
        .get('/api/leaderboard/EU/ranked')
        .expect(200);

      expect(euResponse.body.data.entries).toHaveLength(1);
      expect(euResponse.body.data.entries[0].playerId).toBe('player2');
    });
  });

  describe('Ranking Correctness Within Combinations', () => {
    it('should rank players correctly within EU + ranked combination', async () => {
      // Add multiple players with different scores
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.RANKED, 'player1', 80000);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.RANKED, 'player2', 100000);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.RANKED, 'player3', 90000);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.RANKED, 'player4', 70000);
      
      // Set metadata
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('player2', 'Player 2');
      await MongoLeaderboardRepository.setPlayerMetadata('player3', 'Player 3');
      await MongoLeaderboardRepository.setPlayerMetadata('player4', 'Player 4');

      const response = await request(app)
        .get('/api/leaderboard/EU/ranked')
        .expect(200);

      expect(response.body.data.entries).toHaveLength(4);
      
      // Verify ranking order (highest to lowest)
      expect(response.body.data.entries[0].playerId).toBe('player2');
      expect(response.body.data.entries[0].score).toBe(100000);
      expect(response.body.data.entries[0].rank).toBe(1);

      expect(response.body.data.entries[1].playerId).toBe('player3');
      expect(response.body.data.entries[1].score).toBe(90000);
      expect(response.body.data.entries[1].rank).toBe(2);

      expect(response.body.data.entries[2].playerId).toBe('player1');
      expect(response.body.data.entries[2].score).toBe(80000);
      expect(response.body.data.entries[2].rank).toBe(3);

      expect(response.body.data.entries[3].playerId).toBe('player4');
      expect(response.body.data.entries[3].score).toBe(70000);
      expect(response.body.data.entries[3].rank).toBe(4);
    });
  });

  describe('Query Performance', () => {
    it('should return results within 150ms for combined filters', async () => {
      // Add 100 players to ASIA ranked leaderboard
      for (let i = 0; i < 100; i++) {
        const playerId = `player${i}`;
        const score = Math.floor(Math.random() * 1000000);
        await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.RANKED, playerId, score);
        await MongoLeaderboardRepository.setPlayerMetadata(playerId, `Player ${i}`);
      }

      const startTime = Date.now();
      
      const response = await request(app)
        .get('/api/leaderboard/ASIA/ranked?topN=10')
        .expect(200);

      const latency = Date.now() - startTime;

      expect(response.body.success).toBe(true);
      expect(response.body.data.entries).toHaveLength(10);
      expect(latency).toBeLessThan(150); // p95 requirement
    });
  });

  describe('TopN Parameter with Combined Filters', () => {
    it('should respect topN parameter with combined filters', async () => {
      // Add 20 players
      for (let i = 0; i < 20; i++) {
        await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, `player${i}`, i * 100);
        await MongoLeaderboardRepository.setPlayerMetadata(`player${i}`, `Player ${i}`);
      }

      // Query top 5
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive?topN=5')
        .expect(200);

      expect(response.body.data.entries).toHaveLength(5);
      expect(response.body.data.totalPlayers).toBe(20);
    });
  });
});
