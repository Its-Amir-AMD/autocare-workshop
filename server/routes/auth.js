import { Router } from 'express';
import { getDb } from '../db.js';
import { verifyPassword, hashPassword, newToken } from '../security.js';
import { authRequired, logAudit } from '../auth.js';
import { ah, badRequest, nowIso, cleanStr } from '../utils.js';

const router = Router();
const attempts = new Map();

function tooManyAttempts(key) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < 5 * 60 * 1000);
  attempts.set(key, list);
  return list.length >= 8;
}
function recordFailure(key) {
  const list = attempts.get(key) || [];
  list.push(Date.now());
  attempts.set(key, list);
}

router.post('/login', ah(async (req, res) => {
  const username = cleanStr(req.body.username).toLowerCase();
  const password = String(req.body.password || '');
  if (!username || !password) throw badRequest('نام کاربری و رمز عبور را وارد کنید.');
  const key = `${req.ip}:${username}`;
  if (tooManyAttempts(key)) throw badRequest('تلاش‌های ناموفق زیاد بود. چند دقیقه بعد دوباره امتحان کنید.', 429);
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE lower(username) = ?').get(username);
  if (!user || !verifyPassword(password, user.password_hash)) {
    recordFailure(key);
    throw badRequest('نام کاربری یا رمز عبور اشتباه است.', 401);
  }
  if (!user.active) throw badRequest('حساب کاربری شما غیرفعال شده است. با مدیر تماس بگیرید.', 403);
  attempts.delete(key);
  const token = newToken();
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now.toISOString());
  db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?,?,?,?)').run(token, user.id, expires.toISOString(), now.toISOString());
  db.prepare('UPDATE users SET last_login = ? WHERE id = ?').run(now.toISOString(), user.id);
  res.cookie('sid', token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 3600 * 1000, path: '/' });
  logAudit(user.id, 'ورود به سامانه', 'auth', user.id, '');
  const role = db.prepare('SELECT name, permissions FROM roles WHERE id = ?').get(user.role_id);
  res.json({
    user: { id: user.id, username: user.username, full_name: user.full_name, phone: user.phone, role_id: user.role_id, role_name: role.name, permissions: JSON.parse(role.permissions) }
  });
}));

router.post('/logout', ah(async (req, res) => {
  const token = req.cookies?.sid;
  if (token) {
    const db = getDb();
    const session = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
    if (session) logAudit(session.user_id, 'خروج از سامانه', 'auth', session.user_id, '');
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }
  res.clearCookie('sid', { path: '/' });
  res.json({ ok: true });
}));

router.get('/me', authRequired, ah(async (req, res) => {
  res.json({
    user: {
      id: req.user.id, username: req.user.username, full_name: req.user.full_name, phone: req.user.phone,
      role_id: req.user.role_id, role_name: req.user.role_name, permissions: req.user.permissions
    }
  });
}));

router.post('/change-password', authRequired, ah(async (req, res) => {
  const current = String(req.body.current_password || '');
  const next = String(req.body.new_password || '');
  if (next.length < 6) throw badRequest('رمز عبور جدید باید حداقل ۶ کاراکتر باشد.');
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!verifyPassword(current, user.password_hash)) throw badRequest('رمز عبور فعلی درست نیست.');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(next), user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?').run(user.id, req.user.token);
  logAudit(req.user.id, 'تغییر رمز عبور', 'user', user.id, '');
  res.json({ ok: true });
}));

export default router;
