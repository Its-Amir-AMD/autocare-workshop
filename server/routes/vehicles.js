import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { getDb } from '../db.js';
import { requirePerm, logAudit } from '../auth.js';
import { ah, badRequest, nowIso, cleanStr, pageParams, orderBy, toInt, todayStr, UPLOAD_DIR } from '../utils.js';
import { getOrderTotals, computeOrderTotals, listReminders } from '../domain.js';
import { imageUpload } from '../upload.js';

const router = Router();

router.get('/', requirePerm('vehicles.view'), ah(async (req, res) => {
  const db = getDb();
  const { page, limit, offset } = pageParams(req);
  const q = cleanStr(req.query.q);
  const brand = cleanStr(req.query.brand);
  const where = [];
  const params = [];
  if (q) {
    where.push(`(v.plate LIKE ? OR v.vin LIKE ? OR v.engine_no LIKE ? OR v.brand LIKE ? OR v.model LIKE ? OR c.full_name LIKE ? OR c.phone LIKE ?)`);
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like, like);
  }
  if (brand) { where.push('v.brand = ?'); params.push(brand); }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const sort = orderBy(req, ['v.created_at', 'v.plate', 'v.mileage', 'v.id', 'c.full_name'], 'v.created_at');
  const total = db.prepare(`SELECT COUNT(*) AS c FROM vehicles v JOIN customers c ON c.id = v.customer_id ${whereSql}`).get(...params).c;
  const items = db.prepare(`
    SELECT v.*, c.full_name AS customer_name, c.phone AS customer_phone,
      (SELECT COUNT(*) FROM work_orders w WHERE w.vehicle_id = v.id) AS order_count,
      (SELECT MAX(received_at) FROM work_orders w WHERE w.vehicle_id = v.id) AS last_visit,
      (SELECT w.status FROM work_orders w WHERE w.vehicle_id = v.id ORDER BY w.received_at DESC, w.id DESC LIMIT 1) AS last_status,
      (SELECT COALESCE(SUM(i.total - i.paid_total), 0) FROM invoices i JOIN work_orders w ON w.id = i.work_order_id WHERE w.vehicle_id = v.id) AS debt
    FROM vehicles v JOIN customers c ON c.id = v.customer_id
    ${whereSql} ORDER BY ${sort} LIMIT ? OFFSET ?
  `).all(...params, limit, offset);
  const brands = db.prepare("SELECT DISTINCT brand FROM vehicles WHERE brand <> '' ORDER BY brand").all().map((r) => r.brand);
  res.json({ items, total, page, limit, brands });
}));

