import type { NextFunction, Request, Response } from 'express';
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

  console.error(
    JSON.stringify({
      level: 'error',
      requestId: req.requestId,
      message: err instanceof Error ? err.message : 'Unexpected server error',
    }),
  );

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred. Please try again.',
    },
  });
}
