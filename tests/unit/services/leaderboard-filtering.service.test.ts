/**
 * Unit tests for filtered leaderboard queries (User Story 4)
 * Tests all 9 combinations: 3 regions × 3 game modes
 * 
 * Test Coverage:
 * - All region filters (NA, EU, ASIA)
 * - All game mode filters (competitive, casual, ranked)
 * - All 9 combinations independently
 * - Verify no cross-contamination between leaderboards
 */

import { LeaderboardService } from '../../../src/services/leaderboard.service';
import { MongoDBRepository } from '../../../src/data-access/mongodb.repository';
import { Region } from '../../../src/models/player.model';
import { GameMode } from '../../../src/models/score.model';
import winston from 'winston';

describe('LeaderboardService - Filtering (US4)', () => {
  let leaderboardService: LeaderboardService;
  let mockMongoLeaderboardRepository: jest.Mocked<MongoLeaderboardRepository>;
  let mockMongoRepository: jest.Mocked<MongoDBRepository>;
  let mockLogger: jest.Mocked<winston.Logger>;

  beforeEach(() => {
    // Create mocks
    mockMongoLeaderboardRepository = {
      getTopN: jest.fn(),
      getTopN: jest.fn(),
      getLeaderboardCount: jest.fn(),
      getLeaderboardCount: jest.fn(),
      getPlayerRank: jest.fn(),
    } as any;

    mockMongoRepository = {
      findPlayersByIds: jest.fn(),
    } as any;

    mockLogger = {
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
    } as any;

    leaderboardService = new LeaderboardService(
      mockMongoLeaderboardRepository,
      mockMongoRepository,
      mockLogger
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Region Filtering - NA', () => {
    it('should query NA competitive leaderboard independently', async () => {
      const mockLeaderboard = [
        { rank: 1, playerId: 'player1', playerName: 'Alice', score: 1000 },
        { rank: 2, playerId: 'player2', playerName: 'Bob', score: 900 },
      ];

      mockMongoLeaderboardRepository.getTopN.mockResolvedValue(mockLeaderboard);
      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(100);

      const result = await leaderboardService.getTopN(Region.NA, GameMode.COMPETITIVE, 10, 'test');

      expect(result.region).toBe(Region.NA);
      expect(result.gameMode).toBe(GameMode.COMPETITIVE);
      expect(mockMongoLeaderboardRepository.getTopN).toHaveBeenCalledWith(Region.NA, GameMode.COMPETITIVE, 10);
    });

    it('should query NA casual leaderboard independently', async () => {
      const mockLeaderboard = [
        { rank: 1, playerId: 'player3', playerName: 'Charlie', score: 500 },
      ];

      mockMongoLeaderboardRepository.getTopN.mockResolvedValue(mockLeaderboard);
      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(50);

      const result = await leaderboardService.getTopN(Region.NA, GameMode.CASUAL, 10, 'test');

      expect(result.region).toBe(Region.NA);
      expect(result.gameMode).toBe(GameMode.CASUAL);
      expect(mockMongoLeaderboardRepository.getTopN).toHaveBeenCalledWith(Region.NA, GameMode.CASUAL, 10);
    });

    it('should query NA ranked leaderboard independently', async () => {
      const mockLeaderboard = [
        { rank: 1, playerId: 'player4', playerName: 'David', score: 5000 },
      ];

      mockMongoLeaderboardRepository.getTopN.mockResolvedValue(mockLeaderboard);
      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(200);

      const result = await leaderboardService.getTopN(Region.NA, GameMode.RANKED, 10, 'test');

      expect(result.region).toBe(Region.NA);
      expect(result.gameMode).toBe(GameMode.RANKED);
      expect(mockMongoLeaderboardRepository.getTopN).toHaveBeenCalledWith(Region.NA, GameMode.RANKED, 10);
    });
  });

  describe('Region Filtering - EU', () => {
    it('should query EU competitive leaderboard independently', async () => {
      const mockLeaderboard = [
        { rank: 1, playerId: 'player5', playerName: 'Emma', score: 1100 },
      ];

      mockMongoLeaderboardRepository.getTopN.mockResolvedValue(mockLeaderboard);
      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(150);

      const result = await leaderboardService.getTopN(Region.EU, GameMode.COMPETITIVE, 10, 'test');

      expect(result.region).toBe(Region.EU);
      expect(result.gameMode).toBe(GameMode.COMPETITIVE);
      expect(mockMongoLeaderboardRepository.getTopN).toHaveBeenCalledWith(Region.EU, GameMode.COMPETITIVE, 10);
    });

    it('should query EU casual leaderboard independently', async () => {
      const mockLeaderboard = [
        { rank: 1, playerId: 'player6', playerName: 'Frank', score: 600 },
      ];

      mockMongoLeaderboardRepository.getTopN.mockResolvedValue(mockLeaderboard);
      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(75);

      const result = await leaderboardService.getTopN(Region.EU, GameMode.CASUAL, 10, 'test');

      expect(result.region).toBe(Region.EU);
      expect(result.gameMode).toBe(GameMode.CASUAL);
      expect(mockMongoLeaderboardRepository.getTopN).toHaveBeenCalledWith(Region.EU, GameMode.CASUAL, 10);
    });

    it('should query EU ranked leaderboard independently', async () => {
      const mockLeaderboard = [
        { rank: 1, playerId: 'player7', playerName: 'Grace', score: 5500 },
      ];

      mockMongoLeaderboardRepository.getTopN.mockResolvedValue(mockLeaderboard);
      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(250);

      const result = await leaderboardService.getTopN(Region.EU, GameMode.RANKED, 10, 'test');

      expect(result.region).toBe(Region.EU);
      expect(result.gameMode).toBe(GameMode.RANKED);
      expect(mockMongoLeaderboardRepository.getTopN).toHaveBeenCalledWith(Region.EU, GameMode.RANKED, 10);
    });
  });

  describe('Region Filtering - ASIA', () => {
    it('should query ASIA competitive leaderboard independently', async () => {
      const mockLeaderboard = [
        { rank: 1, playerId: 'player8', playerName: 'Henry', score: 1200 },
      ];

      mockMongoLeaderboardRepository.getTopN.mockResolvedValue(mockLeaderboard);
      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(180);

      const result = await leaderboardService.getTopN(Region.ASIA, GameMode.COMPETITIVE, 10, 'test');

      expect(result.region).toBe(Region.ASIA);
      expect(result.gameMode).toBe(GameMode.COMPETITIVE);
      expect(mockMongoLeaderboardRepository.getTopN).toHaveBeenCalledWith(Region.ASIA, GameMode.COMPETITIVE, 10);
    });

    it('should query ASIA casual leaderboard independently', async () => {
      const mockLeaderboard = [
        { rank: 1, playerId: 'player9', playerName: 'Iris', score: 700 },
      ];

      mockMongoLeaderboardRepository.getTopN.mockResolvedValue(mockLeaderboard);
      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(90);

      const result = await leaderboardService.getTopN(Region.ASIA, GameMode.CASUAL, 10, 'test');

      expect(result.region).toBe(Region.ASIA);
      expect(result.gameMode).toBe(GameMode.CASUAL);
      expect(mockMongoLeaderboardRepository.getTopN).toHaveBeenCalledWith(Region.ASIA, GameMode.CASUAL, 10);
    });

    it('should query ASIA ranked leaderboard independently', async () => {
      const mockLeaderboard = [
        { rank: 1, playerId: 'player10', playerName: 'Jack', score: 6000 },
      ];

      mockMongoLeaderboardRepository.getTopN.mockResolvedValue(mockLeaderboard);
      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(300);

      const result = await leaderboardService.getTopN(Region.ASIA, GameMode.RANKED, 10, 'test');

      expect(result.region).toBe(Region.ASIA);
      expect(result.gameMode).toBe(GameMode.RANKED);
      expect(mockMongoLeaderboardRepository.getTopN).toHaveBeenCalledWith(Region.ASIA, GameMode.RANKED, 10);
    });
  });

  describe('Cross-contamination Prevention', () => {
    it('should not mix results from different regions', async () => {
      // Mock different results for different regions
      mockMongoLeaderboardRepository.getTopN
        .mockResolvedValueOnce([{ rank: 1, playerId: 'na_player', playerName: 'NA Player', score: 1000 }])
        .mockResolvedValueOnce([{ rank: 1, playerId: 'eu_player', playerName: 'EU Player', score: 2000 }]);

      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(100);

      const naResult = await leaderboardService.getTopN(Region.NA, GameMode.COMPETITIVE, 10, 'test');
      const euResult = await leaderboardService.getTopN(Region.EU, GameMode.COMPETITIVE, 10, 'test');

      expect(naResult.entries[0].playerId).toBe('na_player');
      expect(euResult.entries[0].playerId).toBe('eu_player');
      expect(naResult.region).toBe(Region.NA);
      expect(euResult.region).toBe(Region.EU);
    });

    it('should not mix results from different game modes', async () => {
      // Mock different results for different game modes
      mockMongoLeaderboardRepository.getTopN
        .mockResolvedValueOnce([{ rank: 1, playerId: 'comp_player', playerName: 'Competitive Player', score: 5000 }])
        .mockResolvedValueOnce([{ rank: 1, playerId: 'casual_player', playerName: 'Casual Player', score: 500 }]);

      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(100);

      const compResult = await leaderboardService.getTopN(Region.NA, GameMode.COMPETITIVE, 10, 'test');
      const casualResult = await leaderboardService.getTopN(Region.NA, GameMode.CASUAL, 10, 'test');

      expect(compResult.entries[0].playerId).toBe('comp_player');
      expect(casualResult.entries[0].playerId).toBe('casual_player');
      expect(compResult.gameMode).toBe(GameMode.COMPETITIVE);
      expect(casualResult.gameMode).toBe(GameMode.CASUAL);
    });
  });

  describe('All 9 Combinations', () => {
    it('should handle all 9 leaderboard variants independently', async () => {
      const regions = [Region.NA, Region.EU, Region.ASIA];
      const gameModes = [GameMode.COMPETITIVE, GameMode.CASUAL, GameMode.RANKED];
      
      mockMongoLeaderboardRepository.getTopN.mockResolvedValue([
        { rank: 1, playerId: 'test_player', playerName: 'Test Player', score: 1000 }
      ]);
      mockMongoLeaderboardRepository.getLeaderboardCount.mockResolvedValue(100);

      // Test all combinations
      for (const region of regions) {
        for (const gameMode of gameModes) {
          const result = await leaderboardService.getTopN(region, gameMode, 10, 'test');
          
          expect(result.region).toBe(region);
          expect(result.gameMode).toBe(gameMode);
          expect(result.entries.length).toBeGreaterThan(0);
        }
      }

      // Verify 9 calls were made (3 regions × 3 game modes)
      expect(mockMongoLeaderboardRepository.getTopN).toHaveBeenCalledTimes(9);
    });
  });
});
