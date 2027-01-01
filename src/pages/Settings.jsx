import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Settings as SettingsIcon, Save, Upload, Building2, ReceiptText, ListChecks, DatabaseBackup, PlusCircle, Pencil,
  Trash2, Star, Download, HardDriveDownload, RotateCcw, Info, AlertTriangle, Image as ImageIcon, X, GripVertical, RefreshCw
} from 'lucide-react';
import { api, downloadFile, errMsg } from '../api.js';
import { useAuth, useConfirm, useToast } from '../context.jsx';
import { Card, PageHeader, Tabs, Loading, EmptyState, Badge, Modal, Field, FormError, Spinner } from '../components/ui.jsx';
import { cx, enDigits, faNum, money, setCurrency, todayIso } from '../utils.js';

const GENERAL_FIELDS = ['workshop_name', 'phone', 'address', 'currency', 'tax_enabled', 'tax_rate', 'invoice_footer', 'invoice_note'];

export default function Settings() {
  const { hasPerm } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = ['general', 'checklist', 'backup'].includes(searchParams.get('tab')) ? searchParams.get('tab') : 'general';
  const [tab, setTabState] = useState(initialTab);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState({});
  const [form, setForm] = useState({ workshop_name: '', phone: '', address: '', currency: 'تومان', tax_enabled: false, tax_rate: '9', invoice_footer: '', invoice_note: '' });
  const [saving, setSaving] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const logoRef = useRef(null);
  const [templates, setTemplates] = useState([]);
  const [tmplModal, setTmplModal] = useState({ open: false, template: null });
  const [tmplForm, setTmplForm] = useState({ name: '', description: '', is_default: false, items: [''] });
  const [tmplErr, setTmplErr] = useState('');
  const [tmplBusy, setTmplBusy] = useState(false);
  const [info, setInfo] = useState(null);
  const [backupBusy, setBackupBusy] = useState('');
  const restoreRef = useRef(null);
  const [demoBusy, setDemoBusy] = useState(false);

  const setTab = (k) => { setTabState(k); setSearchParams(k === 'general' ? {} : { tab: k }); };

  const applySettings = (s) => {
    setSettings(s);
    const f = {};
    for (const k of GENERAL_FIELDS) f[k] = s[k] ?? '';
    f.tax_enabled = s.tax_enabled === '1';
    f.tax_rate = s.tax_rate ?? '9';
    setForm(f);
    setCurrency(s.currency || 'تومان');
  };

  const loadSettings = async () => {
    try { applySettings(await api('/settings')); } catch (e) { toast.error(errMsg(e)); }
  };
  const loadTemplates = async () => {
    try { const d = await api('/checklists/templates'); setTemplates(d.items); } catch (e) { toast.error(errMsg(e)); }
  };
  const loadInfo = async () => {
    try { setInfo(await api('/backup/info')); } catch { setInfo(null); }
  };

  useEffect(() => {
    Promise.allSettled([api('/settings').then(applySettings), api('/checklists/templates').then((d) => setTemplates(d.items)), api('/backup/info').then(setInfo).catch(() => null)])
      .finally(() => setLoading(false));
  }, []);

  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const saveGeneral = async (e) => {
    e?.preventDefault();
    if (form.workshop_name.trim().length < 2) { toast.error('نام تعمیرگاه را وارد کنید.'); return; }
    setSaving(true);
    try {
      const body = { ...form, tax_enabled: form.tax_enabled ? '1' : '0' };
      const saved = await api('/settings', { method: 'PUT', body });
      applySettings(saved);
      window.dispatchEvent(new CustomEvent('settings:updated'));
      toast.success('تنظیمات با موفقیت ذخیره شد.');
    } catch (err) { toast.error(errMsg(err)); } finally { setSaving(false); }
  };

  const uploadLogo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoBusy(true);
    try {
      const fd = new FormData(); fd.append('logo', file);
      const saved = await api('/settings/logo', { method: 'POST', form: fd });
      applySettings(saved);
      window.dispatchEvent(new CustomEvent('settings:updated'));
      toast.success('لوگوی تعمیرگاه ذخیره شد.');
    } catch (err) { toast.error(errMsg(err)); } finally { setLogoBusy(false); if (logoRef.current) logoRef.current.value = ''; }
  };

  /* ---------- چک‌لیست‌ها ---------- */
  const openTmpl = (t = null) => {
    setTmplErr('');
    setTmplForm({ name: t?.name || '', description: t?.description || '', is_default: !!t?.is_default, items: t ? t.items.map((i) => i.title) : [''] });
    setTmplModal({ open: true, template: t });
  };
  const setItem = (idx, val) => setTmplForm((f) => ({ ...f, items: f.items.map((x, i) => i === idx ? val : x) }));
  const addItem = () => setTmplForm((f) => ({ ...f, items: [...f.items, ''] }));
  const removeItem = (idx) => setTmplForm((f) => ({ ...f, items: f.items.length <= 1 ? [''] : f.items.filter((_, i) => i !== idx) }));
  const submitTmpl = async () => {
    setTmplErr('');
    if (tmplForm.name.trim().length < 2) { setTmplErr('نام چک‌لیست را وارد کنید.'); return; }
    const items = tmplForm.items.map((i) => i.trim()).filter(Boolean);
    if (!items.length) { setTmplErr('حداقل یک مورد برای چک‌لیست وارد کنید.'); return; }
    setTmplBusy(true);
    try {
      const body = { name: tmplForm.name.trim(), description: tmplForm.description, is_default: tmplForm.is_default, items };
      if (tmplModal.template) await api(`/checklists/templates/${tmplModal.template.id}`, { method: 'PUT', body });
      else await api('/checklists/templates', { method: 'POST', body });
      toast.success(tmplModal.template ? 'چک‌لیست ویرایش شد.' : 'چک‌لیست جدید ساخته شد.');
      setTmplModal({ open: false, template: null }); loadTemplates();
    } catch (e) { setTmplErr(errMsg(e)); } finally { setTmplBusy(false); }
  };
  const removeTmpl = async (t) => {
    const ok = await confirm(`چک‌لیست «${t.name}» حذف شود؟ چک‌لیست‌های ایجادشده روی سفارش‌های قبلی حفظ می‌شوند.`, { title: 'حذف چک‌لیست' });
    if (!ok) return;
    try { await api(`/checklists/templates/${t.id}`, { method: 'DELETE' }); toast.success('چک‌لیست حذف شد.'); loadTemplates(); }
    catch (e) { toast.error(errMsg(e)); }
  };

  /* ---------- داده نمونه و پشتیبان ---------- */
  const demoCount = Number(settings._demo_count) || 0;
  const demoAction = async (action) => {
    const ok = await confirm(action === 'seed'
      ? 'داده‌های نمونه (مشتری، خودرو، سفارش، فاکتور و یادآوری آزمایشی) ایجاد شود؟ این داده‌ها با برچسب «نمونه» ذخیره می‌شوند و در هر زمان قابل حذف هستند.'
      : 'تمام داده‌های نمونه (مشتریان، خودروها، سفارش‌ها، فاکتورها و یادآوری‌های آزمایشی) حذف شوند؟ داده‌های واقعی تعمیرگاه دست‌نخورده می‌مانند.', { title: action === 'seed' ? 'ایجاد داده‌های نمونه' : 'حذف داده‌های نمونه', danger: action !== 'seed', confirmLabel: action === 'seed' ? 'بله، داده نمونه بساز' : 'بله، داده‌های نمونه حذف شوند' });
    if (!ok) return;
    setDemoBusy(true);
    try {
      const r = await api('/settings/demo', { method: 'POST', body: { action } });
      toast.success(r.message || 'انجام شد.');
      await Promise.all([loadSettings(), loadInfo()]);
    } catch (e) { toast.error(errMsg(e)); } finally { setDemoBusy(false); }
  };

  const doBackup = async () => {
    setBackupBusy('download');
    try { await downloadFile('/backup/download', `autocare-backup-${todayIso()}.db`); toast.success('نسخه پشتیبان تهیه و دانلود شد.'); }
    catch (e) { toast.error(errMsg(e)); } finally { setBackupBusy(''); }
  };

  const pickRestore = async (e) => {
    const file = e.target.files?.[0];
    if (restoreRef.current) restoreRef.current.value = '';
    if (!file) return;
    const ok = await confirm(`پایگاه داده فعلی با فایل «${file.name}» جایگزین شود؟ تمام اطلاعات فعلی با اطلاعات داخل این فایل جایگزین می‌شود. پیش از جایگزینی، یک نسخه ایمنی از پایگاه داده فعلی به‌صورت خودکار نگهداری می‌شود، اما این عملیات حساس است.`, { title: 'بازیابی نسخه پشتیبان', confirmLabel: 'بله، بازیابی کن' });
    if (!ok) return;
    setBackupBusy('restore');
    try {
      const fd = new FormData(); fd.append('backup', file);
      const r = await api('/backup/restore', { method: 'POST', form: fd });
      toast.success(r.message || 'پایگاه داده بازیابی شد. لطفاً دوباره وارد شوید.');
      setTimeout(() => { window.location.assign('/login'); }, 1400);
    } catch (err) { toast.error(errMsg(err)); setBackupBusy(''); }
  };

  if (loading) return <Loading label="در حال بارگذاری تنظیمات…" />;

  return (
    <div>
      <PageHeader
        title="تنظیمات نرم‌افزار"
        subtitle="اطلاعات تعمیرگاه، سربرگ فاکتور، قالب‌های چک‌لیست، داده‌های نمونه و پشتیبان‌گیری از پایگاه داده."
        icon={SettingsIcon}
      />

      <Tabs
        tabs={[
          { key: 'general', label: 'اطلاعات تعمیرگاه و فاکتور', icon: Building2 },
          { key: 'checklist', label: 'چک‌لیست‌های بازرسی', icon: ListChecks, badge: templates.length },
          { key: 'backup', label: 'داده نمونه و پشتیبان‌گیری', icon: DatabaseBackup }
        ]}
        active={tab} onChange={setTab}
      />

      {tab === 'general' && (
        <form onSubmit={saveGeneral} className="stack">
          <Card title="اطلاعات تعمیرگاه و سربرگ فاکتور" subtitle="این اطلاعات در سربرگ فاکتور چاپی، عنوان‌ها و بخش‌های مختلف نرم‌افزار استفاده می‌شود.">
            <div className="setting-logo" style={{ marginBottom: 18 }}>
              <div className="setting-logo-box">
                {settings.logo_url ? <img src={settings.logo_url} alt="لوگوی تعمیرگاه" /> : <ImageIcon size={28} />}
              </div>
              <div className="grow" style={{ minWidth: 200 }}>
                <div className="strong">لوگوی تعمیرگاه</div>
                <div className="muted small">تصویر مربعی یا افقی با پس‌زمینه روشن (JPG، PNG یا WebP تا ۵ مگابایت). این لوگو در منوی کناری و سربرگ فاکتور نمایش داده می‌شود.</div>
              </div>
              <div className="row wrap">
                <button type="button" className="btn btn-secondary" onClick={() => logoRef.current?.click()} disabled={logoBusy}>{logoBusy ? <Spinner size={15} /> : <Upload size={15} />} {logoBusy ? 'در حال بارگذاری…' : 'تغییر لوگو'}</button>
                <input ref={logoRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={uploadLogo} />
              </div>
            </div>

            <div className="form-grid">
              <Field label="نام تعمیرگاه" required>
                <input className="input" value={form.workshop_name} onChange={(e) => setF('workshop_name', e.target.value)} placeholder="مثلاً تعمیرگاه اتوکار" />
              </Field>
              <Field label="شماره تماس تعمیرگاه">
                <input className="input" value={form.phone} onChange={(e) => setF('phone', e.target.value)} placeholder="۰۲۱-۸۸۷۷۶۶۵۵" dir="ltr" style={{ textAlign: 'right' }} />
              </Field>
              <Field label="آدرس تعمیرگاه" className="span-2">
                <textarea className="input" rows={2} value={form.address} onChange={(e) => setF('address', e.target.value)} placeholder="آدرس کامل تعمیرگاه برای درج در سربرگ فاکتور" />
              </Field>
              <Field label="واحد پول" hint="در عنوان مبالغ در سراسر نرم‌افزار نمایش داده می‌شود.">
                <select className="input" value={form.currency} onChange={(e) => setF('currency', e.target.value)}>
                  <option value="تومان">تومان</option>
                  <option value="ریال">ریال</option>
                </select>
              </Field>
              <Field label="نوع مالیات" hint="در صورت فعال‌بودن، نرخ مالیات پیش‌فرض در فاکتورهای جدید اعمال می‌شود.">
                <div className="row wrap" style={{ minHeight: 40 }}>
                  <label className="check-row"><input type="checkbox" checked={!!form.tax_enabled} onChange={(e) => setF('tax_enabled', e.target.checked)} /> اعمال مالیات بر فاکتورها</label>
                </div>
              </Field>
              <Field label="درصد مالیات پیش‌فرض" hint="عددی بین ۰ تا ۱۰۰ — مثلاً ۹ برای مالیات بر ارزش افزوده">
                <input className="input" type="number" min="0" max="100" value={form.tax_rate} onChange={(e) => setF('tax_rate', e.target.value)} disabled={!form.tax_enabled} />
              </Field>
              <Field label="واحد پول در فاکتور">
                <input className="input" value={form.currency === 'ریال' ? 'ریال' : 'تومان'} readOnly />
              </Field>
              <div className="form-section-title"><ReceiptText size={15} /> متن‌های فاکتور</div>
              <Field label="یادداشت زیر فاکتور (پاورقی)" className="span-2" hint="در پایین برگه فاکتور چاپی نمایش داده می‌شود.">
                <textarea className="input" rows={2} value={form.invoice_footer} onChange={(e) => setF('invoice_footer', e.target.value)} placeholder="مثلاً از اعتماد شما سپاسگزاریم…" />
              </Field>
              <Field label="توضیحات پیش‌فرض کنار مبالغ فاکتور" className="span-2" hint="در بخش توضیحات فاکتور چاپی نمایش داده می‌شود.">
                <textarea className="input" rows={2} value={form.invoice_note} onChange={(e) => setF('invoice_note', e.target.value)} placeholder="مثلاً لطفاً پیش از تحویل خودرو فاکتور را بررسی فرمایید." />
              </Field>
            </div>
            <div className="row wrap mt-3">
              <button type="submit" className="btn btn-primary btn-lg" disabled={saving}><Save size={17} /> {saving ? 'در حال ذخیره…' : 'ذخیره تنظیمات'}</button>
              <button type="button" className="btn btn-secondary" onClick={loadSettings} disabled={saving}><RotateCcw size={15} /> بازگردانی مقادیر ذخیره‌شده</button>
              <span className="muted small">زمان و تاریخ سیستم بر اساس منطقه زمانی ایران (Asia/Tehran) و تقویم شمسی نمایش داده می‌شود.</span>
            </div>
          </Card>
        </form>
      )}

      {tab === 'checklist' && (
        <div className="stack">
          <div className="row-between wrap">
            <div className="muted small">چک‌لیست‌های تعریف‌شده هنگام ایجاد چک‌لیست برای هر سفارش قابل انتخاب هستند. چک‌لیست پیش‌فرض به‌صورت خودکار پیشنهاد می‌شود.</div>
            <button type="button" className="btn btn-primary" onClick={() => openTmpl(null)}><PlusCircle size={16} /> چک‌لیست جدید</button>
          </div>
          {templates.length === 0 ? <Card><EmptyState icon={ListChecks} title="چک‌لیستی تعریف نشده است" action={<button type="button" className="btn btn-primary" onClick={() => openTmpl(null)}><PlusCircle size={16} /> ساخت چک‌لیست</button>} /></Card> : (
            <div className="grid cols-2">
              {templates.map((t) => (
                <Card key={t.id} title={<span className="row wrap" style={{ gap: 7 }}>{t.name}{t.is_default ? <Badge tone="orange"><Star size={12} /> پیش‌فرض</Badge> : null}</span>} subtitle={t.description || 'بدون توضیح'}
                  action={(
                    <>
                      <Badge tone="slate">{faNum(t.items.length)} مورد</Badge>
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => openTmpl(t)}><Pencil size={14} /> ویرایش</button>
                      <button type="button" className="btn btn-sm btn-danger-soft" onClick={() => removeTmpl(t)} aria-label="حذف چک‌لیست"><Trash2 size={14} /></button>
                    </>
                  )}>
                  <ol className="checklist-preview">
                    {t.items.map((it, i) => <li key={it.id}><span className="check-num">{faNum(i + 1)}</span><span>{it.title}</span></li>)}
                  </ol>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'backup' && (
        <div className="stack">
          <Card title="داده‌های نمونه (حالت نمایشی)" subtitle="داده‌های نمونه فقط برای آشنایی با نرم‌افزار هستند و با برچسب نمونه ذخیره می‌شوند؛ می‌توانید آن‌ها را یکجا حذف کنید.">
            {demoCount > 0 ? (
              <div className="notice notice-amber" style={{ marginBottom: 14 }}><Info size={17} /><span>در حال حاضر <b>{faNum(demoCount)} خودروی نمونه</b> و داده‌های مرتبط با آن‌ها در سیستم وجود دارد. داده‌های واقعی تعمیرگاه شما با این موارد ترکیب نمی‌شوند و با حذف داده‌های نمونه دست‌نخورده می‌مانند.</span></div>
            ) : (
              <div className="notice notice-green" style={{ marginBottom: 14 }}><Info size={17} /><span>در حال حاضر داده نمونه‌ای در سیستم وجود ندارد؛ اطلاعات موجود، داده‌های واقعی تعمیرگاه شما هستند.</span></div>
            )}
            <div className="backup-box">
              <div className="bi orange"><DatabaseBackup size={20} /></div>
              <div className="grow" style={{ minWidth: 220 }}>
                <h4>{demoCount > 0 ? 'حذف داده‌های نمونه' : 'ایجاد داده‌های نمونه'}</h4>
                <p>{demoCount > 0 ? 'تمام مشتریان، خودروها، سفارش‌ها، فاکتورها، پرداخت‌ها و یادآوری‌های نمونه حذف می‌شوند و موجودی قطعات به حالت قبل برمی‌گردد.' : 'چند مشتری، خودرو، سفارش تعمیر، فاکتور و یادآوری نمونه برای آزمایش و آموزش ایجاد می‌شود.'}</p>
              </div>
              <div className="ba">
                {demoCount > 0
                  ? <button type="button" className="btn btn-danger-soft" onClick={() => demoAction('clear')} disabled={demoBusy}><Trash2 size={15} /> {demoBusy ? 'در حال حذف…' : 'حذف داده‌های نمونه'}</button>
                  : <button type="button" className="btn btn-secondary" onClick={() => demoAction('seed')} disabled={demoBusy}><PlusCircle size={15} /> {demoBusy ? 'در حال ایجاد…' : 'ایجاد داده‌های نمونه'}</button>}
              </div>
            </div>
          </Card>

          <Card title="پشتیبان‌گیری از پایگاه داده" subtitle="نسخه پشتیبان کامل پایگاه داده (شامل مشتریان، خودروها، سفارش‌ها، فاکتورها، پرداخت‌ها، کاربران و تنظیمات) را تهیه و در جای امن نگهداری کنید.">
            {info ? (
              <div className="grid cols-4" style={{ marginBottom: 14 }}>
                <div className="summary-cell"><span>مشتریان</span><b>{faNum(info.counts.customers)}</b></div>
                <div className="summary-cell"><span>خودروها</span><b>{faNum(info.counts.vehicles)}</b></div>
                <div className="summary-cell"><span>سفارش‌های تعمیر</span><b>{faNum(info.counts.work_orders)}</b></div>
                <div className="summary-cell"><span>فاکتورها / پرداخت‌ها</span><b>{faNum(info.counts.invoices)} / {faNum(info.counts.payments)}</b></div>
              </div>
            ) : <div className="notice notice-slate" style={{ marginBottom: 14 }}><Info size={16} /><span>اطلاعات آماری پایگاه داده در دسترس نیست (دسترسی پشتیبان‌گیری را ندارید).</span></div>}

            {!hasPerm('backup.manage') && <div className="notice notice-amber" style={{ marginBottom: 14 }}><AlertTriangle size={16} /><span>نقش کاربری شما دسترسی «پشتیبان‌گیری و بازیابی» ندارد؛ دکمه‌های این بخش برای شما فعال نیست.</span></div>}

            <div className="backup-box" style={{ marginBottom: 12 }}>
              <div className="bi"><HardDriveDownload size={20} /></div>
              <div className="grow" style={{ minWidth: 220 }}>
                <h4>تهیه و دانلود نسخه پشتیبان</h4>
                <p>یک فایل پایگاه داده SQLite با پسوند <span dir="ltr">.db</span> شامل تمام اطلاعات تعمیرگاه دانلود می‌شود. توصیه می‌شود این کار را روزانه یا حداقل هفتگی انجام دهید و فایل را خارج از سیستم نگهداری کنید.</p>
              </div>
              <div className="ba">
                <button type="button" className="btn btn-primary" onClick={doBackup} disabled={!hasPerm('backup.manage') || backupBusy === 'download'}>
                  {backupBusy === 'download' ? <Spinner size={15} /> : <Download size={15} />} {backupBusy === 'download' ? 'در حال تهیه…' : 'تهیه و دانلود پشتیبان'}
                </button>
              </div>
            </div>

            <div className="backup-box">
              <div className="bi red"><RotateCcw size={20} /></div>
              <div className="grow" style={{ minWidth: 220 }}>
                <h4>بازیابی از نسخه پشتیبان</h4>
                <p>با انتخاب یک فایل پشتیبان معتبر (ساخته‌شده توسط همین نرم‌افزار، حداکثر ۲۵ مگابایت)، پایگاه داده فعلی جایگزین می‌شود. پیش از جایگزینی، یک نسخه ایمنی از پایگاه داده فعلی در پوشه <span dir="ltr">data/backups</span> نگهداری می‌شود. پس از بازیابی باید دوباره وارد شوید.</p>
              </div>
              <div className="ba">
                <button type="button" className="btn btn-danger-soft" onClick={() => restoreRef.current?.click()} disabled={!hasPerm('backup.manage') || backupBusy === 'restore'}>
                  {backupBusy === 'restore' ? <Spinner size={15} /> : <Upload size={15} />} {backupBusy === 'restore' ? 'در حال بازیابی…' : 'بازیابی از فایل پشتیبان'}
                </button>
                <input ref={restoreRef} type="file" accept=".db,.sqlite,.sqlite3" hidden onChange={pickRestore} />
              </div>
            </div>

            {info && (
              <div className="muted small" style={{ marginTop: 12, lineHeight: 2 }}>
                مسیر فایل پایگاه داده: <span dir="ltr" style={{ fontFamily: 'Tahoma, sans-serif' }}>{info.dbFile}</span><br />
                پوشه نسخه‌های ایمنی: <span dir="ltr" style={{ fontFamily: 'Tahoma, sans-serif' }}>{info.backupDir}</span>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Modal چک‌لیست */}
      <Modal open={tmplModal.open} onClose={() => setTmplModal({ open: false, template: null })} size="lg" title={tmplModal.template ? 'ویرایش چک‌لیست بازرسی' : 'ساخت چک‌لیست بازرسی جدید'} subtitle="موارد بازرسی را به ترتیب وارد کنید؛ هنگام تکمیل چک‌لیست برای هر مورد یکی از سه وضعیت سالم، نیازمند بررسی یا نیازمند تعمیر ثبت می‌شود."
        footer={<><button type="button" className="btn btn-primary" onClick={submitTmpl} disabled={tmplBusy}><Save size={15} /> {tmplBusy ? 'در حال ذخیره…' : tmplModal.template ? 'ذخیره تغییرات' : 'ایجاد چک‌لیست'}</button><button type="button" className="btn btn-secondary" onClick={() => setTmplModal({ open: false, template: null })}>انصراف</button></>}>
        <div className="form-grid">
          <Field label="نام چک‌لیست" required>
            <input className="input" value={tmplForm.name} onChange={(e) => setTmplForm((f) => ({ ...f, name: e.target.value }))} placeholder="مثلاً چک‌لیست عمومی بازرسی خودرو" autoFocus />
          </Field>
          <Field label="توضیح کوتاه">
            <input className="input" value={tmplForm.description} onChange={(e) => setTmplForm((f) => ({ ...f, description: e.target.value }))} placeholder="این چک‌لیست برای چه مواردی استفاده می‌شود؟" />
          </Field>
          <div className="span-2">
            <label className="check-row"><input type="checkbox" checked={!!tmplForm.is_default} onChange={(e) => setTmplForm((f) => ({ ...f, is_default: e.target.checked }))} /> این چک‌لیست پیش‌فرض باشد (هنگام ایجاد چک‌لیست برای سفارش، به‌صورت خودکار پیشنهاد می‌شود)</label>
          </div>
          <div className="form-section-title">موارد چک‌لیست</div>
          <div className="span-2" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {tmplForm.items.map((it, idx) => (
              <div className="row" key={idx} style={{ gap: 7 }}>
                <span className="check-num" style={{ marginTop: 0 }}>{faNum(idx + 1)}</span>
                <input className="input" value={it} onChange={(e) => setItem(idx, e.target.value)} placeholder="مثلاً بررسی سطح روغن موتور" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }} />
                <button type="button" className="btn btn-sm btn-danger-soft" onClick={() => removeItem(idx)} aria-label="حذف مورد"><X size={15} /></button>
              </div>
            ))}
            <div><button type="button" className="btn btn-secondary btn-sm" onClick={addItem}><PlusCircle size={14} /> افزودن مورد جدید</button></div>
          </div>
          {tmplErr && <div className="span-2"><FormError>{tmplErr}</FormError></div>}
        </div>
      </Modal>
    </div>
  );
}
