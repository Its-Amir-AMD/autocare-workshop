import { getDb, tx } from './db.js';
import { hashPassword } from './security.js';
import { nowIso, todayStr, addDays, toNum } from './utils.js';

const CATEGORIES = [
  { name: 'مکانیکی', order: 1, services: [
    ['تعمیر موتور', 3500000, 480, 'باز و بست و تعمیر اساسی موتور'],
    ['تعویض روغن موتور', 180000, 30, 'تخلیه روغن قدیم و جایگزینی روغن جدید'],
    ['تعویض فیلتر روغن', 80000, 15, 'تعویض فیلتر روغن همراه با سرویس'],
    ['تعویض فیلتر هوا', 120000, 15, 'تعویض فیلتر هوای موتور'],
    ['تعویض فیلتر بنزین', 150000, 20, 'تعویض فیلتر سوخت'],
    ['تعمیر سیستم خنک‌کننده', 900000, 180, 'بررسی رادیاتور، واترپمپ و شیلنگ‌ها'],
    ['تعمیر گیربکس', 4500000, 480, 'تعمیر یا بازسازی گیربکس'],
    ['بررسی تسمه‌ها', 200000, 30, 'بازرسی تسمه تایم و تسمه‌های دینام']
  ]},
  { name: 'جلوبندی و سیستم تعلیق', order: 2, services: [
    ['بررسی جلوبندی', 250000, 45, 'بررسی کامل جلوبندی و تعلیق'],
    ['تعویض کمک‌فنر', 800000, 90, 'تعویض کمک‌فنر (اجرت هر عدد)'],
    ['تعویض سیبک', 450000, 60, 'تعویض سیبک فرمان یا تعلیق'],
    ['تعویض طبق', 900000, 120, 'تعویض طبق جلو'],
    ['تعویض بوش', 500000, 90, 'تعویض بوش طبق یا موج‌گیر'],
    ['تعمیر سیستم فرمان', 1200000, 150, 'تعمیر جعبه فرمان یا پمپ هیدرولیک'],
    ['میزان فرمان', 300000, 30, 'تنظیم زوایای فرمان']
  ]},
  { name: 'برق و الکترونیک', order: 3, services: [
    ['عیب‌یابی برق خودرو', 400000, 60, 'بررسی سیستم برق خودرو'],
    ['بررسی باتری', 100000, 15, 'تست باتری و سیستم شارژ'],
    ['تعمیر دینام', 1200000, 120, 'تعمیر یا تعویض دینام'],
    ['تعمیر استارت', 1000000, 90, 'تعمیر یا تعویض استارت'],
    ['بررسی سیستم روشنایی', 200000, 30, 'بررسی چراغ‌ها و مدار روشنایی'],
    ['دیاگ خودرو', 500000, 45, 'عیب‌یابی با دستگاه دیاگ']
  ]},
  { name: 'سیستم ترمز', order: 4, services: [
    ['تعویض لنت', 350000, 45, 'تعویض لنت ترمز (اجرت هر محور)'],
    ['بررسی دیسک ترمز', 250000, 30, 'بررسی دیسک و لنت ترمز'],
    ['تعویض روغن ترمز', 300000, 30, 'تعویض و هواگیری روغن ترمز'],
    ['بررسی سیستم ABS', 450000, 45, 'عیب‌یابی سنسورها و سیستم ABS']
  ]},
  { name: 'سایر خدمات', order: 5, services: [
    ['سرویس کولر', 850000, 90, 'سرویس، شارژ گاز و بررسی نشتی کولر'],
    ['سرویس دوره‌ای', 1500000, 120, 'سرویس کامل دوره‌ای خودرو'],
    ['بررسی سیستم تهویه', 350000, 45, 'بررسی فن، دریچه‌ها و بخاری'],
    ['شست‌وشوی خودرو', 250000, 30, 'شست‌وشوی داخل و خارج خودرو'],
    ['خدمات ظاهری و بدنه', 700000, 120, 'صافکاری، پولیش و رفع خط و خش']
  ]}
];

