import { Router } from 'express';
import * as jalaali from 'jalaali-js';
import { getDb } from '../db.js';
import { requirePerm, logAudit } from '../auth.js';
import { ah, badRequest, nowIso, cleanStr, toInt, toNum, normalizeDateInput, todayStr, addDays } from '../utils.js';
import { listReminders } from '../domain.js';

const router = Router();

router.get('/', requirePerm('reminders.view'), ah(async (req, res) => {
  const db = getDb();
  const items = listReminders(db, { q: cleanStr(req.query.q), status: cleanStr(req.query.status), vehicle_id: toInt(req.query.vehicle_id, 0) || undefined });
  const counts = {
    total: items.length,
    overdue: items.filter((r) => r.status === 'overdue').length,
    due_soon: items.filter((r) => r.status === 'due_soon').length,
    ok: items.filter((r) => r.status === 'ok').length
  };
  res.json({ items, counts });
}));

function parseBody(body) {
  const vehicle_id = toInt(body.vehicle_id);
  const title = cleanStr(body.title);
  if (!title) throw badRequest('عنوان سرویس دوره‌ای را وارد کنید.');
  const next_date = body.next_date ? normalizeDateInput(body.next_date, jalaali) : '';
  const last_service_date = body.last_service_date ? normalizeDateInput(body.last_service_date, jalaali) : '';
  if (body.next_date && !next_date) throw badRequest('تاریخ سرویس بعدی معتبر نیست.');
  if (body.last_service_date && !last_service_date) throw badRequest('تاریخ آخرین سرویس معتبر نیست.');
  const next_mileage = body.next_mileage === '' || body.next_mileage === undefined || body.next_mileage === null ? null : toNum(body.next_mileage, NaN);
  const last_mileage = body.last_mileage === '' || body.last_mileage === undefined || body.last_mileage === null ? null : toNum(body.last_mileage, NaN);
  if (next_mileage !== null && (!Number.isFinite(next_mileage) || next_mileage < 0)) throw badRequest('کیلومتر سرویس بعدی معتبر نیست.');
  if (last_mileage !== null && (!Number.isFinite(last_mileage) || last_mileage < 0)) throw badRequest('کیلومتر آخرین سرویس معتبر نیست.');
  if (!next_date && next_mileage === null) throw badRequest('حداقل یکی از موارد تاریخ یا کیلومتر سرویس بعدی را وارد کنید.');
  return {
    vehicle_id, title, next_date: next_date || null, last_service_date: last_service_date || null,
    next_mileage: next_mileage === null ? null : Math.round(next_mileage),
    last_mileage: last_mileage === null ? null : Math.round(last_mileage),
    notes: cleanStr(body.notes)
  };
}

router.post('/', requirePerm('reminders.manage'), ah(async (req, res) => {
  const db = getDb();
  const data = parseBody(req.body || {});
  if (!db.prepare('SELECT id FROM vehicles WHERE id = ?').get(data.vehicle_id)) throw badRequest('خودرو را انتخاب کنید.');
  const r = db.prepare(`INSERT INTO reminders (vehicle_id, title, last_service_date, last_mileage, next_date, next_mileage, notes, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(data.vehicle_id, data.title, data.last_service_date, data.last_mileage, data.next_date, data.next_mileage, data.notes, nowIso(), nowIso());
  const id = Number(r.lastInsertRowid);
  logAudit(req.user.id, 'ثبت یادآوری سرویس', 'reminder', id, data.title);
  res.status(201).json(db.prepare('SELECT * FROM reminders WHERE id = ?').get(id));
}));

router.put('/:id', requirePerm('reminders.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  if (!db.prepare('SELECT id FROM reminders WHERE id = ?').get(id)) throw badRequest('یادآوری پیدا نشد.', 404);
  const data = parseBody(req.body || {});
  if (!db.prepare('SELECT id FROM vehicles WHERE id = ?').get(data.vehicle_id)) throw badRequest('خودرو را انتخاب کنید.');
  db.prepare(`UPDATE reminders SET vehicle_id=?, title=?, last_service_date=?, last_mileage=?, next_date=?, next_mileage=?, notes=?, updated_at=? WHERE id=?`)
    .run(data.vehicle_id, data.title, data.last_service_date, data.last_mileage, data.next_date, data.next_mileage, data.notes, nowIso(), id);
  logAudit(req.user.id, 'ویرایش یادآوری سرویس', 'reminder', id, data.title);
  res.json(db.prepare('SELECT * FROM reminders WHERE id = ?').get(id));
}));

router.post('/:id/complete', requirePerm('reminders.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const rem = db.prepare('SELECT * FROM reminders WHERE id = ?').get(id);
  if (!rem) throw badRequest('یادآوری پیدا نشد.', 404);
  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(rem.vehicle_id);
  const today = todayStr();
  const lastDate = req.body.last_service_date ? normalizeDateInput(req.body.last_service_date, jalaali) : today;
  if (!lastDate) throw badRequest('تاریخ سرویس انجام‌شده معتبر نیست.');
  const lastMileage = req.body.last_mileage !== undefined && req.body.last_mileage !== '' ? toNum(req.body.last_mileage, vehicle.mileage) : vehicle.mileage;
  if (!Number.isFinite(lastMileage) || lastMileage < 0) throw badRequest('کیلومتر سرویس انجام‌شده معتبر نیست.');
  let nextDate, nextMileage;
  if (req.body.next_date) {
    nextDate = normalizeDateInput(req.body.next_date, jalaali);
    if (!nextDate) throw badRequest('تاریخ سرویس بعدی معتبر نیست.');
  } else {
    nextDate = rem.next_date ? addDays(lastDate, 180) : null;
  }
  if (req.body.next_mileage !== undefined && req.body.next_mileage !== '') {
    nextMileage = toNum(req.body.next_mileage, NaN);
    if (!Number.isFinite(nextMileage) || nextMileage < 0) throw badRequest('کیلومتر سرویس بعدی معتبر نیست.');
  } else {
    nextMileage = rem.next_mileage !== null ? Math.round(lastMileage) + 5000 : null;
  }
  if (nextDate && nextDate <= lastDate) throw badRequest('تاریخ سرویس بعدی باید بعد از تاریخ سرویس انجام‌شده باشد.');
  if (nextMileage !== null && nextMileage <= lastMileage) throw badRequest('کیلومتر سرویس بعدی باید بیشتر از کیلومتر سرویس انجام‌شده باشد.');
  db.prepare(`UPDATE reminders SET last_service_date=?, last_mileage=?, next_date=?, next_mileage=?, notes=?, updated_at=? WHERE id=?`)
    .run(lastDate, Math.round(lastMileage), nextDate, nextMileage === null ? null : Math.round(nextMileage), req.body.notes !== undefined ? cleanStr(req.body.notes) : rem.notes, nowIso(), id);
  logAudit(req.user.id, 'ثبت انجام سرویس دوره‌ای', 'reminder', id, rem.title);
  res.json(db.prepare('SELECT * FROM reminders WHERE id = ?').get(id));
}));

router.delete('/:id', requirePerm('reminders.manage'), ah(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id);
  const rem = db.prepare('SELECT * FROM reminders WHERE id = ?').get(id);
  if (!rem) throw badRequest('یادآوری پیدا نشد.', 404);
  db.prepare('DELETE FROM reminders WHERE id = ?').run(id);
  logAudit(req.user.id, 'حذف یادآوری سرویس', 'reminder', id, rem.title);
  res.json({ ok: true });
}));

export default router;
