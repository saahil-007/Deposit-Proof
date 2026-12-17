import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Request } from 'express';
import type { AppConfig } from '../config/env.ts';

function rateLimitEnvelope(message: string) {
  return {
    error: {
      code: 'RATE_LIMITED',
      message,
    },
  };
}

export function createRateLimiters(config: AppConfig) {
  const skip = () => config.disableRateLimit;

  const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip,
    message: rateLimitEnvelope('Too many authentication attempts. Please wait a minute.'),
  });

  const uploadLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skip,
    keyGenerator: (req: Request) =>
      req.authUser?.id ? `user:${req.authUser.id}` : ipKeyGenerator(req.ip || '127.0.0.1'),
    message: rateLimitEnvelope(
      'Upload limit reached. Please wait a moment before uploading more photos.',
    ),
  });

  const globalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    skip,
    message: rateLimitEnvelope('Too many requests. Please slow down.'),
  });

  return { authLimiter, uploadLimiter, globalLimiter };
}
