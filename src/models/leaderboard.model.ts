import { Schema, model, Document } from 'mongoose';
import { Region } from './player.model';
import { GameMode } from './score.model';

export interface ILeaderboardEntry extends Document {
  playerId: string;
  playerName: string;
  score: number;
  region: Region;
  gameMode: GameMode;
  timestamp: Date; // Last score update time (for tiebreaker)
  rank?: number; // Computed field
}

const leaderboardEntrySchema = new Schema<ILeaderboardEntry>(
  {
    playerId: {
      type: String,
      required: true,
      index: true,
    },
    playerName: {
      type: String,
      required: true,
    },
    score: {
      type: Number,
      required: true,
      min: 0,
    },
    region: {
      type: String,
      enum: Object.values(Region),
      required: true,
      index: true,
    },
    gameMode: {
      type: String,
      enum: Object.values(GameMode),
      required: true,
      index: true,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: false,
    collection: 'leaderboard_entries',
  }
);

// Compound unique index to ensure one entry per player per region/gameMode
leaderboardEntrySchema.index(
  { region: 1, gameMode: 1, playerId: 1 },
  { unique: true }
);

// Compound index for leaderboard queries (descending score, ascending timestamp for tiebreaker)
// This is the most critical index for performance
leaderboardEntrySchema.index(
  { region: 1, gameMode: 1, score: -1, timestamp: 1 },
  { name: 'leaderboard_query_index' }
);

// Index for player-specific rank queries
leaderboardEntrySchema.index({ playerId: 1, region: 1, gameMode: 1 });

// TTL index for daily reset support (24 hours)
// Will be managed by reset service - can set expiration time dynamically
leaderboardEntrySchema.index({ timestamp: 1 }, { expireAfterSeconds: 86400 }); // 24 hours

export const LeaderboardEntry = model<ILeaderboardEntry>(
  'LeaderboardEntry',
  leaderboardEntrySchema
);

// Rate limiting model for MongoDB-based rate limiting
export interface IRateLimit extends Document {
  playerId: string;
  requestCount: number;
  windowStart: Date;
  expiresAt: Date;
}

const rateLimitSchema = new Schema<IRateLimit>(
  {
    playerId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    requestCount: {
      type: Number,
      required: true,
      default: 0,
    },
    windowStart: {
      type: Date,
      required: true,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
  },
  {
    timestamps: false,
    collection: 'rate_limits',
  }
);

// TTL index to automatically clean up expired rate limit entries
rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimit = model<IRateLimit>('RateLimit', rateLimitSchema);

// Transaction tracking model for idempotency (replaces Redis TTL)
export interface ITransaction extends Document {
  transactionId: string;
  playerId: string;
  scoreId: string;
  createdAt: Date;
  expiresAt: Date;
}

const transactionSchema = new Schema<ITransaction>(
  {
    transactionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    playerId: {
      type: String,
      required: true,
      index: true,
    },
    scoreId: {
      type: String,
      required: true,
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
  },
  {
    timestamps: false,
    collection: 'transactions',
  }
);

// TTL index to automatically clean up expired transactions (1 hour)
transactionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Transaction = model<ITransaction>('Transaction', transactionSchema);
