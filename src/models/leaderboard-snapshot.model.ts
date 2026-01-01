import { Schema, model, Document } from 'mongoose';
import { Region } from './player.model';
import { GameMode } from './score.model';

export interface ILeaderboardEntry {
  playerId: string;
  playerName: string;
  score: number;
  rank: number;
  timestamp: Date;
}

export interface ILeaderboardSnapshot extends Document {
  snapshotId: string; // UUID
  date: Date; // Date of snapshot (e.g., 2025-12-30 00:00:00)
  region: Region;
  gameMode: GameMode;
  entries: ILeaderboardEntry[];
  createdAt: Date;
}

const leaderboardEntrySchema = new Schema<ILeaderboardEntry>(
  {
    playerId: {
      type: String,
      required: true,
    },
    playerName: {
      type: String,
      required: true,
    },
    score: {
      type: Number,
      required: true,
    },
    rank: {
      type: Number,
      required: true,
    },
    timestamp: {
      type: Date,
      required: true,
    },
  },
  { _id: false }
);

const leaderboardSnapshotSchema = new Schema<ILeaderboardSnapshot>(
  {
    snapshotId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    date: {
      type: Date,
      required: true,
      index: true,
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
    entries: {
      type: [leaderboardEntrySchema],
      required: true,
      default: [],
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: false,
    collection: 'leaderboard_snapshots',
  }
);

// Compound index for efficient querying by date, region, and gameMode
leaderboardSnapshotSchema.index({ date: -1, region: 1, gameMode: 1 }, { unique: true });

// TTL index for 90-day retention (FR-007 clarification)
leaderboardSnapshotSchema.index({ date: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 }); // 90 days

export const LeaderboardSnapshot = model<ILeaderboardSnapshot>(
  'LeaderboardSnapshot',
  leaderboardSnapshotSchema
);
