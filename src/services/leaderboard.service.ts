import { Region } from '../models/player.model';
import { GameMode } from '../models/score.model';
import { MongoLeaderboardRepository, ILeaderboardEntryResult } from '../data-access/mongo-leaderboard.repository';
import { ValidationError } from '../utils/error.util';
import { Counter } from 'prom-client';
import { register, queryLatencyHistogram } from '../config/metrics.config';
import winston from 'winston';

// Metrics
const leaderboardQueriesCounter = new Counter({
  name: 'leaderboard_queries_total',
  help: 'Total number of leaderboard queries',
  labelNames: ['region', 'gameMode', 'source'], // source: 'rest' or 'websocket'
  registers: [register],
});

export interface ILeaderboardEntry {
  playerId: string;
  playerName: string;
  score: number;
  rank: number;
}

export interface ILeaderboardResponse {
  region: Region;
  gameMode: GameMode;
  topN: number;
  entries: ILeaderboardEntry[];
  totalPlayers: number;
  timestamp: Date;
}

export class LeaderboardService {
  private leaderboardRepository: MongoLeaderboardRepository;
  private logger: winston.Logger;

  constructor(
    leaderboardRepository: MongoLeaderboardRepository,
    logger: winston.Logger
  ) {
    this.leaderboardRepository = leaderboardRepository;
    this.logger = logger;
  }

  /**
   * Get top N players from leaderboard
   */
  async getTopN(
    region: Region,
    gameMode: GameMode,
    topN: number = 10,
    source: 'rest' | 'websocket' = 'rest'
  ): Promise<ILeaderboardResponse> {
    const startTime = Date.now();
    const correlationId = this.logger.defaultMeta?.correlationId || 'system';

    try {
      // Validate input
      this.validateGetTopNRequest(region, gameMode, topN);

      this.logger.info('Fetching leaderboard', {
        region,
        gameMode,
        topN,
        source,
        correlationId,
      });

      // Fetch from MongoDB with optimized indexes
      const entries: ILeaderboardEntryResult[] = await this.leaderboardRepository.getTopN(
        region,
        gameMode,
        topN
      );
      const totalPlayers = await this.leaderboardRepository.getLeaderboardCount(region, gameMode);

      const response: ILeaderboardResponse = {
        region,
        gameMode,
        topN,
        entries,
        totalPlayers,
        timestamp: new Date(),
      };

      const latency = Date.now() - startTime;

      this.logger.info('Leaderboard query completed', {
        region,
        gameMode,
        topN,
        entriesReturned: entries.length,
        totalPlayers,
        latency,
        source,
        correlationId,
      });

      // Record metrics
      leaderboardQueriesCounter.labels({ region, gameMode, source }).inc();
      queryLatencyHistogram.labels({ operation: 'getLeaderboard', region, gameMode }).observe(latency);

      return response;
    } catch (error) {
      const latency = Date.now() - startTime;

      this.logger.error('Leaderboard query failed', {
        region,
        gameMode,
        topN,
        latency,
        source,
        error: error instanceof Error ? error.message : String(error),
        correlationId,
      });

      queryLatencyHistogram.labels({ operation: 'getLeaderboard', region, gameMode }).observe(latency);

      if (error instanceof ValidationError) {
        throw error;
      }

      throw new Error('Failed to retrieve leaderboard');
    }
  }

  /**
   * Validate getTopN request parameters
   */
  private validateGetTopNRequest(region: Region, gameMode: GameMode, topN: number): void {
    const validRegions: Region[] = [Region.NA, Region.EU, Region.ASIA];
    const validGameModes: GameMode[] = [GameMode.COMPETITIVE, GameMode.CASUAL, GameMode.RANKED];

    if (!validRegions.includes(region)) {
      throw new ValidationError({
        region: `Region must be one of: ${validRegions.join(', ')}`,
      });
    }

    if (!validGameModes.includes(gameMode)) {
      throw new ValidationError({
        gameMode: `Game mode must be one of: ${validGameModes.join(', ')}`,
      });
    }

    if (typeof topN !== 'number' || topN < 1 || topN > 1000) {
      throw new ValidationError({
        topN: 'topN must be a number between 1 and 1000',
      });
    }

    if (!Number.isInteger(topN)) {
      throw new ValidationError({
        topN: 'topN must be an integer',
      });
    }
  }
}
