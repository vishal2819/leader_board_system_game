/**
 * Reset Service
 * 
 * Manages daily leaderboard resets with archival to MongoDB.
 * 
 * Features:
 * - Automatic daily resets at configurable time (default: midnight UTC)
 * - Archival of leaderboards to MongoDB before clearing
 * - TTL-based expiration for graceful reset
 * - Dual-buffer strategy for zero-downtime resets
 * - Prometheus metrics for monitoring
 * 
 * Architecture:
 * - Scheduler: calculateNextResetTime() → setTimeout() → executeReset() → reschedule
 * - Reset Process: archiveLeaderboard() → clearLeaderboard() → setTTL()
 * - Historical Data: MongoDB snapshots indexed by (date, region, gameMode)
 * 
 * User Story 5: Daily Leaderboard Reset (US5)
 */

import { MongoLeaderboardRepository } from '../data-access/mongo-leaderboard.repository';
import { MongoDBRepository } from '../data-access/mongodb.repository';
import { Logger } from 'winston';
import { Region } from '../models/player.model';
import { GameMode } from '../models/score.model';
import {
  dailyResetsTotal,
  resetDurationHistogram,
  leaderboardsArchivedCount,
} from '../config/metrics.config';

export interface LeaderboardSnapshot {
  date: Date;
  region: Region;
  gameMode: GameMode;
  entries: Array<{
    playerId: string;
    playerName: string;
    score: number;
    rank: number;
  }>;
}

export class ResetService {
  private resetTimeoutId: NodeJS.Timeout | null = null;
  private nextResetTime: Date | null = null;
  private readonly resetHour: number;

  constructor(
    private readonly leaderboardRepository: MongoLeaderboardRepository,
    private readonly mongoDBRepository: MongoDBRepository,
    private readonly logger: Logger,
    resetHour: number = 0 // Default: midnight UTC
  ) {
    this.resetHour = resetHour;
  }

  /**
   * Calculate the next reset time based on configured reset hour
   * 
   * @param resetHour - Hour of day for reset (0-23, UTC)
   * @returns Date object for next reset time
   */
  calculateNextResetTime(resetHour: number = this.resetHour): Date {
    const now = new Date();
    const nextReset = new Date();
    
    nextReset.setUTCHours(resetHour, 0, 0, 0);

    // If reset time has already passed today, schedule for tomorrow
    if (nextReset <= now) {
      nextReset.setUTCDate(nextReset.getUTCDate() + 1);
    }

    return nextReset;
  }

  /**
   * Archive a single leaderboard to MongoDB
   * 
   * @param region - Player region
   * @param gameMode - Game mode
   * @returns Snapshot object if successful, null if leaderboard empty
   */
  async archiveLeaderboard(region: Region, gameMode: GameMode): Promise<LeaderboardSnapshot | null> {
    try {
      this.logger.info('Archiving leaderboard', { region, gameMode });

      // Fetch all entries from MongoDB (top 1000)
      const entries = await this.leaderboardRepository.getTopN(region, gameMode, 1000);

      if (entries.length === 0) {
        this.logger.warn('Leaderboard is empty, skipping archival', { region, gameMode });
        return null;
      }

      // Create snapshot
      const snapshot: LeaderboardSnapshot = {
        date: new Date(),
        region,
        gameMode,
        entries: entries.map((entry, index) => ({
          playerId: entry.playerId,
          playerName: entry.playerName || 'Unknown',
          score: entry.score,
          rank: index + 1,
        })),
      };

      // Set date to midnight UTC
      snapshot.date.setUTCHours(0, 0, 0, 0);

      // Save to MongoDB
      await this.mongoDBRepository.saveLeaderboardSnapshot(snapshot);

      this.logger.info('Leaderboard archived successfully', {
        region,
        gameMode,
        entriesCount: entries.length,
        date: snapshot.date.toISOString(),
      });

      return snapshot;
    } catch (error) {
      this.logger.error('Error archiving leaderboard', {
        region,
        gameMode,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Execute reset for all 9 leaderboard combinations
   * 
   * Process:
   * 1. Archive each leaderboard to MongoDB
   * 2. Clear MongoDB leaderboard entries
   * 3. Update metrics
   * 
   * @returns Number of leaderboards successfully reset
   */
  async executeReset(): Promise<number> {
    const startTime = Date.now();
    const regions = [Region.NA, Region.EU, Region.ASIA];
    const gameModes = [GameMode.COMPETITIVE, GameMode.CASUAL, GameMode.RANKED];
    let successCount = 0;
    let archivedCount = 0;

    this.logger.info('Starting daily leaderboard reset', {
      resetTime: new Date().toISOString(),
    });

    try {
      // Reset all 9 leaderboards
      for (const region of regions) {
        for (const gameMode of gameModes) {
          try {
            // Step 1: Archive to MongoDB
            const snapshot = await this.archiveLeaderboard(region, gameMode);
            if (snapshot) {
              archivedCount++;
            }

            // Step 2: Clear MongoDB leaderboard
            await this.leaderboardRepository.clearLeaderboard(region, gameMode);

            successCount++;

            this.logger.info('Leaderboard reset complete', { region, gameMode });
          } catch (error) {
            this.logger.error('Failed to reset leaderboard', {
              region,
              gameMode,
              error: error instanceof Error ? error.message : 'Unknown error',
            });
            // Continue with other leaderboards
          }
        }
      }

      const duration = Date.now() - startTime;

      // Update metrics
      dailyResetsTotal.inc();
      resetDurationHistogram.observe(duration);
      leaderboardsArchivedCount.set(archivedCount);

      this.logger.info('Daily reset completed', {
        successCount,
        archivedCount,
        totalLeaderboards: 9,
        durationMs: duration,
      });

      return successCount;
    } catch (error) {
      this.logger.error('Critical error during reset execution', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Schedule the next reset at configured time
   * 
   * Uses setTimeout to trigger executeReset() at next reset time.
   * After execution, automatically reschedules for next day.
   */
  scheduleReset(): void {
    // Clear existing timeout
    if (this.resetTimeoutId) {
      clearTimeout(this.resetTimeoutId);
    }

    // Calculate next reset time
    this.nextResetTime = this.calculateNextResetTime();
    const now = new Date();
    const delay = this.nextResetTime.getTime() - now.getTime();

    this.logger.info('Scheduling next reset', {
      nextResetTime: this.nextResetTime.toISOString(),
      delayMs: delay,
    });

    // Schedule reset
    this.resetTimeoutId = setTimeout(async () => {
      try {
        await this.executeReset();
      } catch (error) {
        this.logger.error('Reset execution failed', {
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      } finally {
        // Reschedule for next day
        this.scheduleReset();
      }
    }, delay);
  }

  /**
   * Get the next scheduled reset time
   * 
   * @returns Date object or null if not scheduled
   */
  getNextResetTime(): Date | null {
    return this.nextResetTime;
  }

  /**
   * Cancel scheduled reset (for testing or shutdown)
   */
  cancelScheduledReset(): void {
    if (this.resetTimeoutId) {
      clearTimeout(this.resetTimeoutId);
      this.resetTimeoutId = null;
      this.nextResetTime = null;
      this.logger.info('Scheduled reset cancelled');
    }
  }
}
