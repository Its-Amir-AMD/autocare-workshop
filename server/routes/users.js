import { Router } from 'express';
import { getDb } from '../db.js';
import { ALL_PERMISSIONS, ALL_PERMISSION_KEYS, requirePerm, logAudit } from '../auth.js';
import { hashPassword } from '../security.js';
import { ah, badRequest, nowIso, cleanStr, toInt, pageParams, todayStr, tehranStart, addDays } from '../utils.js';

const router = Router();

router.get('/permissions', ah(async (req, res) => {
  res.json({ items: ALL_PERMISSIONS });
}));

/* ---------- نقش‌ها ---------- */
router.get('/roles', requirePerm('users.manage'), ah(async (req, res) => {
  const db = getDb();
  const items = db.prepare(`SELECT r.*, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS user_count FROM roles r ORDER BY r.id`).all()
    .map((r) => ({ ...r, permissions: JSON.parse(r.permissions || '[]') }));
  res.json({ items });
}));

function parsePerms(list) {
  if (!Array.isArray(list)) throw badRequest('فهرست دسترسی‌ها معتبر نیست.');
  const cleaned = [...new Set(list.map(String))].filter((p) => ALL_PERMISSION_KEYS.includes(p));
  return cleaned;
}

router.post('/roles', requirePerm('users.manage'), ah(async (req, res) => {
  const db = getDb();
  const name = cleanStr(req.body?.name);
  if (name.length < 2) throw badRequest('نام نقش را وارد کنید.');
  if (db.prepare('SELECT id FROM roles WHERE name = ?').get(name)) throw badRequest('نقشی با این نام وجود دارد.', 409);
  const permissions = parsePerms(req.body?.permissions || []);
  const r = db.prepare('INSERT INTO roles (name, description, permissions, is_system, created_at) VALUES (?,?,?,?,?)')
    .run(name, cleanStr(req.body?.description), JSON.stringify(permissions), 0, nowIso());
  const id = Number(r.lastInsertRowid);
  logAudit(req.user.id, 'ایجاد نقش', 'role', id, name);
  res.status(201).json({ ...db.prepare('SELECT * FROM roles WHERE id = ?').get(id), permissions });
}));

router.put('/roles/:id', requirePerm('users.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(id);
  if (!role) throw badRequest('نقش پیدا نشد.', 404);
  let name = cleanStr(req.body?.name) || role.name;
  if (role.is_system && name !== role.name) throw badRequest('نام نقش‌های پیش‌فرض قابل تغییر نیست.', 409);
  if (db.prepare('SELECT id FROM roles WHERE name = ? AND id <> ?').get(name, id)) throw badRequest('نقش دیگری با این نام وجود دارد.', 409);
  let permissions = req.body?.permissions !== undefined ? parsePerms(req.body.permissions) : JSON.parse(role.permissions || '[]');
  if (role.name === 'مدیر کل') permissions = ['*'];
  if (role.is_system && role.name !== 'مدیر کل' && req.body?.name && name !== role.name) throw badRequest('نام نقش‌های پیش‌فرض قابل تغییر نیست.', 409);
  const desc = req.body?.description !== undefined ? cleanStr(req.body.description) : role.description;
  db.prepare('UPDATE roles SET name = ?, description = ?, permissions = ? WHERE id = ?').run(name, desc, JSON.stringify(permissions), id);
  // اگر دسترسی‌های نقش تغییر کرد، نشست‌های کاربران همان نقش باطل می‌شوند تا دسترسی جدید اعمال شود
  if (role.name !== 'مدیر کل') db.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role_id = ?) AND user_id <> ?').run(id, req.user.id);
  logAudit(req.user.id, 'ویرایش نقش', 'role', id, name);
  res.json({ ...db.prepare('SELECT * FROM roles WHERE id = ?').get(id), permissions });
}));

router.delete('/roles/:id', requirePerm('users.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(id);
  if (!role) throw badRequest('نقش پیدا نشد.', 404);
  if (role.is_system) throw badRequest('نقش‌های پیش‌فرض قابل حذف نیستند.', 409);
  const count = db.prepare('SELECT COUNT(*) AS c FROM users WHERE role_id = ?').get(id).c;
  if (count) throw badRequest('این نقش به کاربر اختصاص دارد. ابتدا کاربران را به نقش دیگری منتقل کنید.', 409);
  db.prepare('DELETE FROM roles WHERE id = ?').run(id);
  logAudit(req.user.id, 'حذف نقش', 'role', id, role.name);
  res.json({ ok: true });
}));

/* ---------- کاربران ---------- */
// فهرست کوتاه کاربران فعال برای انتخاب تعمیرکار در سفارش‌ها (برای همه کاربران واردشده)
router.get('/users/options', ah(async (req, res) => {
  const items = getDb().prepare(`
    SELECT u.id, u.full_name, r.name AS role_name FROM users u JOIN roles r ON r.id = u.role_id
    WHERE u.active = 1 ORDER BY u.full_name
  `).all();
  res.json({ items });
}));

router.get('/users', requirePerm('users.manage'), ah(async (req, res) => {
  const db = getDb();
  const items = db.prepare(`
    SELECT u.id, u.username, u.full_name, u.phone, u.role_id, u.active, u.last_login, u.created_at, r.name AS role_name
    FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.id
  `).all();
  res.json({ items });
}));

