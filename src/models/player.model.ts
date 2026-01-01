import { Schema, model, Document } from 'mongoose';

export enum Region {
  NA = 'NA',
  EU = 'EU',
  ASIA = 'ASIA',
}

export interface IPlayer extends Document {
  playerId: string; // UUID
  playerName: string;
  region: Region;
  createdAt: Date;
  updatedAt: Date;
}

const playerSchema = new Schema<IPlayer>(
  {
    playerId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    playerName: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 50,
    },
    region: {
      type: String,
      enum: Object.values(Region),
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'players',
  }
);

// Compound index for efficient region-based queries with sorting by creation date
playerSchema.index({ region: 1, createdAt: -1 });

export const Player = model<IPlayer>('Player', playerSchema);
