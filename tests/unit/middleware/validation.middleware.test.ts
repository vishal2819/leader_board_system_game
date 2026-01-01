import { Request, Response, NextFunction } from 'express';
import {
  validateScoreUpdate,
  validateLeaderboardQuery,
} from '../../../src/middleware/validation.middleware';
import { ValidationError } from '../../../src/utils/error.util';
import { Region } from '../../../src/models/player.model';
import { GameMode } from '../../../src/models/score.model';

describe('Validation Middleware', () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockReq = {
      body: {},
      params: {},
      query: {},
    };
    mockRes = {};
    mockNext = jest.fn();
  });

  describe('validateScoreUpdate', () => {
    it('should pass validation for valid competitive score', () => {
      mockReq.body = {
        playerId: 'player-123',
        score: 50000,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-123',
      };

      validateScoreUpdate(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith();
      expect(mockNext).toHaveBeenCalledTimes(1);
    });

    it('should pass validation for valid casual score', () => {
      mockReq.body = {
        playerId: 'player-123',
        score: 5000,
        region: Region.EU,
        gameMode: GameMode.CASUAL,
        transactionId: 'txn-123',
      };

      validateScoreUpdate(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith();
    });

    it('should pass validation for valid ranked score', () => {
      mockReq.body = {
        playerId: 'player-123',
        score: 500000,
        region: Region.ASIA,
        gameMode: GameMode.RANKED,
        transactionId: 'txn-123',
      };

      validateScoreUpdate(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith();
    });

    it('should reject empty playerId', () => {
      mockReq.body = {
        playerId: '',
        score: 100,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-123',
      };

      validateScoreUpdate(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.any(ValidationError));
      const error = (mockNext as jest.Mock).mock.calls[0][0] as ValidationError;
      expect(error.errors.playerId).toBeDefined();
    });

    it('should reject negative score', () => {
      mockReq.body = {
        playerId: 'player-123',
        score: -100,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-123',
      };

      validateScoreUpdate(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    it('should reject invalid region', () => {
      mockReq.body = {
        playerId: 'player-123',
        score: 100,
        region: 'INVALID',
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-123',
      };

      validateScoreUpdate(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.any(ValidationError));
      const error = (mockNext as jest.Mock).mock.calls[0][0] as ValidationError;
      expect(error.errors.region).toContain('NA, EU, ASIA');
    });

    it('should reject invalid gameMode', () => {
      mockReq.body = {
        playerId: 'player-123',
        score: 100,
        region: Region.NA,
        gameMode: 'invalid-mode',
        transactionId: 'txn-123',
      };

      validateScoreUpdate(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    it('should reject score exceeding competitive mode limit', () => {
      mockReq.body = {
        playerId: 'player-123',
        score: 150000, // Max is 100000 for competitive
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        transactionId: 'txn-123',
      };

      validateScoreUpdate(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.any(ValidationError));
      const error = (mockNext as jest.Mock).mock.calls[0][0] as ValidationError;
      expect(error.errors.score).toContain('0 and 100000');
    });

    it('should reject score exceeding casual mode limit', () => {
      mockReq.body = {
        playerId: 'player-123',
        score: 15000, // Max is 10000 for casual
        region: Region.NA,
        gameMode: GameMode.CASUAL,
        transactionId: 'txn-123',
      };

      validateScoreUpdate(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.any(ValidationError));
      const error = (mockNext as jest.Mock).mock.calls[0][0] as ValidationError;
      expect(error.errors.score).toContain('0 and 10000');
    });

    it('should reject missing transactionId', () => {
      mockReq.body = {
        playerId: 'player-123',
        score: 100,
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
      };

      validateScoreUpdate(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.any(ValidationError));
    });
  });

  describe('validateLeaderboardQuery', () => {
    it('should pass validation for valid query', () => {
      mockReq.params = {
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
      };
      mockReq.query = {
        limit: '50',
      };

      validateLeaderboardQuery(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith();
      expect(mockReq.params).toMatchObject({
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
        limit: 50,
      });
    });

    it('should use default limit if not provided', () => {
      mockReq.params = {
        region: Region.EU,
        gameMode: GameMode.CASUAL,
      };

      validateLeaderboardQuery(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith();
      expect(mockReq.params.limit).toBe(100);
    });

    it('should reject invalid region', () => {
      mockReq.params = {
        region: 'INVALID',
        gameMode: GameMode.COMPETITIVE,
      };

      validateLeaderboardQuery(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    it('should reject limit exceeding max', () => {
      mockReq.params = {
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
      };
      mockReq.query = {
        limit: '2000', // Max is 1000
      };

      validateLeaderboardQuery(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    it('should reject limit less than min', () => {
      mockReq.params = {
        region: Region.NA,
        gameMode: GameMode.COMPETITIVE,
      };
      mockReq.query = {
        limit: '0',
      };

      validateLeaderboardQuery(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalledWith(expect.any(ValidationError));
    });
  });
});
