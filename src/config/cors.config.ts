import { CorsOptions } from 'cors';

const defaultOrigins = ['http://localhost:3000'];

const parseOrigins = (): string[] => {
  const raw = process.env.CORS_ALLOWED_ORIGINS || '';
  const fromEnv = raw
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);

  return fromEnv.length > 0 ? fromEnv : defaultOrigins;
};

export const buildCorsOptions = (): CorsOptions => {
  const allowedOrigins = parseOrigins();

  return {
    origin: (origin, callback) => {
      if (!origin) return callback(null, true); // Allow non-browser clients
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('CORS_NOT_ALLOWED'), false);
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-ID'],
    credentials: true,
    optionsSuccessStatus: 204,
  };
};

export const getAllowedOrigins = (): string[] => parseOrigins();
