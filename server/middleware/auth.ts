import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config/env.ts';
import { verifyAuthJwt } from '../lib/crypto.ts';
import { AppError } from '../lib/errors.ts';

export const AUTH_COOKIE_NAME = 'dp_token';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
      authViaCookie?: boolean;
    }
  }
}

export function setAuthCookie(req: Request, res: Response, token: string) {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    ...(isHttps ? { partitioned: true } : {}),
    maxAge: 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    ...(isHttps ? { partitioned: true } : {}),
    path: '/',
  });
}

function getAllowedHosts(req: Request, config: AppConfig): Set<string> {
  const hosts = new Set<string>();
  const reqHost = req.get('host');
  if (reqHost) hosts.add(reqHost.toLowerCase());
  const fwdHost = req.get('x-forwarded-host');
  if (fwdHost) {
    for (const part of fwdHost.split(',')) {
      const trimmed = part.trim().toLowerCase();
      if (trimmed) hosts.add(trimmed);
    }
  }
  for (const urlStr of [config.clientOrigin, config.appBaseUrl]) {
    try {
      hosts.add(new URL(urlStr).host.toLowerCase());
    } catch {
      // ignore invalid URL
    }
  }
  return hosts;
}

async function resolveAuth(
  req: Request,
  db: DatabaseSync,
  config: AppConfig,
): Promise<{ user: AuthenticatedUser; viaCookie: boolean } | null> {
  const findUserStmt = db.prepare('SELECT id, name, email FROM users WHERE id = ?');
  const authHeader = req.get('authorization');
  let rawToken: string | null = null;
  let viaCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  } else if (req.cookies && typeof req.cookies[AUTH_COOKIE_NAME] === 'string') {
    rawToken = req.cookies[AUTH_COOKIE_NAME];
    viaCookie = true;
  }

  if (!rawToken) return null;

  if (viaCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('origin') || req.get('referer');
    if (origin) {
      try {
        const originHost = new URL(origin).host.toLowerCase();
        const allowed = getAllowedHosts(req, config);
        if (!allowed.has(originHost)) {
          throw new AppError(403, 'FORBIDDEN', 'Cross-origin mutation rejected.');
        }
      } catch (err) {
        if (err instanceof AppError) throw err;
        throw new AppError(403, 'FORBIDDEN', 'Invalid request origin.');
      }
    }
  }

  const payload = verifyAuthJwt(rawToken, config.jwtSecret);
  if (!payload) return null;

  const userRow = findUserStmt.get(payload.sub) as
    | { id: string; name: string; email: string }
    | undefined;
  if (!userRow) return null;

  return { user: userRow, viaCookie };
}

export function createOptionalAuthMiddleware(db: DatabaseSync, config: AppConfig) {
  return async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
    try {
      const resolved = await resolveAuth(req, db, config);
      if (resolved) {
        req.authUser = resolved.user;
        req.authViaCookie = resolved.viaCookie;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function createAuthMiddleware(db: DatabaseSync, config: AppConfig) {
  return async function requireAuth(req: Request, _res: Response, next: NextFunction) {
    try {
      const resolved = await resolveAuth(req, db, config);
      if (!resolved) {
        next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
        return;
      }
      req.authUser = resolved.user;
      req.authViaCookie = resolved.viaCookie;
      next();
    } catch (err) {
      next(err);
    }
  };
}
