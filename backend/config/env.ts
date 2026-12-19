import crypto from 'node:crypto';
import path from 'node:path';

export type UploadStorageMode = 'auto' | 'mongo' | 'disk';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  mongoUri: string;
  mongoDbName: string;
  uploadDir: string;
  uploadStorage: UploadStorageMode;
  jwtSecret: string;
  receiptSecret: string;
  appBaseUrl: string;
  clientOrigin: string;
  disableRateLimit: boolean;
}

const memoryFallbackJwt = crypto.randomBytes(32).toString('hex');
const memoryFallbackReceipt = crypto.randomBytes(32).toString('hex');

function resolveDefaultBaseUrl(port: number): string {
  const koyebDomain = process.env.KOYEB_PUBLIC_DOMAIN?.trim();
  const spaceHost = process.env.SPACE_HOST?.trim();
  const flyApp = process.env.FLY_APP_NAME?.trim();

  const raw =
    process.env.APP_URL ||
    process.env.APP_BASE_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    (koyebDomain ? `https://${koyebDomain}` : '') ||
    (spaceHost ? `https://${spaceHost}` : '') ||
    (flyApp ? `https://${flyApp}.fly.dev` : '') ||
    `http://localhost:${port}`;

  return raw.replace(/\/+$/, '');
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const port = Number(process.env.PORT ?? 3000) || 3000;
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const appBaseUrl = resolveDefaultBaseUrl(port);
  const clientOrigin = (process.env.CLIENT_ORIGIN || appBaseUrl).replace(/\/+$/, '');
  const rawStorage = (process.env.UPLOAD_STORAGE || 'auto').trim().toLowerCase();
  const uploadStorage: UploadStorageMode =
    rawStorage === 'disk' || rawStorage === 'mongo' ? rawStorage : 'auto';

  return {
    port,
    nodeEnv,
    mongoUri: (process.env.MONGODB_URI || '').trim(),
    mongoDbName: (process.env.MONGODB_DB_NAME || 'deposit_proof').trim(),
    uploadDir: process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'data', 'uploads'),
    uploadStorage,
    jwtSecret: process.env.JWT_SECRET || memoryFallbackJwt,
    receiptSecret: process.env.RECEIPT_SECRET || memoryFallbackReceipt,
    appBaseUrl,
    clientOrigin,
    disableRateLimit: process.env.DISABLE_RATE_LIMIT === '1',
    ...overrides,
  };
}
