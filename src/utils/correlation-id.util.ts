import { v4 as uuidv4 } from 'uuid';
import { Request, Response, NextFunction } from 'express';

declare global {
  namespace Express {
    interface Request {
      correlationId?: string;
    }
  }
}

export const generateCorrelationId = (): string => {
  return uuidv4();
};

export const correlationIdMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // Check if correlation ID is provided in header, otherwise generate new one
  const correlationId =
    (req.headers['x-correlation-id'] as string) || generateCorrelationId();
  
  req.correlationId = correlationId;
  res.setHeader('X-Correlation-ID', correlationId);
  
  next();
};

export const getCorrelationId = (req: Request): string => {
  return req.correlationId || generateCorrelationId();
};
