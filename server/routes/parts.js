import { Router } from 'express';
import { getDb, tx } from '../db.js';
import { requirePerm, logAudit } from '../auth.js';
import { ah, badRequest, nowIso, cleanStr, toInt, toNum, pageParams, orderBy } from '../utils.js';

const router = Router();

router.get('/', requirePerm('parts.view'), ah(async (req, res) => {
  const db = getDb();
  const { page, limit, offset } = pageParams(req, 20);
  const q = cleanStr(req.query.q);
  const low = req.query.low_stock === '1';
  const category = cleanStr(req.query.category);
  const where = [];
  const params = [];
  if (q) { where.push('(p.name LIKE ? OR p.code LIKE ? OR p.brand LIKE ? OR p.category LIKE ?)'); const like = `%${q}%`; params.push(like, like, like, like); }
  if (low) where.push('p.stock <= p.min_stock');
  if (category) { where.push('p.category = ?'); params.push(category); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const sortMap = { 'p.name': 'p.name', 'p.stock': 'p.stock', 'p.sale_price': 'p.sale_price', 'p.created_at': 'p.created_at', 'p.id': 'p.id' };
  const sortKey = Object.keys(sortMap).includes(req.query.sort) ? req.query.sort : 'p.name';
  const dir = String(req.query.dir).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  const total = db.prepare(`SELECT COUNT(*) AS c FROM parts p ${whereSql}`).get(...params).c;
  const items = db.prepare(`SELECT p.*, (p.stock * p.purchase_price) AS stock_value FROM parts p ${whereSql} ORDER BY ${sortMap[sortKey]} ${dir} LIMIT ? OFFSET ?`).all(...params, limit, offset);
  const categories = db.prepare("SELECT DISTINCT category FROM parts WHERE category <> '' ORDER BY category").all().map((r) => r.category);
  const summary = db.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(stock * purchase_price), 0) AS value, SUM(CASE WHEN stock <= min_stock THEN 1 ELSE 0 END) AS low_count FROM parts`).get();
  res.json({ items, total, page, limit, categories, summary });
}));

function validatePart(body) {
  const name = cleanStr(body.name);
  if (name.length < 2) throw badRequest('نام قطعه را وارد کنید.');
  const purchase_price = toNum(body.purchase_price, 0);
  const sale_price = toNum(body.sale_price, 0);
  const stock = toNum(body.stock, 0);
  const min_stock = toNum(body.min_stock, 0);
  if (purchase_price < 0 || sale_price < 0) throw badRequest('قیمت قطعه نمی‌تواند منفی باشد.');
  if (stock < 0 || min_stock < 0) throw badRequest('موجودی و حداقل موجودی نمی‌تواند منفی باشد.');
  return {
    name, code: cleanStr(body.code).toUpperCase(), category: cleanStr(body.category), brand: cleanStr(body.brand),
    purchase_price, sale_price, stock, min_stock, unit: cleanStr(body.unit) || 'عدد', location: cleanStr(body.location)
  };
}

router.post('/', requirePerm('parts.manage'), ah(async (req, res) => {
  const db = getDb();
  const data = validatePart(req.body);
  if (data.code && db.prepare('SELECT id FROM parts WHERE code = ?').get(data.code)) throw badRequest('قطعه‌ای با این کد قبلاً ثبت شده است.', 409);
  if (db.prepare('SELECT id FROM parts WHERE name = ? AND brand = ?').get(data.name, data.brand)) throw badRequest('این قطعه با همین نام و برند قبلاً ثبت شده است.', 409);
  const id = tx((d) => {
    const r = d.prepare(`INSERT INTO parts (name, code, category, brand, purchase_price, sale_price, stock, min_stock, unit, location, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(data.name, data.code, data.category, data.brand, data.purchase_price, data.sale_price, data.stock, data.min_stock, data.unit, data.location, nowIso());
    const pid = Number(r.lastInsertRowid);
    if (data.stock > 0) {
      d.prepare(`INSERT INTO inventory_movements (part_id, type, quantity, unit_price, reference, user_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)`)
        .run(pid, 'in', data.stock, data.purchase_price, 'موجودی اولیه', req.user.id, 'ثبت موجودی اولیه هنگام ایجاد قطعه', nowIso());
    }
    return pid;
  });
  logAudit(req.user.id, 'ثبت قطعه', 'part', id, data.name);
  res.status(201).json(db.prepare('SELECT * FROM parts WHERE id = ?').get(id));
}));

