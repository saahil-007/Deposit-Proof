import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../lib/errors.ts';

function stripUnsafeKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripUnsafeKeys);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k.startsWith('$') || k === '__proto__' || k === 'constructor' || k === 'prototype') {
        continue;
      }
      out[k] = stripUnsafeKeys(v);
    }
    return out;
  }
  return value;
}

export function validateBody<T>(schema: ZodType<T>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const sanitized = stripUnsafeKeys(req.body);
    const parsed = schema.safeParse(sanitized);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      next(
        new AppError(400, 'VALIDATION_ERROR', first?.message || 'Invalid request body.', parsed.error.issues),
      );
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function validateQuery<T>(schema: ZodType<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const sanitized = stripUnsafeKeys(req.query);
    const parsed = schema.safeParse(sanitized);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      next(
        new AppError(400, 'VALIDATION_ERROR', first?.message || 'Invalid query parameters.', parsed.error.issues),
      );
      return;
    }
    res.locals.validatedQuery = parsed.data;
    next();
  };
}

export function validateParam(paramName: string, pattern: RegExp, message: string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const raw = req.params[paramName];
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value || !pattern.test(value)) {
      next(new AppError(400, 'VALIDATION_ERROR', message));
      return;
    }
    req.params[paramName] = value;
    next();
  };
}
