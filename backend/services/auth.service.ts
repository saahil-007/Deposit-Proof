import crypto from 'node:crypto';
import type { LoginInput, RegisterInput } from '../../shared/validators.ts';
import type { AppDatabase, UserDoc } from '../config/db.ts';
import type { AppConfig } from '../config/env.ts';
import { hashPassword, signAuthJwt, verifyPassword } from '../lib/crypto.ts';
import { AppError } from '../lib/errors.ts';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

function isDuplicateKeyError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: number }).code;
  return code === 11000 || err.message.toLowerCase().includes('e11000');
}

export async function registerUser(
  db: AppDatabase,
  config: AppConfig,
  input: RegisterInput,
): Promise<{ user: PublicUser; token: string }> {
  const email = input.email.trim().toLowerCase();
  const existing = await db.users.findOne({ email });
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'An account with this email already exists.');
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(input.password);
  const doc: UserDoc = {
    _id: id,
    name: input.name.trim(),
    email,
    passwordHash,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await db.users.insertOne(doc);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new AppError(409, 'CONFLICT', 'An account with this email already exists.');
    }
    throw err;
  }

  const token = signAuthJwt({ sub: id, email }, config.jwtSecret);
  return {
    user: { id, name: doc.name, email, createdAt: now },
    token,
  };
}

const DUMMY_PASSWORD_HASH = `scrypt$${'00'.repeat(16)}$${'00'.repeat(64)}`;

export async function loginUser(
  db: AppDatabase,
  config: AppConfig,
  input: LoginInput,
): Promise<{ user: PublicUser; token: string }> {
  const email = input.email.trim().toLowerCase();
  const row = await db.users.findOne({ email });

  if (!row) {
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
  }

  const valid = await verifyPassword(input.password, row.passwordHash);
  if (!valid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
  }

  const token = signAuthJwt({ sub: row._id, email: row.email }, config.jwtSecret);
  return {
    user: {
      id: row._id,
      name: row.name,
      email: row.email,
      createdAt: row.createdAt,
    },
    token,
  };
}

export async function getUserById(db: AppDatabase, userId: string): Promise<PublicUser | null> {
  const row = await db.users.findOne({ _id: userId });
  if (!row) return null;
  return {
    id: row._id,
    name: row.name,
    email: row.email,
    createdAt: row.createdAt,
  };
}
