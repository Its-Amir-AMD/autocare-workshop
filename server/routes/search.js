import { Router } from 'express';
import { getDb } from '../db.js';
import { ah, cleanStr } from '../utils.js';

const router = Router();

router.get('/', ah(async (req, res) => {
  const q = cleanStr(req.query.q);
  const out = { vehicles: [], customers: [], orders: [], invoices: [], parts: [] };
  if (q.length < 2) return res.json({ q, ...out });
  const db = getDb();
  const like = `%${q}%`;
  const perms = req.user.permissions || [];
  const can = (p) => perms.includes('*') || perms.includes(p);

  if (can('vehicles.view')) {
    out.vehicles = db.prepare(`
      SELECT v.id, v.plate, v.brand, v.model, v.trim, v.year, v.mileage, c.full_name AS customer_name, c.phone AS customer_phone
      FROM vehicles v JOIN customers c ON c.id = v.customer_id
      WHERE v.plate LIKE ? OR v.vin LIKE ? OR v.engine_no LIKE ? OR v.brand LIKE ? OR v.model LIKE ? OR c.full_name LIKE ? OR c.phone LIKE ?
      ORDER BY CASE WHEN v.plate LIKE ? THEN 0 ELSE 1 END, v.id DESC LIMIT 6
    `).all(like, like, like, like, like, like, like, like);
  }
  if (can('customers.view')) {
    out.customers = db.prepare(`
      SELECT c.id, c.full_name, c.phone, (SELECT COUNT(*) FROM vehicles v WHERE v.customer_id = c.id) AS vehicle_count
      FROM customers c WHERE c.full_name LIKE ? OR c.phone LIKE ? ORDER BY c.id DESC LIMIT 5
    `).all(like, like);
  }
  if (can('workorders.view')) {
    out.orders = db.prepare(`
      SELECT w.id, w.order_no, w.status, w.received_at, v.plate, v.brand, v.model, c.full_name AS customer_name
      FROM work_orders w JOIN vehicles v ON v.id = w.vehicle_id JOIN customers c ON c.id = w.customer_id
      WHERE w.order_no LIKE ? OR v.plate LIKE ? OR v.vin LIKE ? OR c.full_name LIKE ? OR c.phone LIKE ? OR w.customer_complaint LIKE ?
      ORDER BY w.received_at DESC LIMIT 6
    `).all(like, like, like, like, like, like);
  }
  if (can('invoices.view')) {
    out.invoices = db.prepare(`
      SELECT i.id, i.invoice_no, i.invoice_date, i.total, i.status, v.plate, c.full_name AS customer_name
      FROM invoices i JOIN work_orders w ON w.id = i.work_order_id JOIN vehicles v ON v.id = w.vehicle_id JOIN customers c ON c.id = w.customer_id
      WHERE i.invoice_no LIKE ? OR v.plate LIKE ? OR c.full_name LIKE ? OR w.order_no LIKE ?
      ORDER BY i.id DESC LIMIT 5
    `).all(like, like, like, like);
  }
  if (can('parts.view')) {
    out.parts = db.prepare(`
      SELECT id, name, code, stock, unit, sale_price FROM parts WHERE name LIKE ? OR code LIKE ? OR brand LIKE ? ORDER BY name LIMIT 4
    `).all(like, like, like);
  }
  res.json({ q, ...out });
}));

export default router;
