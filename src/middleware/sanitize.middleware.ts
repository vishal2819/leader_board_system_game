import { Request, Response, NextFunction } from 'express';

const sanitizeString = (value: string): string => {
  // Strip HTML/JS tags and trim whitespace
  const withoutTags = value.replace(/<[^>]*>/g, '');
  return withoutTags.replace(/[\u0000-\u001F\u007F]/g, '').trim();
};

const sanitizeValue = (value: unknown): unknown => {
  if (typeof value === 'string') return sanitizeString(value);
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === 'object') {
    return Object.entries(value).reduce<Record<string, unknown>>((acc, [key, val]) => {
      acc[key] = sanitizeValue(val);
      return acc;
    }, {});
  }
  return value;
};

export const sanitizeMiddleware = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  if (req.body) req.body = sanitizeValue(req.body) as any;
  if (req.query) req.query = sanitizeValue(req.query) as any;
  if (req.params) req.params = sanitizeValue(req.params) as any;
  next();
};
