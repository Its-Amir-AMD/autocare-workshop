import { getDb } from './db.js';
import { nowIso } from './utils.js';

export const ALL_PERMISSIONS = [
  { key: 'dashboard.view', label: 'مشاهده داشبورد', group: 'عمومی' },
  { key: 'customers.view', label: 'مشاهده مشتریان', group: 'مشتریان و خودروها' },
  { key: 'customers.manage', label: 'افزودن و ویرایش مشتری', group: 'مشتریان و خودروها' },
  { key: 'vehicles.view', label: 'مشاهده خودروها و پرونده', group: 'مشتریان و خودروها' },
  { key: 'vehicles.manage', label: 'افزودن و ویرایش خودرو', group: 'مشتریان و خودروها' },
  { key: 'workorders.view', label: 'مشاهده سفارش‌های تعمیر', group: 'عملیات تعمیرگاه' },
  { key: 'workorders.manage', label: 'ایجاد و ویرایش سفارش تعمیر', group: 'عملیات تعمیرگاه' },
  { key: 'workorders.status', label: 'تغییر وضعیت سفارش', group: 'عملیات تعمیرگاه' },
  { key: 'workorders.checklist', label: 'تکمیل چک‌لیست بازرسی', group: 'عملیات تعمیرگاه' },
  { key: 'services.view', label: 'مشاهده خدمات', group: 'عملیات تعمیرگاه' },
  { key: 'services.manage', label: 'مدیریت خدمات و دسته‌بندی‌ها', group: 'عملیات تعمیرگاه' },
  { key: 'parts.view', label: 'مشاهده انبار و قطعات', group: 'انبار و مالی' },
  { key: 'parts.manage', label: 'مدیریت قطعات و موجودی', group: 'انبار و مالی' },
  { key: 'invoices.view', label: 'مشاهده فاکتورها', group: 'انبار و مالی' },
  { key: 'invoices.manage', label: 'صدور و ویرایش فاکتور', group: 'انبار و مالی' },
  { key: 'invoices.pay', label: 'ثبت پرداخت', group: 'انبار و مالی' },
  { key: 'reminders.view', label: 'مشاهده سرویس‌های دوره‌ای', group: 'عملیات تعمیرگاه' },
  { key: 'reminders.manage', label: 'مدیریت سرویس‌های دوره‌ای', group: 'عملیات تعمیرگاه' },
  { key: 'reports.view', label: 'مشاهده گزارش‌های مدیریتی', group: 'انبار و مالی' },
  { key: 'import.export', label: 'ورود و خروج اکسل', group: 'سیستم' },
  { key: 'users.manage', label: 'مدیریت کاربران و نقش‌ها', group: 'سیستم' },
  { key: 'settings.manage', label: 'تغییر تنظیمات', group: 'سیستم' },
  { key: 'backup.manage', label: 'پشتیبان‌گیری و بازیابی', group: 'سیستم' },
  { key: 'audit.view', label: 'مشاهده تاریخچه فعالیت کاربران', group: 'سیستم' }
];
export const ALL_PERMISSION_KEYS = ALL_PERMISSIONS.map((p) => p.key);

export function authRequired(req, res, next) {
  const token = req.cookies?.sid;
  if (!token) return res.status(401).json({ error: 'برای ادامه باید وارد شوید.' });
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!session) return res.status(401).json({ error: 'نشست شما معتبر نیست. دوباره وارد شوید.' });
  if (new Date(session.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return res.status(401).json({ error: 'نشست شما منقضی شده است. دوباره وارد شوید.' });
  }
  const row = db.prepare(`
    SELECT u.id, u.username, u.full_name, u.phone, u.active, u.role_id, r.name AS role_name, r.permissions
    FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?
  `).get(session.user_id);
  if (!row || !row.active) return res.status(401).json({ error: 'حساب کاربری غیرفعال است.' });
  let permissions = [];
  try { permissions = JSON.parse(row.permissions || '[]'); } catch { permissions = []; }
  req.user = { ...row, permissions, token };
  next();
}

export function requirePerm(perm) {
  return (req, res, next) => {
    const perms = req.user?.permissions || [];
    if (perms.includes('*') || perms.includes(perm)) return next();
    return res.status(403).json({ error: 'شما اجازه دسترسی به این بخش را ندارید.' });
  };
}

export function logAudit(userId, action, entity = '', entityId = null, details = '') {
  try {
    getDb().prepare('INSERT INTO audit_logs (user_id, action, entity, entity_id, details, created_at) VALUES (?,?,?,?,?,?)')
      .run(userId || null, action, entity, entityId ?? null, typeof details === 'string' ? details : JSON.stringify(details), nowIso());
  } catch (e) {
    console.error('audit log failed', e.message);
  }
}
