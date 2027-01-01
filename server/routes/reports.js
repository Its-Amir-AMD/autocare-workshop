import { Router } from 'express';
import * as jalaali from 'jalaali-js';
import { getDb } from '../db.js';
import { requirePerm } from '../auth.js';
import { ah, badRequest, todayStr, addDays, tehranStart, normalizeDateInput, toNum, monthStartStr } from '../utils.js';

const router = Router();

export function buildReport(db, from, to) {
  const fromIso = tehranStart(from);
  const toIso = tehranStart(addDays(to, 1));
  const today = todayStr();

  const payments = db.prepare('SELECT p.*, i.invoice_no FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE p.paid_at >= ? AND p.paid_at < ?').all(fromIso, toIso);
  const revenue = payments.reduce((s, p) => s + toNum(p.amount), 0);
  const paymentsByMethod = { cash: 0, card: 0, transfer: 0 };
  for (const p of payments) paymentsByMethod[p.method] = (paymentsByMethod[p.method] || 0) + toNum(p.amount);

  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    days.push(d);
    if (days.length > 800) break;
  }
  const dayMap = Object.fromEntries(days.map((d) => [d, 0]));
  for (const p of payments) {
    const d = todayStr(new Date(p.paid_at));
    if (d in dayMap) dayMap[d] += p.amount;
  }
  const dailyRevenue = days.map((d) => ({ date: d, revenue: Math.round(dayMap[d]) }));

  const monthlyRevenue = [];
  for (let i = 11; i >= 0; i--) {
    const base = new Date(`${today.slice(0, 8)}01T00:00:00Z`);
    base.setUTCMonth(base.getUTCMonth() - i);
    const ym = base.toISOString().slice(0, 7);
    const start = `${ym}-01`;
    const endBase = new Date(`${ym}-01T00:00:00Z`);
    endBase.setUTCMonth(endBase.getUTCMonth() + 1);
    const end = endBase.toISOString().slice(0, 10);
    const val = toNum(db.prepare('SELECT COALESCE(SUM(amount),0) AS v FROM payments WHERE paid_at >= ? AND paid_at < ?').get(tehranStart(start), tehranStart(end)).v);
    monthlyRevenue.push({ month: ym, revenue: Math.round(val) });
  }

  const acceptedOrders = db.prepare('SELECT COUNT(*) AS c FROM work_orders WHERE received_at >= ? AND received_at < ?').get(fromIso, toIso).c;
  const statusBreakdown = db.prepare('SELECT status, COUNT(*) AS count FROM work_orders WHERE received_at >= ? AND received_at < ? GROUP BY status').all(fromIso, toIso);
  const deliveredInRange = db.prepare("SELECT COUNT(*) AS c FROM work_orders WHERE status = 'delivered' AND closed_at >= ? AND closed_at < ?").get(fromIso, toIso).c;
  const repairsDone = toNum(db.prepare(`
    SELECT COUNT(*) AS c FROM work_order_services s JOIN work_orders w ON w.id = s.work_order_id
    WHERE w.status = 'delivered' AND w.closed_at >= ? AND w.closed_at < ?`).get(fromIso, toIso).c);
  const partsUsedCost = toNum(db.prepare(`
    SELECT COALESCE(SUM(p.quantity * p.purchase_price),0) AS v FROM work_order_parts p JOIN work_orders w ON w.id = p.work_order_id
    WHERE w.status = 'delivered' AND w.closed_at >= ? AND w.closed_at < ?`).get(fromIso, toIso).v);

  const inv = db.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(total),0) AS total, COALESCE(SUM(services_total),0) AS services_total,
           COALESCE(SUM(parts_total),0) AS parts_total, COALESCE(SUM(labor_total),0) AS labor_total,
           COALESCE(SUM(discount),0) AS discount, COALESCE(SUM(tax_amount),0) AS tax_amount,
           COALESCE(SUM(paid_total),0) AS paid_total, COALESCE(SUM(total - paid_total),0) AS remaining
    FROM invoices WHERE invoice_date >= ? AND invoice_date <= ?
  `).get(from, to);

  const overallDebt = toNum(db.prepare('SELECT COALESCE(SUM(total - paid_total),0) AS v FROM invoices').get().v);
  const debtors = db.prepare(`
    SELECT c.id, c.full_name, c.phone, COUNT(i.id) AS invoice_count, COALESCE(SUM(i.total - i.paid_total),0) AS debt
    FROM invoices i JOIN work_orders w ON w.id = i.work_order_id JOIN customers c ON c.id = w.customer_id
    WHERE i.total - i.paid_total > 0.009 GROUP BY c.id ORDER BY debt DESC LIMIT 10
  `).all();

  const topServices = db.prepare(`
    SELECT s.name, COUNT(*) AS count, COALESCE(SUM(s.unit_price * s.quantity),0) AS revenue
    FROM work_order_services s JOIN work_orders w ON w.id = s.work_order_id
    WHERE w.received_at >= ? AND w.received_at < ? AND w.status <> 'canceled'
    GROUP BY s.name ORDER BY count DESC, revenue DESC LIMIT 10
  `).all(fromIso, toIso);

  const frequentVehicles = db.prepare(`
    SELECT v.id, v.plate, v.brand, v.model, c.full_name AS customer_name, COUNT(w.id) AS visits,
           COALESCE(SUM(i.total),0) AS invoiced
    FROM work_orders w JOIN vehicles v ON v.id = w.vehicle_id JOIN customers c ON c.id = v.customer_id
    LEFT JOIN invoices i ON i.work_order_id = w.id
    WHERE w.received_at >= ? AND w.received_at < ? AND w.status <> 'canceled'
    GROUP BY v.id ORDER BY visits DESC, invoiced DESC LIMIT 10
  `).all(fromIso, toIso);

  const technicians = db.prepare(`
    SELECT COALESCE(u.full_name, 'بدون تعمیرکار') AS name, w.technician_id,
           COUNT(DISTINCT w.id) AS orders,
           SUM(CASE WHEN w.status = 'delivered' THEN 1 ELSE 0 END) AS completed,
           COALESCE(SUM((SELECT COUNT(*) FROM work_order_services s WHERE s.work_order_id = w.id)), 0) AS service_count,
           COALESCE(SUM(i.total), 0) AS revenue
    FROM work_orders w LEFT JOIN users u ON u.id = w.technician_id LEFT JOIN invoices i ON i.work_order_id = w.id
    WHERE w.received_at >= ? AND w.received_at < ? AND w.status <> 'canceled'
    GROUP BY w.technician_id ORDER BY completed DESC, revenue DESC
  `).all(fromIso, toIso);

  return {
    from, to, generatedAt: new Date().toISOString(),
    kpis: {
      revenue, acceptedOrders, deliveredInRange, repairsDone, partsUsedCost,
      invoiceCount: inv.count, invoiceTotal: toNum(inv.total), servicesRevenue: toNum(inv.services_total),
      partsRevenue: toNum(inv.parts_total), laborInvoiced: toNum(inv.labor_total), discount: toNum(inv.discount),
      tax: toNum(inv.tax_amount), invoicedPaid: toNum(inv.paid_total), invoicedRemaining: toNum(inv.remaining),
      overallDebt
    },
    paymentsByMethod, dailyRevenue, monthlyRevenue, statusBreakdown, debtors, topServices, frequentVehicles, technicians
  };
}

router.get('/summary', requirePerm('reports.view'), ah(async (req, res) => {
  const today = todayStr();
  const from = req.query.from ? normalizeDateInput(req.query.from, jalaali) : monthStartStr(today);
  const to = req.query.to ? normalizeDateInput(req.query.to, jalaali) : today;
  if (!from || !to) throw badRequest('بازه زمانی معتبر نیست.');
  if (from > to) throw badRequest('تاریخ شروع نباید بعد از تاریخ پایان باشد.');
  res.json(buildReport(getDb(), from, to));
}));

export default router;