router.get('/:id', requirePerm('vehicles.view'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const vehicle = db.prepare(`
    SELECT v.*, c.full_name AS customer_name, c.phone AS customer_phone, c.address AS customer_address, c.notes AS customer_notes,
      (SELECT COUNT(*) FROM work_orders w WHERE w.vehicle_id = v.id) AS order_count,
      (SELECT COALESCE(SUM(p.amount), 0) FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN work_orders w ON w.id = i.work_order_id WHERE w.vehicle_id = v.id) AS total_paid,
      (SELECT COALESCE(SUM(i.total - i.paid_total), 0) FROM invoices i JOIN work_orders w ON w.id = i.work_order_id WHERE w.vehicle_id = v.id) AS debt
    FROM vehicles v JOIN customers c ON c.id = v.customer_id WHERE v.id = ?
  `).get(id);
  if (!vehicle) throw badRequest('پرونده خودرو پیدا نشد.', 404);

  const orders = db.prepare(`
    SELECT w.*, u.full_name AS technician_name, i.id AS invoice_id, i.invoice_no, i.total AS invoice_total,
           i.paid_total AS invoice_paid, i.status AS invoice_status
    FROM work_orders w LEFT JOIN users u ON u.id = w.technician_id LEFT JOIN invoices i ON i.work_order_id = w.id
    WHERE w.vehicle_id = ? ORDER BY w.received_at DESC, w.id DESC
  `).all(id);

  const timeline = [];
  let seq = 0;
  const push = (at, type, title, detail, meta = {}) => {
    timeline.push({ key: `t${++seq}`, at, type, title, detail, ...meta });
  };

  for (const o of orders) {
    const totals = getOrderTotals(db, o.id);
    o.totals = computeOrderTotals(totals, o.labor_fee, o.discount, o.tax_rate);
    o.services = db.prepare('SELECT id, name, quantity, unit_price FROM work_order_services WHERE work_order_id = ? ORDER BY id').all(o.id);
    o.parts = db.prepare('SELECT id, name, quantity, unit_price, code FROM work_order_parts WHERE work_order_id = ? ORDER BY id').all(o.id);
    const cl = db.prepare(`SELECT c.id, c.completed_at, COUNT(r.id) AS total, SUM(CASE WHEN r.status <> 'pending' THEN 1 ELSE 0 END) AS checked,
      SUM(CASE WHEN r.status = 'repair' THEN 1 ELSE 0 END) AS repairs, SUM(CASE WHEN r.status = 'check' THEN 1 ELSE 0 END) AS checks
      FROM work_order_checklists c LEFT JOIN checklist_results r ON r.checklist_id = c.id WHERE c.work_order_id = ? GROUP BY c.id`).get(o.id);
    o.checklist_summary = cl || null;
    const attachments = db.prepare('SELECT id, name, url, mime, created_at FROM work_order_attachments WHERE work_order_id = ? ORDER BY created_at DESC').all(o.id);
    o.attachments = attachments;

    push(o.received_at, 'visit', `پذیرش خودرو – سفارش ${o.order_no}`, o.customer_complaint || 'بدون شرح مشکل', { order_id: o.id, status: o.status, mileage: o.mileage });
    for (const s of o.services) {
      push(s.created_at || o.received_at, 'service', `خدمت: ${s.name}`, `اجرت: ${Number(s.unit_price * s.quantity).toLocaleString('fa-IR')} تومان`, { order_id: o.id, amount: s.unit_price * s.quantity });
    }
    for (const p of o.parts) {
      push(p.created_at || o.received_at, 'part', `قطعه: ${p.name}`, `تعداد ${p.quantity} – ${Number(p.unit_price * p.quantity).toLocaleString('fa-IR')} تومان`, { order_id: o.id, amount: p.unit_price * p.quantity });
    }
    const hist = db.prepare(`SELECT h.*, u.full_name AS user_name FROM work_order_status_history h LEFT JOIN users u ON u.id = h.user_id
      WHERE h.work_order_id = ? ORDER BY h.created_at DESC, h.id DESC`).all(o.id);
    for (const h of hist) {
      if (h.from_status === null) continue;
      push(h.created_at, 'status', `تغییر وضعیت به ${statusLabel(h.to_status)}`, h.note || '', { order_id: o.id, status: h.to_status, user_name: h.user_name });
    }
    if (cl?.completed_at) push(cl.completed_at, 'checklist', 'تکمیل چک‌لیست بازرسی', `${cl.checked} از ${cl.total} مورد بررسی شد؛ ${cl.repairs} مورد نیازمند تعمیر`, { order_id: o.id });
    if (o.invoice_id) {
      push(o.created_at, 'invoice', `صدور فاکتور ${o.invoice_no}`, `${Number(o.invoice_total).toLocaleString('fa-IR')} تومان`, { order_id: o.id, invoice_id: o.invoice_id });
      const pays = db.prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY paid_at').all(o.invoice_id);
      for (const p of pays) {
        push(p.paid_at, 'payment', `پرداخت ${methodLabel(p.method)}`, `${Number(p.amount).toLocaleString('fa-IR')} تومان${p.reference ? ' – پیگیری: ' + p.reference : ''}`, { order_id: o.id, invoice_id: o.invoice_id, amount: p.amount });
      }
    }
    for (const a of attachments) push(a.created_at, 'attachment', `فایل پیوست: ${a.name}`, 'پیوست سفارش تعمیر', { order_id: o.id, url: a.url, mime: a.mime });
  }
  timeline.sort((a, b) => new Date(b.at) - new Date(a.at) || b.key.localeCompare(a.key));

  const invoices = db.prepare(`
    SELECT i.*, w.order_no, w.mileage AS order_mileage FROM invoices i JOIN work_orders w ON w.id = i.work_order_id
    WHERE w.vehicle_id = ? ORDER BY i.invoice_date DESC, i.id DESC
  `).all(id);
  const reminders = listReminders(db, { vehicle_id: id });
  res.json({ ...vehicle, orders, timeline, invoices, reminders });
}));

function validateVehicle(body) {
  const plate = cleanStr(body.plate).replace(/\s+/g, ' ');
  const brand = cleanStr(body.brand);
  const model = cleanStr(body.model);
  if (plate.length < 3) throw badRequest('شماره پلاک خودرو را وارد کنید.');
  if (!brand) throw badRequest('برند خودرو را وارد کنید.');
  if (!model) throw badRequest('مدل خودرو را وارد کنید.');
  const year = cleanStr(body.year);
  if (year && !/^[0-9۰-۹]{2,4}$/.test(year)) throw badRequest('سال تولید باید عدد باشد (مثلاً ۱۳۹۷ یا 2018).');
  const mileage = toInt(body.mileage, 0);
  if (mileage < 0 || mileage > 5000000) throw badRequest('کیلومتر خودرو معتبر نیست.');
  const vin = cleanStr(body.vin).toUpperCase();
  if (vin && (vin.length < 6 || vin.length > 30)) throw badRequest('شماره شاسی معتبر نیست.');
  return {
    plate, vin, engine_no: cleanStr(body.engine_no), brand, model, trim: cleanStr(body.trim), year,
    color: cleanStr(body.color), fuel_type: cleanStr(body.fuel_type) || 'بنزین', mileage,
    notes: cleanStr(body.notes), customer_id: toInt(body.customer_id)
  };
}

