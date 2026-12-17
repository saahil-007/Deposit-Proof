import crypto from 'node:crypto';
import path from 'node:path';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  mongoUri: string;
  mongoDbName: string;
  uploadDir: string;
  jwtSecret: string;
  receiptSecret: string;
  appBaseUrl: string;
  clientOrigin: string;
  disableRateLimit: boolean;
}

const memoryFallbackJwt = crypto.randomBytes(32).toString('hex');
const memoryFallbackReceipt = crypto.randomBytes(32).toString('hex');

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const port = Number(process.env.PORT ?? 3000) || 3000;
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const appBaseUrl = (
    process.env.APP_URL ||
    process.env.APP_BASE_URL ||
    `http://localhost:${port}`
  ).replace(/\/+$/, '');
  const clientOrigin = (process.env.CLIENT_ORIGIN || appBaseUrl).replace(/\/+$/, '');

  return {
    port,
    nodeEnv,
    mongoUri: (process.env.MONGODB_URI || '').trim(),
    mongoDbName: (process.env.MONGODB_DB_NAME || 'deposit_proof').trim(),
    uploadDir: process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'data', 'uploads'),
    jwtSecret: process.env.JWT_SECRET || memoryFallbackJwt,
    receiptSecret: process.env.RECEIPT_SECRET || memoryFallbackReceipt,
    appBaseUrl,
    clientOrigin,
    disableRateLimit: process.env.DISABLE_RATE_LIMIT === '1',
    ...overrides,
  };
}
