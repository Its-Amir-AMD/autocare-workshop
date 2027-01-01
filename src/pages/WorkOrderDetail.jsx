import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight, ClipboardList, Car, User, Phone, Wrench, Package, ReceiptText, Pencil, Trash2, PlusCircle,
  Check, CheckCircle2, AlertTriangle, XCircle, Info, FileText, Paperclip, Upload, Clock, TrendingUp, History,
  ExternalLink, CircleDollarSign, Save, X
} from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useConfirm, useToast } from '../context.jsx';
import { Card, PageHeader, Loading, EmptyState, Badge, Tabs, Modal, Field, JalaliDateInput, FormError, Spinner } from '../components/ui.jsx';
import {
  cx, faDate, faDateTime, faNum, money, toNum, WO_STATUSES, WO_STATUS, INVOICE_STATUS, CHECK_RESULTS,
  todayIso, isoToLocalInput, localInputToIso, vehicleName
} from '../utils.js';

const CHECK_OPTS = [
  { key: 'ok', label: 'سالم', icon: CheckCircle2 },
  { key: 'check', label: 'نیازمند بررسی / سرویس', icon: AlertTriangle },
  { key: 'repair', label: 'نیازمند تعمیر / تعویض', icon: XCircle }
];

function ChecklistRow({ item, index, editable, busy, onPatch, onDelete }) {
  const [note, setNote] = useState(item.note || '');
  useEffect(() => { setNote(item.note || ''); }, [item.note]);
  return (
    <div className="check-item">
      <div className="check-num">{faNum(index + 1)}</div>
      <div className="check-main">
        <div className={cx('check-title')}>{item.title}</div>
        <div className="check-opts">
          {CHECK_OPTS.map((o) => (
            <button type="button" key={o.key} className={cx('check-opt', o.key, item.status === o.key && 'active')} disabled={!editable || busy} onClick={() => onPatch(item.id, { status: o.key })}>
              <o.icon size={13} /> {o.label}
            </button>
          ))}
        </div>
        {editable ? (
          <textarea
            className="input check-note" rows={1} placeholder="توضیح اختصاصی این مورد (اختیاری)"
            value={note} disabled={busy}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => { if (note !== (item.note || '')) onPatch(item.id, { note }); }}
          />
        ) : item.note ? <div className="cell-sub" style={{ marginTop: 6, fontSize: 12 }}>{item.note}</div> : null}
      </div>
      {editable && <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => onDelete(item)} title="حذف این مورد" aria-label="حذف این مورد"><Trash2 size={14} /></button>}
    </div>
  );
}

