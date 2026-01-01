import mongoose from 'mongoose';
import winston from 'winston';
import { Score, IScore, GameMode } from '../models/score.model';
import { Player, IPlayer, Region } from '../models/player.model';
import { LeaderboardSnapshot } from '../models/leaderboard-snapshot.model';
import { dbOperationLatencyHistogram } from '../config/metrics.config';

export class MongoDBRepository {
  private logger: winston.Logger;

  constructor(logger: winston.Logger) {
    this.logger = logger;
  }

  /**
   * Save score submission to MongoDB for backup and analytics
   */
  async saveScore(scoreData: {
    scoreId: string;
    playerId: string;
    score: number;
    region: Region;
    gameMode: string;
    timestamp: Date;
    transactionId: string;
  }): Promise<IScore> {
    const timer = dbOperationLatencyHistogram.startTimer({ operation: 'mongodb_insert' });

    try {
      const score = new Score(scoreData);
      await score.save();

      this.logger.info('Score saved to MongoDB', {
        scoreId: score.scoreId,
        playerId: score.playerId,
        transactionId: score.transactionId,
      });

      return score;
    } catch (error) {
      if (error instanceof mongoose.Error.ValidationError) {
        this.logger.error('Score validation failed', {
          error: error.message,
          scoreData,
        });
        throw error;
      }

      // Check for duplicate transactionId (unique index violation)
      if ((error as any).code === 11000 && (error as any).keyPattern?.transactionId) {
        this.logger.warn('Duplicate transactionId detected in MongoDB', {
          transactionId: scoreData.transactionId,
        });
        throw error;
      }

      this.logger.error('Failed to save score to MongoDB', {
        error: error instanceof Error ? error.message : String(error),
        scoreData,
      });
      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Find player by playerId
   */
  async findPlayer(playerId: string): Promise<IPlayer | null> {
    const timer = dbOperationLatencyHistogram.startTimer({ operation: 'mongodb_find' });

    try {
      const player = await Player.findOne({ playerId }).lean().exec();

      if (player) {
        this.logger.debug('Player found', { playerId });
      } else {
        this.logger.debug('Player not found', { playerId });
      }

      return player as IPlayer | null;
    } catch (error) {
      this.logger.error('Failed to find player in MongoDB', {
        error: error instanceof Error ? error.message : String(error),
        playerId,
      });
      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Create new player record
   */
  async createPlayer(playerData: {
    playerId: string;
    playerName: string;
    region: Region;
  }): Promise<IPlayer> {
    const timer = dbOperationLatencyHistogram.startTimer({ operation: 'mongodb_insert' });

    try {
      const player = new Player(playerData);
      await player.save();

      this.logger.info('Player created in MongoDB', {
        playerId: player.playerId,
        playerName: player.playerName,
        region: player.region,
      });

      return player;
    } catch (error) {
      // Check for duplicate playerId (unique index violation)
      if ((error as any).code === 11000 && (error as any).keyPattern?.playerId) {
        this.logger.warn('Duplicate playerId detected', {
          playerId: playerData.playerId,
        });
        throw error;
      }

      if (error instanceof mongoose.Error.ValidationError) {
        this.logger.error('Player validation failed', {
          error: error.message,
          playerData,
        });
        throw error;
      }

      this.logger.error('Failed to create player in MongoDB', {
        error: error instanceof Error ? error.message : String(error),
        playerData,
      });
      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Find or create player (upsert pattern)
   */
  async findOrCreatePlayer(playerData: {
    playerId: string;
    playerName: string;
    region: Region;
  }): Promise<IPlayer> {
    try {
      // Try to find existing player
      let player = await this.findPlayer(playerData.playerId);

      if (player) {
        return player;
      }

      // Player doesn't exist, create new one
      player = await this.createPlayer(playerData);
      return player;
    } catch (error) {
      this.logger.error('Failed to find or create player', {
        error: error instanceof Error ? error.message : String(error),
        playerData,
      });
      throw error;
    }
  }

  /**
   * Get player score history
   */
  async getPlayerScoreHistory(
    playerId: string,
    limit: number = 10
  ): Promise<IScore[]> {
    const timer = dbOperationLatencyHistogram.startTimer({ operation: 'mongodb_find' });

    try {
      const scores = await Score.find({ playerId })
        .sort({ timestamp: -1 })
        .limit(limit)
        .lean()
        .exec();

      this.logger.debug('Player score history retrieved', {
        playerId,
        count: scores.length,
      });

      return scores as unknown as IScore[];
    } catch (error) {
      this.logger.error('Failed to get player score history', {
        error: error instanceof Error ? error.message : String(error),
        playerId,
      });
      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Check if transactionId exists in MongoDB
   */
  async checkTransactionExists(transactionId: string): Promise<boolean> {
    const timer = dbOperationLatencyHistogram.startTimer({ operation: 'mongodb_exists' });

    try {
      const count = await Score.countDocuments({ transactionId });

      this.logger.debug('MongoDB transaction existence check', {
        transactionId,
        exists: count > 0,
      });

      return count > 0;
    } catch (error) {
      this.logger.error('Failed to check transaction in MongoDB', {
        error: error instanceof Error ? error.message : String(error),
        transactionId,
      });
      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Get top N scores for a specific region and game mode
   * Used for cache warm-up
   */
  async getTopScores(
    region: Region,
    gameMode: GameMode,
    limit: number = 1000
  ): Promise<
    Array<{
      playerId: string;
      playerName?: string;
      score: number;
      timestamp: Date;
    }>
  > {
    const operation = 'getTopScores';
    const timer = dbOperationLatencyHistogram.labels({ database: 'mongodb', operation }).startTimer();

    try {
      const scores = await Score.find({ region, gameMode })
        .sort({ score: -1, timestamp: 1 }) // Descending score, ascending timestamp for tiebreaker
        .limit(limit)
        .lean()
        .exec();

      this.logger.debug('Retrieved top scores', {
        region,
        gameMode,
        limit,
        found: scores.length,
      });

      return (scores as any[]).map((score) => ({
        playerId: score.playerId,
        playerName: score.playerName || undefined,
        score: score.score,
        timestamp: score.timestamp,
      }));
    } catch (error) {
      this.logger.error('Failed to get top scores', {
        region,
        gameMode,
        limit,
        error: error instanceof Error ? error.message : String(error),
      });

      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Save leaderboard snapshot to MongoDB (User Story 5 - T093)
   * 
   * @param snapshot - Leaderboard state at reset time
   */
  async saveLeaderboardSnapshot(snapshot: {
    date: Date;
    region: Region;
    gameMode: GameMode;
    entries: Array<{
      playerId: string;
      playerName: string;
      score: number;
      rank: number;
    }>;
  }): Promise<void> {
    const timer = dbOperationLatencyHistogram.startTimer({ operation: 'mongodb_snapshot_insert' });

    try {
      // Generate unique snapshotId
      const snapshotId = `${snapshot.date.toISOString().split('T')[0]}_${snapshot.region}_${snapshot.gameMode}`;

      // Add timestamp to entries
      const entriesWithTimestamp = snapshot.entries.map(entry => ({
        ...entry,
        timestamp: snapshot.date,
      }));

      const snapshotDoc = new LeaderboardSnapshot({
        snapshotId,
        date: snapshot.date,
        region: snapshot.region,
        gameMode: snapshot.gameMode,
        entries: entriesWithTimestamp,
        createdAt: new Date(),
      });

      await snapshotDoc.save();

      this.logger.info('Leaderboard snapshot saved to MongoDB', {
        snapshotId,
        date: snapshot.date.toISOString(),
        region: snapshot.region,
        gameMode: snapshot.gameMode,
        entriesCount: snapshot.entries.length,
      });
    } catch (error) {
      // Handle duplicate snapshot (already archived)
      if ((error as any).code === 11000) {
        this.logger.warn('Snapshot already exists', {
          date: snapshot.date,
          region: snapshot.region,
          gameMode: snapshot.gameMode,
        });
        return;
      }

      this.logger.error('Failed to save leaderboard snapshot', {
        date: snapshot.date,
        region: snapshot.region,
        gameMode: snapshot.gameMode,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Get historical leaderboard for specific date (User Story 5 - T093)
   * 
   * @param date - Date of snapshot (midnight UTC)
   * @param region - Player region
   * @param gameMode - Game mode
   * @returns Snapshot or null if not found
   */
  async getHistoricalLeaderboard(
    date: Date,
    region: Region,
    gameMode: GameMode
  ): Promise<{
    date: Date;
    region: Region;
    gameMode: GameMode;
    entries: Array<{
      playerId: string;
      playerName: string;
      score: number;
      rank: number;
    }>;
  } | null> {
    const timer = dbOperationLatencyHistogram.startTimer({ operation: 'mongodb_snapshot_query' });

    try {
      // Normalize date to midnight UTC
      const normalizedDate = new Date(date);
      normalizedDate.setUTCHours(0, 0, 0, 0);

      const snapshot = await LeaderboardSnapshot.findOne({
        date: normalizedDate,
        region,
        gameMode,
      })
        .lean()
        .exec();

      if (!snapshot) {
        this.logger.debug('Historical snapshot not found', {
          date: normalizedDate.toISOString(),
          region,
          gameMode,
        });
        return null;
      }

      this.logger.info('Retrieved historical leaderboard', {
        date: normalizedDate.toISOString(),
        region,
        gameMode,
        entriesCount: snapshot.entries.length,
      });

      return {
        date: snapshot.date,
        region: snapshot.region as Region,
        gameMode: snapshot.gameMode as GameMode,
        entries: snapshot.entries.map(entry => ({
          playerId: entry.playerId,
          playerName: entry.playerName,
          score: entry.score,
          rank: entry.rank,
        })),
      };
    } catch (error) {
      this.logger.error('Failed to get historical leaderboard', {
        date,
        region,
        gameMode,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Clear all historical snapshots (for testing) (User Story 5 - T093)
   */
  async clearHistoricalSnapshots(): Promise<void> {
    const timer = dbOperationLatencyHistogram.startTimer({ operation: 'mongodb_snapshot_delete' });

    try {
      const result = await LeaderboardSnapshot.deleteMany({});

      this.logger.info('Cleared all historical snapshots', {
        deletedCount: result.deletedCount,
      });
    } catch (error) {
      this.logger.error('Failed to clear historical snapshots', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    } finally {
      timer();
    }
  }

  /**
   * Get scores by region and game mode (for testing)
   */
  async getScoresByRegion(region: Region, gameMode: GameMode): Promise<IScore[]> {
    const timer = dbOperationLatencyHistogram.startTimer({ operation: 'mongodb_find' });

    try {
      const scores = await Score.find({ region, gameMode })
        .sort({ score: -1 })
        .lean()
        .exec();

      return scores as any;
    } catch (error) {
      this.logger.error('Failed to get scores by region', {
        region,
        gameMode,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    } finally {
      timer();
    }
  }
}
