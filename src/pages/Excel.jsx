import React, { useEffect, useRef, useState } from 'react';
import {
  FileSpreadsheet, FileDown, FileUp, UploadCloud, Download, CheckCircle2, AlertTriangle, Info, X, Users, Car,
  Wrench, ReceiptText, ClipboardList, Package, BellRing, ChartColumnBig, Wallet, FileText, RotateCcw, ArrowLeft, Loader2
} from 'lucide-react';
import { api, downloadFile, errMsg } from '../api.js';
import { useToast } from '../context.jsx';
import { Card, PageHeader, Tabs, Loading, Badge, EmptyState, JalaliDateInput, Field } from '../components/ui.jsx';
import { cx, faNum, todayIso, addDaysIso, WO_STATUSES, INVOICE_STATUS } from '../utils.js';

const IMPORT_ENTITIES = [
  { key: 'customers', label: 'مشتریان', desc: 'نام، شماره تماس، آدرس و توضیحات', icon: Users },
  { key: 'vehicles', label: 'خودروها', desc: 'پلاک، برند، مدل، کیلومتر و مالک', icon: Car },
  { key: 'repairs', label: 'سوابق تعمیرات', desc: 'تاریخ، پلاک، شرح خدمت و هزینه', icon: Wrench },
  { key: 'invoices', label: 'فاکتورها', desc: 'پلاک، تاریخ، مبلغ کل و پرداختی', icon: ReceiptText },
  { key: 'services', label: 'خدمات', desc: 'نام خدمت، دسته‌بندی و قیمت پایه', icon: ClipboardList },
  { key: 'parts', label: 'قطعات', desc: 'نام، کد، قیمت خرید و فروش و موجودی', icon: Package }
];

const EXPORT_ENTITIES = [
  { key: 'vehicles', title: 'لیست خودروها', desc: 'تمام پرونده‌های خودرو همراه با مشخصات، مالک، کیلومتر، تعداد مراجعه و بدهی.', icon: Car },
  { key: 'customers', title: 'لیست مشتریان', desc: 'مشتریان با شماره تماس، آدرس، تعداد خودرو، مجموع پرداختی و بدهی.', icon: Users },
  { key: 'repairs', title: 'سوابق تعمیرات', desc: 'سوابق مراجعات با تاریخ، خدمات، قطعات، تعمیرکار و وضعیت.', icon: Wrench },
  { key: 'workorders', title: 'سفارش‌های تعمیر', desc: 'تمام سفارش‌ها همراه با جزئیات، فاکتور و وضعیت پرداخت.', icon: ClipboardList },
  { key: 'revenue', title: 'گزارش درآمد', desc: 'تک‌تک پرداخت‌های دریافتی با تاریخ، روش پرداخت، فاکتور و مشتری.', icon: Wallet },
  { key: 'invoices', title: 'فاکتورها', desc: 'فاکتورهای صادرشده با جمع خدمات، قطعات، تخفیف، مالیات و مانده.', icon: ReceiptText },
  { key: 'parts', title: 'قطعات انبار', desc: 'موجودی فعلی، قیمت خرید و فروش، حداقل موجودی و ارزش انبار.', icon: Package },
  { key: 'reminders', title: 'سرویس‌های دوره‌ای', desc: 'یادآوری‌ها با آخرین سرویس، موعد بعدی و وضعیت.', icon: BellRing },
  { key: 'report', title: 'گزارش جامع مدیریتی', desc: 'کاربرگ چندبخشی: خلاصه شاخص‌ها، درآمد روزانه و ماهانه، خدمات پرتقاضا، تعمیرکاران و بدهی‌ها.', icon: ChartColumnBig }
];

const STATUS_LABEL = { ok: 'قابل ثبت', duplicate: 'تکراری — رد می‌شود', error: 'دارای خطا' };
const STATUS_TONE = { ok: 'green', duplicate: 'amber', error: 'red' };

