import { Router } from 'express';
import * as jalaali from 'jalaali-js';
import { getDb, tx } from '../db.js';
import { requirePerm, logAudit } from '../auth.js';
import { ah, badRequest, nowIso, cleanStr, pageParams, toInt, toNum, todayStr, normalizeDateInput, addDays } from '../utils.js';
import { getInvoiceDetail, recalcInvoice, computeOrderTotals, getOrderTotals } from '../domain.js';

const router = Router();

function dateNorm(v, fallback = todayStr()) {
  if (!v) return fallback;
  const d = normalizeDateInput(v, jalaali);
  return d || fallback;
}

function parsePaidAt(v) {
  if (!v) return nowIso();
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T12:00:00+03:30`).toISOString();
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw badRequest('تاریخ پرداخت معتبر نیست.');
  return d.toISOString();
}

router.get('/', requirePerm('invoices.view'), ah(async (req, res) => {
  const db = getDb();
  const { page, limit, offset } = pageParams(req);
  const q = cleanStr(req.query.q);
  const where = [];
  const params = [];
  if (q) {
    const like = `%${q}%`;
    where.push('(i.invoice_no LIKE ? OR v.plate LIKE ? OR c.full_name LIKE ? OR c.phone LIKE ? OR w.order_no LIKE ?)');
    params.push(like, like, like, like, like);
  }
  if (req.query.status === 'unsettled') where.push("i.status <> 'paid'");
  else if (['paid', 'unpaid', 'partial'].includes(req.query.status)) { where.push('i.status = ?'); params.push(req.query.status); }
  if (req.query.date_from) { where.push('i.invoice_date >= ?'); params.push(dateNorm(req.query.date_from, '1970-01-01')); }
  if (req.query.date_to) { where.push('i.invoice_date <= ?'); params.push(dateNorm(req.query.date_to, '2999-12-31')); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const sortAllowed = { 'i.invoice_date': 'i.invoice_date', 'i.id': 'i.id', 'i.total': 'i.total', 'i.status': 'i.status', 'c.full_name': 'c.full_name', 'v.plate': 'v.plate' };
  const sortKey = Object.keys(sortAllowed).includes(req.query.sort) ? req.query.sort : 'i.invoice_date';
  const dir = String(req.query.dir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const total = db.prepare(`
    SELECT COUNT(*) AS c FROM invoices i JOIN work_orders w ON w.id = i.work_order_id JOIN vehicles v ON v.id = w.vehicle_id JOIN customers c ON c.id = w.customer_id ${whereSql}
  `).get(...params).c;
  const items = db.prepare(`
    SELECT i.*, w.order_no, w.mileage AS order_mileage, v.plate, v.brand, v.model, c.full_name AS customer_name, c.phone AS customer_phone,
           (i.total - i.paid_total) AS remaining
    FROM invoices i JOIN work_orders w ON w.id = i.work_order_id JOIN vehicles v ON v.id = w.vehicle_id JOIN customers c ON c.id = w.customer_id
    ${whereSql} ORDER BY ${sortAllowed[sortKey]} ${dir}, i.id DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  const summary = db.prepare(`SELECT COUNT(*) AS count, COALESCE(SUM(total),0) AS total, COALESCE(SUM(paid_total),0) AS paid, COALESCE(SUM(total - paid_total),0) AS remaining,
    SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid_count, SUM(CASE WHEN status <> 'paid' THEN 1 ELSE 0 END) AS unpaid_count FROM invoices`).get();
  res.json({ items, total, page, limit, summary });
}));

router.get('/:id', requirePerm('invoices.view'), ah(async (req, res) => {
  const detail = getInvoiceDetail(getDb(), toInt(req.params.id));
  if (!detail) throw badRequest('فاکتور پیدا نشد.', 404);
  res.json(detail);
}));

