import { Schema, model, Document } from 'mongoose';
import { Region } from './player.model';

export enum GameMode {
  COMPETITIVE = 'competitive',
  CASUAL = 'casual',
  RANKED = 'ranked',
}

export interface IScore extends Document {
  scoreId: string; // UUID
  playerId: string;
  score: number;
  region: Region;
  gameMode: GameMode;
  timestamp: Date;
  transactionId: string; // For idempotency
}

const scoreSchema = new Schema<IScore>(
  {
    scoreId: {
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
    transactionId: {
      type: String,
      required: true,
      index: true,
      unique: true,
    },
  },
  {
    timestamps: false,
    collection: 'scores',
  }
);

// Compound indexes for efficient querying
scoreSchema.index({ playerId: 1, timestamp: -1 });
scoreSchema.index({ region: 1, gameMode: 1, timestamp: -1 });

// TTL index for 90-day retention (FR-007 clarification)
scoreSchema.index({ timestamp: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 }); // 90 days

export const Score = model<IScore>('Score', scoreSchema);
