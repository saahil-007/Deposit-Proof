import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from './config/env.ts';
import { AppError } from './lib/errors.ts';
import { createAuthMiddleware, createOptionalAuthMiddleware } from './middleware/auth.ts';
import { errorMiddleware } from './middleware/error.ts';
import { createMembershipMiddleware } from './middleware/membership.ts';
import { createRateLimiters } from './middleware/rateLimit.ts';
import { requestIdMiddleware } from './middleware/requestId.ts';
import { createAuthRouter } from './routes/auth.routes.ts';
import { createFlatRouter } from './routes/flat.routes.ts';
import { createInspectionRouter } from './routes/inspection.routes.ts';
import { createReportRouter } from './routes/report.routes.ts';
import { createUploadRouter } from './routes/upload.routes.ts';
import { LocalDiskStorage, type StorageAdapter } from './storage/localDisk.ts';

export function createApp(deps: {
  db: DatabaseSync;
  config: AppConfig;
  storage?: StorageAdapter;
}) {
  const { db, config } = deps;
  const storage = deps.storage ?? new LocalDiskStorage(config.uploadDir);
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    }),
  );

  app.use(requestIdMiddleware);
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  const { authLimiter, uploadLimiter, globalLimiter } = createRateLimiters(config);
  app.use('/api', globalLimiter);

  const requireAuth = createAuthMiddleware(db, config);
  const optionalAuth = createOptionalAuthMiddleware(db, config);
  const requireFlatMember = createMembershipMiddleware(db);

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      data: {
        ok: true,
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use('/api/auth', createAuthRouter(db, config, requireAuth, optionalAuth, authLimiter));
  app.use('/api', createFlatRouter(db, config, requireAuth, requireFlatMember));
  app.use(
    '/api',
    createUploadRouter(db, storage, requireAuth, requireFlatMember, uploadLimiter),
  );
  app.use('/api', createInspectionRouter(db, storage, requireAuth, requireFlatMember));
  app.use('/api', createReportRouter(db, storage, config, requireAuth, requireFlatMember));

  app.use('/api', (_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'API endpoint not found.'));
  });

  app.use('/api', errorMiddleware);

  return app;
}
