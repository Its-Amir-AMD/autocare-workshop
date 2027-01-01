import * as jalaali from 'jalaali-js';

export const enDigits = (s) => String(s ?? '')
  .replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))
  .replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));

export const faNum = (n, opts = {}) => {
  const num = Number(n);
  if (!Number.isFinite(num)) return '۰';
  const { digits = 0 } = opts;
  return num.toLocaleString('fa-IR', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
};

let CURRENCY = 'تومان';
export const setCurrency = (c) => { if (c) CURRENCY = c; };
export const getCurrency = () => CURRENCY;
export const money = (n, currency = CURRENCY) => `${faNum(Math.round(Number(n) || 0))} ${currency}`;
export const moneyNum = (n) => faNum(Math.round(Number(n) || 0));

const dateFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' });
const dateTimeFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const timeFmt = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const weekdayFmt = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export function faDate(value) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return dateFmt.format(d);
}
export function faDateTime(value) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return dateTimeFmt.format(d);
}
export function faTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return timeFmt.format(d);
}
export function faTodayLong() {
  return weekdayFmt.format(new Date());
}

/** 'YYYY-MM-DD' میلادی → '۱۴۰۵/۰۵/۱۰' */
export function gregorianToJalaliFa(isoDate) {
  if (!isoDate) return '';
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  try {
    const j = jalaali.toJalaali(Number(m[1]), Number(m[2]), Number(m[3]));
    return faNum(j.jy) + '/' + String(j.jm).padStart(2, '0').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]) + '/' + String(j.jd).padStart(2, '0').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  } catch { return ''; }
}

/** تاریخ شمسی متنی → 'YYYY-MM-DD' میلادی (یا null) */
export function jalaliToGregorian(text) {
  const s = enDigits(String(text ?? '').trim());
  if (!s) return '';
  const m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (!m) return null;
  const jy = Number(m[1]), jm = Number(m[2]), jd = Number(m[3]);
  if (!jalaali.isValidJalaaliDate(jy, jm, jd)) return null;
  const g = jalaali.toGregorian(jy, jm, jd);
  return `${g.gy}-${String(g.gm).padStart(2, '0')}-${String(g.gd).padStart(2, '0')}`;
}

/** 'YYYY-MM-DD' میلادی → 'YYYY-MM-DD' شمسی با رقم انگلیسی (برای inputهای تاریخ) */
export function todayIso() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return parts;
}
export function isoToJalaliEn(isoDate) {
  if (!isoDate) return '';
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  try {
    const j = jalaali.toJalaali(Number(m[1]), Number(m[2]), Number(m[3]));
    return `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`;
  } catch { return ''; }
}
export function addDaysIso(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function addMonthsIso(isoDate, months) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** ISO datetime → مقدار input از نوع datetime-local (به وقت محلی مرورگر) */
export function isoToLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function localInputToIso(v) {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function daysFromToday(isoDate) {
  if (!isoDate) return null;
  const today = todayIso();
  return Math.round((new Date(`${isoDate}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000);
}

export function vehicleName(v) {
  if (!v) return '';
  return [v.brand, v.model, v.trim].filter(Boolean).join(' ');
}

export const WO_STATUSES = [
  { key: 'received', label: 'پذیرش‌شده', tone: 'blue' },
  { key: 'inspecting', label: 'در انتظار بررسی', tone: 'slate' },
  { key: 'waiting_approval', label: 'در انتظار تأیید مشتری', tone: 'amber' },
  { key: 'in_progress', label: 'در حال تعمیر', tone: 'indigo' },
  { key: 'waiting_part', label: 'در انتظار قطعه', tone: 'purple' },
  { key: 'ready', label: 'آماده تحویل', tone: 'teal' },
  { key: 'delivered', label: 'تحویل‌شده', tone: 'green' },
  { key: 'canceled', label: 'لغوشده', tone: 'red' }
];
export const WO_STATUS = Object.fromEntries(WO_STATUSES.map((s) => [s.key, s]));

export const INVOICE_STATUS = {
  paid: { label: 'پرداخت‌شده', tone: 'green' },
  partial: { label: 'پرداخت جزئی', tone: 'amber' },
  unpaid: { label: 'پرداخت‌نشده', tone: 'red' }
};

export const PAY_METHODS = [
  { key: 'cash', label: 'نقدی', icon: '💵' },
  { key: 'card', label: 'کارت‌خوان', icon: '💳' },
  { key: 'transfer', label: 'انتقالی', icon: '🏦' }
];
export const PAY_METHOD = Object.fromEntries(PAY_METHODS.map((m) => [m.key, m]));

export const CHECK_RESULTS = {
  pending: { label: 'بررسی‌نشده', tone: 'slate' },
  ok: { label: 'سالم', tone: 'green' },
  check: { label: 'نیازمند بررسی / سرویس', tone: 'amber' },
  repair: { label: 'نیازمند تعمیر / تعویض', tone: 'red' }
};

export const REMINDER_STATUS = {
  overdue: { label: 'عقب‌افتاده', tone: 'red' },
  due_soon: { label: 'نزدیک به موعد', tone: 'amber' },
  ok: { label: 'عادی', tone: 'green' }
};

export const FUEL_TYPES = ['بنزین', 'گازوئیل', 'بنزین / CNG', 'هیبریدی', 'برقی', 'دوگانه‌سوز'];
export const PART_UNITS = ['عدد', 'ست', 'جفت', 'حلب', 'لیتر', 'متر', 'کیلوگرم'];
export const PAYMENT_METHOD_LABEL = { cash: 'نقدی', card: 'کارت‌خوان', transfer: 'انتقالی' };

export const cx = (...args) => args.filter(Boolean).join(' ');
export const toNum = (v) => {
  const n = Number(enDigits(String(v ?? '')).replace(/[,\s]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export function normalizePlateInput(v) {
  return enDigits(v || '').replace(/\s+/g, ' ').trim();
}

export const fmtDuration = (min) => {
  const m = Number(min) || 0;
  if (m < 60) return `${faNum(m)} دقیقه`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${faNum(h)} ساعت و ${faNum(r)} دقیقه` : `${faNum(h)} ساعت`;
};
