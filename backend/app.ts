import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { AppDatabase } from './config/db.ts';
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
import { MongoBlobStorage } from './storage/mongoStorage.ts';

export function createApp(deps: {
  db: AppDatabase | null;
  config: AppConfig;
  storage?: StorageAdapter;
}) {
  const { config } = deps;
  const getDb = () => deps.db;
  const useMongoStorage = Boolean(deps.db) && config.uploadStorage !== 'disk';
  const storage =
    deps.storage ??
    (useMongoStorage && deps.db
      ? new MongoBlobStorage(deps.db)
      : new LocalDiskStorage(config.uploadDir));
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
      referrerPolicy: { policy: 'no-referrer' },
      xContentTypeOptions: true,
    }),
  );

  app.use(requestIdMiddleware);
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  const { authLimiter, uploadLimiter, globalLimiter } = createRateLimiters(config);
  app.use('/api', globalLimiter);

  const requireAuth = createAuthMiddleware(getDb, config);
  const optionalAuth = createOptionalAuthMiddleware(getDb, config);
  const requireFlatMember = createMembershipMiddleware(getDb);

  app.get('/api/health', (_req, res) => {
    const db = getDb();
    res.status(200).json({
      data: {
        ok: true,
        database: db ? 'mongodb_connected' : 'mongodb_not_configured',
        dbName: config.mongoDbName,
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use('/api/auth', createAuthRouter(getDb, config, requireAuth, optionalAuth, authLimiter));
  app.use('/api', createFlatRouter(getDb, config, requireAuth, requireFlatMember));
  app.use(
    '/api',
    createUploadRouter(getDb, storage, requireAuth, requireFlatMember, uploadLimiter),
  );
  app.use('/api', createInspectionRouter(getDb, storage, requireAuth, requireFlatMember));
  app.use('/api', createReportRouter(getDb, storage, config, requireAuth, requireFlatMember));

  app.use('/api', (_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'API endpoint not found.'));
  });

  app.use('/api', errorMiddleware);

  return app;
}
