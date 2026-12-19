import type { NextFunction, Request, Response } from 'express';
import {
  isMongoConflictOrTransientError,
  isMongoConnectivityError,
} from '../config/db.ts';
import { AppError } from '../lib/errors.ts';

export function errorMiddleware(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof SyntaxError && (err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Malformed JSON request body.',
      },
    });
    return;
  }

  const multerErr = err as { code?: string; message?: string };
  if (multerErr?.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Photo exceeds the 5 MB upload limit.',
      },
    });
    return;
  }
  if (typeof multerErr?.code === 'string' && multerErr.code.startsWith('LIMIT_')) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: multerErr.message || 'Invalid multipart upload request.',
      },
    });
    return;
  }

  if (isMongoConnectivityError(err)) {
    console.error(
      JSON.stringify({
        level: 'error',
        requestId: req.requestId,
        name: err instanceof Error ? err.name : 'MongoConnectivityError',
        message: err instanceof Error ? err.message : 'Database connectivity error',
      }),
    );
    res.status(503).json({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Database is temporarily unavailable. Please try again in a moment.',
      },
    });
    return;
  }

  if (isMongoConflictOrTransientError(err)) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        requestId: req.requestId,
        name: err instanceof Error ? err.name : 'MongoConflict',
        code: (err as { code?: number }).code,
        message: err instanceof Error ? err.message : 'Concurrent database conflict',
      }),
    );
    res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'Concurrent update conflict. Please try again.',
      },
    });
    return;
  }

  console.error(
    JSON.stringify({
      level: 'error',
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      name: err instanceof Error ? err.name : 'UnknownError',
      code: err && typeof err === 'object' ? (err as { code?: unknown }).code : undefined,
      errorLabels:
        err && typeof err === 'object' ? (err as { errorLabels?: unknown }).errorLabels : undefined,
      message: err instanceof Error ? err.message : 'Unexpected server error',
      stack: err instanceof Error ? err.stack : undefined,
    }),
  );

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred. Please try again.',
    },
  });
}