const PARTS = [
  ['فیلتر روغن', 'OIL-F-01', 'فیلترها', 'سرکان', 85000, 140000, 24, 5, 'عدد'],
  ['روغن موتور ۴ لیتری', 'OIL-4L', 'روانکارها', 'بهران', 950000, 1250000, 18, 4, 'حلب'],
  ['فیلتر هوا', 'AIR-F-01', 'فیلترها', 'سرکان', 140000, 220000, 14, 3, 'عدد'],
  ['فیلتر بنزین', 'FUEL-F-01', 'فیلترها', 'سرکان', 110000, 180000, 10, 3, 'عدد'],
  ['لنت ترمز جلو', 'BRK-P-01', 'سیستم ترمز', 'تکستار', 950000, 1450000, 6, 2, 'ست'],
  ['لنت ترمز عقب', 'BRK-P-02', 'سیستم ترمز', 'تکستار', 780000, 1200000, 5, 2, 'ست'],
  ['سیبک فرمان', 'SUS-BJ-01', 'جلوبندی', 'ایساکو', 450000, 650000, 8, 2, 'عدد'],
  ['کمک‌فنر جلو', 'SUS-SH-01', 'جلوبندی', 'کایابا', 1800000, 2600000, 4, 2, 'عدد'],
  ['باتری ۶۰ آمپر', 'ELC-BAT-60', 'برق و باتری', 'سپاهان', 3200000, 4200000, 5, 2, 'عدد'],
  ['روغن گیربکس ۴ لیتری', 'OIL-G-4L', 'روانکارها', 'بهران', 1400000, 1900000, 6, 2, 'حلب'],
  ['لامپ هدلایت H7', 'ELC-H7', 'برق و باتری', 'فیلیپس', 380000, 550000, 10, 3, 'عدد'],
  ['ضدیخ ۴ لیتری', 'COOL-4L', 'روانکارها', 'بهران', 320000, 480000, 9, 3, 'حلب']
];

const CHECKLIST = [
  'بررسی روغن موتور', 'بررسی آب رادیاتور', 'بررسی باتری', 'بررسی لنت ترمز', 'بررسی دیسک ترمز',
  'بررسی لاستیک‌ها', 'بررسی جلوبندی', 'بررسی کمک‌فنرها', 'بررسی چراغ‌ها', 'بررسی تسمه‌ها',
  'بررسی سیستم فرمان', 'بررسی نشتی روغن', 'بررسی فیلترها'
];

