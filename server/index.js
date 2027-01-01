import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { openDb, closeDb } from './db.js';
import { seedBase, seedDemo } from './seed.js';
import { authRequired } from './auth.js';
import { ROOT_DIR, UPLOAD_DIR } from './utils.js';

import authRoutes from './routes/auth.js';
import customerRoutes from './routes/customers.js';
import vehicleRoutes from './routes/vehicles.js';
import serviceRoutes from './routes/services.js';
import partRoutes from './routes/parts.js';
import workOrderRoutes from './routes/workorders.js';
import checklistRoutes from './routes/checklists.js';
import reminderRoutes from './routes/reminders.js';
import invoiceRoutes from './routes/invoices.js';
import dashboardRoutes from './routes/dashboard.js';
import searchRoutes from './routes/search.js';
import reportRoutes from './routes/reports.js';
import settingsRoutes from './routes/settings.js';
import userRoutes from './routes/users.js';
import backupRoutes from './routes/backup.js';
import excelRoutes from './routes/excel.js';

openDb();
seedBase();
if (process.env.DEMO_SEED !== '0') {
  try { seedDemo(); } catch (e) { console.error('demo seed failed:', e.message); }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', fallthrough: false }));

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', authRequired, dashboardRoutes);
app.use('/api/customers', authRequired, customerRoutes);
app.use('/api/vehicles', authRequired, vehicleRoutes);
app.use('/api/services', authRequired, serviceRoutes);
app.use('/api/parts', authRequired, partRoutes);
app.use('/api/work-orders', authRequired, workOrderRoutes);
app.use('/api/checklists', authRequired, checklistRoutes);
app.use('/api/reminders', authRequired, reminderRoutes);
app.use('/api/invoices', authRequired, invoiceRoutes);
app.use('/api/search', authRequired, searchRoutes);
app.use('/api/reports', authRequired, reportRoutes);
app.use('/api/settings', authRequired, settingsRoutes);
app.use('/api', authRequired, userRoutes);
app.use('/api/backup', authRequired, backupRoutes);
app.use('/api/excel', authRequired, excelRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'نشانی درخواستی در سرور پیدا نشد.' }));

const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  // فایل‌های برنامه گوشی (PWA) باید بدون کش قدیمی سرو شوند
  app.get(['/sw.js', '/manifest.webmanifest'], (req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Service-Worker-Allowed', '/');
    next();
  });
  app.use(express.static(distDir, { index: false, maxAge: '1h' }));
  app.use((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(404).json({ error: 'مسیر پیدا نشد.' });
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.use((req, res) => res.status(503).json({ error: 'نسخه ساخته‌شده رابط کاربری پیدا نشد. ابتدا npm run build را اجرا کنید.' }));
}

// مدیریت متمرکز خطاها
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'حجم فایل بیش از حد مجاز است.' });
    return res.status(400).json({ error: 'خطا در بارگذاری فایل: ' + err.message });
  }
  const msg = String(err.message || '');
  if (msg.includes('UNIQUE constraint failed')) return res.status(409).json({ error: 'این اطلاعات تکراری است و قبلاً ثبت شده است.' });
  if (msg.includes('FOREIGN KEY constraint failed')) return res.status(409).json({ error: 'این مورد در بخش‌های دیگر استفاده شده و قابل حذف یا تغییر نیست.' });
  if (msg.includes('SQLITE_BUSY')) return res.status(503).json({ error: 'پایگاه داده مشغول است. لطفاً دوباره تلاش کنید.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'حجم درخواست بیش از حد مجاز است.' });
  const status = err.status || 500;
  if (status >= 500) console.error('[server error]', err);
  res.status(status).json({ error: status >= 500 ? 'خطای داخلی سرور رخ داد. لطفاً دوباره تلاش کنید.' : msg });
});

const PORT = Number(process.env.PORT || 3001);
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`AutoCare API server is running on http://localhost:${PORT}`);
});

function shutdown() {
  server.close(() => { closeDb(); process.exit(0); });
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

export default app;
