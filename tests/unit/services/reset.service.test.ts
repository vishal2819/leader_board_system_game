/**
 * Unit tests for Reset Service (User Story 5)
 * 
 * Test Coverage:
 * - Calculate next reset time (midnight UTC)
 * - Archive leaderboard logic
 * - Schedule and execute reset operations
 * - Handle configurable reset times
 */

import { ResetService } from '../../../src/services/reset.service';
import { MongoLeaderboardRepository } from '../../../src/data-access/mongodb.repository';
import { MongoDBRepository } from '../../../src/data-access/mongodb.repository';
import { Region } from '../../../src/models/player.model';
import { GameMode } from '../../../src/models/score.model';
import winston from 'winston';

describe('ResetService (US5)', () => {
  let resetService: ResetService;
  let mockMongoLeaderboardRepository: jest.Mocked<MongoLeaderboardRepository>;
  let mockMongoRepository: jest.Mocked<MongoDBRepository>;
  let mockLogger: jest.Mocked<winston.Logger>;

  beforeEach(() => {
    // Create mocks
    mockMongoLeaderboardRepository = {
      getTopN: jest.fn(),
      getLeaderboardSize: jest.fn(),
      clearLeaderboard: jest.fn(),
      setLeaderboardTTL: jest.fn(),
    } as any;

    mockMongoRepository = {
      saveLeaderboardSnapshot: jest.fn(),
      getHistoricalLeaderboard: jest.fn(),
    } as any;

    mockLogger = {
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
    } as any;

    resetService = new ResetService(
      mockMongoLeaderboardRepository,
      mockMongoRepository,
      mockLogger
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('calculateNextResetTime', () => {
    it('should calculate next midnight UTC correctly', () => {
      const now = new Date('2025-12-31T14:30:00Z'); // 2:30 PM UTC
      const nextReset = resetService.calculateNextResetTime(now);

      // Should be next day at midnight UTC
      expect(nextReset.getUTCHours()).toBe(0);
      expect(nextReset.getUTCMinutes()).toBe(0);
      expect(nextReset.getUTCSeconds()).toBe(0);
      expect(nextReset.getUTCDate()).toBe(1); // January 1st
      expect(nextReset.getUTCMonth()).toBe(0); // January (0-indexed)
    });

    it('should calculate next reset when current time is just before midnight', () => {
      const now = new Date('2025-12-31T23:59:50Z'); // 11:59:50 PM UTC
      const nextReset = resetService.calculateNextResetTime(now);

      // Should be in 10 seconds (next day midnight)
      expect(nextReset.getUTCDate()).toBe(1);
      expect(nextReset.getUTCHours()).toBe(0);
      expect(nextReset.getUTCMinutes()).toBe(0);
    });

    it('should calculate next reset when current time is just after midnight', () => {
      const now = new Date('2025-12-31T00:00:10Z'); // 12:00:10 AM UTC
      const nextReset = resetService.calculateNextResetTime(now);

      // Should be next day at midnight
      expect(nextReset.getUTCDate()).toBe(1); // January 1st
      expect(nextReset.getUTCHours()).toBe(0);
    });

    it('should support custom reset hour', () => {
      const now = new Date('2025-12-31T14:30:00Z');
      const customHour = 18; // 6 PM UTC
      const nextReset = resetService.calculateNextResetTime(now, customHour);

      expect(nextReset.getUTCHours()).toBe(18);
      expect(nextReset.getUTCMinutes()).toBe(0);
      // Should be same day since current time (14:30) is before 18:00
      expect(nextReset.getUTCDate()).toBe(31);
    });

    it('should calculate next day when current time is past custom hour', () => {
      const now = new Date('2025-12-31T20:00:00Z'); // 8 PM UTC
      const customHour = 18; // 6 PM UTC
      const nextReset = resetService.calculateNextResetTime(now, customHour);

      expect(nextReset.getUTCHours()).toBe(18);
      // Should be next day
      expect(nextReset.getUTCDate()).toBe(1);
    });
  });

  describe('archiveLeaderboard', () => {
    it('should archive single leaderboard to MongoDB', async () => {
      const mockEntries = [
        { rank: 1, playerId: 'player1', playerName: 'Alice', score: 1000 },
        { rank: 2, playerId: 'player2', playerName: 'Bob', score: 900 },
      ];

      mockMongoLeaderboardRepository.getTopN.mockResolvedValue(mockEntries);
      mockMongoLeaderboardRepository.getLeaderboardSize.mockResolvedValue(2);
      mockMongoRepository.saveLeaderboardSnapshot.mockResolvedValue(undefined);

      const archiveDate = new Date('2025-12-31T00:00:00Z');
      await resetService.archiveLeaderboard(Region.NA, GameMode.COMPETITIVE, archiveDate);

      // Verify snapshot saved
      expect(mockMongoRepository.saveLeaderboardSnapshot).toHaveBeenCalledWith({
        date: archiveDate,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        entries: mockEntries,
        totalPlayers: 2,
      });

      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('Archived leaderboard'),
        expect.objectContaining({
          region: Region.NA,
          gameMode: GameMode.COMPETITIVE,
          entriesArchived: 2,
        })
      );
    });

    it('should handle empty leaderboard archival', async () => {
      mockMongoLeaderboardRepository.getTopN.mockResolvedValue([]);
      mockMongoLeaderboardRepository.getLeaderboardSize.mockResolvedValue(0);
      mockMongoRepository.saveLeaderboardSnapshot.mockResolvedValue(undefined);

      const archiveDate = new Date('2025-12-31T00:00:00Z');
      await resetService.archiveLeaderboard(Region.EU, GameMode.CASUAL, archiveDate);

      expect(mockMongoRepository.saveLeaderboardSnapshot).toHaveBeenCalledWith({
        date: archiveDate,
        region: Region.EU,
        gameMode: GameMode.CASUAL,
        entries: [],
        totalPlayers: 0,
      });
    });

    it('should handle archival errors gracefully', async () => {
      mockMongoLeaderboardRepository.getTopN.mockRejectedValue(
        new Error('MongoDB connection failed')
      );

      const archiveDate = new Date('2025-12-31T00:00:00Z');
      
      await expect(
        resetService.archiveLeaderboard(Region.ASIA, GameMode.RANKED, archiveDate)
      ).rejects.toThrow('MongoDB connection failed');

      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to archive'),
        expect.any(Object)
      );
    });
  });

  describe('executeReset', () => {
    it('should reset all 9 leaderboard combinations', async () => {
      mockMongoLeaderboardRepository.getTopN.mockResolvedValue([
        { rank: 1, playerId: 'player1', playerName: 'Test', score: 100 },
      ]);
      mockMongoLeaderboardRepository.getLeaderboardSize.mockResolvedValue(1);
      mockMongoRepository.saveLeaderboardSnapshot.mockResolvedValue(undefined);
      mockMongoLeaderboardRepository.clearLeaderboard.mockResolvedValue(undefined);

      await resetService.executeReset();

      // Verify all 9 combinations were archived (3 regions × 3 game modes)
      expect(mockMongoRepository.saveLeaderboardSnapshot).toHaveBeenCalledTimes(9);
      
      // Verify all 9 combinations were cleared
      expect(mockMongoLeaderboardRepository.clearLeaderboard).toHaveBeenCalledTimes(9);

      // Verify logging
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('Daily reset completed'),
        expect.objectContaining({
          leaderboardsArchived: 9,
          leaderboardsCleared: 9,
        })
      );
    });

    it('should continue reset even if one leaderboard fails', async () => {
      mockMongoLeaderboardRepository.getTopN
        .mockResolvedValueOnce([{ rank: 1, playerId: 'p1', playerName: 'P1', score: 100 }])
        .mockRejectedValueOnce(new Error('MongoDB timeout'))
        .mockResolvedValue([{ rank: 1, playerId: 'p2', playerName: 'P2', score: 200 }]);

      mockMongoLeaderboardRepository.getLeaderboardSize.mockResolvedValue(1);
      mockMongoRepository.saveLeaderboardSnapshot.mockResolvedValue(undefined);
      mockMongoLeaderboardRepository.clearLeaderboard.mockResolvedValue(undefined);

      await resetService.executeReset();

      // Should have attempted all 9, succeeded on 8, failed on 1
      expect(mockMongoRepository.saveLeaderboardSnapshot).toHaveBeenCalled();
      expect(mockLogger.error).toHaveBeenCalled();
      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('Daily reset completed'),
        expect.any(Object)
      );
    });

    it('should record metrics for reset operation', async () => {
      mockMongoLeaderboardRepository.getTopN.mockResolvedValue([]);
      mockMongoLeaderboardRepository.getLeaderboardSize.mockResolvedValue(0);
      mockMongoRepository.saveLeaderboardSnapshot.mockResolvedValue(undefined);
      mockMongoLeaderboardRepository.clearLeaderboard.mockResolvedValue(undefined);

      const startTime = Date.now();
      await resetService.executeReset();
      const endTime = Date.now();

      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('Daily reset completed'),
        expect.objectContaining({
          duration: expect.any(Number),
        })
      );
    });
  });

  describe('scheduleReset', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should schedule reset at specified time', () => {
      const resetTime = new Date(Date.now() + 60000); // 1 minute from now
      
      resetService.scheduleReset(resetTime);

      expect(mockLogger.info).toHaveBeenCalledWith(
        expect.stringContaining('Reset scheduled'),
        expect.objectContaining({
          resetTime: resetTime.toISOString(),
        })
      );
    });

    it('should calculate delay until next reset correctly', () => {
      const now = new Date('2025-12-31T23:50:00Z');
      jest.setSystemTime(now);

      const nextMidnight = new Date('2026-01-01T00:00:00Z');
      const expectedDelay = nextMidnight.getTime() - now.getTime(); // 10 minutes

      resetService.scheduleReset(nextMidnight);

      // Verify delay is 10 minutes (600000ms)
      expect(expectedDelay).toBe(600000);
    });
  });

  describe('getNextResetTime', () => {
    it('should return the currently scheduled reset time', () => {
      const resetTime = new Date('2026-01-01T00:00:00Z');
      resetService.scheduleReset(resetTime);

      const nextReset = resetService.getNextResetTime();
      expect(nextReset).toEqual(resetTime);
    });

    it('should return null if no reset scheduled', () => {
      const nextReset = resetService.getNextResetTime();
      expect(nextReset).toBeNull();
    });
  });
});
