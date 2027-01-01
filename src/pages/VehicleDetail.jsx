import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight, Car, Pencil, PlusCircle, Camera, Phone, MapPin, CalendarDays, Wrench, ClipboardList, Package,
  ReceiptText, CircleDollarSign, TrendingUp, ClipboardCheck, Paperclip, BellRing, CheckCircle2, Trash2,
  ArrowLeft, History, IdCard, User, ExternalLink, Image as ImageIcon, AlertTriangle, Clock, FileText, Wallet
} from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useConfirm, useToast } from '../context.jsx';
import { Card, PageHeader, Loading, EmptyState, Badge, Tabs, Spinner } from '../components/ui.jsx';
import { VehicleModal, ReminderModal } from '../components/forms.jsx';
import { cx, faDate, faDateTime, faNum, money, vehicleName, WO_STATUS, INVOICE_STATUS, REMINDER_STATUS } from '../utils.js';

const TL_ICON = { visit: ClipboardList, service: Wrench, part: Package, status: TrendingUp, invoice: ReceiptText, payment: CircleDollarSign, checklist: ClipboardCheck, attachment: Paperclip };
const TL_FILTERS = [
  { key: 'all', label: 'همه رویدادها' },
  { key: 'visit', label: 'مراجعات', types: ['visit', 'status'] },
  { key: 'work', label: 'خدمات و قطعات', types: ['service', 'part', 'checklist'] },
  { key: 'finance', label: 'مالی', types: ['invoice', 'payment'] },
  { key: 'files', label: 'پیوست‌ها', types: ['attachment'] }
];
const REM_TONE = { overdue: { bg: 'var(--red-soft)', color: 'var(--red)' }, due_soon: { bg: 'var(--amber-soft)', color: 'var(--amber)' }, ok: { bg: 'var(--green-soft)', color: 'var(--green)' } };

