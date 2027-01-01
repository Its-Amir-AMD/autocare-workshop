import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { getDb, tx } from '../db.js';
import { requirePerm, logAudit } from '../auth.js';
import { ah, badRequest, nowIso, cleanStr, pageParams, toInt, toNum, STATUS_KEYS, UPLOAD_DIR, todayStr } from '../utils.js';
import { getOrderDetail, getOrderTotals, computeOrderTotals } from '../domain.js';
import { attachmentUpload } from '../upload.js';

const router = Router();

function parseDateTime(v, fallback = null) {
  if (v === undefined || v === null || v === '') return fallback;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T12:00:00+03:30`).toISOString();
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw badRequest('تاریخ یا ساعت واردشده معتبر نیست.');
  return d.toISOString();
}

function assertOrderEditable(d, orderId, { financial = false } = {}) {
  const order = d.prepare('SELECT * FROM work_orders WHERE id = ?').get(orderId);
  if (!order) throw badRequest('سفارش تعمیر پیدا نشد.', 404);
  if (order.status === 'canceled') throw badRequest('سفارش لغوشده قابل ویرایش نیست.', 409);
  if (order.status === 'delivered') throw badRequest('سفارش تحویل‌شده قابل ویرایش نیست. برای اصلاح، از بخش فاکتورها و پرداخت‌ها استفاده کنید.', 409);
  if (financial && d.prepare('SELECT id FROM invoices WHERE work_order_id = ?').get(orderId)) {
    throw badRequest('برای این سفارش فاکتور صادر شده است. ابتدا فاکتور را حذف کنید یا اقلام را در فاکتور اصلاح نمایید.', 409);
  }
  return order;
}

function addServiceLine(d, orderId, body, userId) {
  const order = d.prepare('SELECT * FROM work_orders WHERE id = ?').get(orderId);
  if (!order) throw badRequest('سفارش تعمیر پیدا نشد.', 404);
  let name = cleanStr(body.name);
  let unitPrice;
  let serviceId = body.service_id ? toInt(body.service_id) : null;
  if (serviceId) {
    const svc = d.prepare('SELECT * FROM services WHERE id = ?').get(serviceId);
    if (!svc) throw badRequest('خدمت انتخاب‌شده پیدا نشد.');
    name = svc.name;
    unitPrice = body.unit_price !== undefined && body.unit_price !== '' && body.unit_price !== null ? toNum(body.unit_price, svc.base_price) : svc.base_price;
  } else {
    if (name.length < 2) throw badRequest('نام خدمت را وارد کنید یا یک خدمت از فهرست انتخاب کنید.');
    unitPrice = toNum(body.unit_price, NaN);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw badRequest('مبلغ خدمت معتبر نیست.');
  }
  const quantity = body.quantity === undefined || body.quantity === '' ? 1 : toNum(body.quantity, NaN);
  if (!Number.isFinite(quantity) || quantity <= 0) throw badRequest('تعداد خدمت باید بیشتر از صفر باشد.');
  let technicianId = body.technician_id ? toInt(body.technician_id) : order.technician_id || null;
  if (technicianId && !d.prepare('SELECT id FROM users WHERE id = ?').get(technicianId)) technicianId = null;
  const r = d.prepare(`INSERT INTO work_order_services (work_order_id, service_id, name, unit_price, quantity, technician_id, note, created_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(orderId, serviceId, name, unitPrice, quantity, technicianId, cleanStr(body.note), nowIso());
  return Number(r.lastInsertRowid);
}

function addPartLine(d, orderId, body, userId) {
  const order = d.prepare('SELECT * FROM work_orders WHERE id = ?').get(orderId);
  if (!order) throw badRequest('سفارش تعمیر پیدا نشد.', 404);
  const partId = toInt(body.part_id);
  const part = d.prepare('SELECT * FROM parts WHERE id = ?').get(partId);
  if (!part) throw badRequest('قطعه انتخاب‌شده پیدا نشد.');
  const quantity = toNum(body.quantity, NaN);
  if (!Number.isFinite(quantity) || quantity <= 0) throw badRequest('تعداد قطعه باید بیشتر از صفر باشد.');
  if (part.stock < quantity) throw badRequest(`موجودی "${part.name}" کافی نیست. موجودی فعلی: ${part.stock} ${part.unit}`);
  const unitPrice = body.unit_price !== undefined && body.unit_price !== '' && body.unit_price !== null ? toNum(body.unit_price, part.sale_price) : part.sale_price;
  if (unitPrice < 0) throw badRequest('قیمت واحد قطعه معتبر نیست.');
  const r = d.prepare(`INSERT INTO work_order_parts (work_order_id, part_id, name, code, quantity, unit_price, purchase_price, created_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(orderId, part.id, part.name, part.code, quantity, unitPrice, part.purchase_price, nowIso());
  d.prepare('UPDATE parts SET stock = stock - ? WHERE id = ?').run(quantity, part.id);
  d.prepare(`INSERT INTO inventory_movements (part_id, type, quantity, unit_price, reference, work_order_id, user_id, note, created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(part.id, 'out', quantity, part.purchase_price, order.order_no, orderId, userId || null, 'مصرف در سفارش تعمیر', nowIso());
  return Number(r.lastInsertRowid);
}

/* ---------- فهرست سفارش‌ها ---------- */
router.get('/', requirePerm('workorders.view'), ah(async (req, res) => {
  const db = getDb();
  const { page, limit, offset } = pageParams(req);
  const q = cleanStr(req.query.q);
  const status = cleanStr(req.query.status);
  const active = req.query.active === '1';
  const technicianId = toInt(req.query.technician_id, 0);
  const where = [];
  const params = [];
  if (q) {
    const like = `%${q}%`;
    where.push('(w.order_no LIKE ? OR v.plate LIKE ? OR v.vin LIKE ? OR v.brand LIKE ? OR v.model LIKE ? OR c.full_name LIKE ? OR c.phone LIKE ? OR w.customer_complaint LIKE ?)');
    params.push(like, like, like, like, like, like, like, like);
  }
  if (status) {
    const list = status.split(',').map((s) => s.trim()).filter((s) => STATUS_KEYS.includes(s));
    if (list.length) { where.push(`w.status IN (${list.map(() => '?').join(',')})`); params.push(...list); }
  }
  if (active) where.push("w.status NOT IN ('delivered','canceled')");
  if (technicianId) { where.push('w.technician_id = ?'); params.push(technicianId); }
  if (req.query.date_from) { where.push('w.received_at >= ?'); params.push(new Date(`${req.query.date_from}T00:00:00+03:30`).toISOString()); }
  if (req.query.date_to) { where.push('w.received_at < ?'); params.push(new Date(`${req.query.date_to}T00:00:00+03:30`).toISOString()); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const sortAllowed = { 'w.received_at': 'w.received_at', 'w.id': 'w.id', 'w.status': 'w.status', 'w.mileage': 'w.mileage', 'v.plate': 'v.plate', 'c.full_name': 'c.full_name' };
  const sortKey = Object.keys(sortAllowed).includes(req.query.sort) ? req.query.sort : 'w.received_at';
  const dir = String(req.query.dir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const total = db.prepare(`SELECT COUNT(*) AS c FROM work_orders w JOIN vehicles v ON v.id = w.vehicle_id JOIN customers c ON c.id = w.customer_id ${whereSql}`).get(...params).c;
  const rows = db.prepare(`
    SELECT w.*, v.plate, v.brand, v.model, v.trim, v.year, v.color, c.full_name AS customer_name, c.phone AS customer_phone,
           u.full_name AS technician_name, i.id AS invoice_id, i.invoice_no, i.total AS invoice_total, i.paid_total AS invoice_paid, i.status AS invoice_status,
           (SELECT COUNT(*) FROM work_order_services s WHERE s.work_order_id = w.id) AS service_count,
           (SELECT COUNT(*) FROM work_order_parts p WHERE p.work_order_id = w.id) AS part_count,
           (SELECT COUNT(*) FROM work_order_checklists cl WHERE cl.work_order_id = w.id) AS has_checklist
    FROM work_orders w
    JOIN vehicles v ON v.id = w.vehicle_id
    JOIN customers c ON c.id = w.customer_id
    LEFT JOIN users u ON u.id = w.technician_id
    LEFT JOIN invoices i ON i.work_order_id = w.id
    ${whereSql} ORDER BY ${sortAllowed[sortKey]} ${dir}, w.id DESC LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  const items = rows.map((w) => {
    const t = getOrderTotals(db, w.id);
    const totals = computeOrderTotals(t, w.labor_fee, w.discount, w.tax_rate);
    return { ...w, total: w.invoice_total ?? totals.total, computed_total: totals.total };
  });
  res.json({ items, total, page, limit });
}));

/* ---------- ایجاد سفارش ---------- */
router.post('/', requirePerm('workorders.manage'), ah(async (req, res) => {
  const db = getDb();
  const b = req.body || {};
  const vehicleId = toInt(b.vehicle_id);
  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
  if (!vehicle) throw badRequest('خودرو را انتخاب کنید.');
  let customerId = b.customer_id ? toInt(b.customer_id) : vehicle.customer_id;
  if (!db.prepare('SELECT id FROM customers WHERE id = ?').get(customerId)) throw badRequest('مشتری پیدا نشد.');
  const mileage = toInt(b.mileage, vehicle.mileage || 0);
  if (mileage < 0 || mileage > 5000000) throw badRequest('کیلومتر خودرو معتبر نیست.');
  if (mileage < (vehicle.mileage || 0)) throw badRequest(`کیلومتر پذیرش نمی‌تواند کمتر از کیلومتر فعلی خودرو (${Number(vehicle.mileage).toLocaleString('fa-IR')}) باشد.`);
  const receivedAt = parseDateTime(b.received_at, nowIso());
  const estimatedDelivery = parseDateTime(b.estimated_delivery, null);
  let technicianId = b.technician_id ? toInt(b.technician_id) : null;
  if (technicianId && !db.prepare('SELECT id FROM users WHERE id = ?').get(technicianId)) throw badRequest('تعمیرکار انتخاب‌شده پیدا نشد.');
  const laborFee = toNum(b.labor_fee, 0);
  const discount = toNum(b.discount, 0);
  const taxRate = toNum(b.tax_rate, 0);
  if (laborFee < 0 || discount < 0 || taxRate < 0 || taxRate > 100) throw badRequest('مقادیر مالی سفارش معتبر نیستند.');
  const services = Array.isArray(b.services) ? b.services : [];
  const parts = Array.isArray(b.parts) ? b.parts : [];

  const orderId = tx((d) => {
    const r = d.prepare(`INSERT INTO work_orders
      (vehicle_id, customer_id, received_at, mileage, customer_complaint, initial_check, mechanic_notes, technician_id,
       estimated_delivery, status, labor_fee, discount, tax_rate, created_by, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      vehicleId, customerId, receivedAt, mileage, cleanStr(b.customer_complaint), cleanStr(b.initial_check), cleanStr(b.mechanic_notes),
      technicianId, estimatedDelivery, 'received', laborFee, discount, taxRate, req.user.id, nowIso(), nowIso()
    );
    const id = Number(r.lastInsertRowid);
    const orderNo = `WO-${String(id).padStart(5, '0')}`;
    d.prepare('UPDATE work_orders SET order_no = ? WHERE id = ?').run(orderNo, id);
    d.prepare('INSERT INTO work_order_status_history (work_order_id, from_status, to_status, note, user_id, created_at) VALUES (?,?,?,?,?,?)')
      .run(id, null, 'received', 'پذیرش خودرو', req.user.id, receivedAt);
    for (const s of services) {
      if (!s || (!s.service_id && !cleanStr(s.name))) continue;
      addServiceLine(d, id, s, req.user.id);
    }
    for (const p of parts) {
      if (!p || !p.part_id) continue;
      addPartLine(d, id, p, req.user.id);
    }
    d.prepare("UPDATE vehicles SET mileage = ?, first_visit_at = COALESCE(NULLIF(first_visit_at, ''), ?) WHERE id = ?").run(mileage, todayStr(), vehicleId);
    return id;
  });
  logAudit(req.user.id, 'ثبت سفارش تعمیر', 'work_order', orderId, `پذیرش ${vehicle.plate} – کیلومتر ${mileage}`);
  res.status(201).json(getOrderDetail(db, orderId));
}));

/* ---------- جزئیات سفارش ---------- */
router.get('/:id', requirePerm('workorders.view'), ah(async (req, res) => {
  const detail = getOrderDetail(getDb(), toInt(req.params.id));
  if (!detail) throw badRequest('سفارش تعمیر پیدا نشد.', 404);
  res.json(detail);
}));

/* ---------- ویرایش اطلاعات سفارش ---------- */
router.put('/:id', requirePerm('workorders.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const b = req.body || {};
  const order = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(id);
  if (!order) throw badRequest('سفارش تعمیر پیدا نشد.', 404);
  if (order.status === 'canceled') throw badRequest('سفارش لغوشده قابل ویرایش نیست.', 409);
  if (order.status === 'delivered') throw badRequest('سفارش تحویل‌شده قابل ویرایش نیست.', 409);
  const hasInvoice = !!db.prepare('SELECT id FROM invoices WHERE work_order_id = ?').get(id);
  const mileage = b.mileage !== undefined ? toInt(b.mileage, order.mileage) : order.mileage;
  if (mileage < 0 || mileage > 5000000) throw badRequest('کیلومتر خودرو معتبر نیست.');
  let technicianId = b.technician_id !== undefined ? (b.technician_id ? toInt(b.technician_id) : null) : order.technician_id;
  if (technicianId && !db.prepare('SELECT id FROM users WHERE id = ?').get(technicianId)) throw badRequest('تعمیرکار انتخاب‌شده پیدا نشد.');
  const estimatedDelivery = b.estimated_delivery !== undefined ? parseDateTime(b.estimated_delivery, null) : order.estimated_delivery;
  let laborFee = order.labor_fee, discount = order.discount, taxRate = order.tax_rate;
  if (!hasInvoice) {
    laborFee = b.labor_fee !== undefined ? toNum(b.labor_fee, order.labor_fee) : order.labor_fee;
    discount = b.discount !== undefined ? toNum(b.discount, order.discount) : order.discount;
    taxRate = b.tax_rate !== undefined ? toNum(b.tax_rate, order.tax_rate) : order.tax_rate;
    if (laborFee < 0 || discount < 0 || taxRate < 0 || taxRate > 100) throw badRequest('مقادیر مالی سفارش معتبر نیستند.');
  }
  db.prepare(`UPDATE work_orders SET mileage=?, customer_complaint=?, initial_check=?, mechanic_notes=?, technician_id=?, estimated_delivery=?,
    labor_fee=?, discount=?, tax_rate=?, updated_at=? WHERE id=?`).run(
    mileage, b.customer_complaint !== undefined ? cleanStr(b.customer_complaint) : order.customer_complaint,
    b.initial_check !== undefined ? cleanStr(b.initial_check) : order.initial_check,
    b.mechanic_notes !== undefined ? cleanStr(b.mechanic_notes) : order.mechanic_notes,
    technicianId, estimatedDelivery, laborFee, discount, taxRate, nowIso(), id
  );
  db.prepare('UPDATE vehicles SET mileage = MAX(mileage, ?) WHERE id = ?').run(mileage, order.vehicle_id);
  logAudit(req.user.id, 'ویرایش سفارش تعمیر', 'work_order', id, order.order_no);
  res.json(getOrderDetail(db, id));
}));

/* ---------- تغییر وضعیت ---------- */
router.patch('/:id/status', requirePerm('workorders.status'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const to = cleanStr(req.body.status);
  const note = cleanStr(req.body.note);
  if (!STATUS_KEYS.includes(to)) throw badRequest('وضعیت انتخاب‌شده معتبر نیست.');
  const order = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(id);
  if (!order) throw badRequest('سفارش تعمیر پیدا نشد.', 404);
  if (order.status === to) throw badRequest('وضعیت سفارش هم‌اکنون همین مقدار است.');
  if (order.status === 'delivered') throw badRequest('سفارش تحویل‌شده نهایی است و وضعیت آن قابل تغییر نیست.', 409);
  if (order.status === 'canceled') throw badRequest('سفارش لغوشده قابل تغییر وضعیت نیست. برای ادامه، سفارش جدید ثبت کنید.', 409);
  tx((d) => {
    d.prepare('UPDATE work_orders SET status = ?, closed_at = ?, updated_at = ? WHERE id = ?')
      .run(to, to === 'delivered' ? nowIso() : null, nowIso(), id);
    d.prepare('INSERT INTO work_order_status_history (work_order_id, from_status, to_status, note, user_id, created_at) VALUES (?,?,?,?,?,?)')
      .run(id, order.status, to, note, req.user.id, nowIso());
  });
  logAudit(req.user.id, 'تغییر وضعیت سفارش', 'work_order', id, `${order.order_no}: ${order.status} → ${to}`);
  res.json(getOrderDetail(db, id));
}));

/* ---------- حذف سفارش لغوشده ---------- */
router.delete('/:id', requirePerm('workorders.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const order = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(id);
  if (!order) throw badRequest('سفارش تعمیر پیدا نشد.', 404);
  if (order.status !== 'canceled') throw badRequest('فقط سفارش لغوشده قابل حذف است. برای حفظ سوابق، سفارش را لغو کنید.', 409);
  if (db.prepare('SELECT id FROM invoices WHERE work_order_id = ?').get(id)) throw badRequest('سفارش دارای فاکتور قابل حذف نیست.', 409);
  const attachments = db.prepare('SELECT url FROM work_order_attachments WHERE work_order_id = ?').all(id);
  tx((d) => {
    const parts = d.prepare('SELECT * FROM work_order_parts WHERE work_order_id = ?').all(id);
    for (const p of parts) if (p.part_id) d.prepare('UPDATE parts SET stock = stock + ? WHERE id = ?').run(p.quantity, p.part_id);
    d.prepare('DELETE FROM work_orders WHERE id = ?').run(id);
  });
  for (const a of attachments) {
    const p = path.join(UPLOAD_DIR, path.basename(a.url));
    if (fs.existsSync(p)) { try { fs.unlinkSync(p); } catch { /* ignore */ } }
  }
  logAudit(req.user.id, 'حذف سفارش لغوشده', 'work_order', id, order.order_no);
  res.json({ ok: true });
}));

/* ---------- خدمات سفارش ---------- */
router.post('/:id/services', requirePerm('workorders.manage'), ah(async (req, res) => {
  const id = toInt(req.params.id);
  tx((d) => {
    assertOrderEditable(d, id, { financial: true });
    addServiceLine(d, id, req.body || {}, req.user.id);
    d.prepare('UPDATE work_orders SET updated_at = ? WHERE id = ?').run(nowIso(), id);
  });
  const detail = getOrderDetail(getDb(), id);
  logAudit(req.user.id, 'افزودن خدمت به سفارش', 'work_order', id, detail.order_no);
  res.status(201).json(detail);
}));

router.patch('/services/:lineId', requirePerm('workorders.manage'), ah(async (req, res) => {
  const db = getDb();
  const lineId = toInt(req.params.lineId);
  const line = db.prepare('SELECT * FROM work_order_services WHERE id = ?').get(lineId);
  if (!line) throw badRequest('ردیف خدمت پیدا نشد.', 404);
  const b = req.body || {};
  const name = b.name !== undefined ? cleanStr(b.name) : line.name;
  if (name.length < 2) throw badRequest('نام خدمت را وارد کنید.');
  const unitPrice = b.unit_price !== undefined ? toNum(b.unit_price, NaN) : line.unit_price;
  const quantity = b.quantity !== undefined ? toNum(b.quantity, NaN) : line.quantity;
  if (!Number.isFinite(unitPrice) || unitPrice < 0) throw badRequest('مبلغ خدمت معتبر نیست.');
  if (!Number.isFinite(quantity) || quantity <= 0) throw badRequest('تعداد خدمت باید بیشتر از صفر باشد.');
  tx((d) => {
    assertOrderEditable(d, line.work_order_id, { financial: true });
    let techId = b.technician_id !== undefined ? (b.technician_id ? toInt(b.technician_id) : null) : line.technician_id;
    if (techId && !d.prepare('SELECT id FROM users WHERE id = ?').get(techId)) techId = null;
    d.prepare('UPDATE work_order_services SET name=?, unit_price=?, quantity=?, note=?, technician_id=? WHERE id=?')
      .run(name, unitPrice, quantity, b.note !== undefined ? cleanStr(b.note) : line.note, techId, lineId);
    d.prepare('UPDATE work_orders SET updated_at = ? WHERE id = ?').run(nowIso(), line.work_order_id);
  });
  res.json(getOrderDetail(db, line.work_order_id));
}));

router.delete('/services/:lineId', requirePerm('workorders.manage'), ah(async (req, res) => {
  const db = getDb();
  const lineId = toInt(req.params.lineId);
  const line = db.prepare('SELECT * FROM work_order_services WHERE id = ?').get(lineId);
  if (!line) throw badRequest('ردیف خدمت پیدا نشد.', 404);
  tx((d) => {
    assertOrderEditable(d, line.work_order_id, { financial: true });
    d.prepare('DELETE FROM work_order_services WHERE id = ?').run(lineId);
  });
  logAudit(req.user.id, 'حذف خدمت از سفارش', 'work_order', line.work_order_id, line.name);
  res.json(getOrderDetail(db, line.work_order_id));
}));

/* ---------- قطعات سفارش ---------- */
router.post('/:id/parts', requirePerm('workorders.manage'), ah(async (req, res) => {
  const id = toInt(req.params.id);
  tx((d) => {
    assertOrderEditable(d, id, { financial: true });
    addPartLine(d, id, req.body || {}, req.user.id);
    d.prepare('UPDATE work_orders SET updated_at = ? WHERE id = ?').run(nowIso(), id);
  });
  const detail = getOrderDetail(getDb(), id);
  logAudit(req.user.id, 'افزودن قطعه به سفارش', 'work_order', id, detail.order_no);
  res.status(201).json(detail);
}));

router.patch('/parts/:lineId', requirePerm('workorders.manage'), ah(async (req, res) => {
  const db = getDb();
  const lineId = toInt(req.params.lineId);
  const line = db.prepare('SELECT * FROM work_order_parts WHERE id = ?').get(lineId);
  if (!line) throw badRequest('ردیف قطعه پیدا نشد.', 404);
  const b = req.body || {};
  const quantity = b.quantity !== undefined ? toNum(b.quantity, NaN) : line.quantity;
  const unitPrice = b.unit_price !== undefined ? toNum(b.unit_price, NaN) : line.unit_price;
  if (!Number.isFinite(quantity) || quantity <= 0) throw badRequest('تعداد قطعه باید بیشتر از صفر باشد.');
  if (!Number.isFinite(unitPrice) || unitPrice < 0) throw badRequest('قیمت واحد قطعه معتبر نیست.');
  tx((d) => {
    const order = assertOrderEditable(d, line.work_order_id, { financial: true });
    const diff = quantity - line.quantity;
    if (diff > 0) {
      const part = line.part_id ? d.prepare('SELECT * FROM parts WHERE id = ?').get(line.part_id) : null;
      if (part) {
        if (part.stock < diff) throw badRequest(`موجودی "${part.name}" کافی نیست. موجودی فعلی: ${part.stock} ${part.unit}`);
        d.prepare('UPDATE parts SET stock = stock - ? WHERE id = ?').run(diff, part.id);
        d.prepare(`INSERT INTO inventory_movements (part_id, type, quantity, unit_price, reference, work_order_id, user_id, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
          .run(part.id, 'out', diff, part.purchase_price, order.order_no, order.id, req.user.id, 'اصلاح مصرف در سفارش', nowIso());
      }
    } else if (diff < 0 && line.part_id) {
      d.prepare('UPDATE parts SET stock = stock + ? WHERE id = ?').run(-diff, line.part_id);
      d.prepare(`INSERT INTO inventory_movements (part_id, type, quantity, unit_price, reference, work_order_id, user_id, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(line.part_id, 'return', -diff, line.purchase_price, order.order_no, order.id, req.user.id, 'برگشت مازاد مصرف', nowIso());
    }
    d.prepare('UPDATE work_order_parts SET quantity = ?, unit_price = ? WHERE id = ?').run(quantity, unitPrice, lineId);
    d.prepare('UPDATE work_orders SET updated_at = ? WHERE id = ?').run(nowIso(), line.work_order_id);
  });
  res.json(getOrderDetail(db, line.work_order_id));
}));

router.delete('/parts/:lineId', requirePerm('workorders.manage'), ah(async (req, res) => {
  const db = getDb();
  const lineId = toInt(req.params.lineId);
  const line = db.prepare('SELECT * FROM work_order_parts WHERE id = ?').get(lineId);
  if (!line) throw badRequest('ردیف قطعه پیدا نشد.', 404);
  tx((d) => {
    const order = assertOrderEditable(d, line.work_order_id, { financial: true });
    if (line.part_id) {
      d.prepare('UPDATE parts SET stock = stock + ? WHERE id = ?').run(line.quantity, line.part_id);
      d.prepare(`INSERT INTO inventory_movements (part_id, type, quantity, unit_price, reference, work_order_id, user_id, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(line.part_id, 'return', line.quantity, line.purchase_price, order.order_no, order.id, req.user.id, 'برگشت قطعه از سفارش', nowIso());
    }
    d.prepare('DELETE FROM work_order_parts WHERE id = ?').run(lineId);
    d.prepare('UPDATE work_orders SET updated_at = ? WHERE id = ?').run(nowIso(), line.work_order_id);
  });
  logAudit(req.user.id, 'حذف قطعه از سفارش', 'work_order', line.work_order_id, line.name);
  res.json(getOrderDetail(db, line.work_order_id));
}));

/* ---------- پیوست‌ها ---------- */
router.post('/:id/attachments', requirePerm('workorders.manage'), attachmentUpload.single('file'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const order = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(id);
  if (!order) throw badRequest('سفارش تعمیر پیدا نشد.', 404);
  if (!req.file) throw badRequest('فایل را انتخاب کنید.');
  let name = cleanStr(req.body.name) || Buffer.from(req.file.originalname || 'file', 'latin1').toString('utf8');
  if (name.length > 120) name = name.slice(0, 120);
  const url = `/uploads/${req.file.filename}`;
  db.prepare('INSERT INTO work_order_attachments (work_order_id, vehicle_id, name, url, mime, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(id, order.vehicle_id, name, url, req.file.mimetype, req.user.id, nowIso());
  logAudit(req.user.id, 'افزودن پیوست به سفارش', 'work_order', id, name);
  res.status(201).json(getOrderDetail(db, id));
}));

router.delete('/attachments/:attId', requirePerm('workorders.manage'), ah(async (req, res) => {
  const db = getDb();
  const attId = toInt(req.params.attId);
  const att = db.prepare('SELECT * FROM work_order_attachments WHERE id = ?').get(attId);
  if (!att) throw badRequest('پیوست پیدا نشد.', 404);
  db.prepare('DELETE FROM work_order_attachments WHERE id = ?').run(attId);
  const p = path.join(UPLOAD_DIR, path.basename(att.url));
  if (fs.existsSync(p)) { try { fs.unlinkSync(p); } catch { /* ignore */ } }
  logAudit(req.user.id, 'حذف پیوست سفارش', 'work_order', att.work_order_id, att.name);
  res.json(getOrderDetail(db, att.work_order_id));
}));

export default router;
