import { v4 as uuidv4 } from 'uuid';
import { MongoLeaderboardRepository } from '../data-access/mongo-leaderboard.repository';
import { MongoDBRepository } from '../data-access/mongodb.repository';
import { Region } from '../models/player.model';
import { GameMode } from '../models/score.model';
import winston from 'winston';
import {
  scoreUpdateCounter,
  scoreUpdateLatencyHistogram,
  errorCounter,
} from '../config/metrics.config';
import {
  ValidationError,
  DuplicateTransactionError,
  AnomalyDetectedError,
} from '../utils/error.util';

// Score range limits per game mode (from clarifications.md)
const SCORE_RANGES = {
  [GameMode.COMPETITIVE]: { min: 0, max: 100000 },
  [GameMode.CASUAL]: { min: 0, max: 10000 },
  [GameMode.RANKED]: { min: 0, max: 1000000 },
};

export interface IScoreUpdateRequest {
  playerId: string;
  playerName?: string;
  score: number;
  region: Region;
  gameMode: GameMode;
  transactionId: string;
  correlationId?: string;
}

export interface IScoreUpdateResponse {
  success: boolean;
  playerId: string;
  score: number;
  rank: number;
  region: Region;
  gameMode: GameMode;
  timestamp: Date;
}

export class ScoreService {
  constructor(
    private leaderboardRepository: MongoLeaderboardRepository,
    private mongoDBRepository: MongoDBRepository,
    private logger: winston.Logger,
    private websocketService?: any // Optional to avoid circular dependency
  ) {}

  /**
   * Set WebSocket service (to avoid circular dependency during initialization)
   */
  setWebSocketService(websocketService: any): void {
    this.websocketService = websocketService;
  }

  /**
   * Validate score update request
   * Throws ValidationError if invalid
   */
  validateScore(request: IScoreUpdateRequest): void {
    const errors: Record<string, string> = {};

    // Validate playerId
    if (!request.playerId || request.playerId.trim().length === 0) {
      errors.playerId = 'Player ID is required';
    }

    // Validate score
    if (typeof request.score !== 'number' || isNaN(request.score)) {
      errors.score = 'Score must be a valid number';
    } else if (request.score < 0) {
      errors.score = 'Score cannot be negative';
    } else {
      // Check game mode specific range
      const range = SCORE_RANGES[request.gameMode];
      if (range && (request.score < range.min || request.score > range.max)) {
        errors.score = `Score must be between ${range.min} and ${range.max} for ${request.gameMode} mode`;
      }
    }

    // Validate region
    if (!Object.values(Region).includes(request.region)) {
      errors.region = `Region must be one of: ${Object.values(Region).join(', ')}`;
    }

    // Validate gameMode
    if (!Object.values(GameMode).includes(request.gameMode)) {
      errors.gameMode = `Game mode must be one of: ${Object.values(GameMode).join(', ')}`;
    }

    // Validate transactionId
    if (!request.transactionId || request.transactionId.trim().length === 0) {
      errors.transactionId = 'Transaction ID is required for idempotency';
    }

    // Throw if any errors
    if (Object.keys(errors).length > 0) {
      throw new ValidationError('Score validation failed', errors);
    }
  }

  /**
   * Check if transaction ID has already been processed
   */
  async checkDuplicate(transactionId: string): Promise<boolean> {
    try {
      const exists = await this.leaderboardRepository.checkTransactionExists(
        transactionId
      );
      return exists;
    } catch (error) {
      this.logger.error('Failed to check duplicate transaction', {
        error: error instanceof Error ? error.message : String(error),
        transactionId,
      });
      // On error, allow the request to proceed (fail open for availability)
      return false;
    }
  }

