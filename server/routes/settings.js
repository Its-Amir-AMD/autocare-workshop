import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { getDb } from '../db.js';
import { authRequired, requirePerm, logAudit } from '../auth.js';
import { ah, badRequest, cleanStr, toNum, UPLOAD_DIR } from '../utils.js';
import { imageUpload } from '../upload.js';
import { seedDemo, clearDemo } from '../seed.js';

const router = Router();

export function getSettings(db = getDb()) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

router.get('/', authRequired, ah(async (req, res) => {
  const db = getDb();
  const demoCount = db.prepare('SELECT COUNT(*) AS c FROM vehicles WHERE is_demo = 1').get().c;
  res.json({ ...getSettings(db), _demo_count: demoCount });
}));

const ALLOWED = ['workshop_name', 'phone', 'address', 'currency', 'tax_enabled', 'tax_rate', 'invoice_footer', 'invoice_note', 'logo_url'];

router.put('/', requirePerm('settings.manage'), ah(async (req, res) => {
  const db = getDb();
  const b = req.body || {};
  const updates = {};
  for (const key of ALLOWED) {
    if (b[key] === undefined) continue;
    updates[key] = cleanStr(b[key]);
  }
  if (updates.workshop_name !== undefined && updates.workshop_name.length < 2) throw badRequest('نام تعمیرگاه را وارد کنید.');
  if (updates.tax_rate !== undefined) {
    const v = toNum(updates.tax_rate, NaN);
    if (!Number.isFinite(v) || v < 0 || v > 100) throw badRequest('درصد مالیات باید بین ۰ تا ۱۰۰ باشد.');
    updates.tax_rate = String(v);
  }
  if (updates.tax_enabled !== undefined) updates.tax_enabled = updates.tax_enabled === '1' || updates.tax_enabled === 'true' ? '1' : '0';
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [k, v] of Object.entries(updates)) stmt.run(k, v);
  logAudit(req.user.id, 'ویرایش تنظیمات', 'settings', null, Object.keys(updates).join(', '));
  res.json(getSettings(db));
}));

router.post('/logo', requirePerm('settings.manage'), imageUpload.single('logo'), ah(async (req, res) => {
  if (!req.file) throw badRequest('لوگو را انتخاب کنید.');
  const db = getDb();
  const old = getSettings(db).logo_url;
  const url = `/uploads/${req.file.filename}`;
  db.prepare("INSERT INTO settings (key, value) VALUES ('logo_url', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(url);
  if (old?.startsWith('/uploads/')) {
    const p = path.join(UPLOAD_DIR, path.basename(old));
    if (fs.existsSync(p)) { try { fs.unlinkSync(p); } catch { /* ignore */ } }
  }
  logAudit(req.user.id, 'تغییر لوگوی تعمیرگاه', 'settings', null, url);
  res.json(getSettings(db));
}));

router.post('/demo', requirePerm('settings.manage'), ah(async (req, res) => {
  const action = cleanStr(req.body?.action);
  if (action === 'seed') {
    const created = seedDemo(true);
    if (!created) throw badRequest('داده‌های نمونه از قبل وجود دارند. ابتدا آن‌ها را پاک کنید.', 409);
    logAudit(req.user.id, 'ایجاد داده‌های نمونه', 'settings', null, '');
    return res.json({ ok: true, message: 'داده‌های نمونه ایجاد شد.' });
  }
  if (action === 'clear') {
    clearDemo();
    logAudit(req.user.id, 'حذف داده‌های نمونه', 'settings', null, '');
    return res.json({ ok: true, message: 'داده‌های نمونه حذف شد.' });
  }
  throw badRequest('عملیات نامعتبر است.');
}));

export default router;
