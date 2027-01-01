import { Router } from 'express';
import { getDb, tx } from '../db.js';
import { requirePerm, logAudit } from '../auth.js';
import { ah, badRequest, nowIso, cleanStr, toInt } from '../utils.js';
import { getOrderDetail } from '../domain.js';

const router = Router();

function templatesWithItems(db) {
  const templates = db.prepare('SELECT * FROM checklist_templates ORDER BY is_default DESC, id').all();
  const itemStmt = db.prepare('SELECT * FROM checklist_template_items WHERE template_id = ? ORDER BY sort_order, id');
  return templates.map((t) => ({ ...t, items: itemStmt.all(t.id) }));
}

router.get('/templates', ah(async (req, res) => {
  res.json({ items: templatesWithItems(getDb()) });
}));

function parseTemplateBody(body) {
  const name = cleanStr(body.name);
  if (name.length < 2) throw badRequest('نام چک‌لیست را وارد کنید.');
  const items = (Array.isArray(body.items) ? body.items : []).map((i) => cleanStr(typeof i === 'string' ? i : i?.title)).filter(Boolean);
  if (!items.length) throw badRequest('حداقل یک مورد برای چک‌لیست وارد کنید.');
  if (items.length > 100) throw badRequest('تعداد موارد چک‌لیست بیش از حد مجاز است.');
  return { name, description: cleanStr(body.description), items, is_default: body.is_default ? 1 : 0 };
}

router.post('/templates', requirePerm('settings.manage'), ah(async (req, res) => {
  const db = getDb();
  const data = parseTemplateBody(req.body || {});
  if (db.prepare('SELECT id FROM checklist_templates WHERE name = ?').get(data.name)) throw badRequest('چک‌لیستی با این نام قبلاً ثبت شده است.', 409);
  const id = tx((d) => {
    if (data.is_default) d.prepare('UPDATE checklist_templates SET is_default = 0').run();
    const r = d.prepare('INSERT INTO checklist_templates (name, description, is_default, created_at) VALUES (?,?,?,?)').run(data.name, data.description, data.is_default, nowIso());
    const tid = Number(r.lastInsertRowid);
    data.items.forEach((title, i) => d.prepare('INSERT INTO checklist_template_items (template_id, title, sort_order) VALUES (?,?,?)').run(tid, title, i + 1));
    return tid;
  });
  logAudit(req.user.id, 'ثبت چک‌لیست', 'checklist_template', id, data.name);
  res.status(201).json(templatesWithItems(db).find((t) => t.id === id));
}));

router.put('/templates/:id', requirePerm('settings.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  if (!db.prepare('SELECT id FROM checklist_templates WHERE id = ?').get(id)) throw badRequest('چک‌لیست پیدا نشد.', 404);
  const data = parseTemplateBody(req.body || {});
  if (db.prepare('SELECT id FROM checklist_templates WHERE name = ? AND id <> ?').get(data.name, id)) throw badRequest('چک‌لیستی با این نام وجود دارد.', 409);
  tx((d) => {
    if (data.is_default) d.prepare('UPDATE checklist_templates SET is_default = 0').run();
    d.prepare('UPDATE checklist_templates SET name=?, description=?, is_default=? WHERE id=?').run(data.name, data.description, data.is_default, id);
    d.prepare('DELETE FROM checklist_template_items WHERE template_id = ?').run(id);
    data.items.forEach((title, i) => d.prepare('INSERT INTO checklist_template_items (template_id, title, sort_order) VALUES (?,?,?)').run(id, title, i + 1));
  });
  logAudit(req.user.id, 'ویرایش چک‌لیست', 'checklist_template', id, data.name);
  res.json(templatesWithItems(db).find((t) => t.id === id));
}));

router.delete('/templates/:id', requirePerm('settings.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const tpl = db.prepare('SELECT * FROM checklist_templates WHERE id = ?').get(id);
  if (!tpl) throw badRequest('چک‌لیست پیدا نشد.', 404);
  if (tpl.is_default) throw badRequest('چک‌لیست پیش‌فرض قابل حذف نیست. ابتدا چک‌لیست دیگری را پیش‌فرض کنید.', 409);
  const total = db.prepare('SELECT COUNT(*) AS c FROM checklist_templates').get().c;
  if (total <= 1) throw badRequest('حداقل یک چک‌لیست باید در سیستم باقی بماند.', 409);
  db.prepare('DELETE FROM checklist_templates WHERE id = ?').run(id);
  logAudit(req.user.id, 'حذف چک‌لیست', 'checklist_template', id, tpl.name);
  res.json({ ok: true });
}));

/* ---------- چک‌لیست سفارش ---------- */
function recalcChecklist(d, checklistId) {
  const pending = d.prepare("SELECT COUNT(*) AS c FROM checklist_results WHERE checklist_id = ? AND status = 'pending'").get(checklistId).c;
  return pending === 0;
}