function insertWorkOrder(db, opts) {
  const now = nowIso();
  const receivedAt = opts.receivedAt;
  const lines = opts.services || [];
  const parts = opts.parts || [];
  const servicesTotal = lines.reduce((s, x) => s + x.price * (x.qty || 1), 0);
  const partsTotal = parts.reduce((s, x) => s + x.price * x.qty, 0);
  const subtotal = servicesTotal + partsTotal + (opts.laborFee || 0);
  const discount = opts.discount || 0;
  const taxRate = opts.taxRate || 0;
  const total = Math.round((subtotal - discount) * (1 + taxRate / 100));

  const r = db.prepare(`INSERT INTO work_orders
    (vehicle_id, customer_id, received_at, mileage, customer_complaint, initial_check, mechanic_notes, technician_id,
     estimated_delivery, status, labor_fee, discount, tax_rate, created_by, closed_at, is_demo, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    opts.vehicleId, opts.customerId, receivedAt, opts.mileage, opts.complaint || '', opts.initialCheck || '',
    opts.mechanicNotes || '', opts.technicianId || null, opts.estimatedDelivery || null, opts.status,
    opts.laborFee || 0, discount, taxRate, opts.createdBy || null, opts.closedAt || null, 1, receivedAt, now
  );
  const orderId = Number(r.lastInsertRowid);
  const orderNo = `WO-${String(orderId).padStart(5, '0')}`;
  db.prepare('UPDATE work_orders SET order_no = ? WHERE id = ?').run(orderNo, orderId);

  for (const line of lines) {
    db.prepare(`INSERT INTO work_order_services (work_order_id, service_id, name, unit_price, quantity, technician_id, created_at)
      VALUES (?,?,?,?,?,?,?)`).run(orderId, line.serviceId || null, line.name, line.price, line.qty || 1, opts.technicianId || null, receivedAt);
  }
  for (const p of parts) {
    db.prepare(`INSERT INTO work_order_parts (work_order_id, part_id, name, code, quantity, unit_price, purchase_price, created_at)
      VALUES (?,?,?,?,?,?,?,?)`).run(orderId, p.partId || null, p.name, p.code || '', p.qty, p.price, p.purchase || 0, receivedAt);
    if (p.partId) {
      db.prepare('UPDATE parts SET stock = stock - ? WHERE id = ?').run(p.qty, p.partId);
      db.prepare(`INSERT INTO inventory_movements (part_id, type, quantity, unit_price, reference, work_order_id, note, created_at)
        VALUES (?,?,?,?,?,?,?,?)`).run(p.partId, 'out', p.qty, p.purchase || 0, orderNo, orderId, 'مصرف در سفارش تعمیر', receivedAt);
    }
  }

  const flow = {
    received: ['received'],
    waiting_approval: ['received', 'inspecting', 'waiting_approval'],
    in_progress: ['received', 'inspecting', 'in_progress'],
    waiting_part: ['received', 'inspecting', 'in_progress', 'waiting_part'],
    ready: ['received', 'inspecting', 'in_progress', 'ready'],
    delivered: ['received', 'inspecting', 'in_progress', 'ready', 'delivered'],
    canceled: ['received', 'canceled']
  }[opts.status] || [opts.status];
  let prev = null;
  flow.forEach((st, i) => {
    const created = new Date(new Date(receivedAt).getTime() + i * 3600 * 1000).toISOString();
    db.prepare(`INSERT INTO work_order_status_history (work_order_id, from_status, to_status, note, user_id, created_at)
      VALUES (?,?,?,?,?,?)`).run(orderId, prev, st, i === 0 ? 'پذیرش خودرو' : 'تغییر وضعیت', opts.createdBy || null, created);
    prev = st;
  });

  let invoiceId = null;
  if (opts.invoice) {
    const inv = opts.invoice;
    const ir = db.prepare(`INSERT INTO invoices
      (work_order_id, invoice_date, services_total, parts_total, labor_total, subtotal, discount, tax_rate, tax_amount, total, paid_total, status, notes, created_by, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      orderId, inv.date, servicesTotal, partsTotal, opts.laborFee || 0, subtotal, discount, taxRate,
      Math.round((subtotal - discount) * taxRate / 100), total, 0, 'unpaid', '', inv.createdBy || null, inv.createdAt || receivedAt, now
    );
    invoiceId = Number(ir.lastInsertRowid);
    const invoiceNo = `INV-${String(invoiceId).padStart(5, '0')}`;
    db.prepare('UPDATE invoices SET invoice_no = ? WHERE id = ?').run(invoiceNo, invoiceId);
    let sort = 0;
    for (const line of lines) {
      db.prepare(`INSERT INTO invoice_items (invoice_id, type, description, quantity, unit_price, total, sort_order) VALUES (?,?,?,?,?,?,?)`)
        .run(invoiceId, 'service', line.name, line.qty || 1, line.price, line.price * (line.qty || 1), sort++);
    }
    for (const p of parts) {
      db.prepare(`INSERT INTO invoice_items (invoice_id, type, description, quantity, unit_price, total, sort_order) VALUES (?,?,?,?,?,?,?)`)
        .run(invoiceId, 'part', p.name, p.qty, p.price, p.price * p.qty, sort++);
    }
    if (opts.laborFee) {
      db.prepare(`INSERT INTO invoice_items (invoice_id, type, description, quantity, unit_price, total, sort_order) VALUES (?,?,?,?,?,?,?)`)
        .run(invoiceId, 'labor', 'اجرت تعمیر', 1, opts.laborFee, opts.laborFee, sort++);
    }
    let paid = 0;
    for (const pay of inv.payments || []) {
      db.prepare(`INSERT INTO payments (invoice_id, amount, method, paid_at, reference, note, created_at) VALUES (?,?,?,?,?,?,?)`)
        .run(invoiceId, pay.amount, pay.method, pay.paidAt, pay.reference || '', pay.note || '', pay.paidAt);
      paid += pay.amount;
    }
    const status = paid <= 0 ? 'unpaid' : paid >= total ? 'paid' : 'partial';
    db.prepare('UPDATE invoices SET paid_total = ?, status = ? WHERE id = ?').run(paid, status, invoiceId);
  }
  return { orderId, invoiceId, total };
}