export default function Excel() {
  const toast = useToast();
  const today = todayIso();

  /* ---------------- Export state ---------------- */
  const [tab, setTab] = useState('import');
  const [expFrom, setExpFrom] = useState(addDaysIso(today, -29));
  const [expTo, setExpTo] = useState(today);
  const [expInvStatus, setExpInvStatus] = useState('all');
  const [expWoStatus, setExpWoStatus] = useState('all');
  const [expBusy, setExpBusy] = useState('');

  const exportEntity = async (entity) => {
    const params = new URLSearchParams();
    if (entity !== 'parts' && entity !== 'reminders') {
      if (expFrom) params.set('from', expFrom);
      if (expTo) params.set('to', expTo);
    }
    if (entity === 'invoices' && expInvStatus !== 'all') params.set('status', expInvStatus);
    if (entity === 'workorders' && expWoStatus !== 'all') params.set('status', expWoStatus);
    setExpBusy(entity);
    try {
      await downloadFile(`/excel/export/${entity}?${params.toString()}`, `autocare-${entity}-${today}.xlsx`);
      toast.success('فایل اکسل با موفقیت تهیه شد.');
    } catch (e) { toast.error(errMsg(e)); } finally { setExpBusy(''); }
  };

  /* ---------------- Import state ---------------- */
  const [entity, setEntity] = useState('customers');
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef(null);
  const [parsed, setParsed] = useState(null);
  const [mapping, setMapping] = useState({});
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const entityMeta = IMPORT_ENTITIES.find((e) => e.key === entity);

  useEffect(() => {
    setParsed(null); setPreview(null); setResult(null); setError(''); setBusy('');
  }, [entity]);

  const resetFile = () => {
    setFile(null); setParsed(null); setMapping({}); setPreview(null); setResult(null); setError('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const chooseFile = (f) => {
    if (!f) return;
    const ok = /\.(xlsx|xls|csv)$/i.test(f.name);
    if (!ok) { toast.error('فقط فایل با فرمت XLSX یا CSV مجاز است.'); return; }
    if (f.size > 25 * 1024 * 1024) { toast.error('حجم فایل بیش از ۲۵ مگابایت است.'); return; }
    setFile(f); setParsed(null); setPreview(null); setResult(null); setError('');
  };

  const downloadTemplate = async () => {
    try { await downloadFile(`/excel/template/${entity}`, `import-template-${entity}.xlsx`); }
    catch (e) { toast.error(errMsg(e)); }
  };

  const analyze = async (withMapping) => {
    if (!file) { toast.error('ابتدا فایل اکسل را انتخاب کنید.'); return; }
    if (withMapping) {
      const missing = parsed.fields.filter((f) => f.required && !mapping[f.key]);
      if (missing.length) { setError(`ستون فیلدهای الزامی را مشخص کنید: ${missing.map((f) => f.label).join('، ')}`); return; }
    }
    setError(''); setBusy(withMapping ? 'preview' : 'analyze');
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (withMapping) fd.append('mapping', JSON.stringify(mapping));
      const d = await api(`/excel/import/${entity}/analyze`, { method: 'POST', form: fd });
      if (withMapping) setPreview(d);
      else { setParsed(d); setMapping(d.suggestedMapping || {}); setPreview(null); }
    } catch (e) { setError(errMsg(e)); } finally { setBusy(''); }
  };

  const confirmImport = async () => {
    setError(''); setBusy('import');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mapping', JSON.stringify(mapping));
      const r = await api(`/excel/import/${entity}`, { method: 'POST', form: fd });
      setResult(r); setPreview(null);
      toast.success(r.message || 'ورود اطلاعات انجام شد.');
    } catch (e) { setError(errMsg(e)); } finally { setBusy(''); }
  };

  const previewFields = preview ? preview.fields.filter((f) => mapping[f.key]) : [];

  return (
    <div>
      <PageHeader
        title="ورود و خروج اطلاعات اکسل"
        subtitle="اطلاعات مشتریان، خودروها، سوابق تعمیرات، خدمات، قطعات و فاکتورها را از Excel وارد کنید یا از بخش‌های مختلف خروجی Excel بگیرید."
        icon={FileSpreadsheet}
      />

      <Tabs
        tabs={[{ key: 'import', label: 'ورود اطلاعات از Excel', icon: FileUp }, { key: 'export', label: 'خروجی اطلاعات به Excel', icon: FileDown }]}
        active={tab} onChange={setTab}
      />

      {tab === 'import' && (
        <div className="stack">
          <Card title="۱. نوع اطلاعات و فایل ورودی" subtitle="نوع داده را انتخاب کنید، قالب نمونه را دریافت کنید و فایل XLSX یا CSV خود را بارگذاری نمایید.">
            <div className="grid cols-3" style={{ marginBottom: 14 }}>
              {IMPORT_ENTITIES.map((e) => (
                <button type="button" key={e.key} className={cx('choice-card', entity === e.key && 'selected')} onClick={() => { setEntity(e.key); resetFile(); }}>
                  <span className="stat-icon orange" style={{ width: 38, height: 38, flexBasis: 38 }}><e.icon size={18} /></span>
                  <span className="grow"><b style={{ display: 'block', fontSize: 12.5, color: 'var(--ink)' }}>{e.label}</b><small className="muted" style={{ fontSize: 11 }}>{e.desc}</small></span>
                  {entity === e.key && <CheckCircle2 size={17} style={{ color: 'var(--accent)' }} />}
                </button>
              ))}
            </div>

            <div className="row wrap" style={{ marginBottom: 12 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={downloadTemplate}><Download size={14} /> دریافت قالب نمونه «{entityMeta?.label}»</button>
              <span className="muted small">سرستون‌های قالب شامل نام فیلدهای نرم‌افزار است؛ هنگام تحلیل فایل، تطبیق ستون‌ها به‌صورت خودکار پیشنهاد می‌شود.</span>
            </div>

            {!file ? (
              <div
                className={cx('dropzone', drag && 'drag')}
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); chooseFile(e.dataTransfer.files?.[0]); }}
                role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileRef.current?.click(); }}
              >
                <UploadCloud size={34} />
                <b>فایل Excel را اینجا رها کنید یا برای انتخاب کلیک نمایید</b>
                <span>فرمت‌های مجاز: XLSX یا CSV — حداکثر ۲۵ مگابایت و ۵۰۰۰ ردیف داده در هر بار ورود</span>
              </div>
            ) : (
              <div className="row wrap">
                <div className="file-chip grow" style={{ minWidth: 240 }}>
                  <FileSpreadsheet size={18} style={{ color: 'var(--green)' }} />
                  <b>{file.name}</b>
                  <span className="muted small">{faNum(Math.max(1, Math.round(file.size / 1024)))} کیلوبایت</span>
                  <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={resetFile} aria-label="حذف فایل"><X size={15} /></button>
                </div>
                {!parsed && <button type="button" className="btn btn-primary" onClick={() => analyze(false)} disabled={busy === 'analyze'}>{busy === 'analyze' ? <Loader2 size={16} className="spin" /> : <FileSpreadsheet size={16} />} {busy === 'analyze' ? 'در حال بررسی فایل…' : 'تحلیل فایل و پیشنهاد تطبیق ستون‌ها'}</button>}
                {parsed && <button type="button" className="btn btn-secondary" onClick={resetFile}><RotateCcw size={15} /> انتخاب فایل دیگر</button>}
              </div>
            )}
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => chooseFile(e.target.files?.[0])} />
            {error && !parsed && !preview && <div className="form-error mt-2"><span>!</span>{error}</div>}
          </Card>

          {parsed && !preview && !result && (
            <Card title="۲. تطبیق ستون‌های فایل با فیلدهای نرم‌افزار" subtitle={`فایل «${file?.name}» دارای ${faNum(parsed.totalRows)} ردیف داده و ${faNum(parsed.headers.length)} ستون است. مشخص کنید هر فیلد نرم‌افزار با کدام ستون فایل پر شود.`}
              action={<Badge tone="orange">{faNum(parsed.headers.length)} ستون در فایل</Badge>}>
              <div className="map-grid">
                {parsed.fields.map((f) => (
                  <div className="map-row" key={f.key}>
                    <div className="map-label">{f.label}{f.required && <b className="req">*</b>}<small>{f.required ? 'الزامی' : 'اختیاری'}</small></div>
                    <select className="input input-sm" value={mapping[f.key] || ''} onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value }))}>
                      <option value="">— بدون تطبیق (خالی) —</option>
                      {parsed.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                ))}
              </div>
              <div className="notice notice-blue mt-2"><Info size={16} /><span>موارد تکراری به‌صورت خودکار شناسایی و رد می‌شوند و ردیف‌های دارای خطا ثبت نخواهند شد. پیش از ثبت نهایی، پیش‌نمایش کامل را مشاهده می‌کنید.</span></div>
              {error && <div className="form-error mt-2"><span>!</span>{error}</div>}
              <div className="row wrap mt-2">
                <button type="button" className="btn btn-primary" onClick={() => analyze(true)} disabled={busy === 'preview'}>{busy === 'preview' ? <Loader2 size={16} className="spin" /> : <FileSpreadsheet size={16} />} {busy === 'preview' ? 'در حال بررسی ردیف‌ها…' : 'بررسی و مشاهده پیش‌نمایش'}</button>
                <button type="button" className="btn btn-secondary" onClick={resetFile}>انصراف</button>
              </div>

              {parsed.sampleRows?.length > 0 && (
                <>
                  <div className="divider" />
                  <div className="card-sub" style={{ marginBottom: 8 }}>پیش‌نمایش ۵ ردیف اول فایل ورودی (پیش از تطبیق):</div>
                  <div className="table-wrap" style={{ border: '1px solid var(--line-2)', borderRadius: 12 }}>
                    <table className="tbl">
                      <thead><tr><th>ردیف</th>{parsed.headers.map((h) => <th key={h}>{h}</th>)}</tr></thead>
                      <tbody>
                        {parsed.sampleRows.map((r, i) => (
                          <tr key={i}><td className="muted">{faNum(i + 2)}</td>{parsed.headers.map((h) => <td key={h} style={{ maxWidth: 200, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r[h] || '—'}</td>)}</tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </Card>
          )}

          {preview && (
            <Card title="۳. پیش‌نمایش و اعتبارسنجی اطلاعات" subtitle={`${faNum(preview.totalRows)} ردیف در فایل «${file?.name}» بررسی شد. ردیف‌های سبز قابل ثبت، زرد تکراری و قرمز دارای خطا هستند.`}
              action={<button type="button" className="btn btn-secondary btn-sm" onClick={() => { setPreview(null); setError(''); }}><ArrowLeft size={14} /> بازگشت به تطبیق ستون‌ها</button>}>
              <div className="import-stats" style={{ marginBottom: 14 }}>
                <div className="import-stat"><b>{faNum(preview.stats.total)}</b><span>کل ردیف‌ها</span></div>
                <div className="import-stat green"><b>{faNum(preview.stats.valid)}</b><span>قابل ثبت</span></div>
                <div className="import-stat amber"><b>{faNum(preview.stats.duplicates)}</b><span>تکراری (رد می‌شود)</span></div>
                <div className="import-stat red"><b>{faNum(preview.stats.errors)}</b><span>دارای خطا (ثبت نمی‌شود)</span></div>
              </div>
              <div className="table-wrap" style={{ border: '1px solid var(--line-2)', borderRadius: 12, maxHeight: 470, overflowY: 'auto' }}>
                <table className="tbl">
                  <thead><tr><th>ردیف فایل</th><th>وضعیت</th><th>پیام / توضیح</th>{previewFields.map((f) => <th key={f.key}>{f.label}</th>)}</tr></thead>
                  <tbody>
                    {preview.preview.map((r) => (
                      <tr key={r.row}>
                        <td className="muted nowrap">{faNum(r.row)}</td>
                        <td className="nowrap"><Badge tone={STATUS_TONE[r.status]}><i className={`status-dot ${r.status}`} />{STATUS_LABEL[r.status]}</Badge></td>
                        <td style={{ maxWidth: 260, whiteSpace: 'normal', fontSize: 11.5 }}>
                          {r.errors.length > 0 && <div style={{ color: 'var(--red)' }}>{r.errors.join(' ')}</div>}
                          {r.note && <div style={{ color: 'var(--amber)' }}>{r.note}</div>}
                          {!r.errors.length && !r.note && <span className="muted">—</span>}
                        </td>
                        {previewFields.map((f) => <td key={f.key} style={{ maxWidth: 190, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.values[f.key]}>{r.values[f.key] || '—'}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.previewTruncated && <div className="muted small mt-1">نمایش ۱۰۰ ردیف اول از {faNum(preview.totalRows)} ردیف — هنگام ثبت نهایی، تمام ردیف‌ها پردازش می‌شوند.</div>}
              {preview.stats.valid === 0 && <div className="notice notice-amber mt-2"><AlertTriangle size={16} /><span>هیچ ردیف قابل ثبتی وجود ندارد. ستون‌های انتخابی و داده‌های فایل را بررسی کنید.</span></div>}
              {error && <div className="form-error mt-2"><span>!</span>{error}</div>}
              <div className="row wrap mt-2">
                <button type="button" className="btn btn-primary btn-lg" onClick={confirmImport} disabled={busy === 'import' || preview.stats.valid === 0}>{busy === 'import' ? <Loader2 size={17} className="spin" /> : <CheckCircle2 size={17} />} {busy === 'import' ? 'در حال ثبت اطلاعات…' : `ثبت نهایی ${faNum(preview.stats.valid)} ردیف قابل قبول`}</button>
                <button type="button" className="btn btn-secondary" onClick={resetFile}>انصراف و انتخاب فایل دیگر</button>
                <span className="muted small">ردیف‌های تکراری و دارای خطا به‌طور خودکار نادیده گرفته می‌شوند.</span>
              </div>
            </Card>
          )}

          {result && (
            <Card title="نتیجه ورود اطلاعات" subtitle={`فایل «${file?.name}» — نوع داده: ${entityMeta?.label}`}
              action={<button type="button" className="btn btn-secondary btn-sm" onClick={resetFile}><FileUp size={14} /> ورود فایل جدید</button>}>
              <div className="notice notice-green" style={{ marginBottom: 14 }}><CheckCircle2 size={17} /><span>{result.message}</span></div>
              <div className="import-stats">
                <div className="import-stat"><b>{faNum(result.total)}</b><span>کل ردیف‌های فایل</span></div>
                <div className="import-stat green"><b>{faNum(result.inserted)}</b><span>ردیف ثبت‌شده</span></div>
                <div className="import-stat amber"><b>{faNum(result.duplicates)}</b><span>تکراری (ردشده)</span></div>
                <div className="import-stat red"><b>{faNum(result.errors)}</b><span>دارای خطا (ثبت‌نشده)</span></div>
              </div>
              {result.errorDetails?.length > 0 && (
                <>
                  <div className="divider" />
                  <div className="card-sub" style={{ marginBottom: 8 }}>جزئیات ردیف‌هایی که ثبت نشدند (حداکثر ۵۰ مورد):</div>
                  <div className="table-wrap" style={{ border: '1px solid var(--line-2)', borderRadius: 12, maxHeight: 300, overflowY: 'auto' }}>
                    <table className="tbl">
                      <thead><tr><th>ردیف فایل</th><th>پیام خطا</th></tr></thead>
                      <tbody>
                        {result.errorDetails.map((e, i) => <tr key={i}><td className="muted">{faNum(e.row)}</td><td style={{ color: 'var(--red)' }}>{e.messages.join(' ')}</td></tr>)}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              <div className="notice notice-blue mt-2"><Info size={16} /><span>اطلاعات ثبت‌شده اکنون در بخش‌های مربوطه نرم‌افزار قابل مشاهده و استفاده هستند. برای بررسی صحت داده‌ها می‌توانید از همان بخش خروجی Excel تهیه کنید.</span></div>
            </Card>
          )}
        </div>
      )}

      {tab === 'export' && (
        <div className="stack">
          <Card title="فیلترهای خروجی" subtitle="بازه زمانی و فیلترها را انتخاب کنید؛ این تنظیمات روی خروجی‌هایی که دارای تاریخ هستند اعمال می‌شود.">
            <div className="form-grid cols-3">
              <Field label="از تاریخ" hint="تاریخ شمسی">
                <JalaliDateInput value={expFrom} onChange={setExpFrom} />
              </Field>
              <Field label="تا تاریخ" hint="تاریخ شمسی">
                <JalaliDateInput value={expTo} onChange={setExpTo} />
              </Field>
              <Field label="فیلتر سریع بازه">
                <div className="seg" style={{ flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => { setExpFrom(addDaysIso(today, -6)); setExpTo(today); }}>۷ روز</button>
                  <button type="button" onClick={() => { setExpFrom(addDaysIso(today, -29)); setExpTo(today); }}>۳۰ روز</button>
                  <button type="button" onClick={() => { setExpFrom(addDaysIso(today, -89)); setExpTo(today); }}>۹۰ روز</button>
                  <button type="button" onClick={() => { setExpFrom(`${today.slice(0, 4)}-01-01`); setExpTo(today); }}>سال میلادی</button>
                </div>
              </Field>
              <Field label="فیلتر وضعیت فاکتورها" hint="فقط روی خروجی «فاکتورها» اعمال می‌شود">
                <select className="input" value={expInvStatus} onChange={(e) => setExpInvStatus(e.target.value)}>
                  <option value="all">همه فاکتورها</option>
                  <option value="unsettled">تسویه‌نشده (بدهی دارد)</option>
                  <option value="unpaid">پرداخت‌نشده</option>
                  <option value="partial">پرداخت جزئی</option>
                  <option value="paid">پرداخت‌شده</option>
                </select>
              </Field>
              <Field label="فیلتر وضعیت سفارش‌ها" hint="فقط روی خروجی «سفارش‌های تعمیر» اعمال می‌شود">
                <select className="input" value={expWoStatus} onChange={(e) => setExpWoStatus(e.target.value)}>
                  <option value="all">همه سفارش‌ها</option>
                  {WO_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </Field>
            </div>
            <div className="notice notice-slate mt-2"><Info size={16} /><span>خروجی‌های «قطعات انبار» و «سرویس‌های دوره‌ای» بدون فیلتر تاریخ تهیه می‌شوند. تاریخ‌های فایل خروجی به‌صورت شمسی و با چیدمان راست‌به‌چپ هستند. خروجی «گزارش جامع مدیریتی» بر اساس بازه زمانی انتخاب‌شده ساخته می‌شود.</span></div>
          </Card>

          <div className="export-grid">
            {EXPORT_ENTITIES.map((e) => (
              <div className="export-card" key={e.key}>
                <div className="ec-icon" style={e.key === 'report' ? { background: 'var(--accent-soft)', color: 'var(--accent-dark)' } : e.key === 'revenue' ? { background: 'var(--blue-soft)', color: 'var(--blue)' } : undefined}><e.icon size={19} /></div>
                <h4>{e.title}</h4>
                <p>{e.desc}</p>
                <button type="button" className="btn btn-success btn-sm" onClick={() => exportEntity(e.key)} disabled={expBusy === e.key}>
                  {expBusy === e.key ? <Loader2 size={14} className="spin" /> : <FileSpreadsheet size={14} />} {expBusy === e.key ? 'در حال تهیه فایل…' : 'دریافت فایل Excel'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