router.post('/', requirePerm('vehicles.manage'), ah(async (req, res) => {
  const db = getDb();
  const data = validateVehicle(req.body);
  const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(data.customer_id);
  if (!customer) throw badRequest('مالک خودرو را انتخاب کنید.');
  const dup = db.prepare('SELECT id FROM vehicles WHERE plate = ? COLLATE NOCASE').get(data.plate);
  if (dup) throw badRequest(`خودرویی با این شماره پلاک قبلاً ثبت شده است (پرونده شماره ${dup.id}).`, 409);
  const today = todayStr();
  const r = db.prepare(`INSERT INTO vehicles
    (plate, vin, engine_no, brand, model, trim, year, color, fuel_type, mileage, notes, customer_id, first_visit_at, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    data.plate, data.vin, data.engine_no, data.brand, data.model, data.trim, data.year, data.color,
    data.fuel_type, data.mileage, data.notes, data.customer_id, cleanStr(req.body.first_visit_at) || today, nowIso()
  );
  const id = Number(r.lastInsertRowid);
  logAudit(req.user.id, 'ثبت خودرو', 'vehicle', id, `${data.plate} – ${data.brand} ${data.model}`);
  res.status(201).json(db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id));
}));

router.put('/:id', requirePerm('vehicles.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
  if (!existing) throw badRequest('پرونده خودرو پیدا نشد.', 404);
  const data = validateVehicle(req.body);
  const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(data.customer_id);
  if (!customer) throw badRequest('مالک خودرو را انتخاب کنید.');
  const dup = db.prepare('SELECT id FROM vehicles WHERE plate = ? COLLATE NOCASE AND id <> ?').get(data.plate, id);
  if (dup) throw badRequest(`خودروی دیگری با این شماره پلاک وجود دارد (پرونده شماره ${dup.id}).`, 409);
  db.prepare(`UPDATE vehicles SET plate=?, vin=?, engine_no=?, brand=?, model=?, trim=?, year=?, color=?, fuel_type=?, mileage=?, notes=?, customer_id=?, first_visit_at=? WHERE id=?`).run(
    data.plate, data.vin, data.engine_no, data.brand, data.model, data.trim, data.year, data.color,
    data.fuel_type, data.mileage, data.notes, data.customer_id, cleanStr(req.body.first_visit_at) || existing.first_visit_at || todayStr(), id
  );
  logAudit(req.user.id, 'ویرایش خودرو', 'vehicle', id, data.plate);
  res.json(db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id));
}));

router.delete('/:id', requirePerm('vehicles.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
  if (!existing) throw badRequest('پرونده خودرو پیدا نشد.', 404);
  const oCount = db.prepare('SELECT COUNT(*) AS c FROM work_orders WHERE vehicle_id = ?').get(id).c;
  if (oCount) throw badRequest('این خودرو سابقه مراجعه دارد و پرونده آن قابل حذف نیست.', 409);
  db.prepare('DELETE FROM vehicles WHERE id = ?').run(id);
  logAudit(req.user.id, 'حذف خودرو', 'vehicle', id, existing.plate);
  res.json({ ok: true });
}));

router.post('/:id/image', requirePerm('vehicles.manage'), imageUpload.single('image'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
  if (!existing) throw badRequest('پرونده خودرو پیدا نشد.', 404);
  if (!req.file) throw badRequest('تصویر را انتخاب کنید.');
  const url = `/uploads/${req.file.filename}`;
  db.prepare('UPDATE vehicles SET image_url = ? WHERE id = ?').run(url, id);
  if (existing.image_url?.startsWith('/uploads/')) {
    const oldPath = path.join(UPLOAD_DIR, path.basename(existing.image_url));
    if (fs.existsSync(oldPath)) { try { fs.unlinkSync(oldPath); } catch { /* ignore */ } }
  }
  logAudit(req.user.id, 'تغییر تصویر خودرو', 'vehicle', id, existing.plate);
  res.json({ image_url: url });
}));

export function statusLabel(key) {
  return {
    received: 'پذیرش‌شده', inspecting: 'در انتظار بررسی', waiting_approval: 'در انتظار تأیید مشتری',
    in_progress: 'در حال تعمیر', waiting_part: 'در انتظار قطعه', ready: 'آماده تحویل',
    delivered: 'تحویل‌شده', canceled: 'لغوشده'
  }[key] || key;
}
export function methodLabel(key) {
  return { cash: 'نقدی', card: 'کارت‌خوان', transfer: 'انتقالی' }[key] || key;
}

export default router;
