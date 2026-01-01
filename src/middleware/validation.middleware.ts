import Joi from 'joi';
import { Request, Response, NextFunction } from 'express';
import { ValidationError } from '../utils/error.util';
import { Region } from '../models/player.model';
import { GameMode } from '../models/score.model';

// Score validation schema based on clarifications (game-mode-specific ranges)
const scoreRanges: Record<GameMode, { min: number; max: number }> = {
  [GameMode.COMPETITIVE]: { min: 0, max: 100000 },
  [GameMode.CASUAL]: { min: 0, max: 10000 },
  [GameMode.RANKED]: { min: 0, max: 1000000 },
};

export const scoreUpdateSchema = Joi.object({
  playerId: Joi.string().trim().min(1).required().messages({
    'string.empty': 'playerId is required',
    'any.required': 'playerId is required',
  }),
  score: Joi.number().integer().min(0).required().messages({
    'number.base': 'score must be a number',
    'number.integer': 'score must be an integer',
    'number.min': 'score cannot be negative',
    'any.required': 'score is required',
  }),
  region: Joi.string()
    .valid(...Object.values(Region))
    .required()
    .messages({
      'any.only': 'region must be one of NA, EU, ASIA',
      'any.required': 'region is required',
    }),
  gameMode: Joi.string()
    .valid(...Object.values(GameMode))
    .required()
    .messages({
      'any.only': 'gameMode must be one of competitive, casual, ranked',
      'any.required': 'gameMode is required',
    }),
  transactionId: Joi.string().trim().min(1).required().messages({
    'string.empty': 'transactionId is required',
    'any.required': 'transactionId is required',
  }),
}).unknown(false);

export const leaderboardQuerySchema = Joi.object({
  region: Joi.string()
    .valid(...Object.values(Region))
    .required()
    .messages({
      'any.only': 'region must be one of NA, EU, ASIA',
      'any.required': 'region is required',
    }),
  gameMode: Joi.string()
    .valid(...Object.values(GameMode))
    .required()
    .messages({
      'any.only': 'gameMode must be one of competitive, casual, ranked',
      'any.required': 'gameMode is required',
    }),
  limit: Joi.number().integer().min(1).max(1000).default(100).messages({
    'number.base': 'limit must be a number',
    'number.integer': 'limit must be an integer',
    'number.min': 'limit must be at least 1',
    'number.max': 'limit cannot exceed 1000',
  }),
}).unknown(false);

export const validateScoreUpdate = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  const { error, value } = scoreUpdateSchema.validate(req.body, { abortEarly: false });

  if (error) {
    const errors: Record<string, string> = {};
    error.details.forEach((detail) => {
      const key = detail.path[0]?.toString() || 'unknown';
      errors[key] = detail.message;
    });
    return next(new ValidationError('Invalid score update payload', errors));
  }

  // Additional validation: check score range based on game mode
  const { gameMode, score } = value as { gameMode: GameMode; score: number };
  const range = scoreRanges[gameMode];
  if (score < range.min || score > range.max) {
    return next(
      new ValidationError('Score out of valid range', {
        score: `score must be between ${range.min} and ${range.max} for ${gameMode} mode`,
      })
    );
  }

  req.body = value;
  next();
};

export const validateLeaderboardQuery = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  const queryParams = {
    region: req.params.region || req.query.region,
    gameMode: req.params.gameMode || req.query.gameMode,
    limit: req.query.limit ? parseInt(req.query.limit as string, 10) : 100,
  };

  const { error, value } = leaderboardQuerySchema.validate(queryParams, { abortEarly: false });

  if (error) {
    const errors: Record<string, string> = {};
    error.details.forEach((detail) => {
      const key = detail.path[0]?.toString() || 'unknown';
      errors[key] = detail.message;
    });
    return next(new ValidationError('Invalid leaderboard query parameters', errors));
  }

  req.params = { ...req.params, ...value };
  next();
};
