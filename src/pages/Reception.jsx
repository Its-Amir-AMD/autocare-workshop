import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  PlusCircle, Search, Car, UserPlus, ArrowLeft, ArrowRight, Check, Trash2, Wrench, ClipboardList,
  CalendarDays, User, Phone, Gauge, AlertTriangle, Info, X, Users
} from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Card, PageHeader, SearchBox, Loading, EmptyState, Badge, Field, FormError } from '../components/ui.jsx';
import { cx, enDigits, faDate, faNum, isoToLocalInput, localInputToIso, money, FUEL_TYPES, vehicleName, WO_STATUS, toNum } from '../utils.js';

const defaultEta = () => isoToLocalInput(new Date(Date.now() + 4 * 3600 * 1000).toISOString());

export default function Reception() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { hasPerm } = useAuth();
  const toast = useToast();

  const [step, setStep] = useState(1);
  const [initLoading, setInitLoading] = useState(true);
  const [q, setQ] = useState('');
  const [searching, setSearching] = useState(false);
  const [recent, setRecent] = useState([]);
  const [results, setResults] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [services, setServices] = useState([]);
  const [technicians, setTechnicians] = useState([]);

  const [selected, setSelected] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [ownerMode, setOwnerMode] = useState('new');
  const [newCustomerId, setNewCustomerId] = useState('');
  const [newOwner, setNewOwner] = useState({ full_name: '', phone: '' });
  const [newVehicle, setNewVehicle] = useState({ plate: '', brand: '', model: '', trim: '', year: '', color: '', fuel_type: 'بنزین', mileage: '', vin: '', engine_no: '' });

  const [form, setForm] = useState({ mileage: '', complaint: '', initial_check: '', technician_id: '', estimated_delivery: defaultEta(), services: [] });
  const [svcPick, setSvcPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([
      api('/customers?limit=300&sort=c.full_name&dir=asc'),
      api('/services'),
      api('/users/options'),
      api('/vehicles?limit=5&sort=v.created_at&dir=desc')
    ]).then(([cs, ss, ts, vs]) => {
      if (!alive) return;
      setCustomers(cs.items);
      setServices(ss.items.filter((s) => s.active !== 0));
      setTechnicians(ts.items);
      setRecent(vs.items);
    }).catch((e) => toast.error(errMsg(e))).finally(() => { if (alive) setInitLoading(false); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const vid = searchParams.get('vehicle');
    if (!vid) return;
    api(`/vehicles/${vid}`).then((v) => {
      setSelected(v);
      setForm((f) => ({ ...f, mileage: String(v.mileage ?? 0), services: [] }));
      setStep(2);
    }).catch((e) => toast.error(errMsg(e)));
  }, [searchParams]);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setResults([]); setSearching(false); return undefined; }
    setSearching(true);
    const timer = setTimeout(() => {
      api(`/vehicles?q=${encodeURIComponent(query)}&limit=8&sort=v.created_at&dir=desc`)
        .then((d) => { setResults(d.items); setSearching(false); })
        .catch((e) => { toast.error(errMsg(e)); setSearching(false); });
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  const shown = q.trim().length >= 2 ? results : recent;

  const chooseVehicle = (v) => {
    setError('');
    setSelected(v);
    setForm((f) => ({ ...f, mileage: String(v.mileage ?? 0), services: [], error: '' }));
    setStep(2);
  };

  const openNew = () => {
    setError('');
    setShowNew(true);
    if (q.trim() && !newVehicle.plate) setNewVehicle((v) => ({ ...v, plate: q.trim() }));
  };

  const createVehicle = async (e) => {
    e?.preventDefault();
    setError('');
    const plate = newVehicle.plate.replace(/\s+/g, ' ').trim();
    if (plate.length < 3) { setError('شماره پلاک خودرو را وارد کنید.'); return; }
    if (!newVehicle.brand.trim() || !newVehicle.model.trim()) { setError('برند و مدل خودرو را وارد کنید.'); return; }
    if (ownerMode === 'new' && newOwner.full_name.trim().length < 2) { setError('نام و نام خانوادگی مشتری جدید را وارد کنید.'); return; }
    if (ownerMode === 'existing' && !newCustomerId) { setError('مشتری مالک خودرو را انتخاب کنید.'); return; }
    setBusy(true);
    try {
      // بررسی تکراری‌بودن پلاک پیش از ایجاد مشتری تا اطلاعات ناقص ثبت نشود
      const check = await api(`/vehicles?q=${encodeURIComponent(plate)}&limit=50`);
      const dup = check.items.find((v) => v.plate.replace(/\s+/g, ' ').trim().toLowerCase() === plate.toLowerCase());
      if (dup) {
        setError(`خودرویی با این شماره پلاک قبلاً ثبت شده است (پرونده شماره ${faNum(dup.id)} — ${dup.customer_name}). آن را از فهرست جست‌وجو انتخاب کنید.`);
        setBusy(false);
        return;
      }
      let customerId = Number(newCustomerId);
      let owner = customers.find((c) => c.id === customerId);
      if (ownerMode === 'new') {
        const c = await api('/customers', { method: 'POST', body: { full_name: newOwner.full_name.trim(), phone: newOwner.phone.trim() } });
        customerId = c.id;
        owner = c;
        setCustomers((list) => [...list, c]);
      }
      const v = await api('/vehicles', { method: 'POST', body: { ...newVehicle, plate, customer_id: customerId, fuel_type: newVehicle.fuel_type || 'بنزین', mileage: newVehicle.mileage === '' ? 0 : newVehicle.mileage } });
      const sel = { ...v, customer_name: owner?.full_name || '', customer_phone: owner?.phone || '' };
      toast.success('پرونده خودرو با موفقیت ایجاد شد. اطلاعات پذیرش را کامل کنید.');
      setSelected(sel);
      setForm((f) => ({ ...f, mileage: String(v.mileage ?? 0), services: [] }));
      setShowNew(false);
      setStep(2);
    } catch (err) {
      setError(errMsg(err));
    } finally { setBusy(false); }
  };

  const addService = () => {
    const svc = services.find((s) => s.id === Number(svcPick));
    if (!svc) return;
    setForm((f) => ({ ...f, services: [...f.services, { service_id: svc.id, name: svc.name, unit_price: svc.base_price, quantity: 1 }] }));
    setSvcPick('');
  };
  const updateService = (idx, key, value) => setForm((f) => ({ ...f, services: f.services.map((s, i) => i === idx ? { ...s, [key]: value } : s) }));
  const removeService = (idx) => setForm((f) => ({ ...f, services: f.services.filter((_, i) => i !== idx) }));

  const servicesTotal = useMemo(() => form.services.reduce((s, x) => s + toNum(x.unit_price) * toNum(x.quantity), 0), [form.services]);

  const submitOrder = async (e) => {
    e?.preventDefault();
    setError('');
    if (!selected) return;
    const mileage = toNum(form.mileage);
    if (form.mileage === '' || mileage < 0) { setError('کیلومتر خودرو هنگام پذیرش را وارد کنید.'); return; }
    if (mileage < (selected.mileage || 0)) { setError(`کیلومتر پذیرش نمی‌تواند کمتر از کیلومتر فعلی خودرو (${faNum(selected.mileage)} کیلومتر) باشد.`); return; }
    if (form.complaint.trim().length < 2) { setError('شرح مشکل اعلام‌شده توسط مشتری را وارد کنید.'); return; }
    setBusy(true);
    try {
      const order = await api('/work-orders', {
        method: 'POST',
        body: {
          vehicle_id: selected.id,
          customer_id: selected.customer_id,
          mileage,
          customer_complaint: form.complaint,
          initial_check: form.initial_check,
          technician_id: form.technician_id || null,
          estimated_delivery: localInputToIso(form.estimated_delivery),
          services: form.services.map((s) => ({ service_id: s.service_id, name: s.name, unit_price: toNum(s.unit_price), quantity: toNum(s.quantity) || 1 }))
        }
      });
      toast.success(`سفارش ${order.order_no} با موفقیت ثبت شد.`);
      navigate(`/work-orders/${order.id}`);
    } catch (err) {
      setError(errMsg(err));
    } finally { setBusy(false); }
  };

  const setV = (k, v) => setNewVehicle((f) => ({ ...f, [k]: v }));

  const VehicleRow = ({ v }) => (
    <button type="button" className="choice-card" onClick={() => chooseVehicle(v)}>
      <div className="hero-avatar" style={{ width: 46, height: 46, flexBasis: 46, borderRadius: 13 }}>
        {v.image_url ? <img src={v.image_url} alt="" /> : <Car size={20} />}
      </div>
      <div className="grow">
        <div className="row wrap" style={{ gap: 6 }}>
          <span className="plate" style={{ fontSize: 13.5 }}>{v.plate}</span>
          <Badge tone="orange">{vehicleName(v)}</Badge>
          {v.year && <Badge tone="slate">{v.year}</Badge>}
        </div>
        <div className="cell-sub" style={{ marginTop: 3 }}>
          <User size={12} /> {v.customer_name || 'بدون مالک'} {v.customer_phone ? `· ${v.customer_phone}` : ''} · کیلومتر {faNum(v.mileage)}
          {v.last_visit ? ` · آخرین مراجعه: ${faDate(v.last_visit)}` : ''}
        </div>
      </div>
      <span className="btn btn-sm btn-primary">انتخاب <ArrowLeft size={14} /></span>
    </button>
  );

  return (
    <div>
      <PageHeader
        title="پذیرش خودرو و ثبت سفارش تعمیر"
        subtitle="ابتدا خودرو را با پلاک، شاسی یا نام مالک جست‌وجو کنید؛ اگر پرونده دارد همان باز می‌شود، در غیر این صورت پرونده جدید ایجاد کنید."
        icon={PlusCircle}
        actions={<Link to="/work-orders" className="btn btn-secondary"><ClipboardList size={16} /> سفارش‌های تعمیر</Link>}
      />

      <div className="steps">
        <div className={cx('step', step === 1 && 'active', step > 1 && 'done')}>
          <span className="step-num">{step > 1 ? <Check size={14} /> : faNum(1)}</span> یافتن یا ایجاد پرونده خودرو
        </div>
        <div className="step-sep" />
        <div className={cx('step', step === 2 && 'active')}>
          <span className="step-num">{faNum(2)}</span> ثبت اطلاعات پذیرش و سفارش تعمیر
        </div>
      </div>

      {step === 1 && (
        initLoading ? <Card><Loading label="در حال آماده‌سازی…" /></Card> : (
          <div className="stack">
            <Card title="جست‌وجوی خودرو در پرونده‌ها" subtitle="شماره پلاک، شماره شاسی، برند، مدل، نام مالک یا شماره تماس را وارد کنید.">
              <div className="toolbar" style={{ marginBottom: 12 }}>
                <SearchBox value={q} onChange={(v) => setQ(v)} placeholder="مثلاً ۱۲ ب ۳۴۵ ایران ۷۸ یا نام مالک…" className="grow" />
                <button type="button" className="btn btn-primary" onClick={openNew}><UserPlus size={16} /> ثبت مشتری و خودروی جدید</button>
              </div>
              <div className="row-between" style={{ marginBottom: 9 }}>
                <span className="muted small">{q.trim().length >= 2 ? `نتایج جست‌وجو برای «${q.trim()}»` : 'آخرین خودروهای ثبت‌شده'}</span>
                {searching && <span className="muted small">در حال جست‌وجو…</span>}
              </div>
              {shown.length === 0 && !searching ? (
                <EmptyState icon={Car} title={q.trim().length >= 2 ? 'خودرویی با این مشخصات پیدا نشد' : 'هنوز خودرویی ثبت نشده است'}
                  desc={q.trim().length >= 2 ? 'اگر این خودرو اولین بار است که مراجعه می‌کند، پرونده جدید برای آن بسازید.' : 'برای شروع، مشتری و خودروی جدید را ثبت کنید.'}
                  action={<button type="button" className="btn btn-primary" onClick={openNew}><UserPlus size={16} /> ثبت مشتری و خودروی جدید</button>} />
              ) : (
                <div className="choice-list">{shown.map((v) => <VehicleRow key={v.id} v={v} />)}</div>
              )}
            </Card>

            {showNew && (
              <Card title="ایجاد پرونده خودرو جدید" subtitle="ابتدا مشخصات خودرو و سپس مالک آن را وارد کنید؛ یک پرونده دیجیتال دائمی برای خودرو ساخته می‌شود."
                action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => { setShowNew(false); setError(''); }}><X size={15} /> بستن</button>}>
                <form onSubmit={createVehicle}>
                  <div className="form-grid cols-3">
                    <div className="form-section-title"><Car size={15} /> مشخصات خودرو</div>
                    <Field label="شماره پلاک" required>
                      <input className="input" value={newVehicle.plate} onChange={(e) => setV('plate', e.target.value)} placeholder="۱۲ ب ۳۴۵ ایران ۷۸" style={{ fontWeight: 700 }} />
                    </Field>
                    <Field label="برند" required>
                      <input className="input" list="reception-brands" value={newVehicle.brand} onChange={(e) => setV('brand', e.target.value)} placeholder="پژو، سایپا، ایران خودرو…" />
                      <datalist id="reception-brands"><option value="پژو" /><option value="سایپا" /><option value="ایران خودرو" /><option value="تویوتا" /><option value="هیوندای" /><option value="کیا" /><option value="رنو" /><option value="MVM" /><option value="چری" /></datalist>
                    </Field>
                    <Field label="مدل" required>
                      <input className="input" value={newVehicle.model} onChange={(e) => setV('model', e.target.value)} placeholder="206، پراید، سمند…" />
                    </Field>
                    <Field label="تیپ">
                      <input className="input" value={newVehicle.trim} onChange={(e) => setV('trim', e.target.value)} placeholder="تیپ ۵، LX…" />
                    </Field>
                    <Field label="سال تولید">
                      <input className="input" value={newVehicle.year} onChange={(e) => setV('year', e.target.value)} placeholder="۱۳۹۷" />
                    </Field>
                    <Field label="رنگ">
                      <input className="input" value={newVehicle.color} onChange={(e) => setV('color', e.target.value)} placeholder="سفید" />
                    </Field>
                    <Field label="نوع سوخت">
                      <select className="input" value={newVehicle.fuel_type} onChange={(e) => setV('fuel_type', e.target.value)}>
                        {FUEL_TYPES.map((f) => <option key={f} value={f}>{f}</option>)}
                      </select>
                    </Field>
                    <Field label="کیلومتر فعلی" required>
                      <input className="input" type="number" min="0" value={newVehicle.mileage} onChange={(e) => setV('mileage', e.target.value)} placeholder="۰" />
                    </Field>
                    <Field label="شماره شاسی (VIN)">
                      <input className="input" value={newVehicle.vin} onChange={(e) => setV('vin', e.target.value)} placeholder="IRABCD…" dir="ltr" style={{ textAlign: 'right' }} />
                    </Field>
                    <Field label="شماره موتور">
                      <input className="input" value={newVehicle.engine_no} onChange={(e) => setV('engine_no', e.target.value)} placeholder="TU5-…" dir="ltr" style={{ textAlign: 'right' }} />
                    </Field>

                    <div className="form-section-title"><Users size={15} /> مالک خودرو</div>
                    <div className="span-2" style={{ gridColumn: '1 / -1' }}>
                      <div className="seg" style={{ marginBottom: 10 }}>
                        <button type="button" className={ownerMode === 'new' ? 'active' : ''} onClick={() => { setOwnerMode('new'); setError(''); }}><UserPlus size={14} /> مشتری جدید</button>
                        <button type="button" className={ownerMode === 'existing' ? 'active' : ''} onClick={() => { setOwnerMode('existing'); setError(''); }}><Users size={14} /> انتخاب از مشتریان موجود</button>
                      </div>
                      {ownerMode === 'new' ? (
                        <div className="form-grid">
                          <Field label="نام و نام خانوادگی مالک" required>
                            <input className="input" value={newOwner.full_name} onChange={(e) => setNewOwner((o) => ({ ...o, full_name: e.target.value }))} placeholder="مثلاً رضا محمدی" />
                          </Field>
                          <Field label="شماره تماس مالک">
                            <input className="input" value={newOwner.phone} onChange={(e) => setNewOwner((o) => ({ ...o, phone: e.target.value }))} placeholder="۰۹۱۲۱۲۳۴۵۶۷" inputMode="tel" dir="ltr" style={{ textAlign: 'right' }} />
                          </Field>
                        </div>
                      ) : (
                        <Field label="مشتری مالک خودرو" required>
                          <select className="input" value={newCustomerId} onChange={(e) => setNewCustomerId(e.target.value)}>
                            <option value="">— انتخاب مشتری —</option>
                            {customers.map((c) => <option key={c.id} value={c.id}>{c.full_name}{c.phone ? ` — ${c.phone}` : ''}</option>)}
                          </select>
                        </Field>
                      )}
                    </div>
                    {error && <div style={{ gridColumn: '1 / -1' }}><FormError>{error}</FormError></div>}
                    <div className="row wrap" style={{ gridColumn: '1 / -1', marginTop: 4 }}>
                      <button type="submit" className="btn btn-primary" disabled={busy}><Check size={16} /> {busy ? 'در حال ایجاد پرونده…' : 'ایجاد پرونده و ادامه پذیرش'}</button>
                      <button type="button" className="btn btn-secondary" onClick={() => { setShowNew(false); setError(''); }}>انصراف</button>
                    </div>
                  </div>
                </form>
              </Card>
            )}
          </div>
        )
      )}

      {step === 2 && selected && (
        <form onSubmit={submitOrder}>
          <div className="detail-grid">
            <div className="stack">
              <Card title="اطلاعات پذیرش خودرو" subtitle="اطلاعات مشکل اعلام‌شده و بررسی اولیه را دقیق ثبت کنید.">
                <div className="form-grid">
                  <Field label="کیلومتر خودرو هنگام پذیرش" required hint={`کیلومتر فعلی پرونده: ${faNum(selected.mileage)} کیلومتر`}>
                    <input className="input" type="number" min={selected.mileage || 0} value={form.mileage} onChange={(e) => setForm((f) => ({ ...f, mileage: e.target.value }))} placeholder="مثلاً ۸۴۵۰۰" />
                  </Field>
                  <Field label="مسئول انجام تعمیرات" hint="می‌توانید بعداً نیز تعیین کنید.">
                    <select className="input" value={form.technician_id} onChange={(e) => setForm((f) => ({ ...f, technician_id: e.target.value }))}>
                      <option value="">— تعیین‌نشده —</option>
                      {technicians.map((t) => <option key={t.id} value={t.id}>{t.full_name} ({t.role_name})</option>)}
                    </select>
                  </Field>
                  <Field label="شرح مشکل اعلام‌شده توسط مشتری" required className="span-2">
                    <textarea className="input" rows={3} value={form.complaint} onChange={(e) => setForm((f) => ({ ...f, complaint: e.target.value }))} placeholder="مثلاً صدای غیرعادی از جلوبندی هنگام عبور از دست‌انداز…" autoFocus />
                  </Field>
                  <Field label="بررسی اولیه خودرو" className="span-2" hint="مشاهدات اولیه پذیرش‌کننده یا تعمیرکار">
                    <textarea className="input" rows={2} value={form.initial_check} onChange={(e) => setForm((f) => ({ ...f, initial_check: e.target.value }))} placeholder="مشاهدات ظاهری، وضعیت روغن، لاستیک‌ها و…" />
                  </Field>
                  <Field label="زمان تقریبی تحویل" className="span-2">
                    <input className="input" type="datetime-local" value={form.estimated_delivery} onChange={(e) => setForm((f) => ({ ...f, estimated_delivery: e.target.value }))} />
                  </Field>
                </div>
              </Card>

              <Card title="خدمات موردنیاز (اختیاری)" subtitle="می‌توانید هنگام پذیرش، خدمات درخواستی را اضافه کنید. قطعات و سایر خدمات را بعداً از صفحه سفارش ثبت نمایید.">
                <div className="add-line" style={{ marginTop: 0 }}>
                  <Field label="افزودن خدمت از فهرست">
                    <select className="input" value={svcPick} onChange={(e) => setSvcPick(e.target.value)}>
                      <option value="">— انتخاب خدمت —</option>
                      {services.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.category_name || 'بدون دسته'}) — {faNum(s.base_price)} تومان</option>)}
                    </select>
                  </Field>
                  <button type="button" className="btn btn-secondary" onClick={addService} disabled={!svcPick}><PlusCircle size={15} /> افزودن</button>
                </div>
                {form.services.length > 0 && (
                  <div className="table-wrap mt-2">
                    <table className="tbl">
                      <thead><tr><th>خدمت</th><th>مبلغ (تومان)</th><th>تعداد</th><th>جمع</th><th></th></tr></thead>
                      <tbody>
                        {form.services.map((s, idx) => (
                          <tr key={idx}>
                            <td><div className="cell-main">{s.name}</div></td>
                            <td><input className="input input-sm num-in" type="number" min="0" style={{ width: 110 }} value={s.unit_price} onChange={(e) => updateService(idx, 'unit_price', e.target.value)} /></td>
                            <td><input className="input input-sm num-in" type="number" min="0.5" step="0.5" style={{ width: 66 }} value={s.quantity} onChange={(e) => updateService(idx, 'quantity', e.target.value)} /></td>
                            <td className="num cell-main">{money(toNum(s.unit_price) * toNum(s.quantity))}</td>
                            <td><button type="button" className="btn btn-sm btn-danger-soft" onClick={() => removeService(idx)} aria-label="حذف"><Trash2 size={14} /></button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className="notice notice-slate mt-2"><Info size={15} /><span>پس از ثبت سفارش، می‌توانید چک‌لیست بازرسی را تکمیل کنید، قطعات مصرفی را از انبار اضافه نمایید و در پایان فاکتور صادر کنید.</span></div>
              </Card>
            </div>

            <div className="stack">
              <Card title="خودرو انتخاب‌شده" action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => { setStep(1); setError(''); }}>تغییر خودرو</button>}>
                <div className="row" style={{ gap: 11 }}>
                  <div className="hero-avatar" style={{ width: 50, height: 50, flexBasis: 50, borderRadius: 14 }}>
                    {selected.image_url ? <img src={selected.image_url} alt="" /> : <Car size={22} />}
                  </div>
                  <div>
                    <div className="plate" style={{ fontSize: 15 }}>{selected.plate}</div>
                    <div className="cell-sub">{vehicleName(selected)} {selected.year ? `· ${selected.year}` : ''}</div>
                  </div>
                </div>
                <div className="divider" />
                <div className="dl" style={{ gridTemplateColumns: '1fr' }}>
                  <div className="dl-item"><dt>مالک خودرو</dt><dd>{selected.customer_name} {selected.customer_phone ? `— ${selected.customer_phone}` : ''}</dd></div>
                  <div className="dl-item"><dt>کیلومتر فعلی پرونده</dt><dd>{faNum(selected.mileage)} کیلومتر</dd></div>
                  {selected.last_visit && <div className="dl-item"><dt>آخرین مراجعه</dt><dd>{faDate(selected.last_visit)}</dd></div>}
                </div>
                <Link to={`/vehicles/${selected.id}`} target="_blank" className="btn btn-secondary btn-sm btn-block mt-2"><Car size={14} /> مشاهده پرونده کامل خودرو</Link>
              </Card>

              <Card title="خلاصه پذیرش">
                <div className="summary-line"><span>کیلومتر پذیرش</span><b>{form.mileage !== '' ? `${faNum(form.mileage)} کیلومتر` : '—'}</b></div>
                <div className="summary-line"><span>تعداد خدمات انتخاب‌شده</span><b>{faNum(form.services.length)} خدمت</b></div>
                <div className="summary-line"><span>برآورد خدمات</span><b>{money(servicesTotal)}</b></div>
                <div className="summary-line total"><span>برآورد اولیه</span><b>{money(servicesTotal)}</b></div>
                <div className="muted small" style={{ marginTop: 8, lineHeight: 1.9 }}>مبلغ نهایی پس از ثبت قطعات، اجرت و تخفیف در فاکتور مشخص می‌شود. مالیات بر اساس تنظیمات تعمیرگاه اعمال خواهد شد.</div>
                {error && <div style={{ marginTop: 12 }}><FormError>{error}</FormError></div>}
                <button type="submit" className="btn btn-primary btn-lg btn-block mt-2" disabled={busy}><Check size={17} /> {busy ? 'در حال ثبت سفارش…' : 'ثبت سفارش تعمیر و ورود به جزئیات'}</button>
                <button type="button" className="btn btn-ghost btn-block mt-1" onClick={() => { setStep(1); setError(''); }}><ArrowRight size={15} /> بازگشت و تغییر خودرو</button>
              </Card>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
