import { Router } from 'express';
import XLSX from 'xlsx';
import * as jalaali from 'jalaali-js';
import { getDb, tx } from '../db.js';
import { requirePerm, logAudit } from '../auth.js';
import { ah, badRequest, cleanStr, toNum, toInt, nowIso, todayStr, tehranStart, addDays, normalizeDateInput } from '../utils.js';
import { memoryUpload } from '../upload.js';
import { buildReport } from './reports.js';

const router = Router();

/* ============================== تعریف موجودیت‌ها ============================== */
const ENTITIES = {
  customers: {
    label: 'مشتریان',
    fields: [
      { key: 'full_name', label: 'نام و نام خانوادگی', required: true, aliases: ['نام و نام خانوادگی', 'نام مشتری', 'نام', 'مشتری', 'name', 'fullname', 'full name', 'customer'] },
      { key: 'phone', label: 'شماره تماس', aliases: ['شماره تماس', 'موبایل', 'تلفن', 'شماره موبایل', 'phone', 'mobile', 'tel'] },
      { key: 'address', label: 'آدرس', aliases: ['آدرس', 'نشانی', 'address'] },
      { key: 'notes', label: 'توضیحات', aliases: ['توضیحات', 'یادداشت', 'notes', 'note', 'description'] }
    ]
  },
  vehicles: {
    label: 'خودروها',
    fields: [
      { key: 'plate', label: 'شماره پلاک', required: true, aliases: ['شماره پلاک', 'پلاک', 'plate', 'plaque'] },
      { key: 'brand', label: 'برند', required: true, aliases: ['برند', 'سازنده', 'brand', 'make'] },
      { key: 'model', label: 'مدل', required: true, aliases: ['مدل', 'model'] },
      { key: 'trim', label: 'تیپ', aliases: ['تیپ', 'تیپ خودرو', 'trim', 'version'] },
      { key: 'year', label: 'سال تولید', aliases: ['سال تولید', 'سال', 'year'] },
      { key: 'vin', label: 'شماره شاسی (VIN)', aliases: ['شماره شاسی', 'شاسی', 'vin', 'chassis'] },
      { key: 'engine_no', label: 'شماره موتور', aliases: ['شماره موتور', 'موتور', 'engine', 'engine_no'] },
      { key: 'color', label: 'رنگ', aliases: ['رنگ', 'color'] },
      { key: 'fuel_type', label: 'نوع سوخت', aliases: ['نوع سوخت', 'سوخت', 'fuel', 'fuel_type'] },
      { key: 'mileage', label: 'کیلومتر', aliases: ['کیلومتر', 'کارکرد', 'کیلومتر فعلی', 'mileage', 'odometer', 'km'] },
      { key: 'owner_name', label: 'نام مالک', required: true, aliases: ['نام مالک', 'نام مشتری', 'مالک', 'owner', 'owner_name', 'customer_name'] },
      { key: 'owner_phone', label: 'شماره تماس مالک', aliases: ['شماره تماس مالک', 'موبایل مالک', 'تلفن مالک', 'شماره تماس مشتری', 'owner_phone', 'customer_phone'] },
      { key: 'notes', label: 'توضیحات', aliases: ['توضیحات', 'یادداشت', 'notes'] }
    ]
  },
  services: {
    label: 'خدمات',
    fields: [
      { key: 'name', label: 'نام خدمت', required: true, aliases: ['نام خدمت', 'خدمت', 'نام', 'service', 'name'] },
      { key: 'category', label: 'دسته‌بندی', aliases: ['دسته‌بندی', 'گروه', 'دسته', 'category'] },
      { key: 'base_price', label: 'قیمت پایه', aliases: ['قیمت پایه', 'قیمت', 'مبلغ', 'price', 'base_price'] },
      { key: 'duration_min', label: 'مدت زمان (دقیقه)', aliases: ['مدت زمان', 'مدت', 'دقیقه', 'duration', 'duration_min'] },
      { key: 'description', label: 'توضیحات', aliases: ['توضیحات', 'شرح', 'description', 'notes'] }
    ]
  },
  parts: {
    label: 'قطعات',
    fields: [
      { key: 'name', label: 'نام قطعه', required: true, aliases: ['نام قطعه', 'نام', 'قطعه', 'name', 'part'] },
      { key: 'code', label: 'کد قطعه', aliases: ['کد قطعه', 'کد', 'code', 'sku', 'part_code'] },
      { key: 'category', label: 'دسته‌بندی', aliases: ['دسته‌بندی', 'گروه', 'category'] },
      { key: 'brand', label: 'برند', aliases: ['برند', 'سازنده', 'brand'] },
      { key: 'purchase_price', label: 'قیمت خرید', aliases: ['قیمت خرید', 'قیمت تمام‌شده', 'purchase_price', 'cost'] },
      { key: 'sale_price', label: 'قیمت فروش', aliases: ['قیمت فروش', 'قیمت', 'sale_price', 'price'] },
      { key: 'stock', label: 'موجودی', aliases: ['موجودی', 'موجودی فعلی', 'تعداد', 'stock', 'quantity'] },
      { key: 'min_stock', label: 'حداقل موجودی', aliases: ['حداقل موجودی', 'حداقل', 'min_stock', 'minimum'] },
      { key: 'unit', label: 'واحد', aliases: ['واحد', 'unit'] }
    ]
  },
  repairs: {
    label: 'سوابق تعمیرات',
    fields: [
      { key: 'plate', label: 'شماره پلاک', required: true, aliases: ['شماره پلاک', 'پلاک', 'plate'] },
      { key: 'customer_name', label: 'نام مشتری', aliases: ['نام مشتری', 'نام مالک', 'مشتری', 'customer_name', 'owner'] },
      { key: 'customer_phone', label: 'شماره تماس مشتری', aliases: ['شماره تماس مشتری', 'موبایل مشتری', 'تلفن', 'customer_phone', 'phone'] },
      { key: 'brand', label: 'برند خودرو', aliases: ['برند', 'برند خودرو', 'brand'] },
      { key: 'model', label: 'مدل خودرو', aliases: ['مدل', 'مدل خودرو', 'model'] },
      { key: 'date', label: 'تاریخ مراجعه', aliases: ['تاریخ', 'تاریخ مراجعه', 'تاریخ پذیرش', 'date'] },
      { key: 'mileage', label: 'کیلومتر', aliases: ['کیلومتر', 'کارکرد', 'mileage'] },
      { key: 'complaint', label: 'شرح مشکل / مراجعه', aliases: ['شرح مشکل', 'مشکل', 'شرح مراجعه', 'توضیحات', 'description', 'complaint'] },
      { key: 'services', label: 'خدمات انجام‌شده', aliases: ['خدمات', 'خدمات انجام‌شده', 'شرح خدمات', 'service', 'services'] },
      { key: 'cost', label: 'هزینه (تومان)', aliases: ['هزینه', 'مبلغ', 'اجرت', 'cost', 'amount', 'price'] },
      { key: 'notes', label: 'توضیحات مکانیک', aliases: ['توضیحات مکانیک', 'یادداشت', 'notes'] }
    ]
  },
  invoices: {
    label: 'فاکتورها',
    fields: [
      { key: 'plate', label: 'شماره پلاک', required: true, aliases: ['شماره پلاک', 'پلاک', 'plate'] },
      { key: 'customer_name', label: 'نام مشتری', aliases: ['نام مشتری', 'نام مالک', 'مشتری', 'customer_name'] },
      { key: 'customer_phone', label: 'شماره تماس مشتری', aliases: ['شماره تماس مشتری', 'موبایل مشتری', 'تلفن', 'customer_phone', 'phone'] },
      { key: 'brand', label: 'برند خودرو', aliases: ['برند', 'برند خودرو', 'brand'] },
      { key: 'model', label: 'مدل خودرو', aliases: ['مدل', 'مدل خودرو', 'model'] },
      { key: 'invoice_date', label: 'تاریخ فاکتور', aliases: ['تاریخ فاکتور', 'تاریخ صدور', 'تاریخ', 'date', 'invoice_date'] },
      { key: 'description', label: 'شرح خدمات', required: true, aliases: ['شرح خدمات', 'خدمات', 'توضیحات', 'description', 'items'] },
      { key: 'amount', label: 'مبلغ کل', required: true, aliases: ['مبلغ کل', 'مبلغ', 'جمع', 'total', 'amount'] },
      { key: 'paid_amount', label: 'مبلغ پرداختی', aliases: ['مبلغ پرداختی', 'پرداختی', 'پرداخت‌شده', 'paid', 'paid_amount'] },
      { key: 'payment_method', label: 'روش پرداخت', aliases: ['روش پرداخت', 'نوع پرداخت', 'payment_method', 'method'] },
      { key: 'notes', label: 'توضیحات', aliases: ['توضیحات', 'یادداشت', 'notes'] }
    ]
  }
};

