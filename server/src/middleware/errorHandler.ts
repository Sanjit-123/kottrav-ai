import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class AppError extends Error {
  statusCode: number;
  details?: unknown;

  constructor(message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      details: err.details,
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  const maybeErr = err as { code?: number; name?: string; message?: string };
  if (maybeErr?.code === 11000) {
    res.status(409).json({ error: 'Duplicate record already exists', details: maybeErr.message });
    return;
  }

  if (maybeErr?.name === 'CastError') {
    res.status(400).json({ error: 'Invalid identifier format' });
    return;
  }

  console.error('Unhandled API Error:', err);
  res.status(500).json({ error: maybeErr?.message || 'Internal server error' });
}
