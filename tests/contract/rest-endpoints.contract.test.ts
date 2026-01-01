import Joi from 'joi';

describe('REST API Endpoints Contract Tests', () => {
  describe('GET /api/leaderboard/:region/:mode', () => {
    const leaderboardResponseSchema = Joi.object({
      success: Joi.boolean().required(),
      data: Joi.object({
        region: Joi.string().valid('NA', 'EU', 'ASIA').required(),
        gameMode: Joi.string().valid('competitive', 'casual', 'ranked').required(),
        topN: Joi.number().integer().min(1).max(1000).required(),
        entries: Joi.array()
          .items(
            Joi.object({
              playerId: Joi.string().required(),
              playerName: Joi.string().allow('', null).optional(),
              score: Joi.number().integer().min(0).required(),
              rank: Joi.number().integer().min(1).required(),
            })
          )
          .required(),
        totalPlayers: Joi.number().integer().min(0).required(),
        timestamp: Joi.date().iso().required(),
      }).required(),
    }).unknown(false);

    it('should validate correct leaderboard response', () => {
      const validResponse = {
        success: true,
        data: {
          region: 'NA',
          gameMode: 'competitive',
          topN: 10,
          entries: [
            {
              playerId: 'player-1',
              playerName: 'TopPlayer',
              score: 95000,
              rank: 1,
            },
            {
              playerId: 'player-2',
              playerName: 'Runner Up',
              score: 90000,
              rank: 2,
            },
          ],
          totalPlayers: 1000,
          timestamp: new Date().toISOString(),
        },
      };

      const { error } = leaderboardResponseSchema.validate(validResponse);
      expect(error).toBeUndefined();
    });

    it('should validate empty leaderboard response', () => {
      const emptyResponse = {
        success: true,
        data: {
          region: 'EU',
          gameMode: 'casual',
          topN: 10,
          entries: [],
          totalPlayers: 0,
          timestamp: new Date().toISOString(),
        },
      };

      const { error } = leaderboardResponseSchema.validate(emptyResponse);
      expect(error).toBeUndefined();
    });

    it('should require all mandatory response fields', () => {
      const incompleteResponse = {
        success: true,
        data: {
          region: 'NA',
          gameMode: 'competitive',
          entries: [],
        },
      };

      const { error } = leaderboardResponseSchema.validate(incompleteResponse);
      expect(error).toBeDefined();
      expect(error?.message).toContain('topN');
    });

    it('should reject invalid region', () => {
      const invalidResponse = {
        success: true,
        data: {
          region: 'INVALID',
          gameMode: 'competitive',
          topN: 10,
          entries: [],
          totalPlayers: 0,
          timestamp: new Date().toISOString(),
        },
      };

      const { error } = leaderboardResponseSchema.validate(invalidResponse);
      expect(error).toBeDefined();
      expect(error?.message).toContain('must be one of');
    });

    it('should reject invalid game mode', () => {
      const invalidResponse = {
        success: true,
        data: {
          region: 'NA',
          gameMode: 'invalid-mode',
          topN: 10,
          entries: [],
          totalPlayers: 0,
          timestamp: new Date().toISOString(),
        },
      };

      const { error } = leaderboardResponseSchema.validate(invalidResponse);
      expect(error).toBeDefined();
      expect(error?.message).toContain('must be one of');
    });

    it('should reject topN exceeding max (1000)', () => {
      const invalidResponse = {
        success: true,
        data: {
          region: 'NA',
          gameMode: 'competitive',
          topN: 1001,
          entries: [],
          totalPlayers: 0,
          timestamp: new Date().toISOString(),
        },
      };

      const { error } = leaderboardResponseSchema.validate(invalidResponse);
      expect(error).toBeDefined();
      expect(error?.message).toContain('less than or equal to 1000');
    });

    it('should validate entry fields', () => {
      const invalidEntry = {
        success: true,
        data: {
          region: 'NA',
          gameMode: 'competitive',
          topN: 1,
          entries: [
            {
              playerId: 'player-1',
              score: 'not-a-number', // Invalid
              rank: 1,
            },
          ],
          totalPlayers: 1,
          timestamp: new Date().toISOString(),
        },
      };

      const { error } = leaderboardResponseSchema.validate(invalidEntry);
      expect(error).toBeDefined();
      expect(error?.message).toContain('score');
    });

    it('should reject rank less than 1', () => {
      const invalidRank = {
        success: true,
        data: {
          region: 'NA',
          gameMode: 'competitive',
          topN: 1,
          entries: [
            {
              playerId: 'player-1',
              playerName: 'Player One',
              score: 50000,
              rank: 0, // Invalid
            },
          ],
          totalPlayers: 1,
          timestamp: new Date().toISOString(),
        },
      };

      const { error } = leaderboardResponseSchema.validate(invalidRank);
      expect(error).toBeDefined();
      expect(error?.message).toContain('greater than or equal to 1');
    });
  });

  describe('Query Parameters', () => {
    const queryParamsSchema = Joi.object({
      topN: Joi.number().integer().min(1).max(1000).default(10),
      offset: Joi.number().integer().min(0).default(0),
    }).unknown(true);

    it('should accept valid topN parameter', () => {
      const { error } = queryParamsSchema.validate({ topN: 100 });
      expect(error).toBeUndefined();
    });

    it('should use default topN=10 when not provided', () => {
      const { error, value } = queryParamsSchema.validate({});
      expect(error).toBeUndefined();
      expect(value.topN).toBe(10);
    });

    it('should reject topN exceeding max', () => {
      const { error } = queryParamsSchema.validate({ topN: 1001 });
      expect(error).toBeDefined();
    });

    it('should reject negative topN', () => {
      const { error } = queryParamsSchema.validate({ topN: -1 });
      expect(error).toBeDefined();
    });
  });

  describe('Error Response Schema', () => {
    const errorResponseSchema = Joi.object({
      success: Joi.boolean().valid(false).required(),
      error: Joi.object({
        code: Joi.string().required(),
        message: Joi.string().required(),
        details: Joi.any().optional(),
      }).required(),
      timestamp: Joi.date().iso().required(),
    }).unknown(false);

    it('should validate error response format', () => {
      const errorResponse = {
        success: false,
        error: {
          code: 'INVALID_REGION',
          message: 'Region must be one of: NA, EU, ASIA',
        },
        timestamp: new Date().toISOString(),
      };

      const { error } = errorResponseSchema.validate(errorResponse);
      expect(error).toBeUndefined();
    });

    it('should accept optional error details', () => {
      const errorWithDetails = {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request parameters',
          details: {
            topN: 'must be less than or equal to 1000',
          },
        },
        timestamp: new Date().toISOString(),
      };

      const { error } = errorResponseSchema.validate(errorWithDetails);
      expect(error).toBeUndefined();
    });
  });
});
