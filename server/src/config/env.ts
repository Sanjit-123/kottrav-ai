import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isVercel: Boolean(process.env.VERCEL),
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/kottrav_ai',
  useInMemoryDbFallback:
    process.env.VERCEL
      ? process.env.USE_IN_MEMORY_DB_FALLBACK === 'true'
      : process.env.USE_IN_MEMORY_DB_FALLBACK !== 'false',
  jwtSecret: process.env.JWT_SECRET || 'kottrav-ai-dev-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  storefrontUrl: process.env.STOREFRONT_URL || '',
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  uploadDir: process.env.VERCEL
    ? '/tmp/kottrav-uploads'
    : path.resolve(__dirname, '../../', process.env.UPLOAD_DIR || 'uploads'),
  aiEngineUrl: process.env.AI_ENGINE_URL || 'http://127.0.0.1:8000',
  storefrontWebhookKey: process.env.STOREFRONT_WEBHOOK_KEY || 'kottravai-storefront-dev-key',
};