router.post('/users', requirePerm('users.manage'), ah(async (req, res) => {
  const db = getDb();
  const username = cleanStr(req.body?.username).toLowerCase();
  const fullName = cleanStr(req.body?.full_name);
  const password = String(req.body?.password || '');
  const roleId = toInt(req.body?.role_id);
  if (!/^[a-z0-9_.-]{3,30}$/.test(username)) throw badRequest('نام کاربری باید ۳ تا ۳۰ کاراکتر انگلیسی، عدد یا نقطه باشد.');
  if (fullName.length < 3) throw badRequest('نام و نام خانوادگی کاربر را وارد کنید.');
  if (password.length < 6) throw badRequest('رمز عبور باید حداقل ۶ کاراکتر باشد.');
  if (!db.prepare('SELECT id FROM roles WHERE id = ?').get(roleId)) throw badRequest('نقش کاربر را انتخاب کنید.');
  if (db.prepare('SELECT id FROM users WHERE lower(username) = ?').get(username)) throw badRequest('این نام کاربری قبلاً ثبت شده است.', 409);
  const r = db.prepare('INSERT INTO users (username, full_name, phone, password_hash, role_id, active, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(username, fullName, cleanStr(req.body?.phone), hashPassword(password), roleId, req.body?.active === false ? 0 : 1, nowIso());
  const id = Number(r.lastInsertRowid);
  logAudit(req.user.id, 'ایجاد کاربر', 'user', id, `${username} – ${fullName}`);
  res.status(201).json(db.prepare('SELECT id, username, full_name, phone, role_id, active, created_at FROM users WHERE id = ?').get(id));
}));

router.put('/users/:id', requirePerm('users.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) throw badRequest('کاربر پیدا نشد.', 404);
  const fullName = req.body?.full_name !== undefined ? cleanStr(req.body.full_name) : user.full_name;
  if (fullName.length < 3) throw badRequest('نام و نام خانوادگی کاربر را وارد کنید.');
  const roleId = req.body?.role_id !== undefined ? toInt(req.body.role_id) : user.role_id;
  if (!db.prepare('SELECT id FROM roles WHERE id = ?').get(roleId)) throw badRequest('نقش کاربر را انتخاب کنید.');
  const active = req.body?.active !== undefined ? (req.body.active ? 1 : 0) : user.active;
  if (id === req.user.id && (roleId !== user.role_id || !active)) throw badRequest('نمی‌توانید نقش خودتان را تغییر دهید یا حساب خود را غیرفعال کنید.', 409);
  const password = req.body?.password ? String(req.body.password) : '';
  if (password && password.length < 6) throw badRequest('رمز عبور جدید باید حداقل ۶ کاراکتر باشد.');
  db.prepare('UPDATE users SET full_name = ?, phone = ?, role_id = ?, active = ? WHERE id = ?')
    .run(fullName, req.body?.phone !== undefined ? cleanStr(req.body.phone) : user.phone, roleId, active, id);
  if (password) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  if (!active || roleId !== user.role_id) db.prepare('DELETE FROM sessions WHERE user_id = ? AND user_id <> ?').run(id, req.user.id);
  logAudit(req.user.id, 'ویرایش کاربر', 'user', id, fullName);
  res.json(db.prepare('SELECT id, username, full_name, phone, role_id, active, created_at FROM users WHERE id = ?').get(id));
}));

router.delete('/users/:id', requirePerm('users.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) throw badRequest('کاربر پیدا نشد.', 404);
  if (id === req.user.id) throw badRequest('نمی‌توانید حساب کاربری خودتان را حذف کنید.', 409);
  const adminRole = db.prepare("SELECT id FROM roles WHERE name = 'مدیر کل'").get();
  if (user.role_id === adminRole?.id) {
    const admins = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role_id = ? AND active = 1").get(adminRole.id).c;
    if (admins <= 1) throw badRequest('حداقل یک مدیر کل فعال باید در سیستم باقی بماند.', 409);
  }
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  logAudit(req.user.id, 'حذف کاربر', 'user', id, user.username);
  res.json({ ok: true });
}));

/* ---------- تاریخچه فعالیت کاربران ---------- */
router.get('/audit-logs', requirePerm('audit.view'), ah(async (req, res) => {
  const db = getDb();
  const { page, limit, offset } = pageParams(req, 30);
  const q = cleanStr(req.query.q);
  const where = [];
  const params = [];
  if (q) { where.push('(a.action LIKE ? OR a.entity LIKE ? OR a.details LIKE ? OR u.full_name LIKE ?)'); const like = `%${q}%`; params.push(like, like, like, like); }
  if (req.query.date_from) { where.push('a.created_at >= ?'); params.push(tehranStart(req.query.date_from)); }
  if (req.query.date_to) { where.push('a.created_at < ?'); params.push(tehranStart(addDays(req.query.date_to, 1))); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) AS c FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id ${whereSql}`).get(...params).c;
  const items = db.prepare(`
    SELECT a.*, u.full_name AS user_name, u.username FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
    ${whereSql} ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  res.json({ items, total, page, limit });
}));

export default router;