router.put('/:id', requirePerm('parts.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const existing = db.prepare('SELECT * FROM parts WHERE id = ?').get(id);
  if (!existing) throw badRequest('قطعه پیدا نشد.', 404);
  const data = validatePart(req.body);
  if (data.code && db.prepare('SELECT id FROM parts WHERE code = ? AND id <> ?').get(data.code, id)) throw badRequest('قطعه دیگری با این کد وجود دارد.', 409);
  if (db.prepare('SELECT id FROM parts WHERE name = ? AND brand = ? AND id <> ?').get(data.name, data.brand, id)) throw badRequest('قطعه دیگری با همین نام و برند وجود دارد.', 409);
  // موجودی فقط از طریق عملیات انبار تغییر می‌کند تا تاریخچه دقیق بماند
  db.prepare(`UPDATE parts SET name=?, code=?, category=?, brand=?, purchase_price=?, sale_price=?, min_stock=?, unit=?, location=? WHERE id=?`)
    .run(data.name, data.code, data.category, data.brand, data.purchase_price, data.sale_price, data.min_stock, data.unit, data.location, id);
  logAudit(req.user.id, 'ویرایش قطعه', 'part', id, data.name);
  res.json(db.prepare('SELECT * FROM parts WHERE id = ?').get(id));
}));

router.delete('/:id', requirePerm('parts.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const existing = db.prepare('SELECT * FROM parts WHERE id = ?').get(id);
  if (!existing) throw badRequest('قطعه پیدا نشد.', 404);
  const used = db.prepare('SELECT COUNT(*) AS c FROM work_order_parts WHERE part_id = ?').get(id).c;
  const moved = db.prepare('SELECT COUNT(*) AS c FROM inventory_movements WHERE part_id = ?').get(id).c;
  if (used || moved) throw badRequest('این قطعه سابقه مصرف یا گردش انبار دارد و قابل حذف نیست. برای کنارگذاری، نام آن را ویرایش کنید.', 409);
  db.prepare('DELETE FROM parts WHERE id = ?').run(id);
  logAudit(req.user.id, 'حذف قطعه', 'part', id, existing.name);
  res.json({ ok: true });
}));

router.post('/:id/stock', requirePerm('parts.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const type = cleanStr(req.body.type);
  if (!['in', 'out', 'adjust'].includes(type)) throw badRequest('نوع عملیات انبار معتبر نیست.');
  const quantity = toNum(req.body.quantity, NaN);
  if (!Number.isFinite(quantity) || quantity < 0) throw badRequest('تعداد یا مقدار را درست وارد کنید.');
  if (type !== 'adjust' && quantity <= 0) throw badRequest('مقدار باید بیشتر از صفر باشد.');
  const note = cleanStr(req.body.note);
  const reference = cleanStr(req.body.reference);
  const unitPrice = toNum(req.body.unit_price, 0);

  const result = tx((d) => {
    const part = d.prepare('SELECT * FROM parts WHERE id = ?').get(id);
    if (!part) throw badRequest('قطعه پیدا نشد.', 404);
    let newStock = part.stock;
    let logQty = quantity;
    if (type === 'in') newStock = part.stock + quantity;
    else if (type === 'out') {
      if (part.stock < quantity) throw badRequest(`موجودی کافی نیست. موجودی فعلی: ${part.stock} ${part.unit}`);
      newStock = part.stock - quantity;
    } else {
      newStock = quantity;
      logQty = Math.abs(quantity - part.stock);
    }
    d.prepare('UPDATE parts SET stock = ? WHERE id = ?').run(newStock, id);
    d.prepare(`INSERT INTO inventory_movements (part_id, type, quantity, unit_price, reference, user_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)`)
      .run(id, type, logQty, unitPrice || part.purchase_price, reference, req.user.id, note, nowIso());
    return d.prepare('SELECT * FROM parts WHERE id = ?').get(id);
  });
  logAudit(req.user.id, type === 'in' ? 'ورود قطعه به انبار' : type === 'out' ? 'خروج قطعه از انبار' : 'اصلاح موجودی قطعه', 'part', id, `${result.name} – مقدار ${quantity}`);
  res.json(result);
}));

router.get('/:id/movements', requirePerm('parts.view'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const part = db.prepare('SELECT * FROM parts WHERE id = ?').get(id);
  if (!part) throw badRequest('قطعه پیدا نشد.', 404);
  const items = db.prepare(`
    SELECT m.*, u.full_name AS user_name, w.order_no FROM inventory_movements m
    LEFT JOIN users u ON u.id = m.user_id LEFT JOIN work_orders w ON w.id = m.work_order_id
    WHERE m.part_id = ? ORDER BY m.created_at DESC, m.id DESC LIMIT 200
  `).all(id);
  res.json({ part, items });
}));

export default router;
