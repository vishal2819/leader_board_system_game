import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

export interface JwtPayload {
  sub?: string;
  jti?: string;
  playerId?: string;
  scopes?: string[];
  exp?: number;
  [key: string]: any;
}

// Simple HS256 JWT verification without external deps.
const base64UrlDecode = (input: string): Buffer => {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(normalized + padding, 'base64');
};

export const verifyJwtToken = (token: string, secret: string): JwtPayload | null => {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, payload, signature] = parts;
  const data = `${header}.${payload}`;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(data)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  if (expected !== signature) return null;

  const json = base64UrlDecode(payload).toString('utf8');
  const parsed: JwtPayload = JSON.parse(json);
  if (parsed.exp && Date.now() / 1000 > parsed.exp) {
    return null;
  }
  return parsed;
};

export const authMiddleware = (required: boolean = true) => {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        if (!required) return next();
        return res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Missing bearer token' },
        });
      }

      const token = authHeader.substring('Bearer '.length);
      const secret = process.env.JWT_SECRET;
      if (!secret) {
        return res.status(500).json({
          success: false,
          error: { code: 'SERVER_CONFIG', message: 'JWT secret not configured' },
        });
      }

      const payload = verifyJwtToken(token, secret);
      if (!payload) {
        return res.status(401).json({
          success: false,
          error: { code: 'INVALID_TOKEN', message: 'Invalid or expired token' },
        });
      }

      (req as any).auth = payload;
      (req as any).playerId = payload.playerId;
      (req as any).correlationId = req.correlationId || payload.jti || payload.sub;
      next();
    } catch (err) {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_TOKEN', message: 'Failed to validate token' },
      });
    }
  };
};
