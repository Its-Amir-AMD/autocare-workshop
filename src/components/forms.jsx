import React, { useEffect, useState } from 'react';
import { UserPlus, Car, BellRing, CheckCircle2 } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useToast } from '../context.jsx';
import { Modal, Field, JalaliDateInput, FormError } from './ui.jsx';
import { addMonthsIso, todayIso, toNum, FUEL_TYPES, vehicleName } from '../utils.js';

/* ==================== مشتری ==================== */
export function CustomerModal({ open, onClose, customer, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ full_name: '', phone: '', address: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const editing = !!customer?.id;

  useEffect(() => {
    if (!open) return;
    setError('');
    setForm({
      full_name: customer?.full_name || '', phone: customer?.phone || '',
      address: customer?.address || '', notes: customer?.notes || ''
    });
  }, [open, customer]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e?.preventDefault();
    setError('');
    if (form.full_name.trim().length < 2) { setError('نام و نام خانوادگی مشتری را کامل وارد کنید.'); return; }
    setBusy(true);
    try {
      const saved = editing
        ? await api(`/customers/${customer.id}`, { method: 'PUT', body: form })
        : await api('/customers', { method: 'POST', body: form });
      toast.success(editing ? 'اطلاعات مشتری به‌روزرسانی شد.' : 'مشتری جدید ثبت شد.');
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setError(errMsg(err));
    } finally { setBusy(false); }
  };

  return (
    <Modal
      open={open} onClose={onClose}
      title={editing ? 'ویرایش اطلاعات مشتری' : 'ثبت مشتری جدید'}
      subtitle={editing ? `کد مشتری: ${customer.id}` : 'با ثبت مشتری می‌توانید خودروهای او را به پرونده اضافه کنید.'}
      footer={(
        <>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}><UserPlus size={15} /> {busy ? 'در حال ذخیره…' : editing ? 'ذخیره تغییرات' : 'ثبت مشتری'}</button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>انصراف</button>
        </>
      )}
    >
      <form className="form-grid" onSubmit={submit}>
        <Field label="نام و نام خانوادگی" required>
          <input className="input" value={form.full_name} onChange={(e) => set('full_name', e.target.value)} placeholder="مثلاً رضا محمدی" autoFocus />
        </Field>
        <Field label="شماره تماس" hint="شماره موبایل یا تلفن ثابت">
          <input className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="۰۹۱۲۱۲۳۴۵۶۷" inputMode="tel" dir="ltr" style={{ textAlign: 'right' }} />
        </Field>
        <Field label="آدرس" className="span-2">
          <textarea className="input" rows={2} value={form.address} onChange={(e) => set('address', e.target.value)} placeholder="آدرس محل سکونت یا کار مشتری" />
        </Field>
        <Field label="توضیحات" className="span-2">
          <textarea className="input" rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="یادداشت‌های مفید درباره مشتری" />
        </Field>
        {error && <div className="span-2"><FormError>{error}</FormError></div>}
        <button type="submit" style={{ display: 'none' }} aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

/* ==================== خودرو ==================== */
export function VehicleModal({ open, onClose, vehicle, customerId, ownerName, onSaved }) {
  const toast = useToast();
  const editing = !!vehicle?.id;
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({
    plate: '', brand: '', model: '', trim: '', year: '', color: '', fuel_type: 'بنزین', mileage: '', vin: '', engine_no: '', notes: '', customer_id: ''
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setForm({
      plate: vehicle?.plate || '', brand: vehicle?.brand || '', model: vehicle?.model || '', trim: vehicle?.trim || '',
      year: vehicle?.year ? String(vehicle.year).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)) : '',
      color: vehicle?.color || '', fuel_type: vehicle?.fuel_type || 'بنزین', mileage: vehicle?.mileage ?? '',
      vin: vehicle?.vin || '', engine_no: vehicle?.engine_no || '', notes: vehicle?.notes || '',
      customer_id: vehicle?.customer_id || customerId || ''
    });
  }, [open, vehicle, customerId]);

  useEffect(() => {
    if (!open || customerId) return;
    api('/customers?limit=200&sort=c.full_name&dir=asc')
      .then((d) => setCustomers(d.items))
      .catch((e) => toast.error(errMsg(e)));
  }, [open, customerId]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e?.preventDefault();
    setError('');
    if (form.plate.trim().length < 3) { setError('شماره پلاک خودرو را وارد کنید.'); return; }
    if (!form.brand.trim() || !form.model.trim()) { setError('برند و مدل خودرو را وارد کنید.'); return; }
    if (!customerId && !form.customer_id) { setError('مالک خودرو را انتخاب کنید.'); return; }
    setBusy(true);
    try {
      const body = { ...form, customer_id: customerId || form.customer_id };
      const saved = editing
        ? await api(`/vehicles/${vehicle.id}`, { method: 'PUT', body })
        : await api('/vehicles', { method: 'POST', body });
      toast.success(editing ? 'اطلاعات خودرو به‌روزرسانی شد.' : 'پرونده خودرو با موفقیت ایجاد شد.');
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setError(errMsg(err));
    } finally { setBusy(false); }
  };

  return (
    <Modal
      open={open} onClose={onClose} size="lg"
      title={editing ? 'ویرایش پرونده خودرو' : 'ثبت خودرو جدید'}
      subtitle={editing ? `پرونده شماره ${vehicle.id} — ${vehicle.plate}` : 'برای خودرو یک پرونده دیجیتال دائمی ایجاد می‌شود.'}
      footer={(
        <>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}><Car size={15} /> {busy ? 'در حال ذخیره…' : editing ? 'ذخیره تغییرات' : 'ایجاد پرونده خودرو'}</button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>انصراف</button>
        </>
      )}
    >
      <form className="form-grid cols-3" onSubmit={submit}>
        <div className="form-section-title">اطلاعات هویتی خودرو</div>
        <Field label="شماره پلاک" required>
          <input className="input" value={form.plate} onChange={(e) => set('plate', e.target.value)} placeholder="۱۲ ب ۳۴۵ ایران ۷۸" style={{ fontWeight: 700 }} />
        </Field>
        <Field label="برند" required>
          <input className="input" value={form.brand} onChange={(e) => set('brand', e.target.value)} placeholder="پژو، سایپا، ایران خودرو…" list="brand-list" />
          <datalist id="brand-list">
            <option value="پژو" /><option value="سایپا" /><option value="ایران خودرو" /><option value="تویوتا" /><option value="هیوندای" /><option value="کیا" /><option value="رنو" /><option value="MVM" /><option value="چری" />
          </datalist>
        </Field>
        <Field label="مدل" required>
          <input className="input" value={form.model} onChange={(e) => set('model', e.target.value)} placeholder="206، پراید، سمند…" />
        </Field>
        <Field label="تیپ">
          <input className="input" value={form.trim} onChange={(e) => set('trim', e.target.value)} placeholder="تیپ ۵، LX، SE…" />
        </Field>
        <Field label="سال تولید">
          <input className="input" value={form.year} onChange={(e) => set('year', e.target.value)} placeholder="۱۳۹۷" inputMode="numeric" />
        </Field>
        <Field label="رنگ">
          <input className="input" value={form.color} onChange={(e) => set('color', e.target.value)} placeholder="سفید، مشکی…" />
        </Field>
        <Field label="نوع سوخت">
          <select className="input" value={form.fuel_type} onChange={(e) => set('fuel_type', e.target.value)}>
            {[...new Set([form.fuel_type, ...FUEL_TYPES])].filter(Boolean).map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </Field>
        <Field label="کیلومتر فعلی" required>
          <input className="input" type="number" min="0" value={form.mileage} onChange={(e) => set('mileage', e.target.value)} placeholder="۰" />
        </Field>
        <Field label="شماره شاسی (VIN)" hint="اختیاری — برای جست‌وجوی سریع‌تر">
          <input className="input" value={form.vin} onChange={(e) => set('vin', e.target.value)} placeholder="IRABCD…" dir="ltr" style={{ textAlign: 'right' }} />
        </Field>
        <Field label="شماره موتور" hint="اختیاری">
          <input className="input" value={form.engine_no} onChange={(e) => set('engine_no', e.target.value)} placeholder="TU5-…" dir="ltr" style={{ textAlign: 'right' }} />
        </Field>
        <div className="form-section-title">مالک و توضیحات</div>
        <Field label="مالک خودرو" required className="span-2">
          {customerId ? (
            <input className="input" value={ownerName || 'مشتری انتخاب‌شده'} readOnly />
          ) : (
            <select className="input" value={form.customer_id} onChange={(e) => set('customer_id', e.target.value)}>
              <option value="">— انتخاب مشتری —</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.full_name}{c.phone ? ` — ${c.phone}` : ''}</option>)}
            </select>
          )}
        </Field>
        <Field label="توضیحات و یادداشت‌ها" className="span-3" style={{ gridColumn: '1 / -1' }}>
          <textarea className="input" rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="هر نکته مهم درباره وضعیت خودرو، سرویس‌های قبلی یا هشدارهای خاص" />
        </Field>
        {error && <div style={{ gridColumn: '1 / -1' }}><FormError>{error}</FormError></div>}
        <button type="submit" style={{ display: 'none' }} aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

