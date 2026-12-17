import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  dbPath: string;
  uploadDir: string;
  jwtSecret: string;
  receiptSecret: string;
  appBaseUrl: string;
  clientOrigin: string;
  disableRateLimit: boolean;
}

const memoryFallbackJwt = crypto.randomBytes(32).toString('hex');
const memoryFallbackReceipt = crypto.randomBytes(32).toString('hex');

function getOrCreateDevSecrets(dbPath: string, nodeEnv: string): {
  jwtSecret: string;
  receiptSecret: string;
} {
  if (nodeEnv === 'production' || dbPath === ':memory:') {
    return {
      jwtSecret: memoryFallbackJwt,
      receiptSecret: memoryFallbackReceipt,
    };
  }

  const secretDir = path.dirname(dbPath);
  const secretFile = path.join(secretDir, '.dev-secrets.json');

  try {
    if (fs.existsSync(secretFile)) {
      const raw = JSON.parse(fs.readFileSync(secretFile, 'utf8')) as {
        jwtSecret?: string;
        receiptSecret?: string;
      };
      if (raw.jwtSecret && raw.receiptSecret) {
        return { jwtSecret: raw.jwtSecret, receiptSecret: raw.receiptSecret };
      }
    }
  } catch {
    // Fall through to regenerate
  }

  const generated = {
    jwtSecret: crypto.randomBytes(32).toString('hex'),
    receiptSecret: crypto.randomBytes(32).toString('hex'),
  };

  try {
    fs.mkdirSync(secretDir, { recursive: true });
    fs.writeFileSync(secretFile, JSON.stringify(generated, null, 2), { mode: 0o600 });
  } catch {
    // Fallback to in-memory secrets if directory is not writable
  }

  return generated;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const port = Number(process.env.PORT ?? 3000) || 3000;
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const dbPath =
    overrides.dbPath ?? (process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'deposit-proof.db'));
  const appBaseUrl = (process.env.APP_URL || process.env.APP_BASE_URL || `http://localhost:${port}`).replace(
    /\/+$/,
    '',
  );
  const clientOrigin = (process.env.CLIENT_ORIGIN || appBaseUrl).replace(/\/+$/, '');

  const devSecrets =
    (!overrides.jwtSecret && !process.env.JWT_SECRET) ||
    (!overrides.receiptSecret && !process.env.RECEIPT_SECRET)
      ? getOrCreateDevSecrets(dbPath, nodeEnv)
      : { jwtSecret: memoryFallbackJwt, receiptSecret: memoryFallbackReceipt };

  return {
    port,
    nodeEnv,
    dbPath,
    uploadDir: process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'data', 'uploads'),
    jwtSecret: process.env.JWT_SECRET || devSecrets.jwtSecret,
    receiptSecret: process.env.RECEIPT_SECRET || devSecrets.receiptSecret,
    appBaseUrl,
    clientOrigin,
    disableRateLimit: process.env.DISABLE_RATE_LIMIT === '1',
    ...overrides,
  };
}