const STATUS_FA = { received: 'پذیرش‌شده', inspecting: 'در انتظار بررسی', waiting_approval: 'در انتظار تأیید مشتری', in_progress: 'در حال تعمیر', waiting_part: 'در انتظار قطعه', ready: 'آماده تحویل', delivered: 'تحویل‌شده', canceled: 'لغوشده' };
const INV_STATUS_FA = { paid: 'پرداخت‌شده', partial: 'پرداخت جزئی', unpaid: 'پرداخت‌نشده' };
const METHOD_FA = { cash: 'نقدی', card: 'کارت‌خوان', transfer: 'انتقالی' };

/* ============================== ابزارها ============================== */
const enDigits = (s) => String(s ?? '').replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
const normPhone = (s) => enDigits(cleanStr(s)).replace(/[\s\-()]/g, '');
const normKey = (s) => enDigits(String(s ?? '')).toLowerCase().replace(/[\s_\-()\u200c:：]/g, '');
const S = (v) => cleanStr(v);

function tehranParts(iso) {
  const dtf = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const parts = Object.fromEntries(dtf.formatToParts(new Date(iso)).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}
function faDate(dateStr) {
  if (!dateStr) return '';
  const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(dateStr);
  try {
    const j = jalaali.toJalaali(Number(m[1]), Number(m[2]), Number(m[3]));
    return `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`;
  } catch { return dateStr; }
}
function faDateTime(iso) {
  if (!iso) return '';
  const p = tehranParts(iso);
  return `${faDate(p.date)} ${p.time}`;
}

function parseWorkbook(buffer) {
  let wb;
  try {
    wb = XLSX.read(buffer, { type: 'buffer', raw: false });
  } catch {
    throw badRequest('فایل اکسل قابل خواندن نیست. از قالب XLSX یا CSV استفاده کنید.');
  }
  const sheetName = wb.SheetNames?.[0];
  if (!sheetName) throw badRequest('فایل اکسل هیچ برگه‌ای ندارد.');
  const sheet = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false, blankrows: false });
  if (!matrix.length) throw badRequest('فایل اکسل خالی است.');
  const rawHeaders = matrix[0].map((h, i) => cleanStr(h) || `ستون ${i + 1}`);
  const used = {};
  const headers = rawHeaders.map((h) => {
    if (!used[h]) { used[h] = 1; return h; }
    used[h] += 1;
    return `${h} (${used[h]})`;
  });
  const rows = [];
  for (let i = 1; i < matrix.length; i++) {
    const arr = matrix[i];
    if (!arr || arr.every((c) => cleanStr(c) === '')) continue;
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = cleanStr(arr[idx]); });
    rows.push(obj);
    if (rows.length > 5000) throw badRequest('حداکثر ۵۰۰۰ ردیف در هر بار ورود اطلاعات مجاز است.');
  }
  if (!rows.length) throw badRequest('فایل فقط سرستون دارد و هیچ ردیف داده‌ای ندارد.');
  return { headers, rows };
}

function suggestMapping(entity, headers) {
  const fields = ENTITIES[entity].fields;
  const mapping = {};
  const usedHeaders = new Set();
  for (const f of fields) {
    let best = null; let bestScore = 99;
    for (const h of headers) {
      if (usedHeaders.has(h)) continue;
      const nh = normKey(h);
      for (const alias of [f.label, f.key, ...f.aliases]) {
        const na = normKey(alias);
        if (!na) continue;
        let score = 99;
        if (nh === na) score = 0;
        else if (nh.includes(na) || na.includes(nh)) score = 1 + Math.abs(nh.length - na.length) * 0.01;
        if (score < bestScore) { bestScore = score; best = h; }
      }
    }
    if (best && bestScore < 5) { mapping[f.key] = best; usedHeaders.add(best); }
  }
  return mapping;
}

function mappedRow(entity, headers, mapping, row) {
  const out = {};
  for (const f of ENTITIES[entity].fields) {
    const h = mapping[f.key];
    out[f.key] = h && headers.includes(h) ? S(row[h]) : '';
  }
  return out;
}

/* ============================== اعتبارسنجی ============================== */
function findCustomer(d, name, phone) {
  if (phone) {
    const c = d.prepare('SELECT * FROM customers WHERE phone = ?').get(phone);
    if (c) return c;
  }
  if (name) {
    const c = d.prepare('SELECT * FROM customers WHERE full_name = ?').get(name);
    if (c) return c;
  }
  return null;
}

function validateCustomers(d, r, ctx) {
  const errors = [];
  const full_name = S(r.full_name);
  const phone = normPhone(r.phone);
  if (full_name.length < 2) errors.push('نام و نام خانوادگی خالی یا کوتاه است.');
  if (phone && !/^[0-9+]{7,15}$/.test(phone)) errors.push('شماره تماس معتبر نیست.');
  if (errors.length) return { errors, duplicate: false };
  const dup = phone
    ? d.prepare('SELECT id FROM customers WHERE full_name = ? AND phone = ?').get(full_name, phone)
    : d.prepare("SELECT id FROM customers WHERE full_name = ? AND COALESCE(phone, '') = ''").get(full_name);
  const key = `${full_name}|${phone}`;
  const isDup = !!dup || ctx.seen.has(key);
  ctx.seen.add(key);
  return { errors, duplicate: isDup, data: { full_name, phone, address: S(r.address), notes: S(r.notes) } };
}