/* ---------- صدور فاکتور از سفارش ---------- */
router.post('/', requirePerm('invoices.manage'), ah(async (req, res) => {
  const db = getDb();
  const b = req.body || {};
  const orderId = toInt(b.work_order_id);
  const order = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(orderId);
  if (!order) throw badRequest('سفارش تعمیر را انتخاب کنید.');
  if (order.status === 'canceled') throw badRequest('برای سفارش لغوشده نمی‌توان فاکتور صادر کرد.');
  if (db.prepare('SELECT id FROM invoices WHERE work_order_id = ?').get(orderId)) throw badRequest('برای این سفارش قبلاً فاکتور صادر شده است.', 409);
  const services = db.prepare('SELECT * FROM work_order_services WHERE work_order_id = ? ORDER BY id').all(orderId);
  const parts = db.prepare('SELECT * FROM work_order_parts WHERE work_order_id = ? ORDER BY id').all(orderId);
  const totals = getOrderTotals(db, orderId);
  const laborFee = b.labor_fee !== undefined ? toNum(b.labor_fee, 0) : order.labor_fee;
  const discount = b.discount !== undefined ? toNum(b.discount, order.discount) : order.discount;
  const taxRate = b.tax_rate !== undefined ? toNum(b.tax_rate, order.tax_rate) : order.tax_rate;
  if (laborFee < 0 || discount < 0 || taxRate < 0 || taxRate > 100) throw badRequest('مقادیر مالی فاکتور معتبر نیستند.');
  const subtotal = totals.servicesTotal + totals.partsTotal + laborFee;
  if (subtotal <= 0) throw badRequest('سفارش هیچ خدمت، قطعه یا اجرتی ندارد. ابتدا اقلام سفارش را ثبت کنید.');
  if (discount > subtotal) throw badRequest('تخفیف نمی‌تواند بیشتر از مبلغ اقلام باشد.');
  if (!services.length && !parts.length && !laborFee) throw badRequest('سفارش قابل فاکتورشدن نیست.');
  const taxAmount = Math.round(((subtotal - discount) * taxRate) / 100);
  const total = Math.round(subtotal - discount + taxAmount);
  const invoiceDate = dateNorm(b.invoice_date, todayStr());
  const notes = cleanStr(b.notes);

  const invoiceId = tx((d) => {
    const r = d.prepare(`INSERT INTO invoices
      (work_order_id, invoice_date, services_total, parts_total, labor_total, subtotal, discount, tax_rate, tax_amount, total, paid_total, status, notes, created_by, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      orderId, invoiceDate, totals.servicesTotal, totals.partsTotal, laborFee, subtotal, discount, taxRate, taxAmount, total, 0, 'unpaid', notes, req.user.id, nowIso(), nowIso()
    );
    const id = Number(r.lastInsertRowid);
    d.prepare('UPDATE invoices SET invoice_no = ? WHERE id = ?').run(`INV-${String(id).padStart(5, '0')}`, id);
    let sort = 0;
    for (const s of services) {
      d.prepare('INSERT INTO invoice_items (invoice_id, type, description, quantity, unit_price, total, sort_order) VALUES (?,?,?,?,?,?,?)')
        .run(id, 'service', s.name, s.quantity, s.unit_price, s.unit_price * s.quantity, sort++);
    }
    for (const p of parts) {
      d.prepare('INSERT INTO invoice_items (invoice_id, type, description, quantity, unit_price, total, sort_order) VALUES (?,?,?,?,?,?,?)')
        .run(id, 'part', p.name, p.quantity, p.unit_price, p.unit_price * p.quantity, sort++);
    }
    if (laborFee > 0) {
      d.prepare('INSERT INTO invoice_items (invoice_id, type, description, quantity, unit_price, total, sort_order) VALUES (?,?,?,?,?,?,?)')
        .run(id, 'labor', 'اجرت تعمیر', 1, laborFee, laborFee, sort++);
    }
    d.prepare('UPDATE work_orders SET labor_fee = ?, discount = ?, tax_rate = ?, updated_at = ? WHERE id = ?').run(laborFee, discount, taxRate, nowIso(), orderId);
    recalcInvoice(d, id);
    return id;
  });
  logAudit(req.user.id, 'صدور فاکتور', 'invoice', invoiceId, `سفارش ${order.order_no} – مبلغ ${total}`);
  res.status(201).json(getInvoiceDetail(db, invoiceId));
}));

/* ---------- ویرایش تخفیف، مالیات و یادداشت ---------- */
router.patch('/:id', requirePerm('invoices.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) throw badRequest('فاکتور پیدا نشد.', 404);
  const b = req.body || {};
  const discount = b.discount !== undefined ? toNum(b.discount, inv.discount) : inv.discount;
  const taxRate = b.tax_rate !== undefined ? toNum(b.tax_rate, inv.tax_rate) : inv.tax_rate;
  const invoiceDate = b.invoice_date !== undefined ? dateNorm(b.invoice_date, inv.invoice_date) : inv.invoice_date;
  if (discount < 0 || taxRate < 0 || taxRate > 100) throw badRequest('مقادیر مالی فاکتور معتبر نیستند.');
  const subtotal = inv.services_total + inv.parts_total + inv.labor_total;
  if (discount > subtotal) throw badRequest('تخفیف نمی‌تواند بیشتر از مبلغ اقلام باشد.');
  const taxAmount = Math.round(((subtotal - discount) * taxRate) / 100);
  const total = Math.round(subtotal - discount + taxAmount);
  if (total + 0.009 < inv.paid_total) throw badRequest('مبلغ فاکتور نمی‌تواند کمتر از مبلغ پرداخت‌شده باشد.');
  tx((d) => {
    d.prepare('UPDATE invoices SET discount=?, tax_rate=?, tax_amount=?, total=?, invoice_date=?, notes=?, updated_at=? WHERE id=?')
      .run(discount, taxRate, taxAmount, total, invoiceDate, b.notes !== undefined ? cleanStr(b.notes) : inv.notes, nowIso(), id);
    d.prepare('UPDATE work_orders SET discount = ?, tax_rate = ?, updated_at = ? WHERE id = ?').run(discount, taxRate, nowIso(), inv.work_order_id);
    recalcInvoice(d, id);
  });
  logAudit(req.user.id, 'ویرایش فاکتور', 'invoice', id, `${inv.invoice_no} – مبلغ جدید ${total}`);
  res.json(getInvoiceDetail(db, id));
}));

router.delete('/:id', requirePerm('invoices.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) throw badRequest('فاکتور پیدا نشد.', 404);
  const payCount = db.prepare('SELECT COUNT(*) AS c FROM payments WHERE invoice_id = ?').get(id).c;
  if (payCount > 0) throw badRequest('این فاکتور پرداخت ثبت‌شده دارد و قابل حذف نیست. ابتدا پرداخت‌ها را بررسی کنید.', 409);
  tx((d) => {
    d.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(id);
    d.prepare('DELETE FROM invoices WHERE id = ?').run(id);
  });
  logAudit(req.user.id, 'حذف فاکتور بدون پرداخت', 'invoice', id, inv.invoice_no);
  res.json({ ok: true });
}));

/* ---------- پرداخت‌ها ---------- */
router.post('/:id/payments', requirePerm('invoices.pay'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) throw badRequest('فاکتور پیدا نشد.', 404);
  const amount = toNum(req.body.amount, NaN);
  if (!Number.isFinite(amount) || amount <= 0) throw badRequest('مبلغ پرداخت باید بیشتر از صفر باشد.');
  const remaining = inv.total - inv.paid_total;
  if (remaining <= 0.009) throw badRequest('این فاکتور تسویه شده است.');
  if (amount > remaining + 0.009) throw badRequest(`مبلغ پرداخت بیشتر از مانده فاکتور است. مانده: ${Number(Math.round(remaining)).toLocaleString('fa-IR')} تومان.`);
  const method = ['cash', 'card', 'transfer'].includes(req.body.method) ? req.body.method : 'cash';
  const paidAt = parsePaidAt(req.body.paid_at);
  tx((d) => {
    d.prepare('INSERT INTO payments (invoice_id, amount, method, paid_at, reference, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, amount, method, paidAt, cleanStr(req.body.reference), cleanStr(req.body.note), req.user.id, nowIso());
    recalcInvoice(d, id);
  });
  logAudit(req.user.id, 'ثبت پرداخت', 'invoice', id, `${inv.invoice_no} – ${method} – ${amount}`);
  res.status(201).json(getInvoiceDetail(db, id));
}));

router.delete('/:id/payments/:pid', requirePerm('invoices.pay'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const pid = toInt(req.params.pid);
  const pay = db.prepare('SELECT * FROM payments WHERE id = ? AND invoice_id = ?').get(pid, id);
  if (!pay) throw badRequest('پرداخت پیدا نشد.', 404);
  tx((d) => {
    d.prepare('DELETE FROM payments WHERE id = ?').run(pid);
    recalcInvoice(d, id);
  });
  logAudit(req.user.id, 'حذف پرداخت', 'invoice', id, `پرداخت شماره ${pid} – مبلغ ${pay.amount}`);
  res.json(getInvoiceDetail(db, id));
}));

export default router;