/* ==================== سرویس دوره‌ای ==================== */
const REMINDER_TITLES = ['تعویض روغن موتور', 'تعویض فیلترها', 'بررسی جلوبندی', 'بررسی سیستم ترمز', 'سرویس گیربکس', 'بررسی تسمه تایم', 'سرویس کولر', 'تعویض لاستیک‌ها'];

export function ReminderModal({ open, onClose, reminder, mode = 'create', vehicleId, vehicles, onSaved }) {
  const toast = useToast();
  const [list, setList] = useState(vehicles || []);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = todayIso();

  useEffect(() => {
    if (!open) return;
    setError('');
    if (vehicles) { setList(vehicles); return; }
    if (mode === 'create') {
      api('/vehicles?limit=300&sort=v.plate&dir=asc').then((d) => setList(d.items)).catch((e) => toast.error(errMsg(e)));
    }
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    if (mode === 'complete' && reminder) {
      const lm = reminder.last_mileage ?? reminder.vehicle_mileage ?? '';
      setForm({
        vehicle_id: reminder.vehicle_id, title: reminder.title,
        last_service_date: today, last_mileage: lm === '' ? '' : String(lm),
        next_date: reminder.next_date ? addMonthsIso(today, 6) : '',
        next_mileage: reminder.next_mileage !== null && reminder.next_mileage !== undefined ? String(toNum(lm) + 5000) : '',
        notes: reminder.notes || ''
      });
    } else {
      setForm({
        vehicle_id: reminder?.vehicle_id || vehicleId || '', title: reminder?.title || '',
        last_service_date: reminder?.last_service_date || '', last_mileage: reminder?.last_mileage ?? '',
        next_date: reminder?.next_date || '', next_mileage: reminder?.next_mileage ?? '', notes: reminder?.notes || ''
      });
    }
  }, [open, reminder, mode, vehicleId]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const editing = mode === 'edit';

  const submit = async (e) => {
    e?.preventDefault();
    setError('');
    if (mode !== 'complete' && !form.vehicle_id) { setError('خودرو را انتخاب کنید.'); return; }
    if (!form.title?.trim()) { setError('عنوان سرویس دوره‌ای را وارد کنید.'); return; }
    if (!form.next_date && (form.next_mileage === '' || form.next_mileage === undefined || form.next_mileage === null)) {
      setError('حداقل یکی از موارد تاریخ یا کیلومتر سرویس بعدی را مشخص کنید.'); return;
    }
    setBusy(true);
    try {
      if (mode === 'complete') {
        await api(`/reminders/${reminder.id}/complete`, { method: 'POST', body: form });
        toast.success('سرویس انجام‌شده ثبت شد و موعد بعدی به‌روزرسانی گردید.');
      } else if (editing) {
        await api(`/reminders/${reminder.id}`, { method: 'PUT', body: form });
        toast.success('یادآوری سرویس ویرایش شد.');
      } else {
        await api('/reminders', { method: 'POST', body: form });
        toast.success('یادآوری سرویس دوره‌ای ثبت شد.');
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      setError(errMsg(err));
    } finally { setBusy(false); }
  };

  const title = mode === 'complete' ? 'ثبت انجام سرویس دوره‌ای' : editing ? 'ویرایش یادآوری سرویس' : 'افزودن سرویس دوره‌ای';
  return (
    <Modal
      open={open} onClose={onClose} size="lg"
      title={title}
      subtitle={mode === 'complete' ? 'با ثبت انجام سرویس، موعد بعدی را مشخص کنید تا یادآوری بعدی محاسبه شود.' : 'سیستم به‌صورت خودکار سرویس‌های عقب‌افتاده و نزدیک به موعد را شناسایی می‌کند.'}
      footer={(
        <>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}><CheckCircle2 size={15} /> {busy ? 'در حال ذخیره…' : mode === 'complete' ? 'ثبت انجام سرویس' : editing ? 'ذخیره تغییرات' : 'ثبت یادآوری'}</button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>انصراف</button>
        </>
      )}
    >
      <form className="form-grid" onSubmit={submit}>
        {mode !== 'complete' ? (
          <>
            <Field label="خودرو" required className="span-2">
              <select className="input" value={form.vehicle_id || ''} onChange={(e) => set('vehicle_id', e.target.value)}>
                <option value="">— انتخاب خودرو —</option>
                {list.map((v) => <option key={v.id} value={v.id}>{v.plate} — {vehicleName(v)} ({v.customer_name || 'بدون مالک'})</option>)}
              </select>
            </Field>
            <Field label="عنوان سرویس" required className="span-2" hint="می‌توانید عنوان دلخواه وارد کنید یا از پیشنهادها انتخاب نمایید.">
              <input className="input" list="reminder-titles" value={form.title || ''} onChange={(e) => set('title', e.target.value)} placeholder="مثلاً تعویض روغن موتور" />
              <datalist id="reminder-titles">{REMINDER_TITLES.map((t) => <option key={t} value={t} />)}</datalist>
            </Field>
          </>
        ) : (
          <div className="span-2 notice notice-blue"><BellRing size={16} /><span><b>{reminder?.title}</b> — خودرو <span className="plate">{reminder?.plate}</span> ({reminder?.brand} {reminder?.model})، مالک: {reminder?.customer_name}</span></div>
        )}
        <div className="form-section-title">آخرین سرویس انجام‌شده</div>
        <Field label="تاریخ آخرین سرویس" hint="تاریخ شمسی؛ نمونه ۱۴۰۵/۰۵/۱۰">
          <JalaliDateInput value={form.last_service_date || ''} onChange={(v) => set('last_service_date', v)} />
        </Field>
        <Field label="کیلومتر آخرین سرویس">
          <input className="input" type="number" min="0" value={form.last_mileage ?? ''} onChange={(e) => set('last_mileage', e.target.value)} placeholder="مثلاً ۸۴۵۰۰" />
        </Field>
        <div className="form-section-title">موعد سرویس بعدی</div>
        <Field label="تاریخ پیشنهادی سرویس بعدی" hint="در صورت خالی‌بودن، فقط بر اساس کیلومتر یادآوری می‌شود.">
          <JalaliDateInput value={form.next_date || ''} onChange={(v) => set('next_date', v)} />
        </Field>
        <Field label="کیلومتر پیشنهادی سرویس بعدی" hint="در صورت خالی‌بودن، فقط بر اساس تاریخ یادآوری می‌شود.">
          <input className="input" type="number" min="0" value={form.next_mileage ?? ''} onChange={(e) => set('next_mileage', e.target.value)} placeholder="مثلاً ۸۹۵۰۰" />
        </Field>
        <Field label="توضیحات" className="span-2">
          <textarea className="input" rows={2} value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} placeholder="نکات مربوط به این سرویس دوره‌ای" />
        </Field>
        {error && <div className="span-2"><FormError>{error}</FormError></div>}
        <button type="submit" style={{ display: 'none' }} aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}
