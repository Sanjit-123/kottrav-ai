import { ZodSchema } from 'zod';

export function parseBody<T>(schema: ZodSchema<T>, data: unknown): T {
  return schema.parse(data);
}
