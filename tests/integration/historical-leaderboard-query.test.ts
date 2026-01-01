/**
 * Integration test for historical leaderboard queries (User Story 5)
 * 
 * Test Scenario:
 * 1. Populate leaderboards with historical data
 * 2. Execute resets and archive to MongoDB
 * 3. Query historical leaderboards by date/region/gameMode
 * 4. Verify correct data is returned
 * 
 * Success Criteria:
 * - Can query leaderboards from past dates
 * - Historical data matches original leaderboard state
 * - Queries are efficient (indexed by date/region/gameMode)
 * - Returns empty array for dates with no data
 */

import { logger } from '../../src/config/logger.config';
import { MongoDBRepository } from '../../src/data-access/mongodb.repository';
import { MongoLeaderboardRepository } from '../../src/data-access/mongo-leaderboard.repository';
import { ScoreService } from '../../src/services/score.service';
import { ResetService } from '../../src/services/reset.service';
import { Region } from '../../src/models/player.model';
import { GameMode } from '../../src/models/score.model';

describe('Historical Leaderboard Query Integration (US5)', () => {
  let MongoLeaderboardRepository: MongoLeaderboardRepository;
  let mongoDBRepository: MongoDBRepository;
  let scoreService: ScoreService;
  let resetService: ResetService;

  beforeAll(async () => {
    // Initialize services with DI
    MongoLeaderboardRepository = new MongoLeaderboardRepository(logger);
    mongoDBRepository = new MongoDBRepository(logger);
    scoreService = new ScoreService(leaderboardRepository,
      mongoDBRepository, logger);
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

    // Clear historical snapshots
    await mongoDBRepository.clearHistoricalSnapshots();
  }, 30000); // Increase timeout to 30 seconds

  afterAll(async () => {  });

  describe('Single Day Historical Query', () => {
    it('should retrieve historical leaderboard for specific date', async () => {
      // Create historical snapshot for yesterday
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      yesterday.setUTCHours(0, 0, 0, 0);

      await mongoDBRepository.saveLeaderboardSnapshot({
        date: yesterday,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        entries: [
          { playerId: 'player1', playerName: 'Player 1', score: 1000, rank: 1 },
          { playerId: 'player2', playerName: 'Player 2', score: 900, rank: 2 },
          { playerId: 'player3', playerName: 'Player 3', score: 800, rank: 3 },
        ],
      });

      // Query historical data
      const historical = await mongoDBRepository.getHistoricalLeaderboard(
        yesterday,
        Region.NA,
        GameMode.COMPETITIVE
      );

      expect(historical).toBeDefined();
      expect(historical.date).toEqual(yesterday);
      expect(historical.region).toBe(Region.NA);
      expect(historical.gameMode).toBe(GameMode.COMPETITIVE);
      expect(historical.entries).toHaveLength(3);
      expect(historical.entries[0].playerId).toBe('player1');
      expect(historical.entries[0].score).toBe(1000);
    });

    it('should return null for date with no snapshot', async () => {
      const futureDate = new Date('2025-12-31');
      futureDate.setUTCHours(0, 0, 0, 0);

      const historical = await mongoDBRepository.getHistoricalLeaderboard(
        futureDate,
        Region.EU,
        GameMode.CASUAL
      );

      expect(historical).toBeNull();
    });

    it('should handle empty leaderboard snapshot', async () => {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);

      // Save empty snapshot
      await mongoDBRepository.saveLeaderboardSnapshot({
        date: today,
        region: Region.ASIA,
        gameMode: GameMode.RANKED,
        entries: [],
      });

      const historical = await mongoDBRepository.getHistoricalLeaderboard(
        today,
        Region.ASIA,
        GameMode.RANKED
      );

      expect(historical).toBeDefined();
      expect(historical.entries).toHaveLength(0);
    });
  });

  describe('Multi-Day Historical Query', () => {
    it('should retrieve leaderboards from last 7 days', async () => {
      // Create snapshots for last 7 days
      const snapshots = [];
      for (let i = 0; i < 7; i++) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        date.setUTCHours(0, 0, 0, 0);

        await mongoDBRepository.saveLeaderboardSnapshot({
          date,
          region: Region.NA,
          gameMode: GameMode.COMPETITIVE,
          entries: [
            { playerId: `player_day${i}`, playerName: `Player Day ${i}`, score: 1000 - i * 10, rank: 1 },
          ],
        });

        snapshots.push(date);
      }

      // Query each day
      for (let i = 0; i < 7; i++) {
        const historical = await mongoDBRepository.getHistoricalLeaderboard(
          snapshots[i],
          Region.NA,
          GameMode.COMPETITIVE
        );

        expect(historical).toBeDefined();
        expect(historical.entries[0].playerId).toBe(`player_day${i}`);
        expect(historical.entries[0].score).toBe(1000 - i * 10);
      }
    });

    it('should distinguish between regions for same date', async () => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);

      // Create snapshots for all regions on same date
      await mongoDBRepository.saveLeaderboardSnapshot({
        date,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        entries: [{ playerId: 'na_player', playerName: 'NA Player', score: 1000, rank: 1 }],
      });

      await mongoDBRepository.saveLeaderboardSnapshot({
        date,
        region: Region.EU,
        gameMode: GameMode.COMPETITIVE,
        entries: [{ playerId: 'eu_player', playerName: 'EU Player', score: 2000, rank: 1 }],
      });

      await mongoDBRepository.saveLeaderboardSnapshot({
        date,
        region: Region.ASIA,
        gameMode: GameMode.COMPETITIVE,
        entries: [{ playerId: 'asia_player', playerName: 'ASIA Player', score: 3000, rank: 1 }],
      });

      // Query each region
      const naHist = await mongoDBRepository.getHistoricalLeaderboard(date, Region.NA, GameMode.COMPETITIVE);
      const euHist = await mongoDBRepository.getHistoricalLeaderboard(date, Region.EU, GameMode.COMPETITIVE);
      const asiaHist = await mongoDBRepository.getHistoricalLeaderboard(date, Region.ASIA, GameMode.COMPETITIVE);

      expect(naHist.entries[0].playerId).toBe('na_player');
      expect(euHist.entries[0].playerId).toBe('eu_player');
      expect(asiaHist.entries[0].playerId).toBe('asia_player');
    });

    it('should distinguish between game modes for same date/region', async () => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);

      // Create snapshots for all game modes
      await mongoDBRepository.saveLeaderboardSnapshot({
        date,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        entries: [{ playerId: 'comp_player', playerName: 'Competitive Player', score: 100, rank: 1 }],
      });

      await mongoDBRepository.saveLeaderboardSnapshot({
        date,
        region: Region.NA,
        gameMode: GameMode.CASUAL,
        entries: [{ playerId: 'casual_player', playerName: 'Casual Player', score: 200, rank: 1 }],
      });

      await mongoDBRepository.saveLeaderboardSnapshot({
        date,
        region: Region.NA,
        gameMode: GameMode.RANKED,
        entries: [{ playerId: 'ranked_player', playerName: 'Ranked Player', score: 50000, rank: 1 }],
      });

      // Query each mode
      const compHist = await mongoDBRepository.getHistoricalLeaderboard(date, Region.NA, GameMode.COMPETITIVE);
      const casualHist = await mongoDBRepository.getHistoricalLeaderboard(date, Region.NA, GameMode.CASUAL);
      const rankedHist = await mongoDBRepository.getHistoricalLeaderboard(date, Region.NA, GameMode.RANKED);

      expect(compHist.entries[0].playerId).toBe('comp_player');
      expect(casualHist.entries[0].playerId).toBe('casual_player');
      expect(rankedHist.entries[0].playerId).toBe('ranked_player');
    });
  });

  describe('Full Reset Cycle with Historical Queries', () => {
    it('should archive and query leaderboard after reset', async () => {
      // Step 1: Populate current leaderboard
      await scoreService.updateScore({
        playerId: 'player1',
        playerName: 'Player 1',
        score: 1500,
        region: Region.EU,
        gameMode: GameMode.CASUAL,
        transactionId: 'txn1',
      });

      await scoreService.updateScore({
        playerId: 'player2',
        playerName: 'Player 2',
        score: 1200,
        region: Region.EU,
        gameMode: GameMode.CASUAL,
        transactionId: 'txn2',
      });

      // Verify current leaderboard
      let current = await MongoLeaderboardRepository.getTopN(Region.EU, GameMode.CASUAL, 10);
      expect(current).toHaveLength(2);

      // Step 2: Execute reset
      const resetDate = new Date();
      resetDate.setUTCHours(0, 0, 0, 0);
      await resetService.executeReset();

      // Step 3: Verify current leaderboard is cleared
      current = await MongoLeaderboardRepository.getTopN(Region.EU, GameMode.CASUAL, 10);
      expect(current).toHaveLength(0);

      // Step 4: Query historical leaderboard
      const historical = await mongoDBRepository.getHistoricalLeaderboard(
        resetDate,
        Region.EU,
        GameMode.CASUAL
      );

      expect(historical).toBeDefined();
      expect(historical.entries).toHaveLength(2);
      expect(historical.entries[0].playerId).toBe('player1');
      expect(historical.entries[0].score).toBe(1500);
      expect(historical.entries[1].playerId).toBe('player2');
      expect(historical.entries[1].score).toBe(1200);
    });

    it('should handle multiple resets and maintain historical data', async () => {
      const dates = [];

      // Simulate 3 days of resets
      for (let day = 0; day < 3; day++) {
        const date = new Date();
        date.setDate(date.getDate() - (2 - day)); // 2 days ago, 1 day ago, today
        date.setUTCHours(0, 0, 0, 0);
        dates.push(date);

        // Populate leaderboard for this "day"
        await scoreService.updateScore({
          playerId: `player_day${day}`,
          playerName: `Player Day ${day}`,
          score: 1000 + day * 100,
          region: Region.ASIA,
          gameMode: GameMode.RANKED,
          transactionId: `txn_day${day}`,
        });

        // Execute reset
        await resetService.executeReset();

        // Small delay to ensure distinct snapshots
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      // Query historical data for each day
      for (let day = 0; day < 3; day++) {
        const historical = await mongoDBRepository.getHistoricalLeaderboard(
          dates[day],
          Region.ASIA,
          GameMode.RANKED
        );

        expect(historical).toBeDefined();
        expect(historical.entries).toHaveLength(1);
        expect(historical.entries[0].playerId).toBe(`player_day${day}`);
        expect(historical.entries[0].score).toBe(1000 + day * 100);
      }
    });
  });

  describe('Historical Query Performance', () => {
    it('should efficiently query historical data with large leaderboards', async () => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);

      // Create large snapshot (1000 entries)
      const entries = [];
      for (let i = 0; i < 1000; i++) {
        entries.push({
          playerId: `player${i}`,
          playerName: `Player ${i}`,
          score: 10000 - i,
          rank: i + 1,
        });
      }

      await mongoDBRepository.saveLeaderboardSnapshot({
        date,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        entries,
      });

      // Query and measure performance
      const startTime = Date.now();
      const historical = await mongoDBRepository.getHistoricalLeaderboard(
        date,
        Region.NA,
        GameMode.COMPETITIVE
      );
      const duration = Date.now() - startTime;

      expect(historical).toBeDefined();
      expect(historical.entries).toHaveLength(1000);
      expect(duration).toBeLessThan(500); // Should complete in < 500ms
    });

    it('should handle queries for 30 days of historical data', async () => {
      // Create 30 days of snapshots
      for (let i = 0; i < 30; i++) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        date.setUTCHours(0, 0, 0, 0);

        await mongoDBRepository.saveLeaderboardSnapshot({
          date,
          region: Region.EU,
          gameMode: GameMode.CASUAL,
          entries: [
            { playerId: `player_${i}`, playerName: `Player ${i}`, score: 500 + i, rank: 1 },
          ],
        });
      }

      // Query all 30 days
      const startTime = Date.now();
      for (let i = 0; i < 30; i++) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        date.setUTCHours(0, 0, 0, 0);

        const historical = await mongoDBRepository.getHistoricalLeaderboard(
          date,
          Region.EU,
          GameMode.CASUAL
        );

        expect(historical).toBeDefined();
      }
      const duration = Date.now() - startTime;

      expect(duration).toBeLessThan(3000); // All 30 queries should complete in < 3s
    });
  });

  describe('Edge Cases', () => {
    it('should handle midnight boundary correctly', async () => {
      // Create snapshot at exact midnight
      const midnight = new Date();
      midnight.setUTCHours(0, 0, 0, 0);

      await mongoDBRepository.saveLeaderboardSnapshot({
        date: midnight,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        entries: [{ playerId: 'midnight_player', playerName: 'Midnight Player', score: 999, rank: 1 }],
      });

      // Query with exact midnight timestamp
      const historical = await mongoDBRepository.getHistoricalLeaderboard(
        midnight,
        Region.NA,
        GameMode.COMPETITIVE
      );

      expect(historical).toBeDefined();
      expect(historical.entries[0].playerId).toBe('midnight_player');
    });

    it('should handle timezone conversions correctly', async () => {
      // Create date in local timezone
      const localDate = new Date('2024-01-15T12:00:00');
      
      // Convert to UTC midnight
      const utcDate = new Date(localDate);
      utcDate.setUTCHours(0, 0, 0, 0);

      await mongoDBRepository.saveLeaderboardSnapshot({
        date: utcDate,
        region: Region.ASIA,
        gameMode: GameMode.RANKED,
        entries: [{ playerId: 'tz_player', playerName: 'TZ Player', score: 12345, rank: 1 }],
      });

      // Query should work with UTC midnight
      const historical = await mongoDBRepository.getHistoricalLeaderboard(
        utcDate,
        Region.ASIA,
        GameMode.RANKED
      );

      expect(historical).toBeDefined();
    });

    it('should handle very old historical data', async () => {
      // Create snapshot from 365 days ago
      const oneYearAgo = new Date();
      oneYearAgo.setDate(oneYearAgo.getDate() - 365);
      oneYearAgo.setUTCHours(0, 0, 0, 0);

      await mongoDBRepository.saveLeaderboardSnapshot({
        date: oneYearAgo,
        region: Region.EU,
        gameMode: GameMode.CASUAL,
        entries: [{ playerId: 'old_player', playerName: 'Old Player', score: 777, rank: 1 }],
      });

      const historical = await mongoDBRepository.getHistoricalLeaderboard(
        oneYearAgo,
        Region.EU,
        GameMode.CASUAL
      );

      expect(historical).toBeDefined();
      expect(historical.entries[0].playerId).toBe('old_player');
    });
  });
});