export function seedBase() {
  const db = getDb();
  const now = nowIso();
  const existingSettings = db.prepare('SELECT COUNT(*) AS c FROM settings').get().c;

  const defaults = {
    workshop_name: 'تعمیرگاه اتوکار',
    logo_url: '',
    phone: '021-88776655',
    address: 'تهران، خیابان آزادی، نبش کوچه ۱۲، پلاک ۴۸',
    currency: 'تومان',
    tax_enabled: '0',
    tax_rate: '9',
    invoice_footer: 'از اعتماد شما سپاسگزاریم. خودروی شما تا ۱۰ روز تحت گارانتی خدمات انجام‌شده است.',
    invoice_note: 'لطفاً پیش از تحویل خودرو، فاکتور را بررسی و تأیید فرمایید.',
    demo_seeded: '0'
  };
  if (!existingSettings) {
    const ins = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    for (const [k, v] of Object.entries(defaults)) ins.run(k, v);
  }

  const roleCount = db.prepare('SELECT COUNT(*) AS c FROM roles').get().c;
  if (!roleCount) {
    const addRole = db.prepare('INSERT INTO roles (name, description, permissions, is_system, created_at) VALUES (?,?,?,?,?)');
    addRole.run('مدیر کل', 'دسترسی کامل به تمام بخش‌های نرم‌افزار', JSON.stringify(['*']), 1, now);
    addRole.run('پذیرش', 'ثبت مشتری، خودرو و سفارش تعمیر', JSON.stringify([
      'dashboard.view', 'customers.view', 'customers.manage', 'vehicles.view', 'vehicles.manage',
      'workorders.view', 'workorders.manage', 'workorders.status', 'services.view', 'parts.view',
      'invoices.view', 'reminders.view', 'reminders.manage', 'import.export'
    ]), 1, now);
    addRole.run('تعمیرکار', 'مشاهده سفارش‌ها، ثبت عملیات و تکمیل چک‌لیست', JSON.stringify([
      'dashboard.view', 'vehicles.view', 'workorders.view', 'workorders.status', 'workorders.checklist',
      'services.view', 'parts.view', 'reminders.view'
    ]), 1, now);
    addRole.run('حسابدار', 'مدیریت فاکتورها، پرداخت‌ها و گزارش‌ها', JSON.stringify([
      'dashboard.view', 'customers.view', 'vehicles.view', 'workorders.view', 'invoices.view',
      'invoices.manage', 'invoices.pay', 'parts.view', 'reports.view', 'import.export', 'reminders.view'
    ]), 1, now);
  }

  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (!userCount) {
    const roles = Object.fromEntries(db.prepare('SELECT id, name FROM roles').all().map((r) => [r.name, r.id]));
    const addUser = db.prepare('INSERT INTO users (username, full_name, phone, password_hash, role_id, active, created_at) VALUES (?,?,?,?,?,?,?)');
    addUser.run('admin', 'مدیر سیستم', '09120000000', hashPassword('admin123'), roles['مدیر کل'], 1, now);
    addUser.run('reception', 'سارا احمدی', '09121110001', hashPassword('123456'), roles['پذیرش'], 1, now);
    addUser.run('mechanic', 'علی رضایی', '09121110002', hashPassword('123456'), roles['تعمیرکار'], 1, now);
    addUser.run('accountant', 'مریم کریمی', '09121110003', hashPassword('123456'), roles['حسابدار'], 1, now);
  }

  const catCount = db.prepare('SELECT COUNT(*) AS c FROM service_categories').get().c;
  if (!catCount) {
    const addCat = db.prepare('INSERT INTO service_categories (name, sort_order, created_at) VALUES (?,?,?)');
    const addSrv = db.prepare('INSERT INTO services (name, category_id, base_price, duration_min, description, created_at) VALUES (?,?,?,?,?,?)');
    for (const c of CATEGORIES) {
      const cid = Number(addCat.run(c.name, c.order, now).lastInsertRowid);
      for (const [name, price, duration, desc] of c.services) addSrv.run(name, cid, price, duration, desc, now);
    }
  }

  const partCount = db.prepare('SELECT COUNT(*) AS c FROM parts').get().c;
  if (!partCount) {
    const addPart = db.prepare(`INSERT INTO parts (name, code, category, brand, purchase_price, sale_price, stock, min_stock, unit, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`);
    for (const p of PARTS) addPart.run(...p, now);
  }

  const tplCount = db.prepare('SELECT COUNT(*) AS c FROM checklist_templates').get().c;
  if (!tplCount) {
    const tid = Number(db.prepare('INSERT INTO checklist_templates (name, description, is_default, created_at) VALUES (?,?,?,?)')
      .run('چک‌لیست عمومی بازرسی خودرو', 'بررسی‌های استاندارد هنگام پذیرش خودرو', 1, now).lastInsertRowid);
    CHECKLIST.forEach((t, i) => db.prepare('INSERT INTO checklist_template_items (template_id, title, sort_order) VALUES (?,?,?)').run(tid, t, i + 1));
  }
}

