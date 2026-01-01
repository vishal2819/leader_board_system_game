/**
 * Integration test for daily leaderboard reset (User Story 5)
 * 
 * Test Scenario:
 * 1. Populate leaderboards with test data
 * 2. Trigger daily reset
 * 3. Verify MongoDB leaderboards are cleared
 * 4. Verify MongoDB snapshots are created
 * 5. Verify new scores can be submitted after reset
 * 
 * Success Criteria:
 * - All leaderboards archived to MongoDB with correct date
 * - MongoDB leaderboards cleared successfully
 * - Historical data queryable from MongoDB
 * - New leaderboard starts fresh after reset
 */

import { logger } from '../../src/config/logger.config';
import { MongoDBRepository } from '../../src/data-access/mongodb.repository';
import { MongoLeaderboardRepository } from '../../src/data-access/mongo-leaderboard.repository';
import { ResetService } from '../../src/services/reset.service';
import { Region } from '../../src/models/player.model';
import { GameMode } from '../../src/models/score.model';

describe('Daily Leaderboard Reset Integration (US5)', () => {
  let MongoLeaderboardRepository: MongoLeaderboardRepository;
  let mongoDBRepository: MongoDBRepository;
  let resetService: ResetService;

  beforeAll(async () => {
    // Initialize services with DI
    MongoLeaderboardRepository = new MongoLeaderboardRepository(logger);
    mongoDBRepository = new MongoDBRepository(logger);
    resetService = new ResetService(leaderboardRepository,
      mongoDBRepository, logger);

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

    // Clear historical snapshots from MongoDB
    await mongoDBRepository.clearHistoricalSnapshots();
  });

  afterAll(async () => {  });

  describe('Full Reset Cycle', () => {
    it('should archive leaderboards and clear MongoDB', async () => {
      // Populate test data across multiple leaderboards
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player1', 1000);
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player2', 900);
      await MongoLeaderboardRepository.addScore(Region.EU, GameMode.CASUAL, 'player3', 500);
      await MongoLeaderboardRepository.addScore(Region.ASIA, GameMode.RANKED, 'player4', 50000);

      // Set player metadata
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');
      await MongoLeaderboardRepository.setPlayerMetadata('player2', 'Player 2');
      await MongoLeaderboardRepository.setPlayerMetadata('player3', 'Player 3');
      await MongoLeaderboardRepository.setPlayerMetadata('player4', 'Player 4');

      // Verify data exists before reset
      const naBefore = await MongoLeaderboardRepository.getTopN(Region.NA, GameMode.COMPETITIVE, 10);
      expect(naBefore).toHaveLength(2);

      // Execute reset
      await resetService.executeReset();

      // Verify MongoDB leaderboards are empty after reset
      const naAfter = await MongoLeaderboardRepository.getTopN(Region.NA, GameMode.COMPETITIVE, 10);
      expect(naAfter).toHaveLength(0);

      const euAfter = await MongoLeaderboardRepository.getTopN(Region.EU, GameMode.CASUAL, 10);
      expect(euAfter).toHaveLength(0);

      const asiaAfter = await MongoLeaderboardRepository.getTopN(Region.ASIA, GameMode.RANKED, 10);
      expect(asiaAfter).toHaveLength(0);
    });

    it('should create MongoDB snapshots for all leaderboards', async () => {
      // Populate leaderboards
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player1', 1000);
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');

      // Execute reset
      const resetDate = new Date();
      resetDate.setUTCHours(0, 0, 0, 0);
      await resetService.executeReset();

      // Query historical leaderboard from MongoDB
      const historical = await mongoDBRepository.getHistoricalLeaderboard(
        resetDate,
        Region.NA,
        GameMode.COMPETITIVE
      );

      expect(historical).toBeDefined();
      expect(historical.region).toBe(Region.NA);
      expect(historical.gameMode).toBe(GameMode.COMPETITIVE);
      expect(historical.date).toEqual(resetDate);
      expect(historical.entries).toHaveLength(1);
      expect(historical.entries[0].playerId).toBe('player1');
      expect(historical.entries[0].score).toBe(1000);
    });

    it('should allow new scores after reset', async () => {
      // Populate and reset
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player1', 1000);
      await MongoLeaderboardRepository.setPlayerMetadata('player1', 'Player 1');
      await resetService.executeReset();

      // Verify leaderboard is empty
      let entries = await MongoLeaderboardRepository.getTopN(Region.NA, GameMode.COMPETITIVE, 10);
      expect(entries).toHaveLength(0);

      // Submit new score
      await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, 'player2', 500);
      await MongoLeaderboardRepository.setPlayerMetadata('player2', 'Player 2');

      // Verify new leaderboard has fresh data
      entries = await MongoLeaderboardRepository.getTopN(Region.NA, GameMode.COMPETITIVE, 10);
      expect(entries).toHaveLength(1);
      expect(entries[0].playerId).toBe('player2');
      expect(entries[0].score).toBe(500);
      expect(entries[0].rank).toBe(1); // Fresh start, rank 1
    });
  });

  describe('Reset with Multiple Leaderboards', () => {
    it('should reset all 9 leaderboard combinations independently', async () => {
      // Populate all 9 combinations
      const regions = [Region.NA, Region.EU, Region.ASIA];
      const gameModes = [GameMode.COMPETITIVE, GameMode.CASUAL, GameMode.RANKED];

      let playerCounter = 1;
      for (const region of regions) {
        for (const gameMode of gameModes) {
          const playerId = `player_${region}_${gameMode}`;
          await MongoLeaderboardRepository.addScore(region, gameMode, playerId, playerCounter * 100);
          await MongoLeaderboardRepository.setPlayerMetadata(playerId, `Player ${playerCounter}`);
          playerCounter++;
        }
      }

      // Execute reset
      await resetService.executeReset();

      // Verify all 9 are empty
      for (const region of regions) {
        for (const gameMode of gameModes) {
          const entries = await MongoLeaderboardRepository.getTopN(region, gameMode, 10);
          expect(entries).toHaveLength(0);
        }
      }

      // Verify all 9 have historical snapshots
      const resetDate = new Date();
      resetDate.setUTCHours(0, 0, 0, 0);

      for (const region of regions) {
        for (const gameMode of gameModes) {
          const historical = await mongoDBRepository.getHistoricalLeaderboard(resetDate, region, gameMode);
          expect(historical).toBeDefined();
          expect(historical.entries).toHaveLength(1);
        }
      }
    });
  });

  describe('Reset Edge Cases', () => {
    it('should handle reset with empty leaderboards', async () => {
      // No data populated
      await resetService.executeReset();

      // Should complete without errors
      const resetDate = new Date();
      resetDate.setUTCHours(0, 0, 0, 0);

      const historical = await mongoDBRepository.getHistoricalLeaderboard(
        resetDate,
        Region.NA,
        GameMode.COMPETITIVE
      );

      expect(historical).toBeDefined();
      expect(historical.entries).toHaveLength(0);
      expect(historical.totalPlayers).toBe(0);
    });

    it('should handle very large leaderboard (1000 players)', async () => {
      // Populate 1000 players
      for (let i = 0; i < 1000; i++) {
        await MongoLeaderboardRepository.addScore(Region.NA, GameMode.COMPETITIVE, `player${i}`, i * 10);
        await MongoLeaderboardRepository.setPlayerMetadata(`player${i}`, `Player ${i}`);
      }

      const sizeBefore = await MongoLeaderboardRepository.getLeaderboardCount(Region.NA, GameMode.COMPETITIVE);
      expect(sizeBefore).toBe(1000);

      // Execute reset
      const startTime = Date.now();
      await resetService.executeReset();
      const duration = Date.now() - startTime;

      // Verify cleared
      const sizeAfter = await MongoLeaderboardRepository.getLeaderboardCount(Region.NA, GameMode.COMPETITIVE);
      expect(sizeAfter).toBe(0);

      // Verify archived (should archive top 1000)
      const resetDate = new Date();
      resetDate.setUTCHours(0, 0, 0, 0);
      const historical = await mongoDBRepository.getHistoricalLeaderboard(
        resetDate,
        Region.NA,
        GameMode.COMPETITIVE
      );

      expect(historical.entries.length).toBeGreaterThan(0);
      expect(historical.totalPlayers).toBe(1000);

      // Reset should complete reasonably fast even with 1000 players
      expect(duration).toBeLessThan(5000); // Less than 5 seconds
    });
  });

  describe('Reset Scheduling', () => {
    it('should calculate next reset time correctly', () => {
      const now = new Date('2025-12-31T14:30:00Z');
      const nextReset = resetService.calculateNextResetTime(now);

      expect(nextReset.getUTCHours()).toBe(0);
      expect(nextReset.getUTCMinutes()).toBe(0);
      expect(nextReset.getUTCSeconds()).toBe(0);
      expect(nextReset.getUTCDate()).toBe(1); // Next day
    });

    it('should support custom reset hour from environment', () => {
      const customHour = 18; // 6 PM UTC
      const now = new Date('2025-12-31T14:30:00Z');
      const nextReset = resetService.calculateNextResetTime(now, customHour);

      expect(nextReset.getUTCHours()).toBe(18);
      expect(nextReset.getUTCDate()).toBe(31); // Same day since 14:30 < 18:00
    });
  });
});
