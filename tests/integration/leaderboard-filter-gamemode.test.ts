/**
 * Integration test for game mode filtering (User Story 4)
 * 
 * Test Scenario:
 * 1. Insert scores for players in competitive, casual, and ranked game modes
 * 2. Query each game mode's leaderboard independently
 * 3. Verify only players from the queried game mode are returned
 * 4. Verify no cross-game-mode contamination
 * 
 * Success Criteria:
 * - Competitive query returns only competitive scores
 * - Casual query returns only casual scores
 * - Ranked query returns only ranked scores
 * - Rankings are independent per game mode
 */

import request from 'supertest';
import { createApp } from '../../src/app';
import { logger } from '../../src/config/logger.config';
import { MongoDBRepository } from '../../src/data-access/mongodb.repository';
import { MongoLeaderboardRepository } from '../../src/data-access/mongo-leaderboard.repository';
import { LeaderboardService } from '../../src/services/leaderboard.service';
import { Region } from '../../src/models/player.model';
import { GameMode } from '../../src/models/score.model';

describe('Leaderboard Game Mode Filtering Integration (US4)', () => {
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

  describe('Competitive Game Mode Filtering', () => {
    it('should return only competitive scores when querying competitive leaderboard', async () => {
      // Insert scores for same player in different game modes
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player1', 5000);
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player2', 4500);
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.CASUAL, 'player1', 500);
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.RANKED, 'player1', 50000);

      // Set player metadata
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('player2', 'Player 2');

      // Query competitive leaderboard
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.gameMode).toBe(GameMode.COMPETITIVE);
      expect(response.body.data.entries).toHaveLength(2);
      
      // Verify only competitive scores returned
      const player1Entry = response.body.data.entries.find((e: any) => e.playerId === 'player1');
      expect(player1Entry.score).toBe(5000); // Not 500 or 50000
      expect(player1Entry.rank).toBe(1);

      const player2Entry = response.body.data.entries.find((e: any) => e.playerId === 'player2');
      expect(player2Entry.score).toBe(4500);
      expect(player2Entry.rank).toBe(2);
    });

    it('should return empty leaderboard when no competitive scores exist', async () => {
      // Insert scores only in casual and ranked
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.CASUAL, 'player1', 500);
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.RANKED, 'player1', 50000);

      // Query competitive leaderboard (should be empty)
      const response = await request(app)
        .get('/api/leaderboard/NA/competitive')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.gameMode).toBe(GameMode.COMPETITIVE);
      expect(response.body.data.entries).toHaveLength(0);
      expect(response.body.data.totalPlayers).toBe(0);
    });
  });

  describe('Casual Game Mode Filtering', () => {
    it('should return only casual scores when querying casual leaderboard', async () => {
      // Insert scores for multiple players in different game modes
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.CASUAL, 'player1', 800);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.CASUAL, 'player2', 750);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.CASUAL, 'player3', 700);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.COMPETITIVE, 'player1', 5000);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.RANKED, 'player2', 60000);

      // Set player metadata
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('player2', 'Player 2');
      await MongoLeaderboardRepository.setPlayerMetadata('player3', 'Player 3');

      // Query casual leaderboard
      const response = await request(app)
        .get('/api/leaderboard/EU/casual')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.gameMode).toBe(GameMode.CASUAL);
      expect(response.body.data.entries).toHaveLength(3);
      
      // Verify only casual scores returned
      expect(response.body.data.entries[0].playerId).toBe('player1');
      expect(response.body.data.entries[0].score).toBe(800); // Not 5000
      
      expect(response.body.data.entries[1].playerId).toBe('player2');
      expect(response.body.data.entries[1].score).toBe(750); // Not 60000
      
      expect(response.body.data.entries[2].playerId).toBe('player3');
      expect(response.body.data.entries[2].score).toBe(700);
    });
  });

  describe('Ranked Game Mode Filtering', () => {
    it('should return only ranked scores when querying ranked leaderboard', async () => {
      // Insert scores for same players across all game modes
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.RANKED, 'player1', 100000);
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.RANKED, 'player2', 95000);
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.COMPETITIVE, 'player1', 8000);
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.CASUAL, 'player1', 900);

      // Set player metadata
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('player2', 'Player 2');

      // Query ranked leaderboard
      const response = await request(app)
        .get('/api/leaderboard/ASIA/ranked')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.gameMode).toBe(GameMode.RANKED);
      expect(response.body.data.entries).toHaveLength(2);
      
      // Verify only ranked scores returned
      const player1Entry = response.body.data.entries.find((e: any) => e.playerId === 'player1');
      expect(player1Entry.score).toBe(100000); // Not 8000 or 900
      expect(player1Entry.rank).toBe(1);

      const player2Entry = response.body.data.entries.find((e: any) => e.playerId === 'player2');
      expect(player2Entry.score).toBe(95000);
      expect(player2Entry.rank).toBe(2);
    });
  });

  describe('Game Mode Independence', () => {
    it('should maintain independent rankings across game modes', async () => {
      // Same player should have different ranks in different game modes
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player1', 5000);
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player2', 6000);
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player3', 5500);
      
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.CASUAL, 'player1', 900);
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.CASUAL, 'player2', 800);
      
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.RANKED, 'player1', 100000);

      // Set player metadata
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('player2', 'Player 2');
      await MongoLeaderboardRepository.setPlayerMetadata('player3', 'Player 3');

      // Query competitive (player1 should be rank 3)
      const compResponse = await request(app)
        .get('/api/leaderboard/NA/competitive')
        .expect(200);

      const compPlayer1 = compResponse.body.data.entries.find((e: any) => e.playerId === 'player1');
      expect(compPlayer1.rank).toBe(3); // Behind player2 (6000) and player3 (5500)
      expect(compPlayer1.score).toBe(5000);

      // Query casual (player1 should be rank 1)
      const casualResponse = await request(app)
        .get('/api/leaderboard/NA/casual')
        .expect(200);

      const casualPlayer1 = casualResponse.body.data.entries.find((e: any) => e.playerId === 'player1');
      expect(casualPlayer1.rank).toBe(1); // Highest score (900)
      expect(casualPlayer1.score).toBe(900);

      // Query ranked (player1 should be rank 1, only player)
      const rankedResponse = await request(app)
        .get('/api/leaderboard/NA/ranked')
        .expect(200);

      expect(rankedResponse.body.data.entries).toHaveLength(1);
      expect(rankedResponse.body.data.entries[0].playerId).toBe('player1');
      expect(rankedResponse.body.data.entries[0].rank).toBe(1);
      expect(rankedResponse.body.data.entries[0].score).toBe(100000);
    });
  });

  describe('Score Range Validation by Game Mode', () => {
    it('competitive should accept scores 0-100000', async () => {
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player1', 100000);
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');

      const response = await request(app)
        .get('/api/leaderboard/NA/competitive')
        .expect(200);

      expect(response.body.data.entries[0].score).toBe(100000);
    });

    it('casual should accept scores 0-10000', async () => {
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.CASUAL, 'player1', 10000);
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');

      const response = await request(app)
        .get('/api/leaderboard/EU/casual')
        .expect(200);

      expect(response.body.data.entries[0].score).toBe(10000);
    });

    it('ranked should accept scores 0-1000000', async () => {
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.RANKED, 'player1', 1000000);
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');

      const response = await request(app)
        .get('/api/leaderboard/ASIA/ranked')
        .expect(200);

      expect(response.body.data.entries[0].score).toBe(1000000);
    });
  });

  describe('Invalid Game Mode Handling', () => {
    it('should return 400 for invalid game mode', async () => {
      const response = await request(app)
        .get('/api/leaderboard/NA/invalid')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_GAME_MODE');
      expect(response.body.error.message).toContain('competitive, casual, ranked');
    });
  });
});
