import { ScoreService } from '../../../src/services/score.service';
import { MongoLeaderboardRepository } from '../../../src/data-access/mongo-leaderboard.repository';
import { MongoDBRepository } from '../../../src/data-access/mongodb.repository';
import { Region } from '../../../src/models/player.model';
import { GameMode } from '../../../src/models/score.model';
import { ValidationError, DuplicateTransactionError } from '../../../src/utils/error.util';
import winston from 'winston';

// Mock metrics
jest.mock('../../../src/config/metrics.config');

describe('Score Service', () => {
  let scoreService: ScoreService;
  let mockLeaderboardRepository: jest.Mocked<MongoLeaderboardRepository>;
  let mockMongoRepository: jest.Mocked<MongoDBRepository>;
  let mockLogger: jest.Mocked<winston.Logger>;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Create mock repositories
    mockLeaderboardRepository = {
      getPlayerRank: jest.fn(),
      getTopN: jest.fn(),
      getLeaderboardCount: jest.fn(),
      addScore: jest.fn(),
      checkTransactionExists: jest.fn(),
      recordTransaction: jest.fn(),
    } as any;
    
    mockMongoRepository = {
      findOrCreatePlayer: jest.fn(),
      saveScore: jest.fn(),
    } as any;
    
    mockLogger = {
      info: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
    } as any;
    
    scoreService = new ScoreService(
      mockLeaderboardRepository,
      mockMongoRepository,
      mockLogger
    );
  });

  describe('validateScore', () => {
    it('should accept valid competitive score', () => {
      const scoreData = {
        playerId: 'player-123',
        score: 50000,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-123',
      };

      expect(() => {
        scoreService.validateScore(scoreData);
      }).not.toThrow();
    });

    it('should reject score exceeding competitive mode limit (100k)', () => {
      const scoreData = {
        playerId: 'player-123',
        score: 150000,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-123',
      };

      expect(() => {
        scoreService.validateScore(scoreData);
      }).toThrow(ValidationError);
    });

    it('should reject score exceeding casual mode limit (10k)', () => {
      const scoreData = {
        playerId: 'player-123',
        score: 15000,
        region: Region.EU,
        gameMode: GameMode.CASUAL,
        transactionId: 'txn-123',
      };

      expect(() => {
        scoreService.validateScore(scoreData);
      }).toThrow(ValidationError);
    });

    it('should accept max valid ranked score (1M)', () => {
      const scoreData = {
        playerId: 'player-123',
        score: 1000000,
        region: Region.ASIA,
        gameMode: GameMode.RANKED,
        transactionId: 'txn-123',
      };

      expect(() => {
        scoreService.validateScore(scoreData);
      }).not.toThrow();
    });

    it('should reject negative score', () => {
      const scoreData = {
        playerId: 'player-123',
        score: -100,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-123',
      };

      expect(() => {
        scoreService.validateScore(scoreData);
      }).toThrow(ValidationError);
    });

    it('should reject missing playerId', () => {
      const scoreData = {
        playerId: '',
        score: 50000,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-123',
      };

      expect(() => {
        scoreService.validateScore(scoreData);
      }).toThrow(ValidationError);
    });

    it('should reject missing transactionId', () => {
      const scoreData = {
        playerId: 'player-123',
        score: 50000,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: '',
      };

      expect(() => {
        scoreService.validateScore(scoreData);
      }).toThrow(ValidationError);
    });
  });

  describe('updateScore', () => {
    it('should successfully update score and return rank', async () => {
      // Mock repository responses
      mockLeaderboardRepository.checkTransactionExists.mockResolvedValue(false);
      mockLeaderboardRepository.getPlayerRank.mockResolvedValue(null).mockResolvedValueOnce(null).mockResolvedValueOnce(42);
      mockLeaderboardRepository.getTopNWithPlayerNames.mockResolvedValue([]);
      mockLeaderboardRepository.addScore.mockResolvedValue(undefined);
      mockLeaderboardRepository.setTransactionId.mockResolvedValue(undefined);
      mockLeaderboardRepository.getTotalPlayers.mockResolvedValue(100);
      mockMongoRepository.checkTransactionExists.mockResolvedValue(false);
      mockMongoRepository.saveScore.mockResolvedValue({} as any);

      const result = await scoreService.updateScore({
        playerId: 'player-123',
        score: 50000,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-test',
      });

      expect(result.success).toBe(true);
      expect(result.rank).toBe(42);
    });

    it('should detect duplicate transaction', async () => {
      mockLeaderboardRepository.checkTransactionExists.mockResolvedValue(true);
      
      await expect(scoreService.updateScore({
        playerId: 'player-123',
        score: 50000,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-duplicate',
      })).rejects.toThrow(DuplicateTransactionError);
    });

    it('should handle MongoDB unavailable gracefully', async () => {
      mockLeaderboardRepository.checkTransactionExists.mockRejectedValue(new Error('MongoDB unavailable'));
      mockMongoRepository.checkTransactionExists.mockResolvedValue(false);
      mockLeaderboardRepository.getPlayerRank.mockResolvedValue(null).mockResolvedValueOnce(null).mockResolvedValueOnce(1);
      mockLeaderboardRepository.getTopNWithPlayerNames.mockResolvedValue([]);
      mockLeaderboardRepository.addScore.mockResolvedValue(undefined);
      mockLeaderboardRepository.setTransactionId.mockResolvedValue(undefined);
      mockLeaderboardRepository.getTotalPlayers.mockResolvedValue(100);
      mockMongoRepository.saveScore.mockResolvedValue({} as any);

      const result = await scoreService.updateScore({
        playerId: 'player-123',
        score: 50000,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-test-2',
      });

      expect(result.success).toBe(true);
    });
  });

  describe('checkDuplicate', () => {
    it('should return false for new transactionId', async () => {
      mockLeaderboardRepository.checkTransactionExists.mockResolvedValue(false);
      mockMongoRepository.checkTransactionExists.mockResolvedValue(false);
      
      const isDuplicate = await scoreService.checkDuplicate('txn-new');
      expect(isDuplicate).toBe(false);
    });

    it('should return true for existing transactionId', async () => {
      mockLeaderboardRepository.checkTransactionExists.mockResolvedValue(true);
      
      const isDuplicate = await scoreService.checkDuplicate('txn-exists');
      expect(isDuplicate).toBe(true);
    });
  });
});