function validateVehicles(d, r, ctx) {
  const errors = [];
  const plate = S(r.plate).replace(/\s+/g, ' ');
  const brand = S(r.brand), model = S(r.model);
  const owner_name = S(r.owner_name), owner_phone = normPhone(r.owner_phone);
  if (plate.length < 3) errors.push('شماره پلاک خالی یا نامعتبر است.');
  if (!brand) errors.push('برند خودرو خالی است.');
  if (!model) errors.push('مدل خودرو خالی است.');
  if (owner_phone && !/^[0-9+]{7,15}$/.test(owner_phone)) errors.push('شماره تماس مالک معتبر نیست.');
  const mileage = r.mileage === '' ? 0 : toNum(r.mileage, NaN);
  if (!Number.isFinite(mileage) || mileage < 0) errors.push('کیلومتر معتبر نیست.');
  const year = enDigits(S(r.year));
  if (year && !/^[0-9]{2,4}$/.test(year)) errors.push('سال تولید باید عدد باشد.');
  const vin = S(r.vin).toUpperCase();
  if (vin && (vin.length < 6 || vin.length > 30)) errors.push('شماره شاسی معتبر نیست.');
  if (errors.length) return { errors, duplicate: false };
  const existing = d.prepare('SELECT id, customer_id FROM vehicles WHERE plate = ? COLLATE NOCASE').get(plate);
  const key = `vehicle|${plate.toLowerCase()}`;
  if (existing || ctx.seen.has(key)) return { errors, duplicate: true, data: { plate } };
  let customer = findCustomer(d, owner_name, owner_phone);
  if (!customer && owner_name.length < 2) errors.push('نام مالک برای خودروی جدید الزامی است.');
  if (errors.length) return { errors, duplicate: false };
  ctx.seen.add(key);
  return {
    errors, duplicate: false,
    note: customer ? '' : `مشتری جدید «${owner_name}» ایجاد می‌شود`,
    data: { plate, vin, engine_no: S(r.engine_no), brand, model, trim: S(r.trim), year, color: S(r.color), fuel_type: S(r.fuel_type) || 'بنزین', mileage: Math.round(mileage), notes: S(r.notes), owner_name, owner_phone }
  };
}

function validateServices(d, r, ctx) {
  const errors = [];
  const name = S(r.name);
  if (name.length < 2) errors.push('نام خدمت خالی است.');
  const base_price = r.base_price === '' ? 0 : toNum(r.base_price, NaN);
  if (!Number.isFinite(base_price) || base_price < 0) errors.push('قیمت پایه معتبر نیست.');
  const duration = r.duration_min === '' ? 30 : toNum(r.duration_min, NaN);
  if (!Number.isFinite(duration) || duration < 0) errors.push('مدت زمان معتبر نیست.');
  if (errors.length) return { errors, duplicate: false };
  const category = S(r.category) || 'سایر خدمات';
  let cat = d.prepare('SELECT id FROM service_categories WHERE name = ?').get(category);
  const dup = cat ? d.prepare('SELECT id FROM services WHERE name = ? AND category_id = ?').get(name, cat.id) : null;
  const key = `service|${name}|${category}`;
  const isDup = !!dup || ctx.seen.has(key);
  ctx.seen.add(key);
  return {
    errors, duplicate: isDup,
    note: cat ? '' : `دسته‌بندی جدید «${category}» ایجاد می‌شود`,
    data: { name, category, base_price, duration_min: Math.round(duration), description: S(r.description) }
  };
}

function validateParts(d, r, ctx) {
  const errors = [];
  const name = S(r.name);
  if (name.length < 2) errors.push('نام قطعه خالی است.');
  const purchase_price = r.purchase_price === '' ? 0 : toNum(r.purchase_price, NaN);
  const sale_price = r.sale_price === '' ? 0 : toNum(r.sale_price, NaN);
  const stock = r.stock === '' ? 0 : toNum(r.stock, NaN);
  const min_stock = r.min_stock === '' ? 0 : toNum(r.min_stock, NaN);
  if (!Number.isFinite(purchase_price) || purchase_price < 0) errors.push('قیمت خرید معتبر نیست.');
  if (!Number.isFinite(sale_price) || sale_price < 0) errors.push('قیمت فروش معتبر نیست.');
  if (!Number.isFinite(stock) || stock < 0) errors.push('موجودی معتبر نیست.');
  if (!Number.isFinite(min_stock) || min_stock < 0) errors.push('حداقل موجودی معتبر نیست.');
  if (errors.length) return { errors, duplicate: false };
  const code = S(r.code).toUpperCase(), brand = S(r.brand);
  const dup = code
    ? d.prepare('SELECT id FROM parts WHERE code = ?').get(code)
    : d.prepare('SELECT id FROM parts WHERE name = ? AND brand = ?').get(name, brand);
  const key = code ? `part|code|${code}` : `part|name|${name}|${brand}`;
  const isDup = !!dup || ctx.seen.has(key);
  ctx.seen.add(key);
  return { errors, duplicate: isDup, data: { name, code, category: S(r.category), brand, purchase_price, sale_price, stock, min_stock, unit: S(r.unit) || 'عدد' } };
}

function resolveVehicleForImport(d, r, ctx, errors) {
  const plate = S(r.plate).replace(/\s+/g, ' ');
  if (plate.length < 3) { errors.push('شماره پلاک خالی یا نامعتبر است.'); return { plate }; }
  const customerName = S(r.customer_name), customerPhone = normPhone(r.customer_phone);
  if (customerPhone && !/^[0-9+]{7,15}$/.test(customerPhone)) errors.push('شماره تماس مشتری معتبر نیست.');
  let vehicle = d.prepare('SELECT * FROM vehicles WHERE plate = ? COLLATE NOCASE').get(plate);
  if (vehicle) return { plate, vehicle };
  if (customerName.length < 2) { errors.push('این پلاک در سیستم نیست؛ برای ایجاد پرونده، نام مشتری الزامی است.'); return { plate }; }
  const customer = findCustomer(d, customerName, customerPhone);
  return { plate, vehicle: null, customer, customerName, customerPhone };
}

function validateRepairs(d, r, ctx) {
  const errors = [];
  const resolved = resolveVehicleForImport(d, r, ctx, errors);
  const date = r.date ? normalizeDateInput(r.date, jalaali) : todayStr();
  if (!date) errors.push('تاریخ مراجعه معتبر نیست (نمونه: ۱۴۰۵/۰۵/۱۰ یا 2026-08-01).');
  const mileage = r.mileage === '' ? (resolved.vehicle?.mileage || 0) : toNum(r.mileage, NaN);
  if (!Number.isFinite(mileage) || mileage < 0) errors.push('کیلومتر معتبر نیست.');
  const cost = r.cost === '' ? 0 : toNum(r.cost, NaN);
  if (!Number.isFinite(cost) || cost < 0) errors.push('هزینه معتبر نیست.');
  const complaint = S(r.complaint);
  const serviceName = S(r.services) || complaint || 'سابقه تعمیر';
  if (errors.length) return { errors, duplicate: false };
  const key = `repair|${resolved.plate.toLowerCase()}|${date}|${complaint}|${Math.round(mileage)}|${cost}`;
  let dup = false;
  if (resolved.vehicle) {
    dup = !!d.prepare(`SELECT w.id FROM work_orders w JOIN vehicles v ON v.id = w.vehicle_id
      WHERE v.plate = ? COLLATE NOCASE AND w.received_at >= ? AND w.received_at < ? AND w.customer_complaint = ? AND w.mileage = ?`)
      .get(resolved.plate, tehranStart(date), tehranStart(addDays(date, 1)), complaint, Math.round(mileage));
  }
  dup = dup || ctx.seen.has(key);
  ctx.seen.add(key);
  return {
    errors, duplicate: dup,
    note: resolved.vehicle ? '' : `پرونده خودرو ${resolved.plate} و مشتری «${resolved.customerName}» ایجاد می‌شود`,
    data: { ...resolved, date, mileage: Math.round(mileage), cost, complaint, serviceName, notes: S(r.notes), brand: S(r.brand) || 'نامشخص', model: S(r.model) || 'نامشخص' }
  };
}