  /**
   * Update player score (main business logic)
   * Returns updated rank and confirmation
   */
  async updateScore(
    request: IScoreUpdateRequest
  ): Promise<IScoreUpdateResponse> {
    const startTime = Date.now();

    try {
      // Step 1: Validate input
      this.validateScore(request);

      this.logger.info('Processing score update', {
        playerId: request.playerId,
        score: request.score,
        region: request.region,
        gameMode: request.gameMode,
        transactionId: request.transactionId,
      });

      // Step 2: Check for duplicate transaction
      const isDuplicate = await this.checkDuplicate(request.transactionId);
      if (isDuplicate) {
        errorCounter.inc({ error_type: 'duplicate_transaction' });
        this.logger.warn('Duplicate transaction detected', {
          transactionId: request.transactionId,
        });
        throw new DuplicateTransactionError(
          'Transaction already processed',
          request.transactionId
        );
      }

      // Step 3: Get player's OLD rank (before update) for rank change detection
      const oldRank = await this.leaderboardRepository.getPlayerRank(
        request.region,
        request.gameMode,
        request.playerId
      );

      // Step 4: Get top 10 BEFORE update (to detect changes)
      const topBeforeUpdate = await this.leaderboardRepository.getTopN(
        request.region,
        request.gameMode,
        10
      );

      const now = Date.now();

      // Step 5: Ensure player exists in MongoDB (or create)
      const playerName = request.playerName || 'Unknown';
      if (request.playerName) {
        await this.mongoDBRepository.findOrCreatePlayer({
          playerId: request.playerId,
          playerName: request.playerName,
          region: request.region,
        });
      }

      // Step 5: Add score to MongoDB leaderboard (primary leaderboard)
      const timestamp = now;
      await this.leaderboardRepository.addScore(
        request.region,
        request.gameMode,
        request.playerId,
        playerName,
        request.score,
        timestamp
      );

      // Step 6: Get player's new rank
      const rank = await this.leaderboardRepository.getPlayerRank(
        request.region,
        request.gameMode,
        request.playerId
      );

      if (rank === null) {
        throw new Error('Failed to retrieve rank after score update');
      }

      // Step 6.5: Detect rank change and notify player if changed
      if (oldRank !== null && oldRank !== rank && this.websocketService) {
        this.logger.info('Player rank changed, sending notification', {
          playerId: request.playerId,
          oldRank,
          newRank: rank,
          region: request.region,
          gameMode: request.gameMode,
        });

        // Emit rank-update event to specific player (using playerId as room)
        this.websocketService.notifyRankChange(
          request.playerId,
          oldRank,
          rank,
          request.region,
          request.gameMode
        );
      }

      // Step 7: Get top 10 AFTER update (to detect changes)
      const topAfterUpdate = await this.leaderboardRepository.getTopN(
        request.region,
        request.gameMode,
        10
      );

      // Step 8: Detect if top 10 changed and trigger broadcast
      const top10Changed = this.hasTop10Changed(topBeforeUpdate, topAfterUpdate);

      if (top10Changed && this.websocketService) {
        // Get total player count
        const totalPlayers = await this.leaderboardRepository.getLeaderboardCount(
          request.region,
          request.gameMode
        );

        // Broadcast update to subscribers
        this.websocketService.broadcastLeaderboardUpdate(
          request.region,
          request.gameMode,
          topAfterUpdate,
          totalPlayers
        );

        this.logger.info('Top 10 changed, broadcast triggered', {
          region: request.region,
          gameMode: request.gameMode,
          playerId: request.playerId,
          newRank: rank,
        });
      }

      // Step 9: Store transaction ID in MongoDB (prevent duplicates)
      const scoreId = uuidv4();
      await this.leaderboardRepository.recordTransaction(
        request.transactionId,
        request.playerId,
        scoreId
      );

      // Step 10: Save score to MongoDB (backup and analytics)
      await this.mongoDBRepository.saveScore({
        scoreId,
        playerId: request.playerId,
        score: request.score,
        region: request.region,
        gameMode: request.gameMode,
        timestamp: new Date(timestamp),
        transactionId: request.transactionId,
      });

      // Step 11: Record metrics
      const latency = Date.now() - startTime;
      scoreUpdateLatencyHistogram.observe(
        { region: request.region, gameMode: request.gameMode },
        latency
      );
      scoreUpdateCounter.inc({
        region: request.region,
        gameMode: request.gameMode,
        status: 'success',
      });

      this.logger.info('Score update completed successfully', {
        playerId: request.playerId,
        score: request.score,
        rank,
        latency: `${latency}ms`,
      });

      return {
        success: true,
        playerId: request.playerId,
        score: request.score,
        rank,
        region: request.region,
        gameMode: request.gameMode,
        timestamp: new Date(timestamp),
      };
    } catch (error) {
      const latency = Date.now() - startTime;
      scoreUpdateLatencyHistogram.observe(
        { region: request.region, gameMode: request.gameMode },
        latency
      );

      if (
        error instanceof ValidationError ||
        error instanceof DuplicateTransactionError ||
        error instanceof AnomalyDetectedError
      ) {
        // Expected errors, already logged
        throw error;
      }

      errorCounter.inc({ error_type: 'score_update_failed' });
      this.logger.error('Score update failed', {
        error: error instanceof Error ? error.message : String(error),
        playerId: request.playerId,
        transactionId: request.transactionId,
      });

      throw error;
    }
  }

  /**
   * Check if top 10 leaderboard changed
   */
  private hasTop10Changed(
    before: Array<{ rank: number; playerId: string; score: number }>,
    after: Array<{ rank: number; playerId: string; score: number }>
  ): boolean {
    if (before.length !== after.length) {
      return true;
    }

    for (let i = 0; i < before.length; i++) {
      if (
        before[i].playerId !== after[i].playerId ||
        before[i].score !== after[i].score
      ) {
        return true;
      }
    }

    return false;
  }
}
