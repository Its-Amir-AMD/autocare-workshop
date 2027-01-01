import { Router } from 'express';
import { getDb } from '../db.js';
import { requirePerm, logAudit } from '../auth.js';
import { ah, badRequest, nowIso, cleanStr, toInt, toNum } from '../utils.js';

const router = Router();

/* ---------- دسته‌بندی خدمات ---------- */
router.get('/categories', requirePerm('services.view'), ah(async (req, res) => {
  const db = getDb();
  const items = db.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM services s WHERE s.category_id = c.id) AS service_count
    FROM service_categories c ORDER BY c.sort_order, c.id
  `).all();
  res.json({ items });
}));

router.post('/categories', requirePerm('services.manage'), ah(async (req, res) => {
  const db = getDb();
  const name = cleanStr(req.body.name);
  if (name.length < 2) throw badRequest('نام دسته‌بندی را وارد کنید.');
  if (db.prepare('SELECT id FROM service_categories WHERE name = ?').get(name)) throw badRequest('این دسته‌بندی قبلاً ثبت شده است.', 409);
  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM service_categories').get().m;
  const r = db.prepare('INSERT INTO service_categories (name, sort_order, created_at) VALUES (?,?,?)').run(name, toInt(req.body.sort_order, maxOrder + 1), nowIso());
  const id = Number(r.lastInsertRowid);
  logAudit(req.user.id, 'ثبت دسته‌بندی خدمات', 'service_category', id, name);
  res.status(201).json(db.prepare('SELECT * FROM service_categories WHERE id = ?').get(id));
}));

router.put('/categories/:id', requirePerm('services.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const existing = db.prepare('SELECT * FROM service_categories WHERE id = ?').get(id);
  if (!existing) throw badRequest('دسته‌بندی پیدا نشد.', 404);
  const name = cleanStr(req.body.name);
  if (name.length < 2) throw badRequest('نام دسته‌بندی را وارد کنید.');
  if (db.prepare('SELECT id FROM service_categories WHERE name = ? AND id <> ?').get(name, id)) throw badRequest('دسته‌بندی دیگری با این نام وجود دارد.', 409);
  db.prepare('UPDATE service_categories SET name = ?, sort_order = ? WHERE id = ?').run(name, toInt(req.body.sort_order, existing.sort_order), id);
  logAudit(req.user.id, 'ویرایش دسته‌بندی خدمات', 'service_category', id, name);
  res.json(db.prepare('SELECT * FROM service_categories WHERE id = ?').get(id));
}));

router.delete('/categories/:id', requirePerm('services.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const existing = db.prepare('SELECT * FROM service_categories WHERE id = ?').get(id);
  if (!existing) throw badRequest('دسته‌بندی پیدا نشد.', 404);
  const count = db.prepare('SELECT COUNT(*) AS c FROM services WHERE category_id = ?').get(id).c;
  if (count) throw badRequest('این دسته‌بندی دارای خدمت است. ابتدا خدمات آن را منتقل یا حذف کنید.', 409);
  db.prepare('DELETE FROM service_categories WHERE id = ?').run(id);
  logAudit(req.user.id, 'حذف دسته‌بندی خدمات', 'service_category', id, existing.name);
  res.json({ ok: true });
}));

/* ---------- خدمات ---------- */
router.get('/', requirePerm('services.view'), ah(async (req, res) => {
  const db = getDb();
  const q = cleanStr(req.query.q);
  const categoryId = toInt(req.query.category_id, 0);
  const where = [];
  const params = [];
  if (q) { where.push('(s.name LIKE ? OR s.description LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  if (categoryId) { where.push('s.category_id = ?'); params.push(categoryId); }
  const items = db.prepare(`
    SELECT s.*, c.name AS category_name,
      (SELECT COUNT(*) FROM work_order_services ws WHERE ws.service_id = s.id) AS usage_count
    FROM services s LEFT JOIN service_categories c ON c.id = s.category_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY c.sort_order, c.id, s.name
  `).all(...params);
  res.json({ items, total: items.length });
}));

function validateService(body) {
  const name = cleanStr(body.name);
  if (name.length < 2) throw badRequest('نام خدمت را وارد کنید.');
  const category_id = toInt(body.category_id);
  const base_price = toNum(body.base_price, NaN);
  if (!Number.isFinite(base_price) || base_price < 0) throw badRequest('قیمت پایه خدمت معتبر نیست.');
  const duration_min = toInt(body.duration_min, 30);
  if (duration_min < 0 || duration_min > 100000) throw badRequest('مدت زمان تقریبی معتبر نیست.');
  return { name, category_id, base_price, duration_min, description: cleanStr(body.description), active: body.active === false || body.active === 0 ? 0 : 1 };
}

router.post('/', requirePerm('services.manage'), ah(async (req, res) => {
  const db = getDb();
  const data = validateService(req.body);
  if (!db.prepare('SELECT id FROM service_categories WHERE id = ?').get(data.category_id)) throw badRequest('دسته‌بندی خدمت را انتخاب کنید.');
  if (db.prepare('SELECT id FROM services WHERE name = ? AND category_id = ?').get(data.name, data.category_id)) throw badRequest('این خدمت در همین دسته‌بندی قبلاً ثبت شده است.', 409);
  const r = db.prepare('INSERT INTO services (name, category_id, base_price, duration_min, description, active, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(data.name, data.category_id, data.base_price, data.duration_min, data.description, data.active, nowIso());
  const id = Number(r.lastInsertRowid);
  logAudit(req.user.id, 'ثبت خدمت', 'service', id, data.name);
  res.status(201).json(db.prepare('SELECT * FROM services WHERE id = ?').get(id));
}));

router.put('/:id', requirePerm('services.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  if (!existing) throw badRequest('خدمت پیدا نشد.', 404);
  const data = validateService(req.body);
  if (!db.prepare('SELECT id FROM service_categories WHERE id = ?').get(data.category_id)) throw badRequest('دسته‌بندی خدمت را انتخاب کنید.');
  if (db.prepare('SELECT id FROM services WHERE name = ? AND category_id = ? AND id <> ?').get(data.name, data.category_id, id)) throw badRequest('خدمت دیگری با این نام در همین دسته‌بندی وجود دارد.', 409);
  db.prepare('UPDATE services SET name=?, category_id=?, base_price=?, duration_min=?, description=?, active=? WHERE id=?')
    .run(data.name, data.category_id, data.base_price, data.duration_min, data.description, data.active, id);
  logAudit(req.user.id, 'ویرایش خدمت', 'service', id, data.name);
  res.json(db.prepare('SELECT * FROM services WHERE id = ?').get(id));
}));

router.delete('/:id', requirePerm('services.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  if (!existing) throw badRequest('خدمت پیدا نشد.', 404);
  db.prepare('DELETE FROM services WHERE id = ?').run(id);
  logAudit(req.user.id, 'حذف خدمت', 'service', id, existing.name);
  res.json({ ok: true });
}));

export default router;
