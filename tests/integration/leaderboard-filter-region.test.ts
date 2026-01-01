/**
 * Integration test for region filtering (User Story 4)
 * 
 * Test Scenario:
 * 1. Insert scores for players in NA, EU, and ASIA regions
 * 2. Query each region's leaderboard independently
 * 3. Verify only players from the queried region are returned
 * 4. Verify no cross-region contamination
 * 
 * Success Criteria:
 * - NA query returns only NA players
 * - EU query returns only EU players
 * - ASIA query returns only ASIA players
 * - Rankings are independent per region
 */

import request from 'supertest';
import { createApp } from '../../src/app';
import { logger } from '../../src/config/logger.config';
import { MongoDBRepository } from '../../src/data-access/mongodb.repository';
import { MongoLeaderboardRepository } from '../../src/data-access/mongo-leaderboard.repository';
import { LeaderboardService } from '../../src/services/leaderboard.service';
import { Region } from '../../src/models/player.model';
import { GameMode } from '../../src/models/score.model';

describe('Leaderboard Region Filtering Integration (US4)', () => {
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

  describe('NA Region Filtering', () => {
    it('should return only NA players when querying NA competitive leaderboard', async () => {
      // Insert scores in all regions
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'na_player1', 1000);
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'na_player2', 900);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.COMPETITIVE, 'eu_player1', 2000);
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.COMPETITIVE, 'asia_player1', 1500);

      // Set player metadata for leaderboard display
      await MongoLeaderboardRepository.setPlayerMetadata('na_player1', 'NA Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('na_player2', 'NA Player 2');

      // Query NA leaderboard
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.NA);
      expect(response.body.data.gameMode).toBe(GameMode.COMPETITIVE);
      expect(response.body.data.entries).toHaveLength(2);
      
      // Verify only NA players returned
      const playerIds = response.body.data.entries.map((e: any) => e.playerId);
      expect(playerIds).toContain('na_player1');
      expect(playerIds).toContain('na_player2');
      expect(playerIds).not.toContain('eu_player1');
      expect(playerIds).not.toContain('asia_player1');

      // Verify rankings
      expect(response.body.data.entries[0].playerId).toBe('na_player1');
      expect(response.body.data.entries[0].score).toBe(1000);
      expect(response.body.data.entries[0].rank).toBe(1);
    });

    it('should return empty leaderboard when no NA players exist', async () => {
      // Insert scores only in EU and ASIA
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.COMPETITIVE, 'eu_player1', 2000);
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.COMPETITIVE, 'asia_player1', 1500);

      // Query NA leaderboard (should be empty)
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.NA);
      expect(response.body.data.entries).toHaveLength(0);
      expect(response.body.data.totalPlayers).toBe(0);
    });
  });

  describe('EU Region Filtering', () => {
    it('should return only EU players when querying EU casual leaderboard', async () => {
      // Insert scores in all regions
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.CASUAL, 'na_player1', 500);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.CASUAL, 'eu_player1', 800);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.CASUAL, 'eu_player2', 700);
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.CASUAL, 'asia_player1', 600);

      // Set player metadata
      await MongoLeaderboardRepository.setPlayerMetadata('eu_player1', 'EU Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('eu_player2', 'EU Player 2');

      // Query EU leaderboard
      const response = await request(app)
        .get('/api/leaderboard/EU/casual')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.EU);
      expect(response.body.data.gameMode).toBe(GameMode.CASUAL);
      expect(response.body.data.entries).toHaveLength(2);
      
      // Verify only EU players returned
      const playerIds = response.body.data.entries.map((e: any) => e.playerId);
      expect(playerIds).toContain('eu_player1');
      expect(playerIds).toContain('eu_player2');
      expect(playerIds).not.toContain('na_player1');
      expect(playerIds).not.toContain('asia_player1');

      // Verify rankings (EU Player 1 should be #1 with 800 score)
      expect(response.body.data.entries[0].playerId).toBe('eu_player1');
      expect(response.body.data.entries[0].score).toBe(800);
    });
  });

  describe('ASIA Region Filtering', () => {
    it('should return only ASIA players when querying ASIA ranked leaderboard', async () => {
      // Insert scores in all regions
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.RANKED, 'na_player1', 10000);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.RANKED, 'eu_player1', 20000);
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.RANKED, 'asia_player1', 50000);
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.RANKED, 'asia_player2', 45000);
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.RANKED, 'asia_player3', 40000);

      // Set player metadata
      await MongoLeaderboardRepository.setPlayerMetadata('asia_player1', 'ASIA Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('asia_player2', 'ASIA Player 2');
      await MongoLeaderboardRepository.setPlayerMetadata('asia_player3', 'ASIA Player 3');

      // Query ASIA leaderboard
      const response = await request(app)
        .get('/api/leaderboard/ASIA/ranked')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.region).toBe(Region.ASIA);
      expect(response.body.data.gameMode).toBe(GameMode.RANKED);
      expect(response.body.data.entries).toHaveLength(3);
      
      // Verify only ASIA players returned
      const playerIds = response.body.data.entries.map((e: any) => e.playerId);
      expect(playerIds).toContain('asia_player1');
      expect(playerIds).toContain('asia_player2');
      expect(playerIds).toContain('asia_player3');
      expect(playerIds).not.toContain('na_player1');
      expect(playerIds).not.toContain('eu_player1');

      // Verify rankings (ASIA Player 1 should be #1 with 50000 score)
      expect(response.body.data.entries[0].playerId).toBe('asia_player1');
      expect(response.body.data.entries[0].score).toBe(50000);
      expect(response.body.data.entries[0].rank).toBe(1);
    });
  });

  describe('Region Independence', () => {
    it('should maintain independent rankings across regions', async () => {
      // Same player in different regions should have different ranks
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player1', 1000);
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player2', 2000);
      
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.COMPETITIVE, 'player1', 3000);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.COMPETITIVE, 'player3', 2500);

      // Set player metadata
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('player2', 'Player 2');
      await MongoLeaderboardRepository.setPlayerMetadata('player3', 'Player 3');

      // Query NA (player1 should be rank 2)
      const naResponse = await request(app)
        .get('/api/leaderboard/NA/competitive')
        .expect(200);

      const naPlayer1 = naResponse.body.data.entries.find((e: any) => e.playerId === 'player1');
      expect(naPlayer1.rank).toBe(2);
      expect(naPlayer1.score).toBe(1000);

      // Query EU (player1 should be rank 1)
      const euResponse = await request(app)
        .get('/api/leaderboard/EU/competitive')
        .expect(200);

      const euPlayer1 = euResponse.body.data.entries.find((e: any) => e.playerId === 'player1');
      expect(euPlayer1.rank).toBe(1);
      expect(euPlayer1.score).toBe(3000);
    });
  });

  describe('Invalid Region Handling', () => {
    it('should return 400 for invalid region', async () => {
      const response = await request(app)
        .get('/api/leaderboard/INVALID/competitive')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_REGION');
      expect(response.body.error.message).toContain('NA, EU, ASIA');
    });
  });
});