export function seedDemo(force = false) {
  const db = getDb();
  const seeded = db.prepare("SELECT value FROM settings WHERE key = 'demo_seeded'").get()?.value;
  if (seeded && seeded !== '0' && !force) return false;
  const existingDemo = db.prepare('SELECT COUNT(*) AS c FROM vehicles WHERE is_demo = 1').get().c;
  if (existingDemo > 0) return false;

  tx((d) => {
    const now = nowIso();
    const today = todayStr();
    const at = (offset, h = 9, m = 0) => new Date(`${addDays(today, offset)}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+03:30`).toISOString();
    const roleIds = Object.fromEntries(d.prepare('SELECT name, id FROM roles').all().map((r) => [r.name, r.id]));
    const users = Object.fromEntries(d.prepare('SELECT username, id FROM users').all().map((u) => [u.username, u.id]));
    const adminId = users.admin || null;
    const techId = users.mechanic || null;
    const receptionId = users.reception || adminId;
    const accountantId = users.accountant || adminId;

    const svc = Object.fromEntries(d.prepare('SELECT name, id, base_price FROM services').all().map((s) => [s.name, s]));
    const prt = Object.fromEntries(d.prepare('SELECT name, id, sale_price, purchase_price, code FROM parts').all().map((p) => [p.name, p]));

    const addCustomer = d.prepare('INSERT INTO customers (full_name, phone, address, notes, is_demo, created_at) VALUES (?,?,?,?,?,?)');
    const customers = [
      ['رضا محمدی', '09121234567', 'تهران، سعادت‌آباد، خیابان علامه شمالی، پلاک ۲۴', 'مشتری وفادار، تماس ترجیحی در ساعات اداری', at(-60)],
      ['مریم حسینی', '09359876543', 'تهران، ونک، خیابان گاندی، کوچه ۵', '', at(-50)],
      ['حسین کاظمی', '09121112233', 'کرج، مهرشهر، بلوار ارم، پلاک ۱۸', 'مالک خودروهای تجاری', at(-45)],
      ['فاطمه نوری', '09051234567', 'تهران، شهرک غرب، فاز ۳، خیابان ایران‌زمین', '', at(-40)],
      ['امیر رستمی', '09901234567', 'تهران، تهرانپارس، فلکه دوم، خیابان ۱۹۶ غربی', '', at(-30)]
    ];
    const customerIds = customers.map((c) => Number(addCustomer.run(c[0], c[1], c[2], c[3], 1, c[4]).lastInsertRowid));

    const addVehicle = d.prepare(`INSERT INTO vehicles
      (plate, vin, engine_no, brand, model, trim, year, color, fuel_type, mileage, notes, customer_id, first_visit_at, is_demo, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const vehicles = [
      ['۱۲ ب ۳۴۵ ایران ۷۸', 'IRABCD12345678901', 'TU5-458712', 'پژو', '206', 'تیپ ۵', '۱۳۹۷', 'سفید', 'بنزین', 84500, 'سرویس‌های دوره‌ای منظم', customerIds[0], at(-60), 1, at(-60)],
      ['۴۵ ج ۶۷۸ ایران ۲۱', 'NAS4310000123456', 'M13-781245', 'سایپا', 'پراید', '131 SE', '۱۳۹۴', 'نقره‌ای', 'بنزین', 126000, '', customerIds[1], at(-50), 1, at(-50)],
      ['۸۹ د ۱۲۳ ایران ۴۵', 'IRSMND98765432100', 'EF7-112233', 'ایران خودرو', 'سمند', 'LX', '۱۳۹۵', 'بادمجانی', 'بنزین / CNG', 198000, 'سیستم گاز دوگانه', customerIds[2], at(-45), 1, at(-45)],
      ['۳۴ ه ۵۶۷ ایران ۷۲', 'JTNB11HK303123456', '2ZR-556677', 'تویوتا', 'کرولا', 'GLi 1.8', '۲۰۱۶', 'خاکستری', 'بنزین', 61000, '', customerIds[3], at(-40), 1, at(-40)],
      ['۲۳ ن ۴۵۶ ایران ۱۱', 'IRQK202200123456', 'M15-998877', 'سایپا', 'کوییک', 'S', '۱۴۰۱', 'آبی', 'بنزین', 23500, 'خودروی نو، در دوره گارانتی', customerIds[4], at(-30), 1, at(-30)]
    ];
    const vehicleIds = vehicles.map((v) => Number(addVehicle.run(...v).lastInsertRowid));

    const S = (name, qty = 1) => ({ serviceId: svc[name].id, name, price: svc[name].base_price, qty });
    const P = (name, qty = 1) => ({ partId: prt[name].id, name, code: prt[name].code, price: prt[name].sale_price, purchase: prt[name].purchase_price, qty });

    // A) امروز، تحویل‌شده و پرداخت کامل نقدی
    insertWorkOrder(d, {
      vehicleId: vehicleIds[0], customerId: customerIds[0], receivedAt: at(0, 8, 15), mileage: 84500,
      complaint: 'صدای تق‌تق از جلوبندی هنگام عبور از دست‌انداز', initialCheck: 'لقی در سیبک فرمان راست و فرسودگی لنت‌های جلو',
      mechanicNotes: 'سیبک‌های فرمان تعویض شد و جلوبندی بازرسی نهایی شد.', technicianId: techId, createdBy: receptionId,
      estimatedDelivery: at(0, 14, 0), status: 'delivered', closedAt: at(0, 13, 20), laborFee: 100000, discount: 50000,
      services: [S('بررسی جلوبندی'), S('تعویض سیبک')], parts: [P('سیبک فرمان', 2)],
      invoice: { date: today, createdAt: at(0, 13, 25), createdBy: accountantId, payments: [{ amount: 2050000, method: 'cash', paidAt: at(0, 13, 40) }] }
    });

    // B) دیروز پذیرش، آماده تحویل، فاکتور با پرداخت جزئی امروز
    insertWorkOrder(d, {
      vehicleId: vehicleIds[1], customerId: customerIds[1], receivedAt: at(-1, 9, 30), mileage: 126000,
      complaint: 'سرویس دوره‌ای و تعویض روغن و فیلترها', initialCheck: 'روغن موتور کاملاً کثیف، فیلتر روغن مسدود',
      mechanicNotes: 'روغن و فیلتر روغن تعویض شد. فیلتر هوا سالم است.', technicianId: techId, createdBy: receptionId,
      estimatedDelivery: at(0, 12, 0), status: 'ready',
      services: [S('سرویس دوره‌ای'), S('تعویض روغن موتور'), S('تعویض فیلتر روغن')], parts: [P('روغن موتور ۴ لیتری', 1), P('فیلتر روغن', 1)],
      invoice: { date: today, createdAt: at(0, 10, 10), createdBy: accountantId, payments: [{ amount: 1500000, method: 'card', paidAt: at(0, 10, 30), reference: '۱۲۴۵۸۹' }] }
    });

    // C) در حال تعمیر
    insertWorkOrder(d, {
      vehicleId: vehicleIds[2], customerId: customerIds[2], receivedAt: at(-2, 11, 0), mileage: 198000,
      complaint: 'گیربکس در دنده دو تقه می‌زند و بوی سوختگی دارد', initialCheck: 'روغن گیربکس کم و سوخته، نیاز به بازکردن گیربکس',
      mechanicNotes: 'در حال باز کردن گیربکس برای بررسی سینکرومک‌ها.', technicianId: techId, createdBy: receptionId,
      estimatedDelivery: at(2, 17, 0), status: 'in_progress',
      services: [S('تعمیر گیربکس'), S('بررسی تسمه‌ها')], parts: [P('روغن گیربکس ۴ لیتری', 1)]
    });

    // D) در انتظار قطعه
    insertWorkOrder(d, {
      vehicleId: vehicleIds[3], customerId: customerIds[3], receivedAt: at(-4, 10, 0), mileage: 61000,
      complaint: 'صدای ضربه از جلوی خودرو و لرزش فرمان در سرعت بالا', initialCheck: 'کمک‌فنرهای جلو نشتی دارند و نیاز به تعویض است',
      mechanicNotes: 'کمک‌فنرهای جلو سفارش داده شد؛ منتظر تأمین قطعه.', technicianId: techId, createdBy: receptionId,
      estimatedDelivery: at(3, 16, 0), status: 'waiting_part',
      services: [S('بررسی جلوبندی'), S('تعویض کمک‌فنر', 2)], parts: [P('کمک‌فنر جلو', 2)]
    });

    // E) تحویل‌شده ۹ روز پیش، پرداخت انتقالی
    insertWorkOrder(d, {
      vehicleId: vehicleIds[4], customerId: customerIds[4], receivedAt: at(-9, 8, 45), mileage: 23500,
      complaint: 'سرویس کامل ۲۰ هزار کیلومتری', initialCheck: 'لنت‌های جلو حدود ۳۰٪ باقی مانده، فیلتر هوا کثیف',
      mechanicNotes: 'سرویس کامل انجام شد و لنت‌های جلو تعویض شد.', technicianId: techId, createdBy: receptionId,
      estimatedDelivery: at(-9, 15, 0), status: 'delivered', closedAt: at(-9, 15, 30), discount: 40000,
      services: [S('سرویس دوره‌ای'), S('تعویض فیلتر هوا'), S('بررسی دیسک ترمز')], parts: [P('فیلتر هوا', 1), P('لنت ترمز جلو', 1)],
      invoice: { date: addDays(today, -9), createdAt: at(-9, 15, 35), createdBy: accountantId, payments: [{ amount: 3500000, method: 'transfer', paidAt: at(-9, 16, 0), reference: 'TRX-88412' }] }
    });

    // F) تحویل‌شده ۲۰ روز پیش
    insertWorkOrder(d, {
      vehicleId: vehicleIds[0], customerId: customerIds[0], receivedAt: at(-20, 14, 0), mileage: 82100,
      complaint: 'چراغ جلو سمت چپ ضعیف شده و چراغ چک روشن است', initialCheck: 'لامپ H7 سوخته و خطای سنسور اکسیژن در دیاگ',
      mechanicNotes: 'لامپ تعویض و خطای دیاگ بررسی شد.', technicianId: techId, createdBy: receptionId,
      estimatedDelivery: at(-20, 17, 0), status: 'delivered', closedAt: at(-20, 17, 10),
      services: [S('دیاگ خودرو'), S('بررسی سیستم روشنایی')], parts: [P('لامپ هدلایت H7', 1)],
      invoice: { date: addDays(today, -20), createdAt: at(-20, 17, 15), createdBy: accountantId, payments: [{ amount: 1250000, method: 'cash', paidAt: at(-20, 17, 20) }] }
    });

    // G) تحویل‌شده ۳۸ روز پیش
    insertWorkOrder(d, {
      vehicleId: vehicleIds[2], customerId: customerIds[2], receivedAt: at(-38, 9, 0), mileage: 191500,
      complaint: 'صدای جیغ هنگام ترمز گرفتن', initialCheck: 'لنت‌های جلو به انتهای عمر رسیده‌اند',
      mechanicNotes: 'لنت‌های جلو تعویض و دیسک‌ها بررسی شد.', technicianId: techId, createdBy: receptionId,
      estimatedDelivery: at(-38, 12, 0), status: 'delivered', closedAt: at(-38, 12, 15),
      services: [S('تعویض لنت'), S('بررسی دیسک ترمز')], parts: [P('لنت ترمز جلو', 1)],
      invoice: { date: addDays(today, -38), createdAt: at(-38, 12, 20), createdBy: accountantId, payments: [{ amount: 2050000, method: 'cash', paidAt: at(-38, 12, 25) }] }
    });

    // H) در انتظار تأیید مشتری (دیروز)
    insertWorkOrder(d, {
      vehicleId: vehicleIds[4], customerId: customerIds[4], receivedAt: at(-1, 16, 0), mileage: 23900,
      complaint: 'کولر خودرو خنک نمی‌کند', initialCheck: 'گاز کولر کم است و فیلتر کابین کثیف',
      mechanicNotes: 'برآورد هزینه شارژ گاز و سرویس کولر به مشتری اعلام شد.', technicianId: techId, createdBy: receptionId,
      estimatedDelivery: at(1, 12, 0), status: 'waiting_approval',
      services: [S('سرویس کولر'), S('بررسی سیستم تهویه')]
    });

    // I) پذیرش امروز، در انتظار بررسی
    insertWorkOrder(d, {
      vehicleId: vehicleIds[1], customerId: customerIds[1], receivedAt: at(0, 11, 20), mileage: 126050,
      complaint: 'صدای غیرعادی از موتور هنگام روشن شدن', mechanicNotes: '', initialCheck: '',
      technicianId: null, createdBy: receptionId, estimatedDelivery: at(1, 10, 0), status: 'received',
      services: []
    });

    // چک‌لیست تکمیل‌شده برای سفارش A
    const tpl = d.prepare('SELECT * FROM checklist_templates WHERE is_default = 1').get();
    if (tpl) {
      const orderA = d.prepare("SELECT id FROM work_orders WHERE vehicle_id = ? AND is_demo = 1 ORDER BY id ASC LIMIT 1").get(vehicleIds[0]);
      const clId = Number(d.prepare(`INSERT INTO work_order_checklists (work_order_id, template_id, template_name, completed_by, completed_at, created_at)
        VALUES (?,?,?,?,?,?)`).run(orderA.id, tpl.id, tpl.name, techId, at(0, 10, 5), at(0, 8, 20)).lastInsertRowid);
      const items = d.prepare('SELECT * FROM checklist_template_items WHERE template_id = ? ORDER BY sort_order').all(tpl.id);
      items.forEach((it, i) => {
        let status = 'ok'; let note = '';
        if (it.title.includes('لنت')) { status = 'repair'; note = 'لنت‌های جلو تعویض شد'; }
        if (it.title.includes('جلوبندی')) { status = 'repair'; note = 'سیبک فرمان تعویض شد'; }
        if (it.title.includes('روغن موتور')) { status = 'check'; note = 'سطح روغن کمی پایین‌تر از حد مجاز'; }
        d.prepare('INSERT INTO checklist_results (checklist_id, item_id, title, status, note, sort_order) VALUES (?,?,?,?,?,?)')
          .run(clId, it.id, it.title, status, note, i + 1);
      });
    }

    // سرویس‌های دوره‌ای
    const addRem = d.prepare(`INSERT INTO reminders (vehicle_id, title, last_service_date, last_mileage, next_date, next_mileage, notes, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`);
    addRem.run(vehicleIds[0], 'تعویض روغن موتور', addDays(today, -80), 80000, addDays(today, 5), 87500, 'روغن موتور و فیلتر روغن', now, now);
    addRem.run(vehicleIds[1], 'بررسی سیستم ترمز', addDays(today, -186), 112000, addDays(today, -6), 127000, 'بررسی لنت‌ها و روغن ترمز', now, now);
    addRem.run(vehicleIds[2], 'تعویض تسمه تایم', addDays(today, -400), 120000, addDays(today, 40), 190000, 'تسمه تایم و تسمه دینام', now, now);
    addRem.run(vehicleIds[3], 'سرویس دوره‌ای', addDays(today, -172), 52000, addDays(today, 18), 65000, 'سرویس کامل روغن و فیلترها', now, now);
    addRem.run(vehicleIds[4], 'تعویض فیلتر هوا', addDays(today, -30), 20000, addDays(today, 45), 30000, '', now, now);

    d.prepare("UPDATE settings SET value = '1' WHERE key = 'demo_seeded'").run();
  });
  return true;
}

export function clearDemo() {
  const db = getDb();
  tx((d) => {
    const ids = d.prepare('SELECT id FROM work_orders WHERE is_demo = 1').all().map((r) => r.id);
    for (const id of ids) {
      // موجودی قطعات مصرف‌شده در سفارش‌های نمونه را برمی‌گردانیم
      const used = d.prepare('SELECT part_id, quantity FROM work_order_parts WHERE work_order_id = ? AND part_id IS NOT NULL').all(id);
      for (const u of used) d.prepare('UPDATE parts SET stock = stock + ? WHERE id = ?').run(u.quantity, u.part_id);
      const inv = d.prepare('SELECT id FROM invoices WHERE work_order_id = ?').get(id);
      if (inv) {
        d.prepare('DELETE FROM payments WHERE invoice_id = ?').run(inv.id);
        d.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(inv.id);
        d.prepare('DELETE FROM invoices WHERE id = ?').run(inv.id);
      }
      d.prepare('DELETE FROM work_order_checklists WHERE work_order_id = ?').run(id);
      d.prepare('DELETE FROM work_order_status_history WHERE work_order_id = ?').run(id);
      d.prepare('DELETE FROM work_order_attachments WHERE work_order_id = ?').run(id);
      d.prepare('DELETE FROM work_order_services WHERE work_order_id = ?').run(id);
      d.prepare('DELETE FROM work_order_parts WHERE work_order_id = ?').run(id);
      d.prepare('DELETE FROM work_orders WHERE id = ?').run(id);
    }
    d.prepare('DELETE FROM inventory_movements WHERE work_order_id NOT IN (SELECT id FROM work_orders)').run();
    d.prepare('DELETE FROM reminders WHERE vehicle_id IN (SELECT id FROM vehicles WHERE is_demo = 1)').run();
    d.prepare('DELETE FROM vehicles WHERE is_demo = 1').run();
    d.prepare('DELETE FROM customers WHERE is_demo = 1').run();
    d.prepare("UPDATE settings SET value = 'cleared' WHERE key = 'demo_seeded'").run();
  });
}

export function totalsOfOrder(db, orderId) {
  const s = db.prepare('SELECT COALESCE(SUM(unit_price * quantity),0) AS v FROM work_order_services WHERE work_order_id = ?').get(orderId).v;
  const p = db.prepare('SELECT COALESCE(SUM(unit_price * quantity),0) AS v FROM work_order_parts WHERE work_order_id = ?').get(orderId).v;
  return { servicesTotal: toNum(s), partsTotal: toNum(p) };
}
