import Joi from 'joi';

describe('WebSocket Events Contract Tests', () => {
  describe('score-update event', () => {
    const scoreUpdateSchema = Joi.object({
      playerId: Joi.string().required(),
      score: Joi.number().integer().min(0).required(),
      region: Joi.string().valid('NA', 'EU', 'ASIA').required(),
      gameMode: Joi.string().valid('competitive', 'casual', 'ranked').required(),
      transactionId: Joi.string().required(),
    }).unknown(false);

    it('should validate correct score-update payload', () => {
      const validPayload = {
        playerId: 'player-123',
        score: 50000,
        region: 'NA',
        gameMode: 'competitive',
        transactionId: 'txn-uuid-123',
      };

      const { error } = scoreUpdateSchema.validate(validPayload);
      expect(error).toBeUndefined();
    });

    it('should reject score-update with missing playerId', () => {
      const invalidPayload = {
        score: 50000,
        region: 'NA',
        gameMode: 'competitive',
        transactionId: 'txn-uuid-123',
      };

      const { error } = scoreUpdateSchema.validate(invalidPayload);
      expect(error).toBeDefined();
      expect(error?.message).toContain('playerId');
    });

    it('should reject score-update with negative score', () => {
      const invalidPayload = {
        playerId: 'player-123',
        score: -100,
        region: 'NA',
        gameMode: 'competitive',
        transactionId: 'txn-uuid-123',
      };

      const { error } = scoreUpdateSchema.validate(invalidPayload);
      expect(error).toBeDefined();
      expect(error?.message).toContain('greater than or equal to 0');
    });

    it('should reject score-update with invalid region', () => {
      const invalidPayload = {
        playerId: 'player-123',
        score: 50000,
        region: 'INVALID',
        gameMode: 'competitive',
        transactionId: 'txn-uuid-123',
      };

      const { error } = scoreUpdateSchema.validate(invalidPayload);
      expect(error).toBeDefined();
      expect(error?.message).toContain('must be one of');
    });

    it('should reject score-update with invalid gameMode', () => {
      const invalidPayload = {
        playerId: 'player-123',
        score: 50000,
        region: 'NA',
        gameMode: 'invalid-mode',
        transactionId: 'txn-uuid-123',
      };

      const { error } = scoreUpdateSchema.validate(invalidPayload);
      expect(error).toBeDefined();
      expect(error?.message).toContain('must be one of');
    });

    it('should reject score-update with missing transactionId', () => {
      const invalidPayload = {
        playerId: 'player-123',
        score: 50000,
        region: 'NA',
        gameMode: 'competitive',
      };

      const { error } = scoreUpdateSchema.validate(invalidPayload);
      expect(error).toBeDefined();
      expect(error?.message).toContain('transactionId');
    });

    it('should reject score-update with extra fields', () => {
      const invalidPayload = {
        playerId: 'player-123',
        score: 50000,
        region: 'NA',
        gameMode: 'competitive',
        transactionId: 'txn-uuid-123',
        extraField: 'not allowed',
      };

      const { error } = scoreUpdateSchema.validate(invalidPayload);
      expect(error).toBeDefined();
      expect(error?.message).toContain('not allowed');
    });
  });

  describe('score-ack response', () => {
    const scoreAckSchema = Joi.object({
      success: Joi.boolean().required(),
      playerId: Joi.string().required(),
      score: Joi.number().integer().required(),
      rank: Joi.number().integer().min(1).required(),
      region: Joi.string().valid('NA', 'EU', 'ASIA').required(),
      gameMode: Joi.string().valid('competitive', 'casual', 'ranked').required(),
      timestamp: Joi.date().iso().required(),
    }).unknown(false);

    it('should validate correct score-ack response', () => {
      const validResponse = {
        success: true,
        playerId: 'player-123',
        score: 50000,
        rank: 42,
        region: 'NA',
        gameMode: 'competitive',
        timestamp: new Date().toISOString(),
      };

      const { error } = scoreAckSchema.validate(validResponse);
      expect(error).toBeUndefined();
    });

    it('should require all mandatory fields in score-ack', () => {
      const incompleteResponse = {
        success: true,
        playerId: 'player-123',
      };

      const { error } = scoreAckSchema.validate(incompleteResponse);
      expect(error).toBeDefined();
    });

    it('should validate rank is at least 1', () => {
      const invalidResponse = {
        success: true,
        playerId: 'player-123',
        score: 50000,
        rank: 0,
        region: 'NA',
        gameMode: 'competitive',
        timestamp: new Date().toISOString(),
      };

      const { error } = scoreAckSchema.validate(invalidResponse);
      expect(error).toBeDefined();
      expect(error?.message).toContain('greater than or equal to 1');
    });
  });

  describe('query-leaderboard event', () => {
    const queryLeaderboardRequestSchema = Joi.object({
      region: Joi.string().valid('NA', 'EU', 'ASIA').required(),
      gameMode: Joi.string().valid('competitive', 'casual', 'ranked').required(),
      topN: Joi.number().integer().min(1).max(1000).default(10),
    }).unknown(false);

    const leaderboardResponseSchema = Joi.object({
      success: Joi.boolean().required(),
      region: Joi.string().valid('NA', 'EU', 'ASIA').required(),
      gameMode: Joi.string().valid('competitive', 'casual', 'ranked').required(),
      topN: Joi.number().integer().required(),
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
    }).unknown(false);

    it('should validate correct query-leaderboard request', () => {
      const validRequest = {
        region: 'NA',
        gameMode: 'competitive',
        topN: 10,
      };

      const { error } = queryLeaderboardRequestSchema.validate(validRequest);
      expect(error).toBeUndefined();
    });

    it('should use default topN=10 when not provided', () => {
      const request = {
        region: 'EU',
        gameMode: 'casual',
      };

      const { error, value } = queryLeaderboardRequestSchema.validate(request);
      expect(error).toBeUndefined();
      expect(value.topN).toBe(10);
    });

    it('should reject query without region', () => {
      const invalidRequest = {
        gameMode: 'competitive',
        topN: 10,
      };

      const { error } = queryLeaderboardRequestSchema.validate(invalidRequest);
      expect(error).toBeDefined();
      expect(error?.message).toContain('region');
    });

    it('should reject query without gameMode', () => {
      const invalidRequest = {
        region: 'NA',
        topN: 10,
      };

      const { error } = queryLeaderboardRequestSchema.validate(invalidRequest);
      expect(error).toBeDefined();
      expect(error?.message).toContain('gameMode');
    });

    it('should reject topN exceeding max (1000)', () => {
      const invalidRequest = {
        region: 'NA',
        gameMode: 'competitive',
        topN: 1001,
      };

      const { error } = queryLeaderboardRequestSchema.validate(invalidRequest);
      expect(error).toBeDefined();
      expect(error?.message).toContain('less than or equal to 1000');
    });

    it('should validate correct leaderboard response', () => {
      const validResponse = {
        success: true,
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
        ],
        totalPlayers: 1000,
        timestamp: new Date().toISOString(),
      };

      const { error } = leaderboardResponseSchema.validate(validResponse);
      expect(error).toBeUndefined();
    });

    it('should validate empty leaderboard response', () => {
      const emptyResponse = {
        success: true,
        region: 'ASIA',
        gameMode: 'ranked',
        topN: 10,
        entries: [],
        totalPlayers: 0,
        timestamp: new Date().toISOString(),
      };

      const { error } = leaderboardResponseSchema.validate(emptyResponse);
      expect(error).toBeUndefined();
    });
  });

  describe('subscribe-leaderboard event', () => {
    const subscribeLeaderboardSchema = Joi.object({
      region: Joi.string().valid('NA', 'EU', 'ASIA').required(),
      gameMode: Joi.string().valid('competitive', 'casual', 'ranked').required(),
    }).unknown(false);

    const subscribeAcknowledgmentSchema = Joi.object({
      success: Joi.boolean().required(),
      region: Joi.string().valid('NA', 'EU', 'ASIA').required(),
      gameMode: Joi.string().valid('competitive', 'casual', 'ranked').required(),
      currentLeaderboard: Joi.object({
        entries: Joi.array()
          .items(
            Joi.object({
              rank: Joi.number().integer().min(1).required(),
              playerId: Joi.string().required(),
              playerName: Joi.string().allow(null).required(),
              score: Joi.number().integer().min(0).required(),
            })
          )
          .required(),
        totalPlayers: Joi.number().integer().min(0).required(),
        timestamp: Joi.string().isoDate().required(),
      }).required(),
    }).unknown(false);

    const leaderboardUpdateSchema = Joi.object({
      event: Joi.string().valid('leaderboard-update').required(),
      region: Joi.string().valid('NA', 'EU', 'ASIA').required(),
      gameMode: Joi.string().valid('competitive', 'casual', 'ranked').required(),
      entries: Joi.array()
        .items(
          Joi.object({
            rank: Joi.number().integer().min(1).required(),
            playerId: Joi.string().required(),
            playerName: Joi.string().allow(null).required(),
            score: Joi.number().integer().min(0).required(),
          })
        )
        .required(),
      totalPlayers: Joi.number().integer().min(0).required(),
      timestamp: Joi.string().isoDate().required(),
    }).unknown(false);

    it('should validate correct subscribe-leaderboard request', () => {
      const validRequest = {
        region: 'NA',
        gameMode: 'competitive',
      };

      const { error } = subscribeLeaderboardSchema.validate(validRequest);
      expect(error).toBeUndefined();
    });

    it('should reject subscribe-leaderboard with missing region', () => {
      const invalidRequest = {
        gameMode: 'competitive',
      };

      const { error } = subscribeLeaderboardSchema.validate(invalidRequest);
      expect(error).toBeDefined();
      expect(error?.message).toContain('region');
    });

    it('should reject subscribe-leaderboard with missing gameMode', () => {
      const invalidRequest = {
        region: 'NA',
      };

      const { error } = subscribeLeaderboardSchema.validate(invalidRequest);
      expect(error).toBeDefined();
      expect(error?.message).toContain('gameMode');
    });

    it('should reject subscribe-leaderboard with invalid region', () => {
      const invalidRequest = {
        region: 'INVALID',
        gameMode: 'competitive',
      };

      const { error } = subscribeLeaderboardSchema.validate(invalidRequest);
      expect(error).toBeDefined();
      expect(error?.message).toContain('must be one of');
    });

    it('should reject subscribe-leaderboard with invalid gameMode', () => {
      const invalidRequest = {
        region: 'NA',
        gameMode: 'invalid',
      };

      const { error } = subscribeLeaderboardSchema.validate(invalidRequest);
      expect(error).toBeDefined();
      expect(error?.message).toContain('must be one of');
    });

    it('should validate correct subscribe acknowledgment', () => {
      const validAcknowledgment = {
        success: true,
        region: 'NA',
        gameMode: 'competitive',
        currentLeaderboard: {
          entries: [
            {
              rank: 1,
              playerId: 'player-123',
              playerName: 'Player One',
              score: 50000,
            },
          ],
          totalPlayers: 100,
          timestamp: new Date().toISOString(),
        },
      };

      const { error } =
        subscribeAcknowledgmentSchema.validate(validAcknowledgment);
      expect(error).toBeUndefined();
    });

    it('should validate subscribe acknowledgment with empty leaderboard', () => {
      const validAcknowledgment = {
        success: true,
        region: 'ASIA',
        gameMode: 'ranked',
        currentLeaderboard: {
          entries: [],
          totalPlayers: 0,
          timestamp: new Date().toISOString(),
        },
      };

      const { error } =
        subscribeAcknowledgmentSchema.validate(validAcknowledgment);
      expect(error).toBeUndefined();
    });

    it('should validate correct leaderboard-update broadcast', () => {
      const validBroadcast = {
        event: 'leaderboard-update',
        region: 'EU',
        gameMode: 'casual',
        entries: [
          {
            rank: 1,
            playerId: 'player-456',
            playerName: 'Player Two',
            score: 30000,
          },
          {
            rank: 2,
            playerId: 'player-789',
            playerName: 'Player Three',
            score: 25000,
          },
        ],
        totalPlayers: 50,
        timestamp: new Date().toISOString(),
      };

      const { error } = leaderboardUpdateSchema.validate(validBroadcast);
      expect(error).toBeUndefined();
    });

    it('should validate leaderboard-update with empty entries', () => {
      const validBroadcast = {
        event: 'leaderboard-update',
        region: 'ASIA',
        gameMode: 'ranked',
        entries: [],
        totalPlayers: 0,
        timestamp: new Date().toISOString(),
      };

      const { error } = leaderboardUpdateSchema.validate(validBroadcast);
      expect(error).toBeUndefined();
    });

    it('should reject leaderboard-update with missing event field', () => {
      const invalidBroadcast = {
        region: 'NA',
        gameMode: 'competitive',
        entries: [],
        totalPlayers: 0,
        timestamp: new Date().toISOString(),
      };

      const { error } = leaderboardUpdateSchema.validate(invalidBroadcast);
      expect(error).toBeDefined();
      expect(error?.message).toContain('event');
    });

    it('should reject leaderboard-update with invalid rank', () => {
      const invalidBroadcast = {
        event: 'leaderboard-update',
        region: 'NA',
        gameMode: 'competitive',
        entries: [
          {
            rank: 0,
            playerId: 'player-123',
            playerName: 'Player One',
            score: 50000,
          },
        ],
        totalPlayers: 1,
        timestamp: new Date().toISOString(),
      };

      const { error } = leaderboardUpdateSchema.validate(invalidBroadcast);
      expect(error).toBeDefined();
      expect(error?.message).toContain('greater than or equal to 1');
    });
  });
});
