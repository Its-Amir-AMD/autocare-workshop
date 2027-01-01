import multer from 'multer';
import path from 'path';
import crypto from 'crypto';
import { UPLOAD_DIR } from './utils.js';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ATTACHMENT_TYPES = [...IMAGE_TYPES, 'application/pdf'];

function makeStorage(prefix) {
  return multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
      let ext = path.extname(file.originalname || '').toLowerCase();
      if (!ext || ext.length > 8) {
        ext = file.mimetype === 'image/png' ? '.png' : file.mimetype === 'image/webp' ? '.webp' : file.mimetype === 'application/pdf' ? '.pdf' : '.jpg';
      }
      cb(null, `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
    }
  });
}

export const imageUpload = multer({
  storage: makeStorage('img'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (IMAGE_TYPES.includes(file.mimetype)) cb(null, true);
    else cb(new Error('فقط فایل تصویری (JPG، PNG، WebP یا GIF) مجاز است.'));
  }
});

export const attachmentUpload = multer({
  storage: makeStorage('file'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (ATTACHMENT_TYPES.includes(file.mimetype)) cb(null, true);
    else cb(new Error('فقط تصویر یا فایل PDF مجاز است.'));
  }
});

export const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }
});