export default function WorkOrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPerm } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const fileRef = useRef(null);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('services');
  const [techs, setTechs] = useState([]);
  const [services, setServices] = useState([]);
  const [parts, setParts] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [tplPick, setTplPick] = useState('');
  const [svcForm, setSvcForm] = useState({ service_id: '', name: '', unit_price: '', quantity: 1 });
  const [partForm, setPartForm] = useState({ part_id: '', quantity: 1, unit_price: '' });
  const [lineEdit, setLineEdit] = useState(null);
  const [newCheckTitle, setNewCheckTitle] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [uploading, setUploading] = useState(false);

  const [modal, setModal] = useState(null);
  const [modalErr, setModalErr] = useState('');
  const [modalBusy, setModalBusy] = useState(false);
  const [statusForm, setStatusForm] = useState({ status: '', note: '' });
  const [editForm, setEditForm] = useState({});
  const [invForm, setInvForm] = useState({});

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try { setData(await api(`/work-orders/${id}`)); }
    catch (e) { if (e.status !== 404) toast.error(errMsg(e)); setData(null); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    load();
    Promise.all([
      api('/users/options').catch(() => ({ items: [] })),
      api('/services').catch(() => ({ items: [] })),
      api('/parts?limit=200&sort=p.name&dir=asc').catch(() => ({ items: [] })),
      api('/checklists/templates').catch(() => ({ items: [] }))
    ]).then(([t, s, p, c]) => {
      setTechs(t.items); setServices(s.items.filter((x) => x.active !== 0)); setParts(p.items);
      setTemplates(c.items); setTplPick(c.items[0]?.id || '');
    });
  }, [id]);

  if (loading && !data) return <Loading label="در حال بارگذاری سفارش تعمیر…" />;
  if (!data) return <EmptyState icon={ClipboardList} title="سفارش تعمیر پیدا نشد" action={<Link to="/work-orders" className="btn btn-primary">بازگشت به سفارش‌ها</Link>} />;

  const canManage = hasPerm('workorders.manage');
  const canStatus = hasPerm('workorders.status');
  const canChecklist = hasPerm('workorders.checklist');
  const isFinal = ['delivered', 'canceled'].includes(data.status);
  const linesEditable = canManage && !isFinal && !data.invoice;
  const checklistEditable = canChecklist && !isFinal;
  const checklist = data.checklist;
  const inv = data.invoice;

  const closeModal = () => { setModal(null); setModalErr(''); setModalBusy(false); };

  const runLineAction = async (key, fn, okMsg) => {
    setBusyKey(key);
    try {
      const updated = await fn();
      if (updated) setData(updated);
      if (okMsg) toast.success(okMsg);
      return updated;
    } catch (e) { toast.error(errMsg(e)); return null; }
    finally { setBusyKey(''); }
  };

  /* ---------- خدمات ---------- */
  const pickService = (val) => {
    if (val === 'custom') { setSvcForm({ service_id: 'custom', name: '', unit_price: '', quantity: 1 }); return; }
    if (!val) { setSvcForm({ service_id: '', name: '', unit_price: '', quantity: 1 }); return; }
    const s = services.find((x) => x.id === Number(val));
    setSvcForm({ service_id: val, name: s?.name || '', unit_price: s?.base_price ?? '', quantity: 1 });
  };
  const addService = async () => {
    let body;
    if (svcForm.service_id === 'custom') {
      if (svcForm.name.trim().length < 2) { toast.error('نام خدمت دلخواه را وارد کنید.'); return; }
      body = { service_id: null, name: svcForm.name.trim(), unit_price: toNum(svcForm.unit_price), quantity: toNum(svcForm.quantity) || 1 };
    } else if (svcForm.service_id) {
      body = { service_id: Number(svcForm.service_id), name: svcForm.name, unit_price: svcForm.unit_price === '' ? undefined : toNum(svcForm.unit_price), quantity: toNum(svcForm.quantity) || 1 };
    } else { toast.error('یک خدمت از فهرست انتخاب کنید یا «خدمت دلخواه» را بزنید.'); return; }
    const r = await runLineAction('add-service', () => api(`/work-orders/${id}/services`, { method: 'POST', body }), 'خدمت به سفارش اضافه شد.');
    if (r) setSvcForm({ service_id: '', name: '', unit_price: '', quantity: 1 });
  };

  const pickPart = (val) => {
    if (!val) { setPartForm({ part_id: '', quantity: 1, unit_price: '' }); return; }
    const p = parts.find((x) => x.id === Number(val));
    setPartForm({ part_id: val, quantity: 1, unit_price: p?.sale_price ?? '' });
  };
  const addPart = async () => {
    if (!partForm.part_id) { toast.error('قطعه را از فهرست انتخاب کنید.'); return; }
    const qty = toNum(partForm.quantity);
    if (qty <= 0) { toast.error('تعداد قطعه باید بیشتر از صفر باشد.'); return; }
    const body = { part_id: Number(partForm.part_id), quantity: qty, unit_price: partForm.unit_price === '' ? undefined : toNum(partForm.unit_price) };
    const r = await runLineAction('add-part', () => api(`/work-orders/${id}/parts`, { method: 'POST', body }), 'قطعه به سفارش اضافه و از انبار کسر شد.');
    if (r) setPartForm({ part_id: '', quantity: 1, unit_price: '' });
  };

  const saveLineEdit = async () => {
    if (!lineEdit) return;
    const key = `edit-${lineEdit.kind}-${lineEdit.id}`;
    let r;
    if (lineEdit.kind === 'service') {
      if (!String(lineEdit.name || '').trim()) { toast.error('نام خدمت را وارد کنید.'); return; }
      r = await runLineAction(key, () => api(`/work-orders/services/${lineEdit.id}`, { method: 'PATCH', body: { name: lineEdit.name, unit_price: toNum(lineEdit.unit_price), quantity: toNum(lineEdit.quantity) } }), 'ردیف خدمت به‌روزرسانی شد.');
    } else {
      r = await runLineAction(key, () => api(`/work-orders/parts/${lineEdit.id}`, { method: 'PATCH', body: { unit_price: toNum(lineEdit.unit_price), quantity: toNum(lineEdit.quantity) } }), 'ردیف قطعه به‌روزرسانی شد و موجودی انبار اصلاح گردید.');
    }
    if (r) setLineEdit(null);
  };

  const deleteLine = async (kind, line) => {
    const ok = await confirm(kind === 'service'
      ? `خدمت «${line.name}» از این سفارش حذف شود؟`
      : `قطعه «${line.name}» از این سفارش حذف شود؟ موجودی آن به انبار برگردانده می‌شود.`, { title: 'حذف ردیف سفارش' });
    if (!ok) return;
    if (kind === 'service') await runLineAction(`del-service-${line.id}`, () => api(`/work-orders/services/${line.id}`, { method: 'DELETE' }), 'خدمت حذف شد.');
    else await runLineAction(`del-part-${line.id}`, () => api(`/work-orders/parts/${line.id}`, { method: 'DELETE' }), 'قطعه حذف و موجودی انبار برگشت داده شد.');
    setLineEdit(null);
  };

  /* ---------- چک‌لیست ---------- */
  const createChecklist = async () => {
    if (!tplPick) { toast.error('قالب چک‌لیست را انتخاب کنید.'); return; }
    await runLineAction('cl-create', () => api(`/checklists/work-orders/${id}`, { method: 'POST', body: { template_id: Number(tplPick) } }), 'چک‌لیست بازرسی ایجاد شد.');
  };
  const patchResult = async (rid, body) => {
    setBusyKey(`chk-${rid}`);
    try { setData(await api(`/checklists/results/${rid}`, { method: 'PATCH', body })); }
    catch (e) { toast.error(errMsg(e)); }
    finally { setBusyKey(''); }
  };
  const deleteResult = async (item) => {
    const ok = await confirm(`مورد «${item.title}» از چک‌لیست حذف شود؟`, { title: 'حذف مورد چک‌لیست' });
    if (!ok) return;
    await runLineAction(`chk-del-${item.id}`, () => api(`/checklists/results/${item.id}`, { method: 'DELETE' }), 'مورد از چک‌لیست حذف شد.');
  };
  const addCheckItem = async () => {
    if (newCheckTitle.trim().length < 2) { toast.error('عنوان مورد جدید را وارد کنید.'); return; }
    const r = await runLineAction('chk-add', () => api(`/checklists/work-orders/${id}/items`, { method: 'POST', body: { title: newCheckTitle.trim() } }), 'مورد جدید به چک‌لیست اضافه شد.');
    if (r) setNewCheckTitle('');
  };

  /* ---------- وضعیت، ویرایش، فاکتور ---------- */
  const openStatus = () => { setStatusForm({ status: '', note: '' }); setModalErr(''); setModal('status'); };
  const submitStatus = async () => {
    if (!statusForm.status) { setModalErr('وضعیت جدید را انتخاب کنید.'); return; }
    setModalBusy(true); setModalErr('');
    try {
      const updated = await api(`/work-orders/${id}/status`, { method: 'PATCH', body: statusForm });
      setData(updated); closeModal();
      toast.success(`وضعیت سفارش به «${WO_STATUS[statusForm.status]?.label}» تغییر کرد.`);
    } catch (e) { setModalErr(errMsg(e)); } finally { setModalBusy(false); }
  };

  const openEdit = () => {
    setEditForm({
      mileage: data.mileage, technician_id: data.technician_id || '', estimated_delivery: isoToLocalInput(data.estimated_delivery),
      customer_complaint: data.customer_complaint || '', initial_check: data.initial_check || '', mechanic_notes: data.mechanic_notes || '',
      labor_fee: data.labor_fee, discount: data.discount, tax_rate: data.tax_rate
    });
    setModalErr(''); setModal('edit');
  };
  const submitEdit = async () => {
    setModalBusy(true); setModalErr('');
    try {
      const body = {
        mileage: toNum(editForm.mileage), technician_id: editForm.technician_id || null,
        estimated_delivery: localInputToIso(editForm.estimated_delivery), customer_complaint: editForm.customer_complaint,
        initial_check: editForm.initial_check, mechanic_notes: editForm.mechanic_notes
      };
      if (!inv) { body.labor_fee = toNum(editForm.labor_fee); body.discount = toNum(editForm.discount); body.tax_rate = toNum(editForm.tax_rate); }
      const updated = await api(`/work-orders/${id}`, { method: 'PUT', body });
      setData(updated); closeModal(); toast.success('اطلاعات سفارش به‌روزرسانی شد.');
    } catch (e) { setModalErr(errMsg(e)); } finally { setModalBusy(false); }
  };

  const openInvoice = () => {
    setInvForm({ invoice_date: todayIso(), labor_fee: data.totals.laborFee, discount: data.discount, tax_rate: data.tax_rate, notes: '' });
    setModalErr(''); setModal('invoice');
  };
  const invPreview = (() => {
    const subtotal = data.totals.servicesTotal + data.totals.partsTotal + toNum(invForm.labor_fee);
    const disc = Math.min(toNum(invForm.discount), subtotal);
    const tax = Math.round(((subtotal - disc) * toNum(invForm.tax_rate)) / 100);
    return { subtotal, disc, tax, total: Math.round(subtotal - disc + tax) };
  })();
  const submitInvoice = async () => {
    if (invPreview.subtotal <= 0) { setModalErr('سفارش هیچ خدمت، قطعه یا اجرتی ندارد. ابتدا اقلام سفارش را ثبت کنید.'); return; }
    setModalBusy(true); setModalErr('');
    try {
      const created = await api('/invoices', {
        method: 'POST',
        body: { work_order_id: Number(id), invoice_date: invForm.invoice_date, labor_fee: toNum(invForm.labor_fee), discount: toNum(invForm.discount), tax_rate: toNum(invForm.tax_rate), notes: invForm.notes }
      });
      toast.success(`فاکتور ${created.invoice_no} با موفقیت صادر شد.`);
      navigate(`/invoices/${created.id}`);
    } catch (e) { setModalErr(errMsg(e)); setModalBusy(false); }
  };

  const removeOrder = async () => {
    const ok = await confirm('این سفارش لغوشده به‌طور کامل حذف شود؟ سوابق آن قابل بازگشت نیست.', { title: 'حذف سفارش لغوشده' });
    if (!ok) return;
    try { await api(`/work-orders/${id}`, { method: 'DELETE' }); toast.success('سفارش حذف شد.'); navigate('/work-orders'); }
    catch (e) { toast.error(errMsg(e)); }
  };

  /* ---------- پیوست‌ها ---------- */
  const uploadAttachment = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      setData(await api(`/work-orders/${id}/attachments`, { method: 'POST', form: fd }));
      toast.success('فایل با موفقیت به سفارش پیوست شد.');
    } catch (err) { toast.error(errMsg(err)); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ''; }
  };
  const deleteAttachment = async (att) => {
    const ok = await confirm(`پیوست «${att.name}» حذف شود؟`, { title: 'حذف پیوست' });
    if (!ok) return;
    await runLineAction(`att-${att.id}`, () => api(`/work-orders/attachments/${att.id}`, { method: 'DELETE' }), 'پیوست حذف شد.');
  };

  const tabs = [
    { key: 'services', label: 'خدمات و قطعات', icon: Wrench, badge: data.services.length + data.parts.length },
    { key: 'checklist', label: 'چک‌لیست بازرسی', icon: CheckCircle2, badge: checklist ? `${faNum((checklist.results || []).filter((r) => r.status !== 'pending').length)}/${faNum((checklist.results || []).length)}` : null },
    { key: 'history', label: 'تاریخچه وضعیت', icon: History, badge: data.history.length },
    { key: 'files', label: 'پیوست‌ها', icon: Paperclip, badge: data.attachments.length }
  ];

  const nextStatuses = WO_STATUSES.filter((s) => s.key !== data.status);
  const clResults = checklist?.results || [];
  const clChecked = clResults.filter((r) => r.status !== 'pending').length;
  const clOk = clResults.filter((r) => r.status === 'ok').length;
  const clCheck = clResults.filter((r) => r.status === 'check').length;
  const clRepair = clResults.filter((r) => r.status === 'repair').length;
  const clPercent = clResults.length ? Math.round((clChecked / clResults.length) * 100) : 0;

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <Link to="/work-orders" className="btn btn-ghost btn-sm"><ArrowRight size={15} /> بازگشت به سفارش‌های تعمیر</Link>
      </div>

      <div className="hero-card">
        <div className="hero-avatar">
          {data.image_url ? <img src={data.image_url} alt="" /> : <ClipboardList size={30} />}
        </div>
        <div className="hero-info">
          <div className="hero-title">
            <h1>{data.order_no}</h1>
            <Badge tone={WO_STATUS[data.status]?.tone} dot>{WO_STATUS[data.status]?.label || data.status}</Badge>
            {inv && <Badge tone={INVOICE_STATUS[inv.status]?.tone}><ReceiptText size={12} /> فاکتور {inv.invoice_no} — {INVOICE_STATUS[inv.status]?.label}</Badge>}
            {!inv && <Badge tone="slate">بدون فاکتور</Badge>}
          </div>
          <div className="hero-sub">
            <Car size={13} /> <Link to={`/vehicles/${data.vehicle_id}`} style={{ fontWeight: 700, color: 'var(--ink)' }}><span className="plate">{data.plate}</span> · {vehicleName(data)}</Link>
            <span>·</span>
            <User size={13} /> <Link to={`/customers/${data.customer_id}`} style={{ fontWeight: 600, color: 'var(--ink)' }}>{data.customer_name}</Link>
            <span>·</span>
            <Phone size={13} /> <span dir="ltr">{data.customer_phone || '—'}</span>
          </div>
          <div className="hero-meta">
            <div className="hero-meta-item"><span>تاریخ و ساعت پذیرش</span><b>{faDateTime(data.received_at)}</b></div>
            <div className="hero-meta-item"><span>کیلومتر پذیرش</span><b>{faNum(data.mileage)} کیلومتر</b></div>
            <div className="hero-meta-item"><span>مسئول تعمیرات</span><b>{data.technician_name || 'تعیین‌نشده'}</b></div>
            <div className="hero-meta-item"><span>زمان تقریبی تحویل</span><b>{data.estimated_delivery ? faDateTime(data.estimated_delivery) : '—'}</b></div>
            {data.closed_at && <div className="hero-meta-item"><span>تاریخ تحویل / بستن</span><b>{faDateTime(data.closed_at)}</b></div>}
          </div>
        </div>
        <div className="hero-actions">
          {canStatus && !isFinal && <button type="button" className="btn btn-dark" onClick={openStatus}><TrendingUp size={15} /> تغییر وضعیت</button>}
          {canManage && !isFinal && <button type="button" className="btn btn-secondary" onClick={openEdit}><Pencil size={15} /> ویرایش اطلاعات</button>}
          {inv ? (
            <Link to={`/invoices/${inv.id}`} className="btn btn-primary"><ReceiptText size={15} /> مشاهده فاکتور</Link>
          ) : (
            hasPerm('invoices.manage') && data.status !== 'canceled' && <button type="button" className="btn btn-primary" onClick={openInvoice}><ReceiptText size={15} /> صدور فاکتور</button>
          )}
          {canManage && data.status === 'canceled' && <button type="button" className="btn btn-danger-soft" onClick={removeOrder}><Trash2 size={15} /> حذف سفارش</button>}
        </div>
      </div>

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'services' && (
        <div className="detail-grid">
          <div className="stack">
            {!linesEditable && canManage && !isFinal && inv && (
              <div className="notice notice-amber"><Info size={16} /><span>برای این سفارش فاکتور صادر شده است. برای تغییر خدمات یا قطعات، ابتدا از صفحه فاکتور آن را (در صورت نداشتن پرداخت) حذف کنید.</span></div>
            )}
            {isFinal && (
              <div className="notice notice-slate"><Info size={16} /><span>{data.status === 'delivered' ? 'این سفارش تحویل شده و سوابق آن نهایی است؛ امکان ویرایش اقلام وجود ندارد.' : 'این سفارش لغو شده است؛ امکان ویرایش اقلام وجود ندارد.'}</span></div>
            )}

            <Card title="خدمات انجام‌شده" subtitle="خدمات تعمیرگاهی ثبت‌شده روی این سفارش" noPad
              action={<Badge tone="orange">{faNum(data.services.length)} خدمت</Badge>}>
              {data.services.length === 0 ? <EmptyState compact icon={Wrench} title="هنوز خدمتی به این سفارش اضافه نشده" desc={linesEditable ? 'از فرم پایین، خدمت موردنیاز را انتخاب و به سفارش اضافه کنید.' : undefined} /> : (
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>#</th><th>نام خدمت</th><th>تعداد</th><th>مبلغ واحد (تومان)</th><th>جمع</th><th></th></tr></thead>
                    <tbody>
                      {data.services.map((s, idx) => {
                        const editing = lineEdit?.kind === 'service' && lineEdit.id === s.id;
                        return (
                          <tr key={s.id}>
                            <td className="muted">{faNum(idx + 1)}</td>
                            <td>
                              {editing ? <input className="input input-sm" value={lineEdit.name} onChange={(e) => setLineEdit({ ...lineEdit, name: e.target.value })} style={{ minWidth: 150 }} /> : (
                                <><div className="cell-main">{s.name}</div>{s.note && <div className="cell-sub">{s.note}</div>}<div className="cell-sub">{s.service_id ? 'از فهرست خدمات' : 'خدمت دلخواه'}{s.technician_name ? ` · ${s.technician_name}` : ''}</div></>
                              )}
                            </td>
                            <td>{editing ? <input className="input input-sm num-in" type="number" min="0.5" step="0.5" value={lineEdit.quantity} onChange={(e) => setLineEdit({ ...lineEdit, quantity: e.target.value })} /> : <span className="num cell-main">{faNum(s.quantity)}</span>}</td>
                            <td>{editing ? <input className="input input-sm price-in" type="number" min="0" value={lineEdit.unit_price} onChange={(e) => setLineEdit({ ...lineEdit, unit_price: e.target.value })} /> : <span className="num">{faNum(s.unit_price)}</span>}</td>
                            <td className="num cell-main">{money(s.unit_price * s.quantity)}</td>
                            <td>
                              {editing ? (
                                <div className="cell-actions"><button type="button" className="btn btn-sm btn-success" onClick={saveLineEdit} disabled={busyKey === `edit-service-${s.id}`}><Save size={14} /></button><button type="button" className="btn btn-sm btn-secondary" onClick={() => setLineEdit(null)}><X size={14} /></button></div>
                              ) : linesEditable ? (
                                <div className="cell-actions"><button type="button" className="btn btn-sm btn-secondary" onClick={() => setLineEdit({ kind: 'service', id: s.id, name: s.name, unit_price: s.unit_price, quantity: s.quantity })} aria-label="ویرایش"><Pencil size={14} /></button><button type="button" className="btn btn-sm btn-danger-soft" onClick={() => deleteLine('service', s)} disabled={busyKey === `del-service-${s.id}`} aria-label="حذف"><Trash2 size={14} /></button></div>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {linesEditable && (
                <div className="add-line" style={{ margin: '0 16px 16px' }}>
                  <Field label="خدمت">
                    <select className="input" value={svcForm.service_id} onChange={(e) => pickService(e.target.value)}>
                      <option value="">— انتخاب خدمت —</option>
                      {services.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.category_name || 'بدون دسته'})</option>)}
                      <option value="custom">خدمت دلخواه (ورود دستی)…</option>
                    </select>
                  </Field>
                  {svcForm.service_id === 'custom' && (
                    <Field label="نام خدمت دلخواه">
                      <input className="input" value={svcForm.name} onChange={(e) => setSvcForm((f) => ({ ...f, name: e.target.value }))} placeholder="مثلاً تنظیم موتور" />
                    </Field>
                  )}
                  <Field label="مبلغ واحد (تومان)" className="price">
                    <input className="input" type="number" min="0" value={svcForm.unit_price} onChange={(e) => setSvcForm((f) => ({ ...f, unit_price: e.target.value }))} disabled={!svcForm.service_id} placeholder="۰" />
                  </Field>
                  <Field label="تعداد" className="narrow">
                    <input className="input" type="number" min="0.5" step="0.5" value={svcForm.quantity} onChange={(e) => setSvcForm((f) => ({ ...f, quantity: e.target.value }))} />
                  </Field>
                  <button type="button" className="btn btn-primary" onClick={addService} disabled={!svcForm.service_id || busyKey === 'add-service'}><PlusCircle size={15} /> افزودن خدمت</button>
                </div>
              )}
            </Card>

            <Card title="قطعات مصرف‌شده" subtitle="قطعات تعویض‌شده؛ با افزودن هر قطعه، موجودی انبار به‌صورت خودکار کاهش می‌یابد." noPad
              action={<Badge tone="purple">{faNum(data.parts.length)} قطعه</Badge>}>
              {data.parts.length === 0 ? <EmptyState compact icon={Package} title="هنوز قطعه‌ای برای این سفارش ثبت نشده" desc={linesEditable ? 'قطعه موردنیاز را از انبار انتخاب کنید؛ موجودی به‌صورت خودکار کم می‌شود.' : undefined} /> : (
                <div className="table-wrap">
                  <table className="tbl">
                    <thead><tr><th>#</th><th>نام قطعه</th><th>تعداد</th><th>قیمت واحد (تومان)</th><th>جمع</th><th></th></tr></thead>
                    <tbody>
                      {data.parts.map((p, idx) => {
                        const editing = lineEdit?.kind === 'part' && lineEdit.id === p.id;
                        return (
                          <tr key={p.id}>
                            <td className="muted">{faNum(idx + 1)}</td>
                            <td><div className="cell-main">{p.name}</div><div className="cell-sub">کد: {p.code || '—'}{p.part_id ? '' : ' · قطعه حذف‌شده از انبار'}</div></td>
                            <td>{editing ? <input className="input input-sm num-in" type="number" min="0.5" step="0.5" value={lineEdit.quantity} onChange={(e) => setLineEdit({ ...lineEdit, quantity: e.target.value })} /> : <span className="num cell-main">{faNum(p.quantity)}</span>}</td>
                            <td>{editing ? <input className="input input-sm price-in" type="number" min="0" value={lineEdit.unit_price} onChange={(e) => setLineEdit({ ...lineEdit, unit_price: e.target.value })} /> : <span className="num">{faNum(p.unit_price)}</span>}</td>
                            <td className="num cell-main">{money(p.unit_price * p.quantity)}</td>
                            <td>
                              {editing ? (
                                <div className="cell-actions"><button type="button" className="btn btn-sm btn-success" onClick={saveLineEdit} disabled={busyKey === `edit-part-${p.id}`}><Save size={14} /></button><button type="button" className="btn btn-sm btn-secondary" onClick={() => setLineEdit(null)}><X size={14} /></button></div>
                              ) : linesEditable ? (
                                <div className="cell-actions"><button type="button" className="btn btn-sm btn-secondary" onClick={() => setLineEdit({ kind: 'part', id: p.id, unit_price: p.unit_price, quantity: p.quantity })} aria-label="ویرایش"><Pencil size={14} /></button><button type="button" className="btn btn-sm btn-danger-soft" onClick={() => deleteLine('part', p)} disabled={busyKey === `del-part-${p.id}`} aria-label="حذف"><Trash2 size={14} /></button></div>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {linesEditable && (
                <div className="add-line" style={{ margin: '0 16px 16px' }}>
                  <Field label="قطعه از انبار">
                    <select className="input" value={partForm.part_id} onChange={(e) => pickPart(e.target.value)}>
                      <option value="">— انتخاب قطعه —</option>
                      {parts.map((p) => <option key={p.id} value={p.id} disabled={p.stock <= 0}>{p.name}{p.code ? ` (${p.code})` : ''} — موجودی: ${faNum(p.stock)} ${p.unit}{p.stock <= 0 ? ' (ناموجود)' : ''}</option>)}
                    </select>
                  </Field>
                  <Field label="تعداد" className="narrow">
                    <input className="input" type="number" min="0.5" step="0.5" value={partForm.quantity} onChange={(e) => setPartForm((f) => ({ ...f, quantity: e.target.value }))} />
                  </Field>
                  <Field label="قیمت فروش واحد (تومان)" className="price">
                    <input className="input" type="number" min="0" value={partForm.unit_price} onChange={(e) => setPartForm((f) => ({ ...f, unit_price: e.target.value }))} disabled={!partForm.part_id} placeholder="۰" />
                  </Field>
                  <button type="button" className="btn btn-primary" onClick={addPart} disabled={!partForm.part_id || busyKey === 'add-part'}><PlusCircle size={15} /> افزودن قطعه</button>
                </div>
              )}
            </Card>

            <Card title="شرح مشکل، بررسی اولیه و یادداشت مکانیک" action={canManage && !isFinal && <button type="button" className="btn btn-secondary btn-sm" onClick={openEdit}><Pencil size={14} /> ویرایش</button>}>
              <div className="dl" style={{ gridTemplateColumns: '1fr' }}>
                <div className="dl-item"><dt>شرح مشکل اعلام‌شده توسط مشتری</dt><dd style={{ fontWeight: 500 }}>{data.customer_complaint || 'ثبت نشده است.'}</dd></div>
                <div className="dl-item"><dt>بررسی اولیه خودرو</dt><dd style={{ fontWeight: 500 }}>{data.initial_check || 'ثبت نشده است.'}</dd></div>
                <div className="dl-item"><dt>توضیحات و یادداشت مکانیک</dt><dd style={{ fontWeight: 500 }}>{data.mechanic_notes || 'ثبت نشده است.'}</dd></div>
              </div>
            </Card>
          </div>

          <div className="stack">
            <Card title="خلاصه مالی سفارش" action={canManage && !isFinal && <button type="button" className="btn btn-ghost btn-sm" onClick={openEdit}><Pencil size={13} /> ویرایش</button>}>
              <div className="summary-line"><span>جمع خدمات</span><b>{money(data.totals.servicesTotal)}</b></div>
              <div className="summary-line"><span>جمع قطعات</span><b>{money(data.totals.partsTotal)}</b></div>
              <div className="summary-line"><span>اجرت تعمیر</span><b>{money(data.totals.laborFee)}</b></div>
              {data.totals.discount > 0 && <div className="summary-line discount"><span>تخفیف</span><b>{money(data.totals.discount)}</b></div>}
              {data.totals.taxAmount > 0 && <div className="summary-line"><span>مالیات ({faNum(data.totals.taxRate)}٪)</span><b>{money(data.totals.taxAmount)}</b></div>}
              <div className="summary-line total"><span>مبلغ کل سفارش</span><b>{money(data.totals.total)}</b></div>
              {!inv && hasPerm('invoices.manage') && data.status !== 'canceled' && (
                <button type="button" className="btn btn-primary btn-block mt-2" onClick={openInvoice}><ReceiptText size={15} /> صدور فاکتور برای این سفارش</button>
              )}
            </Card>

            {inv && (
              <Card title="وضعیت فاکتور" action={<Badge tone={INVOICE_STATUS[inv.status]?.tone}>{INVOICE_STATUS[inv.status]?.label}</Badge>}>
                <div className="summary-line"><span>شماره فاکتور</span><b>{inv.invoice_no}</b></div>
                <div className="summary-line"><span>مبلغ فاکتور</span><b>{money(inv.total)}</b></div>
                <div className="summary-line"><span>پرداخت‌شده</span><b style={{ color: 'var(--green)' }}>{money(inv.paid_total)}</b></div>
                <div className="summary-line total"><span>مانده</span><b style={{ color: inv.remaining > 0.009 ? 'var(--red)' : 'var(--green)' }}>{money(inv.remaining)}</b></div>
                <Link to={`/invoices/${inv.id}`} className="btn btn-secondary btn-block mt-2"><ReceiptText size={15} /> مشاهده و چاپ فاکتور</Link>
              </Card>
            )}

            <Card title="خودرو و مالک">
              <div className="dl" style={{ gridTemplateColumns: '1fr' }}>
                <div className="dl-item"><dt>خودرو</dt><dd><Link to={`/vehicles/${data.vehicle_id}`} className="plate">{data.plate}</Link> — {vehicleName(data)}</dd></div>
                <div className="dl-item"><dt>مالک</dt><dd><Link to={`/customers/${data.customer_id}`}>{data.customer_name}</Link> — <span dir="ltr">{data.customer_phone || '—'}</span></dd></div>
                <div className="dl-item"><dt>کیلومتر فعلی پرونده خودرو</dt><dd>{faNum(data.mileage)} کیلومتر (طبق آخرین پذیرش)</dd></div>
                <div className="dl-item"><dt>پذیرش‌کننده</dt><dd>{data.created_by_name || '—'}</dd></div>
                {data.estimated_delivery && <div className="dl-item"><dt>زمان تقریبی تحویل</dt><dd>{faDateTime(data.estimated_delivery)}</dd></div>}
              </div>
              <Link to={`/vehicles/${data.vehicle_id}`} className="btn btn-secondary btn-sm btn-block mt-2"><Car size={14} /> مشاهده پرونده کامل خودرو</Link>
            </Card>
          </div>
        </div>
      )}

      {tab === 'checklist' && (
        !checklist ? (
          <Card title="چک‌لیست بازرسی خودرو" subtitle="برای این سفارش هنوز چک‌لیستی ایجاد نشده است.">
            <EmptyState icon={CheckCircle2} title="چک‌لیست بازرسی ثبت نشده است"
              desc="با ایجاد چک‌لیست از قالب‌های تعریف‌شده، موارد بازرسی خودرو را یک‌به‌یک بررسی و نتیجه هر مورد را ثبت کنید."
              action={checklistEditable ? (
                <div className="row wrap" style={{ justifyContent: 'center' }}>
                  <select className="input" style={{ maxWidth: 300 }} value={tplPick} onChange={(e) => setTplPick(e.target.value)}>
                    {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({faNum(t.items.length)} مورد)</option>)}
                  </select>
                  <button type="button" className="btn btn-primary" onClick={createChecklist} disabled={!tplPick || busyKey === 'cl-create'}><PlusCircle size={15} /> {busyKey === 'cl-create' ? 'در حال ایجاد…' : 'ایجاد چک‌لیست بازرسی'}</button>
                </div>
              ) : null} />
          </Card>
        ) : (
          <Card
            title={`چک‌لیست بازرسی — ${checklist.template_name || 'چک‌لیست'}`}
            subtitle={checklist.completed_at ? `تکمیل‌شده در ${faDateTime(checklist.completed_at)}${checklist.completed_by_name ? ` توسط ${checklist.completed_by_name}` : ''}` : 'برای تکمیل چک‌لیست، وضعیت همه موارد را مشخص کنید.'}
            action={<Badge tone={checklist.completed_at ? 'green' : 'amber'}>{checklist.completed_at ? 'تکمیل‌شده' : 'در حال بررسی'}</Badge>}
          >
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span className="muted small">پیشرفت بررسی: {faNum(clChecked)} از {faNum(clResults.length)} مورد</span>
              <b className="small">{faNum(clPercent)}٪</b>
            </div>
            <div className="check-progress"><div style={{ width: `${clPercent}%` }} /></div>
            <div className="check-summary">
              <span className="check-mini ok"><CheckCircle2 size={13} /> سالم: {faNum(clOk)}</span>
              <span className="check-mini check"><AlertTriangle size={13} /> نیازمند بررسی: {faNum(clCheck)}</span>
              <span className="check-mini repair"><XCircle size={13} /> نیازمند تعمیر: {faNum(clRepair)}</span>
              <span className="check-mini" style={{ background: '#f1f5f9', color: '#64748b' }}>بررسی‌نشده: {faNum(clResults.length - clChecked)}</span>
            </div>
            {clResults.map((item, idx) => (
              <ChecklistRow key={item.id} item={item} index={idx} editable={checklistEditable} busy={busyKey === `chk-${item.id}`} onPatch={patchResult} onDelete={deleteResult} />
            ))}
            {checklistEditable && (
              <div className="add-line">
                <Field label="افزودن مورد اختصاصی به این چک‌لیست">
                  <input className="input" value={newCheckTitle} onChange={(e) => setNewCheckTitle(e.target.value)} placeholder="مثلاً بررسی عملکرد کولر" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCheckItem(); } }} />
                </Field>
                <button type="button" className="btn btn-secondary" onClick={addCheckItem} disabled={busyKey === 'chk-add'}><PlusCircle size={15} /> افزودن مورد</button>
              </div>
            )}
            {!checklistEditable && !isFinal && <div className="notice notice-slate mt-2"><Info size={15} /><span>شما اجازه ثبت نتیجه بازرسی را ندارید؛ فقط مشاهده چک‌لیست برای شما فعال است.</span></div>}
          </Card>
        )
      )}

      {tab === 'history' && (
        <Card title="تاریخچه تغییرات وضعیت سفارش" subtitle="همه تغییرات وضعیت با زمان، کاربر و یادداشت ثبت می‌شوند.">
          {data.history.length === 0 ? <EmptyState compact icon={History} title="تاریخچه‌ای ثبت نشده است" /> : (
            <div className="timeline">
              {data.history.map((h) => (
                <div className="tl-item" key={h.id}>
                  <div className="tl-icon status"><TrendingUp size={15} /></div>
                  <div className="tl-content">
                    <div className="tl-head">
                      <div className="tl-title">
                        {h.from_status ? (<><Badge tone={WO_STATUS[h.from_status]?.tone}>{WO_STATUS[h.from_status]?.label || h.from_status}</Badge> <span style={{ margin: '0 4px' }}>←</span> <Badge tone={WO_STATUS[h.to_status]?.tone}>{WO_STATUS[h.to_status]?.label || h.to_status}</Badge></>) : (<><Badge tone={WO_STATUS[h.to_status]?.tone}>{WO_STATUS[h.to_status]?.label || h.to_status}</Badge> <span className="muted small" style={{ marginRight: 6 }}>ایجاد سفارش</span></>)}
                      </div>
                      <div className="tl-date">{faDateTime(h.created_at)}</div>
                    </div>
                    <div className="tl-detail">{h.note || 'بدون یادداشت'}{h.user_name ? ` · ثبت توسط ${h.user_name}` : ''}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'files' && (
        <Card title="تصاویر و فایل‌های مرتبط با تعمیرات" subtitle="تصاویر خودرو، قطعات معیوب، فاکتورهای کاغذی یا گزارش‌های PDF را به این سفارش پیوست کنید."
          action={canManage && (
            <>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => fileRef.current?.click()} disabled={uploading}><Upload size={14} /> {uploading ? 'در حال بارگذاری…' : 'افزودن فایل / تصویر'}</button>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" hidden onChange={uploadAttachment} />
            </>
          )}>
          {data.attachments.length === 0 ? <EmptyState icon={Paperclip} title="پیوستی برای این سفارش ثبت نشده است" desc="فقط فایل تصویری (JPG، PNG، WebP، GIF) یا PDF تا حجم ۱۰ مگابایت مجاز است." /> : (
            <div className="att-grid">
              {data.attachments.map((att) => (
                <div className="att-card" key={att.id}>
                  <a href={att.url} target="_blank" rel="noreferrer" title={att.name}>
                    {att.mime?.startsWith('image/') ? <img src={att.url} alt={att.name} /> : <div className="att-file"><FileText size={28} /></div>}
                  </a>
                  <div className="att-name" title={att.name}>{att.name}</div>
                  {canManage && <button type="button" className="att-del" onClick={() => deleteAttachment(att)} aria-label="حذف پیوست"><Trash2 size={13} /></button>}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* ============ Modal: تغییر وضعیت ============ */}
      <Modal open={modal === 'status'} onClose={closeModal} title="تغییر وضعیت سفارش تعمیر" subtitle={`${data.order_no} — وضعیت فعلی: ${WO_STATUS[data.status]?.label}`}
        footer={<><button type="button" className="btn btn-primary" onClick={submitStatus} disabled={modalBusy}>{modalBusy ? 'در حال ثبت…' : 'ثبت تغییر وضعیت'}</button><button type="button" className="btn btn-secondary" onClick={closeModal}>انصراف</button></>}>
        <div className="form-grid">
          <Field label="وضعیت جدید" required className="span-2">
            <select className="input" value={statusForm.status} onChange={(e) => setStatusForm((f) => ({ ...f, status: e.target.value }))}>
              <option value="">— انتخاب وضعیت جدید —</option>
              {nextStatuses.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </Field>
          <Field label="یادداشت تغییر وضعیت (اختیاری)" className="span-2" hint="مثلاً «تعمیرات پایان یافت و خودرو آماده تحویل است.»">
            <textarea className="input" rows={2} value={statusForm.note} onChange={(e) => setStatusForm((f) => ({ ...f, note: e.target.value }))} />
          </Field>
          {statusForm.status === 'delivered' && <div className="notice notice-amber span-2"><AlertTriangle size={16} /><span>با ثبت وضعیت «تحویل‌شده»، سفارش نهایی می‌شود و دیگر قابل ویرایش یا تغییر وضعیت نخواهد بود. در صورت وجود بدهی، فاکتور همچنان قابل پیگیری است.</span></div>}
          {statusForm.status === 'canceled' && <div className="notice notice-red span-2"><AlertTriangle size={16} /><span>سفارش لغوشده نهایی است. در صورت نیاز می‌توانید آن را (در صورت نداشتن فاکتور) حذف کنید.</span></div>}
          {modalErr && <div className="span-2"><FormError>{modalErr}</FormError></div>}
        </div>
      </Modal>

      {/* ============ Modal: ویرایش اطلاعات سفارش ============ */}
      <Modal open={modal === 'edit'} onClose={closeModal} size="lg" title="ویرایش اطلاعات سفارش تعمیر" subtitle={data.order_no}
        footer={<><button type="button" className="btn btn-primary" onClick={submitEdit} disabled={modalBusy}><Save size={15} /> {modalBusy ? 'در حال ذخیره…' : 'ذخیره تغییرات'}</button><button type="button" className="btn btn-secondary" onClick={closeModal}>انصراف</button></>}>
        <div className="form-grid">
          {inv && <div className="notice notice-amber span-2"><Info size={16} /><span>فاکتور صادر شده است؛ مبالغ مالی (اجرت، تخفیف و مالیات) از این بخش قابل تغییر نیست و باید از صفحه فاکتور اصلاح شود.</span></div>}
          <Field label="کیلومتر پذیرش" required>
            <input className="input" type="number" min="0" value={editForm.mileage ?? ''} onChange={(e) => setEditForm((f) => ({ ...f, mileage: e.target.value }))} />
          </Field>
          <Field label="مسئول انجام تعمیرات">
            <select className="input" value={editForm.technician_id || ''} onChange={(e) => setEditForm((f) => ({ ...f, technician_id: e.target.value }))}>
              <option value="">— تعیین‌نشده —</option>
              {techs.map((t) => <option key={t.id} value={t.id}>{t.full_name} ({t.role_name})</option>)}
            </select>
          </Field>
          <Field label="زمان تقریبی تحویل" className="span-2">
            <input className="input" type="datetime-local" value={editForm.estimated_delivery || ''} onChange={(e) => setEditForm((f) => ({ ...f, estimated_delivery: e.target.value }))} />
          </Field>
          <Field label="شرح مشکل اعلام‌شده توسط مشتری" className="span-2">
            <textarea className="input" rows={2} value={editForm.customer_complaint || ''} onChange={(e) => setEditForm((f) => ({ ...f, customer_complaint: e.target.value }))} />
          </Field>
          <Field label="بررسی اولیه خودرو" className="span-2">
            <textarea className="input" rows={2} value={editForm.initial_check || ''} onChange={(e) => setEditForm((f) => ({ ...f, initial_check: e.target.value }))} />
          </Field>
          <Field label="توضیحات و یادداشت مکانیک" className="span-2">
            <textarea className="input" rows={2} value={editForm.mechanic_notes || ''} onChange={(e) => setEditForm((f) => ({ ...f, mechanic_notes: e.target.value }))} />
          </Field>
          <div className="form-section-title">مبالغ سفارش (تومان)</div>
          <Field label="اجرت تعمیر">
            <input className="input" type="number" min="0" value={editForm.labor_fee ?? ''} disabled={!!inv} onChange={(e) => setEditForm((f) => ({ ...f, labor_fee: e.target.value }))} />
          </Field>
          <Field label="تخفیف">
            <input className="input" type="number" min="0" value={editForm.discount ?? ''} disabled={!!inv} onChange={(e) => setEditForm((f) => ({ ...f, discount: e.target.value }))} />
          </Field>
          <Field label="درصد مالیات" hint="بین ۰ تا ۱۰۰">
            <input className="input" type="number" min="0" max="100" value={editForm.tax_rate ?? ''} disabled={!!inv} onChange={(e) => setEditForm((f) => ({ ...f, tax_rate: e.target.value }))} />
          </Field>
          {modalErr && <div className="span-2"><FormError>{modalErr}</FormError></div>}
        </div>
      </Modal>

      {/* ============ Modal: صدور فاکتور ============ */}
      <Modal open={modal === 'invoice'} onClose={closeModal} size="lg" title="صدور فاکتور برای سفارش" subtitle={`${data.order_no} — ${data.plate} — ${data.customer_name}`}
        footer={<><button type="button" className="btn btn-primary" onClick={submitInvoice} disabled={modalBusy}><ReceiptText size={15} /> {modalBusy ? 'در حال صدور…' : 'صدور فاکتور'}</button><button type="button" className="btn btn-secondary" onClick={closeModal}>انصراف</button></>}>
        <div className="form-grid">
          <Field label="تاریخ صدور فاکتور" hint="تاریخ شمسی">
            <JalaliDateInput value={invForm.invoice_date || ''} onChange={(v) => setInvForm((f) => ({ ...f, invoice_date: v }))} />
          </Field>
          <Field label="درصد مالیات" hint="در صورت نیاز تغییر دهید (۰ تا ۱۰۰)">
            <input className="input" type="number" min="0" max="100" value={invForm.tax_rate ?? ''} onChange={(e) => setInvForm((f) => ({ ...f, tax_rate: e.target.value }))} />
          </Field>
          <Field label="اجرت تعمیر (تومان)">
            <input className="input" type="number" min="0" value={invForm.labor_fee ?? ''} onChange={(e) => setInvForm((f) => ({ ...f, labor_fee: e.target.value }))} />
          </Field>
          <Field label="تخفیف (تومان)">
            <input className="input" type="number" min="0" value={invForm.discount ?? ''} onChange={(e) => setInvForm((f) => ({ ...f, discount: e.target.value }))} />
          </Field>
          <Field label="توضیحات فاکتور" className="span-2">
            <textarea className="input" rows={2} value={invForm.notes || ''} onChange={(e) => setInvForm((f) => ({ ...f, notes: e.target.value }))} placeholder="توضیح اختیاری که در فاکتور چاپ می‌شود" />
          </Field>
          <div className="span-2">
            <div className="summary-box">
              <div className="summary-line"><span>جمع خدمات</span><b>{money(data.totals.servicesTotal)}</b></div>
              <div className="summary-line"><span>جمع قطعات</span><b>{money(data.totals.partsTotal)}</b></div>
              <div className="summary-line"><span>اجرت تعمیر</span><b>{money(invPreview.subtotal - data.totals.servicesTotal - data.totals.partsTotal)}</b></div>
              <div className="summary-line"><span>جمع اقلام</span><b>{money(invPreview.subtotal)}</b></div>
              <div className="summary-line discount"><span>تخفیف</span><b>{money(invPreview.disc)}</b></div>
              <div className="summary-line"><span>مالیات ({faNum(toNum(invForm.tax_rate))}٪)</span><b>{money(invPreview.tax)}</b></div>
              <div className="summary-line total"><span>مبلغ نهایی قابل پرداخت</span><b>{money(invPreview.total)}</b></div>
            </div>
          </div>
          <div className="notice notice-blue span-2"><Info size={16} /><span>پس از صدور فاکتور، اقلام سفارش در فاکتور ثبت می‌شوند و امکان افزودن یا تغییر خدمات و قطعات سفارش تا زمان حذف فاکتور وجود نخواهد داشت.</span></div>
          {modalErr && <div className="span-2"><FormError>{modalErr}</FormError></div>}
        </div>
      </Modal>
    </div>
  );
}