function validateInvoices(d, r, ctx) {
  const errors = [];
  const resolved = resolveVehicleForImport(d, r, ctx, errors);
  const date = r.invoice_date ? normalizeDateInput(r.invoice_date, jalaali) : todayStr();
  if (!date) errors.push('تاریخ فاکتور معتبر نیست.');
  const description = S(r.description);
  if (description.length < 2) errors.push('شرح خدمات خالی است.');
  const amount = toNum(r.amount, NaN);
  if (!Number.isFinite(amount) || amount <= 0) errors.push('مبلغ کل باید عددی بیشتر از صفر باشد.');
  const paid = r.paid_amount === '' ? 0 : toNum(r.paid_amount, NaN);
  if (!Number.isFinite(paid) || paid < 0) errors.push('مبلغ پرداختی معتبر نیست.');
  else if (Number.isFinite(amount) && paid > amount + 0.009) errors.push('مبلغ پرداختی نمی‌تواند بیشتر از مبلغ کل باشد.');
  let method = 'cash';
  const m = normKey(r.payment_method);
  if (m) {
    if (['نقدی', 'cash', 'نقد'].includes(m)) method = 'cash';
    else if (['کارتخوان', 'کارت', 'card', 'pos', 'posخوان'].some((x) => m.includes(normKey(x)))) method = 'card';
    else if (['انتقالی', 'کارتبهکارت', 'transfer', 'شبا', 'حواله'].some((x) => m.includes(normKey(x)))) method = 'transfer';
    else errors.push('روش پرداخت نامعتبر است (نقدی، کارت‌خوان یا انتقالی).');
  }
  if (errors.length) return { errors, duplicate: false };
  const key = `invoice|${resolved.plate.toLowerCase()}|${date}|${Math.round(amount)}`;
  let dup = false;
  if (resolved.vehicle) {
    dup = !!d.prepare(`SELECT i.id FROM invoices i JOIN work_orders w ON w.id = i.work_order_id JOIN vehicles v ON v.id = w.vehicle_id
      WHERE v.plate = ? COLLATE NOCASE AND i.invoice_date = ? AND ABS(i.total - ?) < 1`).get(resolved.plate, date, amount);
  }
  dup = dup || ctx.seen.has(key);
  ctx.seen.add(key);
  return {
    errors, duplicate: dup,
    note: resolved.vehicle ? '' : `پرونده خودرو ${resolved.plate} و مشتری «${resolved.customerName}» ایجاد می‌شود`,
    data: { ...resolved, date, description, amount, paid, method, notes: S(r.notes), brand: S(r.brand) || 'نامشخص', model: S(r.model) || 'نامشخص' }
  };
}

const VALIDATORS = { customers: validateCustomers, vehicles: validateVehicles, services: validateServices, parts: validateParts, repairs: validateRepairs, invoices: validateInvoices };

