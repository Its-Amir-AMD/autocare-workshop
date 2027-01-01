import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT_DIR, 'data');
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(ROOT_DIR, 'uploads');
export const DB_FILE = process.env.DB_PATH || path.join(DATA_DIR, 'workshop.db');

for (const dir of [DATA_DIR, UPLOAD_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export const nowIso = () => new Date().toISOString();

const tehranDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit'
});
export const todayStr = (d = new Date()) => tehranDate.format(d);

export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Start of a Gregorian date (YYYY-MM-DD) in Tehran, as UTC ISO string. */
export function tehranStart(dateStr) {
  return new Date(`${dateStr}T00:00:00+03:30`).toISOString();
}

export function monthStartStr(base = todayStr()) {
  return `${base.slice(0, 8)}01`;
}

export function yearStartStr(base = todayStr()) {
  return `${base.slice(0, 4)}-01-01`;
}

export function cleanStr(v) {
  if (v === undefined || v === null) return '';
  return String(v).trim();
}

export function toNum(v, fallback = 0) {
  if (v === undefined || v === null || v === '') return fallback;
  const n = Number(String(v).replace(/[,\s٫٬]/g, '').replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
  return Number.isFinite(n) ? n : fallback;
}

export function toInt(v, fallback = 0) {
  return Math.trunc(toNum(v, fallback));
}

export function badRequest(message, status = 400) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export function ah(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function pageParams(req, defaultLimit = 20) {
  const page = Math.max(1, toInt(req.query.page, 1));
  const limit = Math.min(200, Math.max(1, toInt(req.query.limit, defaultLimit)));
  return { page, limit, offset: (page - 1) * limit };
}

export function orderBy(req, allowed, fallback) {
  const sort = allowed.includes(req.query.sort) ? req.query.sort : fallback;
  const dir = String(req.query.dir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  return `${sort} ${dir}`;
}

/** Parse a date that may be Gregorian (YYYY-MM-DD) or Jalali (1405/05/10). */
export function normalizeDateInput(value, jalaali) {
  const s = cleanStr(value);
  if (!s) return '';
  const normalized = s.replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  let m = normalized.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (!m) return '';
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y > 1600) return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  try {
    const g = jalaali.toGregorian(y, mo, d);
    if (!jalaali.isValidJalaaliDate(y, mo, d)) return '';
    return `${g.gy}-${String(g.gm).padStart(2, '0')}-${String(g.gd).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

export const WORK_ORDER_STATUSES = [
  { key: 'received', label: 'پذیرش‌شده' },
  { key: 'inspecting', label: 'در انتظار بررسی' },
  { key: 'waiting_approval', label: 'در انتظار تأیید مشتری' },
  { key: 'in_progress', label: 'در حال تعمیر' },
  { key: 'waiting_part', label: 'در انتظار قطعه' },
  { key: 'ready', label: 'آماده تحویل' },
  { key: 'delivered', label: 'تحویل‌شده' },
  { key: 'canceled', label: 'لغوشده' }
];
export const STATUS_KEYS = WORK_ORDER_STATUSES.map((s) => s.key);
