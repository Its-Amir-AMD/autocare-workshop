import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { getDb, closeDb, reopenDb } from '../db.js';
import { requirePerm, logAudit } from '../auth.js';
import { ah, badRequest, DATA_DIR, DB_FILE, todayStr } from '../utils.js';
import { memoryUpload } from '../upload.js';

const router = Router();
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

const REQUIRED_TABLES = ['users', 'roles', 'vehicles', 'work_orders', 'invoices', 'invoice_items', 'payments', 'settings', 'sessions', 'parts', 'customers'];

function makeSnapshot(targetPath) {
  const db = getDb();
  const safe = targetPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${safe}'`);
}

router.get('/info', requirePerm('backup.manage'), ah(async (req, res) => {
  const db = getDb();
  const counts = {};
  for (const t of ['customers', 'vehicles', 'work_orders', 'invoices', 'payments', 'parts', 'users']) {
    counts[t] = db.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get().c;
  }
  let size = 0;
  try { size = fs.statSync(DB_FILE).size; } catch { /* ignore */ }
  res.json({ counts, dbSize: size, dbFile: DB_FILE, backupDir: BACKUP_DIR });
}));

router.get('/download', requirePerm('backup.manage'), ah(async (req, res) => {
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
  const filename = `autocare-backup-${todayStr()}-${stamp}.db`;
  const tmp = path.join(BACKUP_DIR, `_export-${Date.now()}.db`);
  makeSnapshot(tmp);
  logAudit(req.user.id, 'تهیه نسخه پشتیبان', 'backup', null, filename);
  res.download(tmp, filename, (err) => {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    if (err && !res.headersSent) res.status(500).json({ error: 'خطا در ارسال فایل پشتیبان.' });
  });
}));

router.post('/restore', requirePerm('backup.manage'), memoryUpload.single('backup'), ah(async (req, res) => {
  if (!req.file || !req.file.buffer) throw badRequest('فایل پشتیبان را انتخاب کنید.');
  const buf = req.file.buffer;
  if (buf.length < 100 || buf.subarray(0, 16).toString('latin1') !== 'SQLite format 3\u0000') {
    throw badRequest('فایل انتخاب‌شده یک پایگاه داده SQLite معتبر نیست.');
  }
  const tmp = path.join(DATA_DIR, `restore-upload-${Date.now()}.db`);
  const safety = path.join(BACKUP_DIR, `pre-restore-${Date.now()}.db`);
  fs.writeFileSync(tmp, buf);
  let safetyMade = false;
  try {
    makeSnapshot(safety);
    safetyMade = true;
  } catch { /* اگر تهیه نسخه ایمنی ممکن نشد، ادامه می‌دهیم */ }

  // اعتبارسنجی محتوای فایل قبل از جایگزینی
  let tables = [];
  try {
    const { DatabaseSync } = await import('node:sqlite');
    const check = new DatabaseSync(tmp, { readOnly: true });
    tables = check.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
    check.close();
  } catch {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw badRequest('فایل پشتیبان قابل خواندن نیست یا آسیب دیده است.');
  }
  const missing = REQUIRED_TABLES.filter((t) => !tables.includes(t));
  if (missing.length) {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw badRequest('ساختار فایل پشتیبان با این نرم‌افزار سازگار نیست. جداول ضروری پیدا نشد.');
  }

  closeDb();
  for (const suffix of ['-wal', '-shm']) { try { fs.unlinkSync(DB_FILE + suffix); } catch { /* ignore */ } }
  fs.copyFileSync(tmp, DB_FILE);
  try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  reopenDb();

  // بررسی نهایی پس از بازیابی
  const db = getDb();
  const ok = db.prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table'").get().c;
  if (!ok) {
    closeDb();
    if (safetyMade) fs.copyFileSync(safety, DB_FILE);
    reopenDb();
    throw badRequest('بازیابی انجام نشد. نسخه قبلی پایگاه داده بازگردانده شد.', 500);
  }
  logAudit(req.user.id, 'بازیابی نسخه پشتیبان', 'backup', null, req.file.originalname || '');
  res.clearCookie('sid', { path: '/' });
  res.json({ ok: true, message: 'پایگاه داده با موفقیت بازیابی شد. لطفاً دوباره وارد شوید.' });
}));

export default router;
