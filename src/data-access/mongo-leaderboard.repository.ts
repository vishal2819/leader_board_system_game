import winston from 'winston';
import {
  LeaderboardEntry,
  Transaction,
  RateLimit,
} from '../models/leaderboard.model';
import { Region } from '../models/player.model';
import { GameMode } from '../models/score.model';
import {
  queryLatencyHistogram,
  dbOperationLatencyHistogram,
} from '../config/metrics.config';

export interface ILeaderboardEntryResult {
  playerId: string;
  playerName: string;
  score: number;
  rank: number;
}

export class MongoLeaderboardRepository {
  private logger: winston.Logger;

  constructor(logger: winston.Logger) {
    this.logger = logger;
  }

  /**
   * Add or update player score in MongoDB leaderboard
   * Uses upsert to update existing entry or create new one
   */
  async addScore(
    region: Region,
    gameMode: GameMode,
    playerId: string,
    playerName: string,
    score: number,
    timestamp: number = Date.now()
  ): Promise<void> {
    const timer = dbOperationLatencyHistogram.startTimer({
      operation: 'mongo_leaderboard_upsert',
    });

    try {
      await LeaderboardEntry.findOneAndUpdate(
        { region, gameMode, playerId },
        {
          $set: {
            playerName,
            score,
            timestamp: new Date(timestamp),
          },
        },
        {
          upsert: true,
          new: true,
        }
      );

      this.logger.debug('Score added to MongoDB leaderboard', {
        region,
        gameMode,
        playerId,
        score,
      });
    } catch (error) {
      this.logger.error('Failed to add score to MongoDB leaderboard', {
        error,
        region,
        gameMode,
        playerId,
      });
      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Get player's rank in leaderboard
   * Counts players with higher scores or same score but earlier timestamp
   */
  async getPlayerRank(
    region: Region,
    gameMode: GameMode,
    playerId: string
  ): Promise<number | null> {
    const timer = queryLatencyHistogram.startTimer({
      operation: 'mongo_get_player_rank',
    });

    try {
      const playerEntry = await LeaderboardEntry.findOne({
        region,
        gameMode,
        playerId,
      });

      if (!playerEntry) {
        this.logger.debug('Player not found in leaderboard', {
          region,
          gameMode,
          playerId,
        });
        return null;
      }

      // Count players with higher scores
      const higherScoreCount = await LeaderboardEntry.countDocuments({
        region,
        gameMode,
        $or: [
          { score: { $gt: playerEntry.score } },
          {
            score: playerEntry.score,
            timestamp: { $lt: playerEntry.timestamp },
          },
        ],
      });

      const rank = higherScoreCount + 1;

      this.logger.debug('Player rank calculated', {
        region,
        gameMode,
        playerId,
        rank,
      });

      return rank;
    } catch (error) {
      this.logger.error('Failed to get player rank', {
        error,
        region,
        gameMode,
        playerId,
      });
      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Get top N players from leaderboard
   * Uses optimized compound index for fast sorted queries
   */
  async getTopN(
    region: Region,
    gameMode: GameMode,
    limit: number = 10
  ): Promise<ILeaderboardEntryResult[]> {
    const timer = queryLatencyHistogram.startTimer({
      operation: 'mongo_get_top_n',
    });

    try {
      const entries = await LeaderboardEntry.find({ region, gameMode })
        .sort({ score: -1, timestamp: 1 }) // Descending score, ascending timestamp for tiebreaker
        .limit(limit)
        .select('playerId playerName score')
        .lean()
        .exec();

      const results: ILeaderboardEntryResult[] = entries.map((entry, index) => ({
        playerId: entry.playerId,
        playerName: entry.playerName,
        score: entry.score,
        rank: index + 1,
      }));

      this.logger.debug('Retrieved top N from leaderboard', {
        region,
        gameMode,
        limit,
        count: results.length,
      });

      return results;
    } catch (error) {
      this.logger.error('Failed to get top N from leaderboard', {
        error,
        region,
        gameMode,
        limit,
      });
      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Get leaderboard entries around a specific player (context view)
   */
  async getPlayerContext(
    region: Region,
    gameMode: GameMode,
    playerId: string,
    context: number = 5
  ): Promise<ILeaderboardEntryResult[]> {
    try {
      const playerEntry = await LeaderboardEntry.findOne({
        region,
        gameMode,
        playerId,
      });

      if (!playerEntry) {
        return [];
      }

      // Get players above
      const playersAbove = await LeaderboardEntry.find({
        region,
        gameMode,
        $or: [
          { score: { $gt: playerEntry.score } },
          {
            score: playerEntry.score,
            timestamp: { $lt: playerEntry.timestamp },
          },
        ],
      })
        .sort({ score: -1, timestamp: 1 })
        .limit(context)
        .select('playerId playerName score')
        .lean()
        .exec();

      // Get players below
      const playersBelow = await LeaderboardEntry.find({
        region,
        gameMode,
        $or: [
          { score: { $lt: playerEntry.score } },
          {
            score: playerEntry.score,
            timestamp: { $gt: playerEntry.timestamp },
          },
        ],
      })
        .sort({ score: -1, timestamp: 1 })
        .limit(context)
        .select('playerId playerName score')
        .lean()
        .exec();

      // Combine and calculate ranks
      const allEntries = [...playersAbove.reverse(), playerEntry, ...playersBelow];
      const startRank = playersAbove.length + 1 - context;

      return allEntries.map((entry, index) => ({
        playerId: entry.playerId,
        playerName: entry.playerName,
        score: entry.score,
        rank: startRank + index,
      }));
    } catch (error) {
      this.logger.error('Failed to get player context', {
        error,
        region,
        gameMode,
        playerId,
      });
      throw error;
    }
  }

  /**
   * Check if transaction ID already exists (for idempotency)
   */
  async checkTransactionExists(transactionId: string): Promise<boolean> {
    try {
      const transaction = await Transaction.findOne({ transactionId });
      return !!transaction;
    } catch (error) {
      this.logger.error('Failed to check transaction', { error, transactionId });
      throw error;
    }
  }

  /**
   * Record transaction for idempotency (1 hour TTL)
   */
  async recordTransaction(
    transactionId: string,
    playerId: string,
    scoreId: string
  ): Promise<void> {
    try {
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour from now

      await Transaction.create({
        transactionId,
        playerId,
        scoreId,
        createdAt: new Date(),
        expiresAt,
      });

      this.logger.debug('Transaction recorded', { transactionId, playerId });
    } catch (error: any) {
      // Ignore duplicate key errors (transaction already exists)
      if (error.code === 11000) {
        this.logger.warn('Duplicate transaction detected', { transactionId });
        return;
      }
      this.logger.error('Failed to record transaction', { error, transactionId });
      throw error;
    }
  }

  /**
   * Check and update rate limit (MongoDB-based rate limiting)
   * Returns true if rate limit exceeded
   */
  async checkRateLimit(
    playerId: string,
    maxRequests: number = 100,
    windowMs: number = 60000
  ): Promise<boolean> {
    try {
      const now = new Date();
      const windowStart = new Date(now.getTime() - windowMs);

      const rateLimit = await RateLimit.findOne({
        playerId,
        windowStart: { $gte: windowStart },
      });

      if (!rateLimit) {
        // Create new rate limit entry
        await RateLimit.create({
          playerId,
          requestCount: 1,
          windowStart: now,
          expiresAt: new Date(now.getTime() + windowMs),
        });
        return false;
      }

      if (rateLimit.requestCount >= maxRequests) {
        this.logger.warn('Rate limit exceeded', { playerId, count: rateLimit.requestCount });
        return true;
      }

      // Increment request count
      await RateLimit.updateOne({ playerId }, { $inc: { requestCount: 1 } });
      return false;
    } catch (error) {
      this.logger.error('Failed to check rate limit', { error, playerId });
      // On error, allow the request (fail open)
      return false;
    }
  }

  /**
   * Clear leaderboard for a specific region/gameMode (used for resets)
   */
  async clearLeaderboard(region: Region, gameMode: GameMode): Promise<void> {
    try {
      await LeaderboardEntry.deleteMany({ region, gameMode });
      this.logger.info('Leaderboard cleared', { region, gameMode });
    } catch (error) {
      this.logger.error('Failed to clear leaderboard', { error, region, gameMode });
      throw error;
    }
  }

  /**
   * Get total count of entries in a leaderboard
   */
  async getLeaderboardCount(region: Region, gameMode: GameMode): Promise<number> {
    try {
      return await LeaderboardEntry.countDocuments({ region, gameMode });
    } catch (error) {
      this.logger.error('Failed to get leaderboard count', { error, region, gameMode });
      throw error;
    }
  }

  /**
   * Set TTL for leaderboard entries (for daily reset)
   * Updates the timestamp field which is used by TTL index
   */
  async setLeaderboardTTL(
    region: Region,
    gameMode: GameMode,
    expiryTime: Date
  ): Promise<void> {
    try {
      // MongoDB TTL indexes work on a per-document basis
      // We can't set a custom TTL per query, but we can update the timestamp
      // to control when documents expire
      await LeaderboardEntry.updateMany(
        { region, gameMode },
        { $set: { timestamp: expiryTime } }
      );

      this.logger.info('Leaderboard TTL set', { region, gameMode, expiryTime });
    } catch (error) {
      this.logger.error('Failed to set leaderboard TTL', {
        error,
        region,
        gameMode,
      });
      throw error;
    }
  }
}