/* ============================== درج ردیف‌ها ============================== */
function ensureCustomerVehicle(d, data, userId) {
  if (data.vehicle) return data.vehicle.id;
  let customer = data.customer || findCustomer(d, data.customerName, data.customerPhone);
  let customerId;
  if (customer) customerId = customer.id;
  else {
    customerId = Number(d.prepare('INSERT INTO customers (full_name, phone, address, notes, created_at) VALUES (?,?,?,?,?)')
      .run(data.customerName, data.customerPhone || '', '', 'ایجادشده از ورود اکسل', nowIso()).lastInsertRowid);
  }
  const vid = Number(d.prepare(`INSERT INTO vehicles (plate, brand, model, trim, year, color, fuel_type, mileage, notes, customer_id, first_visit_at, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(data.plate, data.brand || 'نامشخص', data.model || 'نامشخص', '', '', '', 'بنزین', 0, '', customerId, todayStr(), nowIso()).lastInsertRowid);
  return vid;
}

function insertRow(d, entity, v, userId) {
  const data = v.data;
  const now = nowIso();
  if (entity === 'customers') {
    return Number(d.prepare('INSERT INTO customers (full_name, phone, address, notes, created_at) VALUES (?,?,?,?,?)').run(data.full_name, data.phone, data.address, data.notes, now).lastInsertRowid);
  }
  if (entity === 'vehicles') {
    let customer = findCustomer(d, data.owner_name, data.owner_phone);
    let customerId;
    if (customer) customerId = customer.id;
    else customerId = Number(d.prepare('INSERT INTO customers (full_name, phone, address, notes, created_at) VALUES (?,?,?,?,?)').run(data.owner_name, data.owner_phone || '', '', 'ایجادشده از ورود اکسل', now).lastInsertRowid);
    return Number(d.prepare(`INSERT INTO vehicles (plate, vin, engine_no, brand, model, trim, year, color, fuel_type, mileage, notes, customer_id, first_visit_at, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(data.plate, data.vin, data.engine_no, data.brand, data.model, data.trim, data.year, data.color, data.fuel_type, data.mileage, data.notes, customerId, todayStr(), now).lastInsertRowid);
  }
  if (entity === 'services') {
    let cat = d.prepare('SELECT id FROM service_categories WHERE name = ?').get(data.category);
    if (!cat) {
      const max = d.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM service_categories').get().m;
      cat = { id: Number(d.prepare('INSERT INTO service_categories (name, sort_order, created_at) VALUES (?,?,?)').run(data.category, max + 1, now).lastInsertRowid) };
    }
    return Number(d.prepare('INSERT INTO services (name, category_id, base_price, duration_min, description, created_at) VALUES (?,?,?,?,?,?)').run(data.name, cat.id, data.base_price, data.duration_min, data.description, now).lastInsertRowid);
  }
  if (entity === 'parts') {
    const id = Number(d.prepare(`INSERT INTO parts (name, code, category, brand, purchase_price, sale_price, stock, min_stock, unit, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(data.name, data.code, data.category, data.brand, data.purchase_price, data.sale_price, data.stock, data.min_stock, data.unit, now).lastInsertRowid);
    if (data.stock > 0) {
      d.prepare(`INSERT INTO inventory_movements (part_id, type, quantity, unit_price, reference, user_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)`)
        .run(id, 'in', data.stock, data.purchase_price, 'ورود از اکسل', userId || null, 'موجودی اولیه از فایل ورودی', now);
    }
    return id;
  }
  const vehicleId = ensureCustomerVehicle(d, data, userId);
  const vehicle = d.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
  const receivedAt = new Date(`${data.date}T10:00:00+03:30`).toISOString();
  if (entity === 'repairs') {
    const orderId = Number(d.prepare(`INSERT INTO work_orders (vehicle_id, customer_id, received_at, mileage, customer_complaint, initial_check, mechanic_notes, status, created_by, closed_at, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(vehicleId, vehicle.customer_id, receivedAt, data.mileage, data.complaint || data.serviceName, '', data.notes, 'delivered', userId || null, receivedAt, now, now).lastInsertRowid);
    const orderNo = `WO-${String(orderId).padStart(5, '0')}`;
    d.prepare('UPDATE work_orders SET order_no = ? WHERE id = ?').run(orderNo, orderId);
    d.prepare('INSERT INTO work_order_services (work_order_id, name, unit_price, quantity, note, created_at) VALUES (?,?,?,?,?,?)')
      .run(orderId, data.serviceName, data.cost, 1, 'سابقه واردشده از اکسل', receivedAt);
    d.prepare('INSERT INTO work_order_status_history (work_order_id, from_status, to_status, note, user_id, created_at) VALUES (?,?,?,?,?,?)').run(orderId, null, 'received', 'ورود سابقه از اکسل', userId || null, receivedAt);
    d.prepare('INSERT INTO work_order_status_history (work_order_id, from_status, to_status, note, user_id, created_at) VALUES (?,?,?,?,?,?)').run(orderId, 'received', 'delivered', 'سابقه تکمیل‌شده (ورود از اکسل)', userId || null, receivedAt);
    if (data.cost > 0) {
      const invId = Number(d.prepare(`INSERT INTO invoices (work_order_id, invoice_date, services_total, parts_total, labor_total, subtotal, discount, tax_rate, tax_amount, total, paid_total, status, notes, created_by, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(orderId, data.date, data.cost, 0, 0, data.cost, 0, 0, 0, data.cost, data.cost, 'paid', 'فاکتور سابقه واردشده از اکسل', userId || null, now, now).lastInsertRowid);
      d.prepare('UPDATE invoices SET invoice_no = ? WHERE id = ?').run(`INV-${String(invId).padStart(5, '0')}`, invId);
      d.prepare('INSERT INTO invoice_items (invoice_id, type, description, quantity, unit_price, total, sort_order) VALUES (?,?,?,?,?,?,?)').run(invId, 'service', data.serviceName, 1, data.cost, data.cost, 0);
      const paidAt = new Date(`${data.date}T14:00:00+03:30`).toISOString();
      d.prepare('INSERT INTO payments (invoice_id, amount, method, paid_at, reference, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)').run(invId, data.cost, 'cash', paidAt, '', 'پرداخت سابقه واردشده از اکسل', userId || null, paidAt);
    }
    d.prepare('UPDATE vehicles SET mileage = MAX(mileage, ?) WHERE id = ?').run(data.mileage, vehicleId);
    return orderId;
  }
  // invoices (سابقه فاکتور)
  const orderId = Number(d.prepare(`INSERT INTO work_orders (vehicle_id, customer_id, received_at, mileage, customer_complaint, mechanic_notes, status, created_by, closed_at, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(vehicleId, vehicle.customer_id, receivedAt, vehicle.mileage || 0, data.description, data.notes, 'delivered', userId || null, receivedAt, now, now).lastInsertRowid);
  const orderNo = `WO-${String(orderId).padStart(5, '0')}`;
  d.prepare('UPDATE work_orders SET order_no = ? WHERE id = ?').run(orderNo, orderId);
  d.prepare('INSERT INTO work_order_services (work_order_id, name, unit_price, quantity, note, created_at) VALUES (?,?,?,?,?,?)').run(orderId, data.description, data.amount, 1, 'فاکتور واردشده از اکسل', receivedAt);
  d.prepare('INSERT INTO work_order_status_history (work_order_id, from_status, to_status, note, user_id, created_at) VALUES (?,?,?,?,?,?)').run(orderId, null, 'received', 'ورود فاکتور از اکسل', userId || null, receivedAt);
  d.prepare('INSERT INTO work_order_status_history (work_order_id, from_status, to_status, note, user_id, created_at) VALUES (?,?,?,?,?,?)').run(orderId, 'received', 'delivered', 'سابقه تکمیل‌شده (ورود از اکسل)', userId || null, receivedAt);
  const status = data.paid <= 0 ? 'unpaid' : data.paid + 0.009 >= data.amount ? 'paid' : 'partial';
  const invId = Number(d.prepare(`INSERT INTO invoices (work_order_id, invoice_date, services_total, parts_total, labor_total, subtotal, discount, tax_rate, tax_amount, total, paid_total, status, notes, created_by, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(orderId, data.date, data.amount, 0, 0, data.amount, 0, 0, 0, data.amount, data.paid, status, data.notes, userId || null, now, now).lastInsertRowid);
  d.prepare('UPDATE invoices SET invoice_no = ? WHERE id = ?').run(`INV-${String(invId).padStart(5, '0')}`, invId);
  d.prepare('INSERT INTO invoice_items (invoice_id, type, description, quantity, unit_price, total, sort_order) VALUES (?,?,?,?,?,?,?)').run(invId, 'service', data.description, 1, data.amount, data.amount, 0);
  if (data.paid > 0) {
    const paidAt = new Date(`${data.date}T14:00:00+03:30`).toISOString();
    d.prepare('INSERT INTO payments (invoice_id, amount, method, paid_at, reference, note, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)').run(invId, data.paid, data.method, paidAt, '', 'پرداخت فاکتور واردشده از اکسل', userId || null, paidAt);
  }
  return orderId;
}

/* ============================== مسیرهای ورود اطلاعات ============================== */
function getEntity(req) {
  const entity = req.params.entity;
  if (!ENTITIES[entity]) throw badRequest('نوع داده برای ورود اطلاعات معتبر نیست.', 404);
  return entity;
}

router.post('/import/:entity/analyze', requirePerm('import.export'), memoryUpload.single('file'), ah(async (req, res) => {
  const entity = getEntity(req);
  if (!req.file) throw badRequest('فایل XLSX یا CSV را انتخاب کنید.');
  const { headers, rows } = parseWorkbook(req.file.buffer);
  let mapping = {};
  if (req.body?.mapping) {
    try { mapping = JSON.parse(req.body.mapping); } catch { throw badRequest('اطلاعات تطبیق ستون‌ها معتبر نیست.'); }
  }
  const suggested = suggestMapping(entity, headers);
  const fields = ENTITIES[entity].fields;
  if (!req.body?.mapping) {
    return res.json({
      entity, label: ENTITIES[entity].label, headers, fields, totalRows: rows.length, suggestedMapping: suggested,
      sampleRows: rows.slice(0, 5), mapped: false
    });
  }
  for (const f of fields) {
    if (mapping[f.key] && !headers.includes(mapping[f.key])) throw badRequest(`ستون انتخاب‌شده برای «${f.label}» در فایل وجود ندارد.`);
  }
  const db = getDb();
  const ctx = { seen: new Set() };
  const preview = [];
  const stats = { total: rows.length, valid: 0, duplicates: 0, errors: 0 };
  rows.forEach((row, idx) => {
    const mapped = mappedRow(entity, headers, mapping, row);
    const v = VALIDATORS[entity](db, mapped, ctx);
    let status = 'ok';
    if (v.errors.length) { status = 'error'; stats.errors++; }
    else if (v.duplicate) { status = 'duplicate'; stats.duplicates++; }
    else stats.valid++;
    if (idx < 100) preview.push({ row: idx + 2, status, errors: v.errors, note: v.note || '', values: mapped });
  });
  res.json({ entity, label: ENTITIES[entity].label, mapped: true, headers, fields, totalRows: rows.length, mapping, stats, preview, previewTruncated: rows.length > 100 });
}));

router.post('/import/:entity', requirePerm('import.export'), memoryUpload.single('file'), ah(async (req, res) => {
  const entity = getEntity(req);
  if (!req.file) throw badRequest('فایل XLSX یا CSV را انتخاب کنید.');
  let mapping = {};
  try { mapping = JSON.parse(req.body?.mapping || '{}'); } catch { throw badRequest('اطلاعات تطبیق ستون‌ها معتبر نیست.'); }
  const { headers, rows } = parseWorkbook(req.file.buffer);
  for (const f of ENTITIES[entity].fields) {
    if (mapping[f.key] && !headers.includes(mapping[f.key])) throw badRequest(`ستون انتخاب‌شده برای «${f.label}» در فایل وجود ندارد.`);
  }
  const db = getDb();
  const stats = { total: rows.length, inserted: 0, duplicates: 0, errors: 0 };
  const errorDetails = [];
  tx((d) => {
    const ctx = { seen: new Set() };
    rows.forEach((row, idx) => {
      const mapped = mappedRow(entity, headers, mapping, row);
      let v;
      try {
        v = VALIDATORS[entity](d, mapped, ctx);
      } catch (e) {
        v = { errors: ['خطا در بررسی ردیف: ' + e.message], duplicate: false };
      }
      if (v.errors.length) {
        stats.errors++;
        if (errorDetails.length < 50) errorDetails.push({ row: idx + 2, messages: v.errors });
        return;
      }
      if (v.duplicate) { stats.duplicates++; return; }
      d.exec('SAVEPOINT import_row');
      try {
        insertRow(d, entity, v, req.user.id);
        d.exec('RELEASE import_row');
        stats.inserted++;
      } catch (e) {
        d.exec('ROLLBACK TO import_row');
        d.exec('RELEASE import_row');
        stats.errors++;
        if (errorDetails.length < 50) errorDetails.push({ row: idx + 2, messages: ['خطا در ثبت: ' + e.message] });
      }
    });
    d.prepare('INSERT INTO import_logs (entity, file_name, total_rows, inserted_rows, skipped_rows, user_id, created_at) VALUES (?,?,?,?,?,?,?)')
      .run(entity, req.file.originalname || '', stats.total, stats.inserted, stats.duplicates + stats.errors, req.user.id, nowIso());
  });
  logAudit(req.user.id, 'ورود اطلاعات از اکسل', entity, null, `کل ${stats.total}، ثبت ${stats.inserted}، تکراری ${stats.duplicates}، خطا ${stats.errors}`);
  res.json({ ...stats, errorDetails, message: `ورود اطلاعات انجام شد: ${stats.inserted} ردیف ثبت شد، ${stats.duplicates} ردیف تکراری رد شد و ${stats.errors} ردیف خطا داشت.` });
}));

router.get('/template/:entity', requirePerm('import.export'), ah(async (req, res) => {
  const entity = getEntity(req);
  const fields = ENTITIES[entity].fields;
  const headers = fields.map((f) => f.label);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers]);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(14, h.length + 4) }));
  ws['!views'] = [{ rightToLeft: true }];
  XLSX.utils.book_append_sheet(wb, ws, ENTITIES[entity].label);
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="import-template-${entity}.xlsx"`);
  res.send(buf);
}));

/* ============================== خروجی اکسل ============================== */
function sheetFromRows(rows, columns) {
  const data = rows.map((r) => {
    const o = {};
    for (const c of columns) o[c.header] = r[c.key] ?? '';
    return o;
  });
  const ws = XLSX.utils.json_to_sheet(data, { header: columns.map((c) => c.header) });
  ws['!cols'] = columns.map((c) => ({ wch: c.width || Math.max(12, Math.min(38, c.header.length + 6)) }));
  ws['!views'] = [{ rightToLeft: true }];
  return ws;
}

function dateFilter(column, req, params) {
  const from = req.query.from ? normalizeDateInput(req.query.from, jalaali) : '';
  const to = req.query.to ? normalizeDateInput(req.query.to, jalaali) : '';
  let sql = '';
  if (from) { sql += ` AND ${column} >= ?`; params.push(tehranStart(from)); }
  if (to) { sql += ` AND ${column} < ?`; params.push(tehranStart(addDays(to, 1))); }
  return { sql, from, to };
}

function buildExport(db, entity, req) {
  const wb = XLSX.utils.book_new();
  if (entity === 'vehicles') {
    const params = []; const f = dateFilter('v.created_at', req, params);
    const rows = db.prepare(`SELECT v.*, c.full_name AS customer_name, c.phone AS customer_phone,
      (SELECT COUNT(*) FROM work_orders w WHERE w.vehicle_id = v.id) AS order_count,
      (SELECT COALESCE(SUM(i.total - i.paid_total),0) FROM invoices i JOIN work_orders w ON w.id = i.work_order_id WHERE w.vehicle_id = v.id) AS debt
      FROM vehicles v JOIN customers c ON c.id = v.customer_id WHERE 1=1 ${f.sql} ORDER BY v.id DESC`).all(...params)
      .map((v) => ({ ...v, first_visit_at: faDate(v.first_visit_at ? v.first_visit_at.slice(0, 10) : ''), created_at: faDate(v.created_at.slice(0, 10)) }));
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rows, [
      { key: 'id', header: 'شناسه' }, { key: 'plate', header: 'شماره پلاک' }, { key: 'brand', header: 'برند' }, { key: 'model', header: 'مدل' }, { key: 'trim', header: 'تیپ' },
      { key: 'year', header: 'سال تولید' }, { key: 'color', header: 'رنگ' }, { key: 'fuel_type', header: 'نوع سوخت' }, { key: 'mileage', header: 'کیلومتر فعلی' },
      { key: 'vin', header: 'شماره شاسی' }, { key: 'engine_no', header: 'شماره موتور' }, { key: 'customer_name', header: 'نام مالک' }, { key: 'customer_phone', header: 'تماس مالک' },
      { key: 'first_visit_at', header: 'تاریخ اولین مراجعه' }, { key: 'order_count', header: 'تعداد مراجعه' }, { key: 'debt', header: 'بدهی (تومان)' }, { key: 'notes', header: 'توضیحات' }
    ]), 'خودروها');
  } else if (entity === 'customers') {
    const params = []; const f = dateFilter('c.created_at', req, params);
    const rows = db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM vehicles v WHERE v.customer_id = c.id) AS vehicle_count,
      (SELECT COUNT(*) FROM work_orders w WHERE w.customer_id = c.id) AS order_count,
      (SELECT COALESCE(SUM(p.amount),0) FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN work_orders w ON w.id = i.work_order_id WHERE w.customer_id = c.id) AS total_paid,
      (SELECT COALESCE(SUM(i.total - i.paid_total),0) FROM invoices i JOIN work_orders w ON w.id = i.work_order_id WHERE w.customer_id = c.id) AS debt
      FROM customers c WHERE 1=1 ${f.sql} ORDER BY c.id DESC`).all(...params)
      .map((c) => ({ ...c, created_at: faDate(c.created_at.slice(0, 10)) }));
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rows, [
      { key: 'id', header: 'شناسه' }, { key: 'full_name', header: 'نام و نام خانوادگی' }, { key: 'phone', header: 'شماره تماس' }, { key: 'address', header: 'آدرس', width: 36 },
      { key: 'vehicle_count', header: 'تعداد خودرو' }, { key: 'order_count', header: 'تعداد مراجعه' }, { key: 'total_paid', header: 'مجموع پرداختی (تومان)' },
      { key: 'debt', header: 'بدهی (تومان)' }, { key: 'created_at', header: 'تاریخ ثبت‌نام' }, { key: 'notes', header: 'توضیحات', width: 30 }
    ]), 'مشتریان');
  } else if (entity === 'repairs' || entity === 'workorders') {
    const params = []; const f = dateFilter('w.received_at', req, params);
    let extra = '';
    if (req.query.status && STATUS_FA[req.query.status]) { extra = ' AND w.status = ?'; params.push(req.query.status); }
    const rows = db.prepare(`SELECT w.*, v.plate, v.brand, v.model, c.full_name AS customer_name, c.phone AS customer_phone, u.full_name AS technician_name,
      i.invoice_no, i.total AS invoice_total, i.paid_total AS invoice_paid, i.status AS invoice_status
      FROM work_orders w JOIN vehicles v ON v.id = w.vehicle_id JOIN customers c ON c.id = w.customer_id
      LEFT JOIN users u ON u.id = w.technician_id LEFT JOIN invoices i ON i.work_order_id = w.id
      WHERE 1=1 ${f.sql} ${extra} ORDER BY w.received_at DESC, w.id DESC`).all(...params);
    const sStmt = db.prepare('SELECT name, quantity FROM work_order_services WHERE work_order_id = ?');
    const pStmt = db.prepare('SELECT name, quantity FROM work_order_parts WHERE work_order_id = ?');
    const out = rows.map((w) => {
      const svc = sStmt.all(w.id).map((s) => `${s.name}${s.quantity != 1 ? ' ×' + s.quantity : ''}`).join('، ');
      const prt = pStmt.all(w.id).map((p) => `${p.name}${p.quantity != 1 ? ' ×' + p.quantity : ''}`).join('، ');
      return {
        ...w, received_fa: faDateTime(w.received_at), status_fa: STATUS_FA[w.status] || w.status, services: svc, parts: prt,
        technician_name: w.technician_name || 'تعیین‌نشده', invoice_total: w.invoice_total ?? '', invoice_paid: w.invoice_paid ?? '',
        invoice_status_fa: w.invoice_status ? INV_STATUS_FA[w.invoice_status] : 'بدون فاکتور'
      };
    });
    XLSX.utils.book_append_sheet(wb, sheetFromRows(out, [
      { key: 'order_no', header: 'شماره سفارش' }, { key: 'received_fa', header: 'تاریخ پذیرش' }, { key: 'plate', header: 'شماره پلاک' }, { key: 'brand', header: 'برند' },
      { key: 'model', header: 'مدل' }, { key: 'customer_name', header: 'نام مشتری' }, { key: 'customer_phone', header: 'تماس مشتری' }, { key: 'mileage', header: 'کیلومتر' },
      { key: 'status_fa', header: 'وضعیت' }, { key: 'services', header: 'خدمات', width: 36 }, { key: 'parts', header: 'قطعات', width: 30 }, { key: 'labor_fee', header: 'اجرت (تومان)' },
      { key: 'discount', header: 'تخفیف (تومان)' }, { key: 'invoice_no', header: 'شماره فاکتور' }, { key: 'invoice_total', header: 'مبلغ فاکتور (تومان)' },
      { key: 'invoice_paid', header: 'پرداختی (تومان)' }, { key: 'invoice_status_fa', header: 'وضعیت فاکتور' }, { key: 'technician_name', header: 'تعمیرکار' },
      { key: 'customer_complaint', header: 'شرح مشکل', width: 32 }, { key: 'mechanic_notes', header: 'توضیحات مکانیک', width: 32 }
    ]), entity === 'repairs' ? 'سوابق تعمیرات' : 'سفارش‌های تعمیر');
  } else if (entity === 'revenue') {
    const params = []; const f = dateFilter('p.paid_at', req, params);
    const rows = db.prepare(`SELECT p.*, i.invoice_no, i.invoice_date, w.order_no, v.plate, c.full_name AS customer_name, u.full_name AS user_name
      FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN work_orders w ON w.id = i.work_order_id
      JOIN vehicles v ON v.id = w.vehicle_id JOIN customers c ON c.id = w.customer_id LEFT JOIN users u ON u.id = p.user_id
      WHERE 1=1 ${f.sql} ORDER BY p.paid_at DESC`).all(...params)
      .map((p) => ({ ...p, date_fa: faDateTime(p.paid_at), invoice_date_fa: faDate(p.invoice_date), method_fa: METHOD_FA[p.method] || p.method }));
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rows, [
      { key: 'id', header: 'شناسه پرداخت' }, { key: 'date_fa', header: 'تاریخ پرداخت' }, { key: 'invoice_no', header: 'شماره فاکتور' }, { key: 'invoice_date_fa', header: 'تاریخ فاکتور' },
      { key: 'order_no', header: 'شماره سفارش' }, { key: 'plate', header: 'شماره پلاک' }, { key: 'customer_name', header: 'نام مشتری' }, { key: 'amount', header: 'مبلغ (تومان)' },
      { key: 'method_fa', header: 'روش پرداخت' }, { key: 'reference', header: 'شماره پیگیری' }, { key: 'note', header: 'توضیحات', width: 28 }, { key: 'user_name', header: 'ثبت‌کننده' }
    ]), 'گزارش درآمد');
  } else if (entity === 'invoices') {
    const params = []; const f = dateFilter('i.invoice_date', req, params);
    if (req.query.status === 'paid' || req.query.status === 'partial' || req.query.status === 'unpaid') { f.sql += ' AND i.status = ?'; params.push(req.query.status); }
    else if (req.query.status === 'unsettled') f.sql += " AND i.status <> 'paid'";
    const rows = db.prepare(`SELECT i.*, w.order_no, w.mileage, v.plate, c.full_name AS customer_name, c.phone AS customer_phone
      FROM invoices i JOIN work_orders w ON w.id = i.work_order_id JOIN vehicles v ON v.id = w.vehicle_id JOIN customers c ON c.id = w.customer_id
      WHERE 1=1 ${f.sql} ORDER BY i.invoice_date DESC, i.id DESC`).all(...params)
      .map((i) => ({ ...i, invoice_date_fa: faDate(i.invoice_date), status_fa: INV_STATUS_FA[i.status] || i.status, remaining: Math.round(i.total - i.paid_total) }));
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rows, [
      { key: 'invoice_no', header: 'شماره فاکتور' }, { key: 'invoice_date_fa', header: 'تاریخ صدور' }, { key: 'order_no', header: 'شماره سفارش' }, { key: 'plate', header: 'شماره پلاک' },
      { key: 'customer_name', header: 'نام مشتری' }, { key: 'customer_phone', header: 'تماس مشتری' }, { key: 'mileage', header: 'کیلومتر' },
      { key: 'services_total', header: 'جمع خدمات' }, { key: 'parts_total', header: 'جمع قطعات' }, { key: 'labor_total', header: 'اجرت تعمیر' }, { key: 'discount', header: 'تخفیف' },
      { key: 'tax_amount', header: 'مالیات' }, { key: 'total', header: 'مبلغ نهایی' }, { key: 'paid_total', header: 'پرداختی' }, { key: 'remaining', header: 'مانده' },
      { key: 'status_fa', header: 'وضعیت' }, { key: 'notes', header: 'توضیحات', width: 26 }
    ]), 'فاکتورها');
  } else if (entity === 'parts') {
    const rows = db.prepare(`SELECT p.*, p.stock * p.purchase_price AS stock_value,
      CASE WHEN p.stock <= p.min_stock THEN 'کمبود موجودی' ELSE 'عادی' END AS stock_status FROM parts p ORDER BY p.name`).all();
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rows, [
      { key: 'id', header: 'شناسه' }, { key: 'name', header: 'نام قطعه' }, { key: 'code', header: 'کد قطعه' }, { key: 'category', header: 'دسته‌بندی' }, { key: 'brand', header: 'برند' },
      { key: 'purchase_price', header: 'قیمت خرید' }, { key: 'sale_price', header: 'قیمت فروش' }, { key: 'stock', header: 'موجودی فعلی' }, { key: 'min_stock', header: 'حداقل موجودی' },
      { key: 'unit', header: 'واحد' }, { key: 'stock_value', header: 'ارزش موجودی (خرید)' }, { key: 'stock_status', header: 'وضعیت موجودی' }, { key: 'location', header: 'محل نگهداری' }
    ]), 'قطعات انبار');
  } else if (entity === 'reminders') {
    const today = todayStr();
    const rows = db.prepare(`SELECT r.*, v.plate, v.brand, v.model, v.mileage AS vehicle_mileage, c.full_name AS customer_name, c.phone AS customer_phone
      FROM reminders r JOIN vehicles v ON v.id = r.vehicle_id JOIN customers c ON c.id = v.customer_id ORDER BY COALESCE(r.next_date,'9999-12-31')`).all()
      .map((r) => {
        let st = 'عادی';
        const overdue = (r.next_date && r.next_date < today) || (r.next_mileage !== null && r.next_mileage <= r.vehicle_mileage);
        const soon = !overdue && ((r.next_date && r.next_date <= addDays(today, 30)) || (r.next_mileage !== null && r.next_mileage - r.vehicle_mileage <= 1000));
        if (overdue) st = 'عقب‌افتاده'; else if (soon) st = 'نزدیک به موعد';
        return { ...r, status_fa: st, last_service_date_fa: faDate(r.last_service_date), next_date_fa: faDate(r.next_date) };
      });
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rows, [
      { key: 'plate', header: 'شماره پلاک' }, { key: 'brand', header: 'برند' }, { key: 'model', header: 'مدل' }, { key: 'customer_name', header: 'نام مشتری' }, { key: 'customer_phone', header: 'تماس مشتری' },
      { key: 'title', header: 'عنوان سرویس' }, { key: 'last_service_date_fa', header: 'تاریخ آخرین سرویس' }, { key: 'last_mileage', header: 'کیلومتر آخرین سرویس' },
      { key: 'next_date_fa', header: 'تاریخ سرویس بعدی' }, { key: 'next_mileage', header: 'کیلومتر سرویس بعدی' }, { key: 'vehicle_mileage', header: 'کیلومتر فعلی خودرو' },
      { key: 'status_fa', header: 'وضعیت' }, { key: 'notes', header: 'توضیحات', width: 28 }
    ]), 'سرویس‌های دوره‌ای');
  } else if (entity === 'report') {
    const today = todayStr();
    const from = req.query.from ? normalizeDateInput(req.query.from, jalaali) : `${today.slice(0, 8)}01`;
    const to = req.query.to ? normalizeDateInput(req.query.to, jalaali) : today;
    if (!from || !to) throw badRequest('بازه زمانی معتبر نیست.');
    if (from > to) throw badRequest('تاریخ شروع نباید بعد از تاریخ پایان باشد.');
    const rep = buildReport(db, from, to);
    const k = rep.kpis;
    const summary = [
      { title: 'بازه گزارش', value: `${faDate(from)} تا ${faDate(to)}` },
      { title: 'درآمد دریافتی (تومان)', value: Math.round(k.revenue) },
      { title: 'پرداخت نقدی', value: Math.round(rep.paymentsByMethod.cash || 0) },
      { title: 'پرداخت کارت‌خوان', value: Math.round(rep.paymentsByMethod.card || 0) },
      { title: 'پرداخت انتقالی', value: Math.round(rep.paymentsByMethod.transfer || 0) },
      { title: 'خودروهای پذیرش‌شده', value: k.acceptedOrders },
      { title: 'سفارش‌های تحویل‌شده در بازه', value: k.deliveredInRange },
      { title: 'تعداد خدمات انجام‌شده', value: k.repairsDone },
      { title: 'تعداد فاکتورهای صادرشده', value: k.invoiceCount },
      { title: 'مبلغ کل فاکتورها', value: Math.round(k.invoiceTotal) },
      { title: 'جمع خدمات فاکتورها', value: Math.round(k.servicesRevenue) },
      { title: 'جمع قطعات فاکتورها', value: Math.round(k.partsRevenue) },
      { title: 'اجرت تعمیر فاکتورها', value: Math.round(k.laborInvoiced) },
      { title: 'تخفیف اعطاشده', value: Math.round(k.discount) },
      { title: 'مالیات', value: Math.round(k.tax) },
      { title: 'بهای تمام‌شده قطعات مصرفی', value: Math.round(k.partsUsedCost) },
      { title: 'مانده بدهی کل مشتریان', value: Math.round(k.overallDebt) }
    ];
    XLSX.utils.book_append_sheet(wb, sheetFromRows(summary, [{ key: 'title', header: 'شاخص', width: 34 }, { key: 'value', header: 'مقدار', width: 24 }]), 'خلاصه');
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rep.dailyRevenue.map((d) => ({ ...d, date_fa: faDate(d.date) })), [{ key: 'date_fa', header: 'تاریخ' }, { key: 'revenue', header: 'درآمد (تومان)' }]), 'درآمد روزانه');
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rep.monthlyRevenue, [{ key: 'month', header: 'ماه (میلادی)' }, { key: 'revenue', header: 'درآمد (تومان)' }]), 'درآمد ماهانه');
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rep.topServices, [{ key: 'name', header: 'نام خدمت', width: 30 }, { key: 'count', header: 'تعداد' }, { key: 'revenue', header: 'مبلغ (تومان)' }]), 'خدمات پرتقاضا');
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rep.frequentVehicles, [{ key: 'plate', header: 'شماره پلاک' }, { key: 'brand', header: 'برند' }, { key: 'model', header: 'مدل' }, { key: 'customer_name', header: 'مالک' }, { key: 'visits', header: 'تعداد مراجعه' }, { key: 'invoiced', header: 'مبلغ فاکتورها' }]), 'خودروهای پرتکرار');
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rep.technicians, [{ key: 'name', header: 'تعمیرکار', width: 24 }, { key: 'orders', header: 'سفارش‌ها' }, { key: 'completed', header: 'تکمیل‌شده' }, { key: 'service_count', header: 'تعداد خدمات' }, { key: 'revenue', header: 'مبلغ فاکتورها' }]), 'عملکرد تعمیرکاران');
    XLSX.utils.book_append_sheet(wb, sheetFromRows(rep.debtors, [{ key: 'full_name', header: 'نام مشتری', width: 24 }, { key: 'phone', header: 'شماره تماس' }, { key: 'invoice_count', header: 'تعداد فاکتور' }, { key: 'debt', header: 'بدهی (تومان)' }]), 'بدهی مشتریان');
  } else {
    throw badRequest('خروجی انتخاب‌شده معتبر نیست.', 404);
  }
  return wb;
}

router.get('/export/:entity', requirePerm('import.export'), ah(async (req, res) => {
  const entity = req.params.entity;
  const wb = buildExport(getDb(), entity, req);
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const fname = `autocare-${entity}-${todayStr()}.xlsx`;
  logAudit(req.user.id, 'خروجی اکسل', entity, null, fname);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  res.send(buf);
}));

export { ENTITIES };
export default router;
