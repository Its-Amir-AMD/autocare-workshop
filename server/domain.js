import { getDb } from './db.js';
import { addDays, todayStr, toNum } from './utils.js';

export function getOrderTotals(db, orderId) {
  const servicesTotal = toNum(db.prepare('SELECT COALESCE(SUM(unit_price * quantity),0) AS v FROM work_order_services WHERE work_order_id = ?').get(orderId).v);
  const partsTotal = toNum(db.prepare('SELECT COALESCE(SUM(unit_price * quantity),0) AS v FROM work_order_parts WHERE work_order_id = ?').get(orderId).v);
  return { servicesTotal, partsTotal };
}

export function computeOrderTotals(totals, laborFee = 0, discount = 0, taxRate = 0) {
  const subtotal = totals.servicesTotal + totals.partsTotal + toNum(laborFee);
  const safeDiscount = Math.min(Math.max(toNum(discount), 0), subtotal);
  const taxAmount = Math.round(((subtotal - safeDiscount) * toNum(taxRate)) / 100);
  return {
    servicesTotal: totals.servicesTotal,
    partsTotal: totals.partsTotal,
    laborFee: toNum(laborFee),
    subtotal,
    discount: toNum(discount),
    taxRate: toNum(taxRate),
    taxAmount,
    total: Math.round(subtotal - safeDiscount + taxAmount)
  };
}

export function getInvoiceDetail(db, invoiceId) {
  const invoice = db.prepare(`
    SELECT i.*, w.order_no, w.vehicle_id, w.customer_id, w.mileage AS order_mileage, w.received_at, w.technician_id,
           v.plate, v.brand, v.model, v.trim, v.year, v.color, v.vin, v.engine_no,
           c.full_name AS customer_name, c.phone AS customer_phone, c.address AS customer_address
    FROM invoices i
    JOIN work_orders w ON w.id = i.work_order_id
    JOIN vehicles v ON v.id = w.vehicle_id
    JOIN customers c ON c.id = w.customer_id
    WHERE i.id = ?
  `).get(invoiceId);
  if (!invoice) return null;
  invoice.items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order, id').all(invoiceId);
  invoice.payments = db.prepare(`
    SELECT p.*, u.full_name AS user_name FROM payments p LEFT JOIN users u ON u.id = p.user_id
    WHERE p.invoice_id = ? ORDER BY p.paid_at DESC, p.id DESC
  `).all(invoiceId);
  invoice.remaining = Math.max(0, toNum(invoice.total) - toNum(invoice.paid_total));
  return invoice;
}

export function recalcInvoice(db, invoiceId) {
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv) return null;
  const paid = toNum(db.prepare('SELECT COALESCE(SUM(amount),0) AS v FROM payments WHERE invoice_id = ?').get(invoiceId).v);
  const status = inv.total <= 0.009 ? 'paid' : paid <= 0.009 ? 'unpaid' : paid + 0.009 >= inv.total ? 'paid' : 'partial';
  db.prepare('UPDATE invoices SET paid_total = ?, status = ?, updated_at = ? WHERE id = ?').run(paid, status, new Date().toISOString(), invoiceId);
  return { paid, status };
}

export function getOrderDetail(db, orderId) {
  const order = db.prepare(`
    SELECT w.*, v.plate, v.brand, v.model, v.trim, v.year, v.color, v.vin, v.engine_no, v.image_url,
           c.full_name AS customer_name, c.phone AS customer_phone, c.address AS customer_address,
           u.full_name AS technician_name, cb.full_name AS created_by_name, v.customer_id AS vehicle_customer_id
    FROM work_orders w
    JOIN vehicles v ON v.id = w.vehicle_id
    JOIN customers c ON c.id = w.customer_id
    LEFT JOIN users u ON u.id = w.technician_id
    LEFT JOIN users cb ON cb.id = w.created_by
    WHERE w.id = ?
  `).get(orderId);
  if (!order) return null;
  order.services = db.prepare(`
    SELECT s.*, u.full_name AS technician_name FROM work_order_services s
    LEFT JOIN users u ON u.id = s.technician_id WHERE s.work_order_id = ? ORDER BY s.id
  `).all(orderId);
  order.parts = db.prepare('SELECT * FROM work_order_parts WHERE work_order_id = ? ORDER BY id').all(orderId);
  order.history = db.prepare(`
    SELECT h.*, u.full_name AS user_name FROM work_order_status_history h
    LEFT JOIN users u ON u.id = h.user_id WHERE h.work_order_id = ? ORDER BY h.created_at DESC, h.id DESC
  `).all(orderId);
  order.attachments = db.prepare(`
    SELECT a.*, u.full_name AS user_name FROM work_order_attachments a
    LEFT JOIN users u ON u.id = a.uploaded_by WHERE a.work_order_id = ? ORDER BY a.created_at DESC
  `).all(orderId);
  const cl = db.prepare('SELECT * FROM work_order_checklists WHERE work_order_id = ?').get(orderId);
  if (cl) {
    cl.results = db.prepare('SELECT * FROM checklist_results WHERE checklist_id = ? ORDER BY sort_order, id').all(cl.id);
    cl.completed_by_name = cl.completed_by ? db.prepare('SELECT full_name FROM users WHERE id = ?').get(cl.completed_by)?.full_name || '' : '';
    order.checklist = cl;
  } else {
    order.checklist = null;
  }
  const inv = db.prepare('SELECT id FROM invoices WHERE work_order_id = ?').get(orderId);
  order.invoice = inv ? getInvoiceDetail(db, inv.id) : null;
  const totals = getOrderTotals(db, orderId);
  order.totals = computeOrderTotals(totals, order.labor_fee, order.discount, order.tax_rate);
  return order;
}