router.post('/work-orders/:id', requirePerm('workorders.checklist'), ah(async (req, res) => {
  const db = getDb();
  const orderId = toInt(req.params.id);
  const order = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(orderId);
  if (!order) throw badRequest('سفارش تعمیر پیدا نشد.', 404);
  if (['delivered', 'canceled'].includes(order.status)) throw badRequest('سفارش نهایی قابل تغییر نیست.', 409);
  if (db.prepare('SELECT id FROM work_order_checklists WHERE work_order_id = ?').get(orderId)) throw badRequest('برای این سفارش چک‌لیست ثبت شده است.', 409);
  let tpl;
  if (req.body?.template_id) tpl = db.prepare('SELECT * FROM checklist_templates WHERE id = ?').get(toInt(req.body.template_id));
  else tpl = db.prepare('SELECT * FROM checklist_templates ORDER BY is_default DESC, id LIMIT 1').get();
  if (!tpl) throw badRequest('هیچ چک‌لیستی تعریف نشده است. ابتدا از تنظیمات، چک‌لیست بسازید.');
  const items = db.prepare('SELECT * FROM checklist_template_items WHERE template_id = ? ORDER BY sort_order, id').all(tpl.id);
  if (!items.length) throw badRequest('چک‌لیست انتخاب‌شده موردی ندارد.');
  tx((d) => {
    const r = d.prepare('INSERT INTO work_order_checklists (work_order_id, template_id, template_name, created_at) VALUES (?,?,?,?)').run(orderId, tpl.id, tpl.name, nowIso());
    const cid = Number(r.lastInsertRowid);
    items.forEach((it, i) => d.prepare('INSERT INTO checklist_results (checklist_id, item_id, title, status, note, sort_order) VALUES (?,?,?,?,?,?)').run(cid, it.id, it.title, 'pending', '', i + 1));
  });
  logAudit(req.user.id, 'ایجاد چک‌لیست سفارش', 'work_order', orderId, order.order_no);
  res.status(201).json(getOrderDetail(db, orderId));
}));

router.post('/work-orders/:id/items', requirePerm('workorders.checklist'), ah(async (req, res) => {
  const db = getDb();
  const orderId = toInt(req.params.id);
  const order = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(orderId);
  if (!order) throw badRequest('سفارش تعمیر پیدا نشد.', 404);
  if (['delivered', 'canceled'].includes(order.status)) throw badRequest('سفارش نهایی قابل تغییر نیست.', 409);
  const title = cleanStr(req.body?.title);
  if (title.length < 2) throw badRequest('عنوان مورد چک‌لیست را وارد کنید.');
  const cl = db.prepare('SELECT * FROM work_order_checklists WHERE work_order_id = ?').get(orderId);
  if (!cl) throw badRequest('ابتدا چک‌لیست سفارش را ایجاد کنید.');
  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM checklist_results WHERE checklist_id = ?').get(cl.id).m;
  db.prepare('INSERT INTO checklist_results (checklist_id, item_id, title, status, note, sort_order) VALUES (?,?,?,?,?,?)')
    .run(cl.id, null, title, 'pending', cleanStr(req.body?.note), maxOrder + 1);
  db.prepare('UPDATE work_order_checklists SET completed_at = NULL, completed_by = NULL WHERE id = ?').run(cl.id);
  res.status(201).json(getOrderDetail(db, orderId));
}));

router.patch('/results/:rid', requirePerm('workorders.checklist'), ah(async (req, res) => {
  const db = getDb();
  const rid = toInt(req.params.rid);
  const result = db.prepare('SELECT * FROM checklist_results WHERE id = ?').get(rid);
  if (!result) throw badRequest('مورد چک‌لیست پیدا نشد.', 404);
  const cl = db.prepare('SELECT * FROM work_order_checklists WHERE id = ?').get(result.checklist_id);
  const order = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(cl.work_order_id);
  if (['delivered', 'canceled'].includes(order.status)) throw badRequest('سفارش نهایی قابل تغییر نیست.', 409);
  const status = cleanStr(req.body?.status) || result.status;
  if (!['pending', 'ok', 'check', 'repair'].includes(status)) throw badRequest('وضعیت مورد چک‌لیست معتبر نیست.');
  const note = req.body?.note !== undefined ? cleanStr(req.body.note) : result.note;
  tx((d) => {
    d.prepare('UPDATE checklist_results SET status = ?, note = ? WHERE id = ?').run(status, note, rid);
    const done = recalcChecklist(d, cl.id);
    d.prepare('UPDATE work_order_checklists SET completed_at = ?, completed_by = ? WHERE id = ?')
      .run(done ? nowIso() : null, done ? req.user.id : null, cl.id);
  });
  res.json(getOrderDetail(db, order.id));
}));

router.delete('/results/:rid', requirePerm('workorders.checklist'), ah(async (req, res) => {
  const db = getDb();
  const rid = toInt(req.params.rid);
  const result = db.prepare('SELECT * FROM checklist_results WHERE id = ?').get(rid);
  if (!result) throw badRequest('مورد چک‌لیست پیدا نشد.', 404);
  const cl = db.prepare('SELECT * FROM work_order_checklists WHERE id = ?').get(result.checklist_id);
  const order = db.prepare('SELECT * FROM work_orders WHERE id = ?').get(cl.work_order_id);
  if (['delivered', 'canceled'].includes(order.status)) throw badRequest('سفارش نهایی قابل تغییر نیست.', 409);
  tx((d) => {
    d.prepare('DELETE FROM checklist_results WHERE id = ?').run(rid);
    const done = recalcChecklist(d, cl.id);
    d.prepare('UPDATE work_order_checklists SET completed_at = ?, completed_by = ? WHERE id = ?')
      .run(done ? nowIso() : null, done ? req.user.id : null, cl.id);
  });
  res.json(getOrderDetail(db, order.id));
}));

export default router;
