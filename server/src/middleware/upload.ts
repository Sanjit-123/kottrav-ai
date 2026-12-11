import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { env } from '../config/env';

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    try {
      if (!fs.existsSync(env.uploadDir)) {
        fs.mkdirSync(env.uploadDir, { recursive: true });
      }
    } catch {
      // Ignore if ephemeral directory already handled by runtime
    }
    cb(null, env.uploadDir);
  },
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}-${safeName}`);
  },
});

export const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowedExt = ['.png', '.jpg', '.jpeg', '.webp', '.pdf'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExt.includes(ext)) {
      cb(new Error('Only PNG, JPG, WEBP images and PDF documents are allowed'));
      return;
    }
    cb(null, true);
  },
});