export function reminderInfo(r, vehicleMileage = 0, today = todayStr()) {
  let overdue = false;
  let dueSoon = false;
  let daysLeft = null;
  let kmLeft = null;
  const reasons = [];
  if (r.next_date) {
    daysLeft = Math.round((new Date(`${r.next_date}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000);
    if (daysLeft < 0) { overdue = true; reasons.push(`${Math.abs(daysLeft)} روز گذشته`); }
    else if (daysLeft <= 30) { dueSoon = true; reasons.push(`${daysLeft} روز مانده`); }
  }
  if (r.next_mileage !== null && r.next_mileage !== undefined && r.next_mileage !== '') {
    kmLeft = toNum(r.next_mileage) - toNum(vehicleMileage);
    if (kmLeft <= 0) { overdue = true; reasons.push('کیلومتر گذشته'); }
    else if (kmLeft <= 1000) { dueSoon = true; reasons.push(`${Math.round(kmLeft).toLocaleString('fa-IR')} کیلومتر مانده`); }
  }
  let status = 'ok';
  if (overdue) status = 'overdue';
  else if (dueSoon) status = 'due_soon';
  return { status, overdue, dueSoon, daysLeft, kmLeft, reason: reasons.join('، ') };
}

export function enrichReminders(db, rows, today = todayStr()) {
  return rows.map((r) => ({ ...r, ...reminderInfo(r, r.vehicle_mileage, today) }));
}

export function orderStatusCounts(db) {
  const rows = db.prepare('SELECT status, COUNT(*) AS c FROM work_orders GROUP BY status').all();
  const map = {};
  for (const r of rows) map[r.status] = r.c;
  return map;
}

export function lowStockParts(db) {
  return db.prepare('SELECT * FROM parts WHERE stock <= min_stock ORDER BY (stock - min_stock) ASC, name ASC').all();
}

export function listReminders(db, opts = {}) {
  const today = todayStr();
  const where = [];
  const params = [];
  if (opts.vehicle_id) { where.push('r.vehicle_id = ?'); params.push(opts.vehicle_id); }
  if (opts.q) {
    where.push("(v.plate LIKE ? OR v.brand LIKE ? OR v.model LIKE ? OR c.full_name LIKE ? OR r.title LIKE ?)");
    const like = `%${opts.q}%`;
    params.push(like, like, like, like, like);
  }
  const rows = db.prepare(`
    SELECT r.*, v.plate, v.brand, v.model, v.mileage AS vehicle_mileage, v.year, c.full_name AS customer_name, c.phone AS customer_phone
    FROM reminders r JOIN vehicles v ON v.id = r.vehicle_id JOIN customers c ON c.id = v.customer_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY COALESCE(r.next_date, '9999-12-31') ASC, COALESCE(r.next_mileage, 999999999) ASC
  `).all(...params);
  let items = enrichReminders(db, rows, today);
  if (opts.status) items = items.filter((r) => r.status === opts.status);
  return items;
}

export function nextDueSuggestions(baseDate, months = 6, km = 5000) {
  const d = new Date(`${baseDate || todayStr()}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return { nextDate: d.toISOString().slice(0, 10), nextMileage: km };
}

export { addDays };
