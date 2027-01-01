import { Router } from 'express';
import { getDb } from '../db.js';
import { requirePerm } from '../auth.js';
import { ah, todayStr, addDays, tehranStart, nowIso, toNum } from '../utils.js';
import { listReminders, lowStockParts, orderStatusCounts } from '../domain.js';

const router = Router();

router.get('/', requirePerm('dashboard.view'), ah(async (req, res) => {
  const db = getDb();
  const today = todayStr();
  const weekStart = addDays(today, -6);
  const monthStart = `${today.slice(0, 8)}01`;
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const dayEnd = addDays(today, 1);
  const sumPayments = (from) => toNum(db.prepare('SELECT COALESCE(SUM(amount),0) AS v FROM payments WHERE paid_at >= ? AND paid_at < ?').get(tehranStart(from), tehranStart(dayEnd)).v);

  const revenue = { today: sumPayments(today), week: sumPayments(weekStart), month: sumPayments(monthStart), year: sumPayments(yearStart) };
  const invoiceStats = db.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(total),0) AS amount, COALESCE(SUM(paid_total),0) AS paid, COALESCE(SUM(total - paid_total),0) AS debt,
    SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid_count, SUM(CASE WHEN status <> 'paid' THEN 1 ELSE 0 END) AS unpaid_count,
    SUM(CASE WHEN status = 'partial' THEN 1 ELSE 0 END) AS partial_count FROM invoices`).get();
  const statusCounts = orderStatusCounts(db);
  const countStatus = (...keys) => keys.reduce((s, k) => s + (statusCounts[k] || 0), 0);

  const counts = {
    vehicles: db.prepare('SELECT COUNT(*) AS c FROM vehicles').get().c,
    customers: db.prepare('SELECT COUNT(*) AS c FROM customers').get().c,
    orders: db.prepare('SELECT COUNT(*) AS c FROM work_orders').get().c,
    inWorkshop: countStatus('received', 'inspecting', 'waiting_approval', 'in_progress', 'waiting_part', 'ready'),
    waitingRepair: countStatus('received', 'inspecting', 'waiting_approval'),
    inProgress: countStatus('in_progress'),
    waitingPart: countStatus('waiting_part'),
    ready: countStatus('ready'),
    delivered: countStatus('delivered'),
    servicesDone: toNum(db.prepare("SELECT COUNT(*) AS c FROM work_order_services s JOIN work_orders w ON w.id = s.work_order_id WHERE w.status = 'delivered'").get().c),
    remindersOverdue: 0,
    remindersDueSoon: 0,
    lowStock: 0
  };

  const recentOrders = db.prepare(`
    SELECT w.id, w.order_no, w.received_at, w.status, w.mileage, w.customer_complaint, v.plate, v.brand, v.model, c.full_name AS customer_name
    FROM work_orders w JOIN vehicles v ON v.id = w.vehicle_id JOIN customers c ON c.id = w.customer_id
    ORDER BY w.received_at DESC, w.id DESC LIMIT 6
  `).all();

  const recentServices = db.prepare(`
    SELECT s.id, s.name, s.quantity, s.unit_price, s.created_at, w.id AS order_id, w.order_no, v.plate, c.full_name AS customer_name
    FROM work_order_services s JOIN work_orders w ON w.id = s.work_order_id JOIN vehicles v ON v.id = w.vehicle_id JOIN customers c ON c.id = w.customer_id
    WHERE w.status <> 'canceled' ORDER BY s.id DESC LIMIT 6
  `).all();

  const recentActivity = db.prepare(`
    SELECT h.id, h.from_status, h.to_status, h.note, h.created_at, w.id AS order_id, w.order_no, v.plate, u.full_name AS user_name
    FROM work_order_status_history h JOIN work_orders w ON w.id = h.work_order_id JOIN vehicles v ON v.id = w.vehicle_id LEFT JOIN users u ON u.id = h.user_id
    ORDER BY h.created_at DESC, h.id DESC LIMIT 8
  `).all();

  const allReminders = listReminders(db);
  const overdue = allReminders.filter((r) => r.status === 'overdue');
  const dueSoon = allReminders.filter((r) => r.status === 'due_soon');
  counts.remindersOverdue = overdue.length;
  counts.remindersDueSoon = dueSoon.length;

  const lowParts = lowStockParts(db);
  counts.lowStock = lowParts.length;

  // نمودار درآمد ۱۴ روز اخیر
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, -13 + i));
  const revMap = Object.fromEntries(days.map((d) => [d, 0]));
  const visitMap = Object.fromEntries(days.map((d) => [d, 0]));
  const sinceIso = tehranStart(days[0]);
  for (const p of db.prepare('SELECT amount, paid_at FROM payments WHERE paid_at >= ? AND paid_at < ?').all(sinceIso, tehranStart(dayEnd))) {
    const d = todayStr(new Date(p.paid_at));
    if (d in revMap) revMap[d] += p.amount;
  }
  for (const o of db.prepare('SELECT received_at FROM work_orders WHERE received_at >= ? AND received_at < ?').all(sinceIso, tehranStart(dayEnd))) {
    const d = todayStr(new Date(o.received_at));
    if (d in visitMap) visitMap[d] += 1;
  }
  const revenueSeries = days.map((d) => ({ date: d, revenue: Math.round(revMap[d]), visits: visitMap[d] }));

  const topServices = db.prepare(`
    SELECT s.name, COUNT(*) AS count, COALESCE(SUM(s.unit_price * s.quantity),0) AS revenue
    FROM work_order_services s JOIN work_orders w ON w.id = s.work_order_id
    WHERE w.status <> 'canceled' GROUP BY s.name ORDER BY count DESC, revenue DESC LIMIT 6
  `).all();

  const demoData = db.prepare('SELECT COUNT(*) AS c FROM vehicles WHERE is_demo = 1').get().c > 0;

  res.json({
    today, counts, revenue, invoiceStats, statusCounts, recentOrders, recentServices, recentActivity,
    remindersOverdue: overdue.slice(0, 5), remindersDueSoon: dueSoon.slice(0, 5), lowStockParts: lowParts.slice(0, 5),
    revenueSeries, topServices, demoData
  });
}));

export default router;
