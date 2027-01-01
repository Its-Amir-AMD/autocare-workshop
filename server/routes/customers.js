import { Router } from 'express';
import { getDb } from '../db.js';
import { requirePerm, logAudit } from '../auth.js';
import { ah, badRequest, nowIso, cleanStr, pageParams, orderBy, toInt } from '../utils.js';

const router = Router();

router.get('/', requirePerm('customers.view'), ah(async (req, res) => {
  const db = getDb();
  const { page, limit, offset } = pageParams(req);
  const q = cleanStr(req.query.q);
  const where = [];
  const params = [];
  if (q) {
    where.push('(c.full_name LIKE ? OR c.phone LIKE ? OR c.address LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const sort = orderBy(req, ['c.created_at', 'c.full_name', 'c.id'], 'c.created_at');
  const total = db.prepare(`SELECT COUNT(*) AS c FROM customers c ${whereSql}`).get(...params).c;
  const items = db.prepare(`
    SELECT c.*,
      (SELECT COUNT(*) FROM vehicles v WHERE v.customer_id = c.id) AS vehicle_count,
      (SELECT COUNT(*) FROM work_orders w WHERE w.customer_id = c.id) AS order_count,
      (SELECT COALESCE(SUM(i.total - i.paid_total), 0) FROM invoices i JOIN work_orders w ON w.id = i.work_order_id WHERE w.customer_id = c.id) AS debt,
      (SELECT COALESCE(SUM(p.amount), 0) FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN work_orders w ON w.id = i.work_order_id WHERE w.customer_id = c.id) AS total_paid
    FROM customers c ${whereSql} ORDER BY ${sort} LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  res.json({ items, total, page, limit });
}));

router.get('/:id', requirePerm('customers.view'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const customer = db.prepare(`
    SELECT c.*,
      (SELECT COALESCE(SUM(p.amount), 0) FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN work_orders w ON w.id = i.work_order_id WHERE w.customer_id = c.id) AS total_paid,
      (SELECT COALESCE(SUM(i.total - i.paid_total), 0) FROM invoices i JOIN work_orders w ON w.id = i.work_order_id WHERE w.customer_id = c.id) AS debt
    FROM customers c WHERE c.id = ?
  `).get(id);
  if (!customer) throw badRequest('مشتری پیدا نشد.', 404);
  customer.vehicles = db.prepare(`
    SELECT v.*, (SELECT COUNT(*) FROM work_orders w WHERE w.vehicle_id = v.id) AS order_count,
           (SELECT MAX(received_at) FROM work_orders w WHERE w.vehicle_id = v.id) AS last_visit
    FROM vehicles v WHERE v.customer_id = ? ORDER BY v.created_at DESC
  `).all(id);
  customer.orders = db.prepare(`
    SELECT w.id, w.order_no, w.received_at, w.status, w.mileage, w.customer_complaint, v.plate, v.brand, v.model,
           i.id AS invoice_id, i.invoice_no, i.total AS invoice_total, i.paid_total AS invoice_paid, i.status AS invoice_status
    FROM work_orders w JOIN vehicles v ON v.id = w.vehicle_id LEFT JOIN invoices i ON i.work_order_id = w.id
    WHERE w.customer_id = ? ORDER BY w.received_at DESC LIMIT 30
  `).all(id);
  res.json(customer);
}));

function validate(body) {
  const full_name = cleanStr(body.full_name);
  const phone = cleanStr(body.phone).replace(/\s+/g, '');
  const address = cleanStr(body.address);
  const notes = cleanStr(body.notes);
  if (full_name.length < 2) throw badRequest('نام و نام خانوادگی مشتری را کامل وارد کنید.');
  if (phone && !/^[0-9+\-]{7,15}$/.test(phone)) throw badRequest('شماره تماس معتبر نیست.');
  return { full_name, phone, address, notes };
}

router.post('/', requirePerm('customers.manage'), ah(async (req, res) => {
  const db = getDb();
  const data = validate(req.body);
  if (data.phone) {
    const dup = db.prepare('SELECT id, full_name FROM customers WHERE phone = ? AND full_name = ?').get(data.phone, data.full_name);
    if (dup) throw badRequest(`مشتری با همین نام و شماره تماس قبلاً ثبت شده است (کد ${dup.id}).`, 409);
  }
  const r = db.prepare('INSERT INTO customers (full_name, phone, address, notes, created_at) VALUES (?,?,?,?,?)')
    .run(data.full_name, data.phone, data.address, data.notes, nowIso());
  const id = Number(r.lastInsertRowid);
  logAudit(req.user.id, 'ثبت مشتری', 'customer', id, data.full_name);
  res.status(201).json(db.prepare('SELECT * FROM customers WHERE id = ?').get(id));
}));

router.put('/:id', requirePerm('customers.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!existing) throw badRequest('مشتری پیدا نشد.', 404);
  const data = validate(req.body);
  if (data.phone) {
    const dup = db.prepare('SELECT id FROM customers WHERE phone = ? AND full_name = ? AND id <> ?').get(data.phone, data.full_name, id);
    if (dup) throw badRequest('مشتری دیگری با همین نام و شماره تماس وجود دارد.', 409);
  }
  db.prepare('UPDATE customers SET full_name = ?, phone = ?, address = ?, notes = ? WHERE id = ?')
    .run(data.full_name, data.phone, data.address, data.notes, id);
  logAudit(req.user.id, 'ویرایش مشتری', 'customer', id, data.full_name);
  res.json(db.prepare('SELECT * FROM customers WHERE id = ?').get(id));
}));

router.delete('/:id', requirePerm('customers.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!existing) throw badRequest('مشتری پیدا نشد.', 404);
  const vCount = db.prepare('SELECT COUNT(*) AS c FROM vehicles WHERE customer_id = ?').get(id).c;
  const oCount = db.prepare('SELECT COUNT(*) AS c FROM work_orders WHERE customer_id = ?').get(id).c;
  if (vCount || oCount) throw badRequest('این مشتری خودرو یا سابقه مراجعه دارد و قابل حذف نیست. برای حفظ سوابق، اطلاعات او را ویرایش کنید.', 409);
  db.prepare('DELETE FROM customers WHERE id = ?').run(id);
  logAudit(req.user.id, 'حذف مشتری', 'customer', id, existing.full_name);
  res.json({ ok: true });
}));

export default router;