export default function VehicleDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPerm } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const fileRef = useRef(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('overview');
  const [tlFilter, setTlFilter] = useState('all');
  const [vehicleModal, setVehicleModal] = useState(false);
  const [remModal, setRemModal] = useState({ open: false, mode: 'create', reminder: null });
  const [uploading, setUploading] = useState(false);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try { setData(await api(`/vehicles/${id}`)); }
    catch (e) { if (e.status !== 404) toast.error(errMsg(e)); setData(null); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [id]);

  if (loading && !data) return <Loading label="در حال بارگذاری پرونده خودرو…" />;
  if (!data) return <EmptyState icon={Car} title="پرونده خودرو پیدا نشد" desc="ممکن است این پرونده حذف شده باشد." action={<Link to="/vehicles" className="btn btn-primary">بازگشت به خودروها</Link>} />;

  const canEdit = hasPerm('vehicles.manage');
  const canRem = hasPerm('reminders.manage');
  const totalInvoiced = data.invoices.reduce((s, i) => s + i.total, 0);

  const onImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      await api(`/vehicles/${id}/image`, { method: 'POST', form: fd });
      toast.success('تصویر خودرو ذخیره شد.');
      await load(true);
    } catch (err) { toast.error(errMsg(err)); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const removeVehicle = async () => {
    const ok = await confirm(`پرونده خودرو «${data.plate}» حذف شود؟ این عملیات قابل بازگشت نیست.`, { title: 'حذف پرونده خودرو' });
    if (!ok) return;
    try { await api(`/vehicles/${data.id}`, { method: 'DELETE' }); toast.success('پرونده خودرو حذف شد.'); navigate('/vehicles'); }
    catch (e) { toast.error(errMsg(e)); }
  };

  const removeReminder = async (r) => {
    const ok = await confirm(`یادآوری «${r.title}» حذف شود؟`, { title: 'حذف یادآوری سرویس' });
    if (!ok) return;
    try { await api(`/reminders/${r.id}`, { method: 'DELETE' }); toast.success('یادآوری حذف شد.'); await load(true); }
    catch (e) { toast.error(errMsg(e)); }
  };

  const filteredTimeline = tlFilter === 'all' ? data.timeline : data.timeline.filter((it) => TL_FILTERS.find((f) => f.key === tlFilter)?.types.includes(it.type));

  const Timeline = ({ items }) => {
    if (!items.length) return <EmptyState compact icon={History} title="رویدادی در این بخش ثبت نشده است" />;
    return (
      <div className="timeline">
        {items.map((it) => {
          const Icon = TL_ICON[it.type] || History;
          return (
            <div className="tl-item" key={it.key}>
              <div className={cx('tl-icon', it.type)}><Icon size={15} /></div>
              <div className="tl-content">
                <div className="tl-head">
                  <div className="tl-title">{it.title}</div>
                  <div className="tl-date">{faDateTime(it.at)}</div>
                </div>
                {it.detail && <div className="tl-detail">{it.detail}</div>}
                {(it.order_id || it.invoice_id || it.url) && (
                  <div className="tl-links">
                    {it.order_id && <Link to={`/work-orders/${it.order_id}`} className="tl-link"><ClipboardList size={12} /> مشاهده سفارش</Link>}
                    {it.invoice_id && <Link to={`/invoices/${it.invoice_id}`} className="tl-link"><ReceiptText size={12} /> مشاهده فاکتور</Link>}
                    {it.url && <a href={it.url} target="_blank" rel="noreferrer" className="tl-link"><ExternalLink size={12} /> مشاهده فایل</a>}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const ReminderCards = ({ items }) => {
    if (!items.length) return <EmptyState compact icon={BellRing} title="سرویس دوره‌ای تعریف نشده است" desc="برای این خودرو یادآوری سرویس‌های دوره‌ای تعریف کنید تا موعد آن‌ها به‌صورت خودکار پیگیری شود."
      action={canRem ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setRemModal({ open: true, mode: 'create', reminder: null })}><PlusCircle size={14} /> افزودن سرویس دوره‌ای</button> : null} />;
    return (
      <div className="list">
        {items.map((r) => {
          const tone = REM_TONE[r.status] || REM_TONE.ok;
          return (
            <div className="list-row" key={r.id} style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <span className="tl-icon" style={{ background: tone.bg, color: tone.color, width: 36, height: 36, flexBasis: 36 }}><BellRing size={16} /></span>
              <div className="list-main" style={{ flex: '1 1 220px' }}>
                <div className="row wrap" style={{ gap: 6 }}>
                  <span className="list-title" style={{ whiteSpace: 'normal' }}>{r.title}</span>
                  <Badge tone={REMINDER_STATUS[r.status]?.tone}>{REMINDER_STATUS[r.status]?.label || 'عادی'}</Badge>
                </div>
                <div className="list-sub" style={{ whiteSpace: 'normal', lineHeight: 2 }}>
                  آخرین سرویس: {r.last_service_date ? faDate(r.last_service_date) : '—'} {r.last_mileage !== null && r.last_mileage !== undefined ? `· کیلومتر ${faNum(r.last_mileage)}` : ''}
                  <br />
                  موعد بعدی: {r.next_date ? faDate(r.next_date) : '—'} {r.next_mileage !== null && r.next_mileage !== undefined ? `· کیلومتر ${faNum(r.next_mileage)}` : ''}
                  {r.reason ? ` · ${r.reason}` : ''}
                </div>
                {r.notes && <div className="cell-sub" style={{ whiteSpace: 'normal' }}>{r.notes}</div>}
              </div>
              {canRem && (
                <div className="cell-actions" style={{ flex: '0 0 auto' }}>
                  <button type="button" className="btn btn-success btn-sm" onClick={() => setRemModal({ open: true, mode: 'complete', reminder: r })}><CheckCircle2 size={14} /> انجام شد</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRemModal({ open: true, mode: 'edit', reminder: r })}><Pencil size={13} /></button>
                  <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => removeReminder(r)}><Trash2 size={13} /></button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const tabs = [
    { key: 'overview', label: 'نمای کلی', icon: IdCard },
    { key: 'timeline', label: 'تاریخچه زمانی', icon: History, badge: data.timeline.length },
    { key: 'orders', label: 'سفارش‌های تعمیر', icon: ClipboardList, badge: data.orders.length },
    { key: 'invoices', label: 'فاکتورها', icon: ReceiptText, badge: data.invoices.length },
    { key: 'reminders', label: 'سرویس‌های دوره‌ای', icon: BellRing, badge: data.reminders.length }
  ];

  const latestOrder = data.orders[0];

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <Link to="/vehicles" className="btn btn-ghost btn-sm"><ArrowRight size={15} /> بازگشت به پرونده خودروها</Link>
      </div>

      <div className="hero-card">
        <div className="hero-avatar editable">
          {data.image_url ? <img src={data.image_url} alt={data.plate} /> : <Car size={32} />}
          {canEdit && (
            <>
              <button type="button" className="img-upload-btn" onClick={() => fileRef.current?.click()} title="تغییر تصویر خودرو" aria-label="تغییر تصویر خودرو">
                {uploading ? <Spinner size={13} /> : <Camera size={13} />}
              </button>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={onImage} />
            </>
          )}
        </div>
        <div className="hero-info">
          <div className="hero-title">
            <h1><span className="plate" style={{ fontSize: 21 }}>{data.plate}</span></h1>
            <Badge tone="orange">{vehicleName(data)}</Badge>
            <Badge tone="slate">پرونده V-{String(data.id).padStart(4, '0')}</Badge>
          </div>
          <div className="hero-sub">
            <User size={13} /> <Link to={`/customers/${data.customer_id}`} style={{ fontWeight: 600, color: 'var(--ink)' }}>{data.customer_name}</Link>
            <span>·</span>
            <Phone size={13} /> <span dir="ltr">{data.customer_phone || 'بدون شماره'}</span>
            <span>·</span>
            <span>{data.year || 'سال نامشخص'} · {data.color || 'رنگ نامشخص'} · {data.fuel_type}</span>
          </div>
          <div className="hero-meta">
            <div className="hero-meta-item"><span>کیلومتر فعلی</span><b>{faNum(data.mileage)} کیلومتر</b></div>
            <div className="hero-meta-item"><span>تعداد مراجعات</span><b>{faNum(data.order_count)} مراجعه</b></div>
            <div className="hero-meta-item"><span>مجموع پرداختی</span><b>{money(data.total_paid)}</b></div>
            <div className="hero-meta-item"><span>مانده بدهی</span><b style={{ color: data.debt > 0.009 ? 'var(--red)' : 'var(--green)' }}>{money(data.debt)}</b></div>
            <div className="hero-meta-item"><span>اولین مراجعه</span><b>{faDate(data.first_visit_at)}</b></div>
          </div>
        </div>
        <div className="hero-actions">
          {canEdit && <button type="button" className="btn btn-secondary" onClick={() => setVehicleModal(true)}><Pencil size={15} /> ویرایش اطلاعات</button>}
          {hasPerm('workorders.manage') && <Link to={`/reception?vehicle=${data.id}`} className="btn btn-primary"><PlusCircle size={15} /> ثبت سفارش جدید</Link>}
          {canRem && <button type="button" className="btn btn-secondary" onClick={() => setRemModal({ open: true, mode: 'create', reminder: null })}><BellRing size={15} /> افزودن یادآوری</button>}
          {canEdit && data.orders.length === 0 && <button type="button" className="btn btn-danger-soft" onClick={removeVehicle}><Trash2 size={15} /></button>}
        </div>
      </div>

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'overview' && (
        <div className="detail-grid">
          <div className="stack">
            <Card title="شناسنامه و مشخصات فنی خودرو" subtitle="اطلاعات هویتی ثبت‌شده در پرونده دائمی خودرو">
              <div className="dl">
                <div className="dl-item"><dt>برند</dt><dd>{data.brand}</dd></div>
                <div className="dl-item"><dt>مدل و تیپ</dt><dd>{data.model} {data.trim ? `— ${data.trim}` : ''}</dd></div>
                <div className="dl-item"><dt>سال تولید</dt><dd>{data.year || '—'}</dd></div>
                <div className="dl-item"><dt>رنگ</dt><dd>{data.color || '—'}</dd></div>
                <div className="dl-item"><dt>نوع سوخت</dt><dd>{data.fuel_type || '—'}</dd></div>
                <div className="dl-item"><dt>کیلومتر فعلی</dt><dd>{faNum(data.mileage)} کیلومتر</dd></div>
                <div className="dl-item"><dt>شماره شاسی (VIN)</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{data.vin || '—'}</dd></div>
                <div className="dl-item"><dt>شماره موتور</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{data.engine_no || '—'}</dd></div>
                <div className="dl-item"><dt>تاریخ اولین مراجعه</dt><dd>{faDate(data.first_visit_at)}</dd></div>
                <div className="dl-item"><dt>تاریخ تشکیل پرونده</dt><dd>{faDate(data.created_at)}</dd></div>
                <div className="dl-item" style={{ gridColumn: '1 / -1' }}><dt>توضیحات و یادداشت‌ها</dt><dd style={{ fontWeight: 500 }}>{data.notes || 'یادداشتی برای این خودرو ثبت نشده است.'}</dd></div>
              </div>
            </Card>

            <Card title="سرویس‌های دوره‌ای و یادآوری‌ها" subtitle="موعد سرویس‌های بعدی به‌صورت خودکار بررسی می‌شود"
              action={canRem && data.reminders.length > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRemModal({ open: true, mode: 'create', reminder: null })}><PlusCircle size={14} /> افزودن</button>}>
              <ReminderCards items={data.reminders} />
            </Card>

            <Card title="آخرین رویدادهای پرونده" subtitle="خلاصه‌ای از تاریخچه مراجعات، خدمات و مالی"
              action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab('timeline')}>تاریخچه کامل <ArrowLeft size={14} /></button>}>
              <Timeline items={data.timeline.slice(0, 5)} />
            </Card>
          </div>

          <div className="stack">
            <Card title="مالک خودرو" action={<Link to={`/customers/${data.customer_id}`} className="btn btn-ghost btn-sm">پروفایل کامل <ArrowLeft size={14} /></Link>}>
              <div className="row" style={{ gap: 11 }}>
                <span className="avatar-initial lg">{data.customer_name.charAt(0)}</span>
                <div><div className="cell-main" style={{ fontSize: 13.5 }}>{data.customer_name}</div><div className="cell-sub"><Phone size={12} /> <span dir="ltr">{data.customer_phone || 'بدون شماره'}</span></div></div>
              </div>
              <div className="divider" />
              <div className="dl" style={{ gridTemplateColumns: '1fr' }}>
                <div className="dl-item"><dt>آدرس</dt><dd style={{ fontWeight: 500 }}>{data.customer_address || 'ثبت نشده است.'}</dd></div>
                <div className="dl-item"><dt>یادداشت درباره مشتری</dt><dd style={{ fontWeight: 500 }}>{data.customer_notes || '—'}</dd></div>
              </div>
            </Card>

            <Card title="خلاصه مالی پرونده">
              <div className="summary-line"><span>تعداد فاکتورهای صادرشده</span><b>{faNum(data.invoices.length)} فاکتور</b></div>
              <div className="summary-line"><span>مجموع مبلغ فاکتورها</span><b>{money(totalInvoiced)}</b></div>
              <div className="summary-line"><span>مجموع پرداخت‌های دریافتی</span><b style={{ color: 'var(--green)' }}>{money(data.total_paid)}</b></div>
              <div className="summary-line total"><span>مانده بدهی</span><b style={{ color: data.debt > 0.009 ? 'var(--red)' : 'var(--green)' }}>{money(data.debt)}</b></div>
              {data.debt > 0.009 && <div className="notice notice-red mt-2"><AlertTriangle size={15} /><span>برای این پرونده بدهی ثبت شده است. وضعیت پرداخت فاکتورها را بررسی کنید.</span></div>}
              {data.invoices.length > 0 && <button type="button" className="btn btn-secondary btn-sm btn-block mt-2" onClick={() => setTab('invoices')}><ReceiptText size={14} /> مشاهده فاکتورها</button>}
            </Card>

            <Card title="آخرین سفارش تعمیر" action={latestOrder && <Link to={`/work-orders/${latestOrder.id}`} className="btn btn-ghost btn-sm">جزئیات <ArrowLeft size={14} /></Link>}>
              {!latestOrder ? <EmptyState compact icon={ClipboardList} title="هنوز سفارشی ثبت نشده" /> : (
                <>
                  <div className="row-between"><div className="cell-main">{latestOrder.order_no}</div><Badge tone={WO_STATUS[latestOrder.status]?.tone}>{WO_STATUS[latestOrder.status]?.label || latestOrder.status}</Badge></div>
                  <div className="cell-sub" style={{ marginTop: 3 }}>{faDateTime(latestOrder.received_at)} · کیلومتر {faNum(latestOrder.mileage)}</div>
                  {latestOrder.customer_complaint && <div className="notice notice-slate mt-2"><FileText size={15} /><span>{latestOrder.customer_complaint}</span></div>}
                  <div className="summary-line mt-2"><span>مبلغ سفارش</span><b>{money(latestOrder.totals?.total || 0)}</b></div>
                  <div className="summary-line"><span>مسئول تعمیرات</span><b>{latestOrder.technician_name || 'تعیین‌نشده'}</b></div>
                </>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === 'timeline' && (
        <Card title="تاریخچه کامل فعالیت‌های خودرو" subtitle="تمام مراجعات، خدمات، قطعات، فاکتورها، پرداخت‌ها و پیوست‌ها به‌صورت زمانی — سوابق قدیمی هرگز حذف نمی‌شوند.">
          <div className="seg" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
            {TL_FILTERS.map((f) => (
              <button type="button" key={f.key} className={tlFilter === f.key ? 'active' : ''} onClick={() => setTlFilter(f.key)}>{f.label}</button>
            ))}
          </div>
          <Timeline items={filteredTimeline} />
        </Card>
      )}

      {tab === 'orders' && (
        <Card title="سفارش‌های تعمیر این خودرو" subtitle="تمام مراجعات ثبت‌شده به ترتیب جدیدترین" noPad>
          {data.orders.length === 0 ? <EmptyState icon={ClipboardList} title="سفارشی برای این خودرو ثبت نشده است"
            action={hasPerm('workorders.manage') ? <Link to={`/reception?vehicle=${data.id}`} className="btn btn-primary"><PlusCircle size={15} /> ثبت سفارش جدید</Link> : null} /> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>سفارش</th><th>تاریخ پذیرش</th><th>کیلومتر</th><th>شرح مشکل</th><th>وضعیت</th><th>خدمات / قطعات</th><th>چک‌لیست</th><th>مبلغ</th><th></th></tr></thead>
                <tbody>
                  {data.orders.map((o) => (
                    <tr key={o.id}>
                      <td><div className="cell-main">{o.order_no}</div>{o.invoice_no && <div className="cell-sub">فاکتور {o.invoice_no}</div>}</td>
                      <td className="nowrap"><div className="cell-main">{faDate(o.received_at)}</div><div className="cell-sub">{o.technician_name || 'بدون تعمیرکار'}</div></td>
                      <td className="num">{faNum(o.mileage)}</td>
                      <td style={{ maxWidth: 220 }}><div className="cell-sub" style={{ whiteSpace: 'normal', fontSize: 12, color: 'var(--text)' }}>{o.customer_complaint || '—'}</div></td>
                      <td><Badge tone={WO_STATUS[o.status]?.tone}>{WO_STATUS[o.status]?.label || o.status}</Badge></td>
                      <td className="nowrap"><div className="cell-main">{faNum(o.services.length)} خدمت</div><div className="cell-sub">{faNum(o.parts.length)} قطعه</div></td>
                      <td>{o.checklist_summary ? <Badge tone={o.checklist_summary.completed_at ? 'green' : 'amber'}>{faNum(o.checklist_summary.checked || 0)} از {faNum(o.checklist_summary.total)}</Badge> : <span className="muted small">ثبت نشده</span>}</td>
                      <td><div className="cell-main num">{money(o.totals?.total || 0)}</div>{o.invoice_id && <div className="cell-sub"><Badge tone={INVOICE_STATUS[o.invoice_status]?.tone}>{INVOICE_STATUS[o.invoice_status]?.label}</Badge></div>}</td>
                      <td><Link to={`/work-orders/${o.id}`} className="btn btn-sm btn-secondary">مشاهده</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'invoices' && (
        <Card title="فاکتورهای صادرشده برای این خودرو" subtitle="وضعیت پرداخت و مانده هر فاکتور" noPad>
          {data.invoices.length === 0 ? <EmptyState icon={ReceiptText} title="فاکتوری برای این خودرو صادر نشده است" desc="پس از تکمیل خدمات، از داخل سفارش تعمیر فاکتور صادر کنید." /> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>شماره فاکتور</th><th>تاریخ صدور</th><th>سفارش</th><th>مبلغ کل</th><th>پرداختی</th><th>مانده</th><th>وضعیت</th><th></th></tr></thead>
                <tbody>
                  {data.invoices.map((i) => (
                    <tr key={i.id}>
                      <td><div className="cell-main">{i.invoice_no}</div></td>
                      <td className="nowrap">{faDate(i.invoice_date)}</td>
                      <td>{i.order_no}</td>
                      <td className="num cell-main">{money(i.total)}</td>
                      <td className="num" style={{ color: 'var(--green)', fontWeight: 600 }}>{money(i.paid_total)}</td>
                      <td className="num" style={{ color: i.total - i.paid_total > 0.009 ? 'var(--red)' : 'var(--muted)', fontWeight: 600 }}>{money(i.total - i.paid_total)}</td>
                      <td><Badge tone={INVOICE_STATUS[i.status]?.tone}>{INVOICE_STATUS[i.status]?.label || i.status}</Badge></td>
                      <td><Link to={`/invoices/${i.id}`} className="btn btn-sm btn-secondary">مشاهده</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'reminders' && (
        <Card title="سرویس‌های دوره‌ای خودرو" subtitle="موعد سرویس‌های بعدی بر اساس تاریخ و کیلومتر فعلی خودرو محاسبه می‌شود."
          action={canRem && <button type="button" className="btn btn-primary btn-sm" onClick={() => setRemModal({ open: true, mode: 'create', reminder: null })}><PlusCircle size={14} /> افزودن سرویس دوره‌ای</button>}>
          <ReminderCards items={data.reminders} />
        </Card>
      )}

      <VehicleModal open={vehicleModal} vehicle={data} onClose={() => setVehicleModal(false)} onSaved={() => load(true)} />
      <ReminderModal
        open={remModal.open} mode={remModal.mode} reminder={remModal.reminder}
        vehicleId={data.id} vehicles={[data]}
        onClose={() => setRemModal({ open: false, mode: 'create', reminder: null })} onSaved={() => load(true)}
      />
    </div>
  );
}
