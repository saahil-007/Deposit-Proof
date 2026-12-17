import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config/env.ts';
import type { LoginInput, RegisterInput } from '../../src/lib/validators.ts';
import { hashPassword, signAuthJwt, verifyPassword } from '../lib/crypto.ts';
import { AppError } from '../lib/errors.ts';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  created_at: string;
  updated_at: string;
}

export async function registerUser(
  db: DatabaseSync,
  config: AppConfig,
  input: RegisterInput,
): Promise<{ user: PublicUser; token: string }> {
  const email = input.email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as
    | { id: string }
    | undefined;
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'An account with this email already exists.');
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(input.password);

  try {
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, input.name.trim(), email, passwordHash, now, now);
  } catch (err) {
    if (err instanceof Error && err.message.toLowerCase().includes('unique')) {
      throw new AppError(409, 'CONFLICT', 'An account with this email already exists.');
    }
    throw err;
  }

  const token = signAuthJwt({ sub: id, email }, config.jwtSecret);
  return {
    user: { id, name: input.name.trim(), email, createdAt: now },
    token,
  };
}

export async function loginUser(
  db: DatabaseSync,
  config: AppConfig,
  input: LoginInput,
): Promise<{ user: PublicUser; token: string }> {
  const email = input.email.trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;

  if (!row) {
    // Run scrypt-equivalent timing work or reject directly with generic message
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
  }

  const valid = await verifyPassword(input.password, row.password_hash);
  if (!valid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password.');
  }

  const token = signAuthJwt({ sub: row.id, email: row.email }, config.jwtSecret);
  return {
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      createdAt: row.created_at,
    },
    token,
  };
}

export function getUserById(db: DatabaseSync, userId: string): PublicUser | null {
  const row = db
    .prepare('SELECT id, name, email, created_at FROM users WHERE id = ?')
    .get(userId) as { id: string; name: string; email: string; created_at: string } | undefined;
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.created_at,
  };
}
