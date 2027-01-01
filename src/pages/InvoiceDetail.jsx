import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight, Printer, PlusCircle, Pencil, Trash2, ReceiptText, Wrench, Car, User, Phone, MapPin,
  CalendarDays, CircleDollarSign, Wallet, Info, Save, X, FileText, Banknote, CreditCard, Landmark
} from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useConfirm, useToast } from '../context.jsx';
import { Card, PageHeader, Loading, EmptyState, Badge, Modal, Field, JalaliDateInput, FormError } from '../components/ui.jsx';
import {
  cx, faDate, faDateTime, faNum, isoToLocalInput, localInputToIso, money, toNum, INVOICE_STATUS, PAY_METHODS, PAY_METHOD, vehicleName
} from '../utils.js';

const TYPE_LABEL = { service: 'خدمت', part: 'قطعه', labor: 'اجرت' };
const TYPE_TONE = { service: 'orange', part: 'purple', labor: 'blue' };
const METHOD_ICON = { cash: Banknote, card: CreditCard, transfer: Landmark };

export default function InvoiceDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPerm } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [inv, setInv] = useState(null);
  const [settings, setSettings] = useState({ workshop_name: 'تعمیرگاه اتوکار', currency: 'تومان' });
  const [loading, setLoading] = useState(true);
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ amount: '', method: 'cash', paid_at: '', reference: '', note: '' });
  const [payErr, setPayErr] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ invoice_date: '', discount: '', tax_rate: '', notes: '' });
  const [editErr, setEditErr] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try { setInv(await api(`/invoices/${id}`)); }
    catch (e) { if (e.status !== 404) toast.error(errMsg(e)); setInv(null); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    load();
    api('/settings').then((s) => setSettings((prev) => ({ ...prev, ...s }))).catch(() => {});
  }, [id]);

  if (loading && !inv) return <Loading label="در حال بارگذاری فاکتور…" />;
  if (!inv) return <EmptyState icon={ReceiptText} title="فاکتور پیدا نشد" action={<Link to="/invoices" className="btn btn-primary">بازگشت به فاکتورها</Link>} />;

  const canManage = hasPerm('invoices.manage');
  const canPay = hasPerm('invoices.pay');
  const remaining = Math.max(0, inv.total - inv.paid_total);

  const openPay = () => {
    setPayForm({ amount: String(Math.round(remaining)), method: 'cash', paid_at: isoToLocalInput(new Date().toISOString()), reference: '', note: '' });
    setPayErr(''); setPayOpen(true);
  };
  const submitPay = async () => {
    setPayErr('');
    const amount = toNum(payForm.amount);
    if (amount <= 0) { setPayErr('مبلغ پرداخت باید بیشتر از صفر باشد.'); return; }
    if (amount > remaining + 0.009) { setPayErr(`مبلغ پرداخت بیشتر از مانده فاکتور است (مانده: ${money(remaining)}).`); return; }
    setPayBusy(true);
    try {
      const updated = await api(`/invoices/${id}/payments`, { method: 'POST', body: { amount, method: payForm.method, paid_at: payForm.paid_at ? localInputToIso(payForm.paid_at) : undefined, reference: payForm.reference, note: payForm.note } });
      setInv(updated); setPayOpen(false); toast.success('پرداخت با موفقیت ثبت شد.');
    } catch (e) { setPayErr(errMsg(e)); } finally { setPayBusy(false); }
  };

  const deletePayment = async (p) => {
    const ok = await confirm(`پرداخت ${money(p.amount)} ثبت‌شده در تاریخ ${faDateTime(p.paid_at)} حذف شود؟ وضعیت فاکتور دوباره محاسبه می‌شود.`, { title: 'حذف پرداخت' });
    if (!ok) return;
    try { setInv(await api(`/invoices/${id}/payments/${p.id}`, { method: 'DELETE' })); toast.success('پرداخت حذف شد.'); }
    catch (e) { toast.error(errMsg(e)); }
  };

  const openEdit = () => {
    setEditForm({ invoice_date: inv.invoice_date, discount: inv.discount, tax_rate: inv.tax_rate, notes: inv.notes || '' });
    setEditErr(''); setEditOpen(true);
  };
  const editPreview = (() => {
    const subtotal = inv.services_total + inv.parts_total + inv.labor_total;
    const disc = Math.min(toNum(editForm.discount), subtotal);
    const tax = Math.round(((subtotal - disc) * toNum(editForm.tax_rate)) / 100);
    return { subtotal, disc, tax, total: Math.round(subtotal - disc + tax) };
  })();
  const submitEdit = async () => {
    setEditBusy(true); setEditErr('');
    try {
      const updated = await api(`/invoices/${id}`, { method: 'PATCH', body: { invoice_date: editForm.invoice_date, discount: toNum(editForm.discount), tax_rate: toNum(editForm.tax_rate), notes: editForm.notes } });
      setInv(updated); setEditOpen(false); toast.success('فاکتور ویرایش شد.');
    } catch (e) { setEditErr(errMsg(e)); } finally { setEditBusy(false); }
  };

  const deleteInvoice = async () => {
    const ok = await confirm(`فاکتور ${inv.invoice_no} حذف شود؟ پس از حذف، سفارش مجدداً قابل ویرایش می‌شود و می‌توانید فاکتور جدید صادر کنید.`, { title: 'حذف فاکتور' });
    if (!ok) return;
    try { await api(`/invoices/${id}`, { method: 'DELETE' }); toast.success('فاکتور حذف شد.'); navigate('/invoices'); }
    catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div>
      <div className="no-print">
        <div style={{ marginBottom: 14 }}>
          <Link to="/invoices" className="btn btn-ghost btn-sm"><ArrowRight size={15} /> بازگشت به فاکتورها</Link>
        </div>
        <PageHeader
          title={`فاکتور ${inv.invoice_no}`}
          subtitle={`${inv.customer_name} — ${vehicleName(inv)} — پلاک ${inv.plate}`}
          icon={ReceiptText}
          actions={(
            <>
              <button type="button" className="btn btn-dark" onClick={() => window.print()}><Printer size={16} /> چاپ / خروجی PDF</button>
              {canPay && remaining > 0.009 && <button type="button" className="btn btn-primary" onClick={openPay}><PlusCircle size={16} /> ثبت پرداخت</button>}
              {canManage && <button type="button" className="btn btn-secondary" onClick={openEdit}><Pencil size={15} /> ویرایش فاکتور</button>}
              {canManage && inv.payments.length === 0 && <button type="button" className="btn btn-danger-soft" onClick={deleteInvoice}><Trash2 size={15} /> حذف فاکتور</button>}
            </>
          )}
        />

        {remaining > 0.009 ? (
          <div className="notice notice-amber" style={{ marginBottom: 16 }}><Wallet size={16} /><span>این فاکتور <b>{money(remaining)}</b> مانده بدهی دارد. پرداخت‌های جزئی را می‌توانید از دکمه «ثبت پرداخت» ثبت کنید.</span></div>
        ) : (
          <div className="notice notice-green" style={{ marginBottom: 16 }}><CircleDollarSign size={16} /><span>این فاکتور به‌طور کامل تسویه شده است. از اعتماد مشتری سپاسگزاریم.</span></div>
        )}
      </div>

      <div className="invoice-paper">
        <div className="inv-head">
          <div className="inv-brand">
            <div className="inv-logo">
              {settings.logo_url ? <img src={settings.logo_url} alt="لوگو" /> : <Wrench size={26} />}
            </div>
            <div>
              <h2>{settings.workshop_name || 'تعمیرگاه اتوکار'}</h2>
              <p>{settings.address || ''}{settings.address && settings.phone ? ' · ' : ''}{settings.phone ? `تلفن: ${settings.phone}` : ''}</p>
            </div>
          </div>
          <div className="inv-title">
            <h1>صورتحساب خدمات</h1>
            <div className="inv-no">شماره فاکتور: <b>{inv.invoice_no}</b></div>
            <div className="inv-no">تاریخ صدور: <b>{faDate(inv.invoice_date)}</b></div>
            <div className="inv-no">شماره سفارش: <b>{inv.order_no}</b></div>
          </div>
        </div>

        <div className="inv-meta">
          <div className="inv-meta-box">
            <h5><User size={12} /> مشخصات مشتری</h5>
            <p>{inv.customer_name}</p>
            <p style={{ fontWeight: 500 }} dir="ltr" >{inv.customer_phone || 'بدون شماره تماس'}</p>
            {inv.customer_address && <p style={{ fontWeight: 400, fontSize: 11.5, color: 'var(--muted)' }}>{inv.customer_address}</p>}
          </div>
          <div className="inv-meta-box">
            <h5><Car size={12} /> مشخصات خودرو</h5>
            <p><span className="plate">{inv.plate}</span></p>
            <p>{vehicleName(inv)} {inv.year ? `· ${inv.year}` : ''} {inv.color ? `· ${inv.color}` : ''}</p>
            <p style={{ fontWeight: 400, fontSize: 11.5, color: 'var(--muted)' }}>کیلومتر: {faNum(inv.order_mileage)} کیلومتر{inv.vin ? ` · شاسی: ${inv.vin}` : ''}</p>
          </div>
          <div className="inv-meta-box">
            <h5><CalendarDays size={12} /> اطلاعات پذیرش</h5>
            <p>تاریخ پذیرش: {faDateTime(inv.received_at)}</p>
            <p>وضعیت فاکتور: <Badge tone={INVOICE_STATUS[inv.status]?.tone}>{INVOICE_STATUS[inv.status]?.label || inv.status}</Badge></p>
            <p style={{ fontWeight: 400, fontSize: 11.5, color: 'var(--muted)' }}>کیلومتر پذیرش: {faNum(inv.order_mileage)} کیلومتر</p>
          </div>
        </div>

        <div className="table-wrap">
          <table className="tbl inv-table">
            <thead><tr><th>ردیف</th><th>شرح</th><th>نوع</th><th>تعداد</th><th>قیمت واحد (تومان)</th><th>جمع (تومان)</th></tr></thead>
            <tbody>
              {inv.items.map((it, idx) => (
                <tr key={it.id}>
                  <td className="muted">{faNum(idx + 1)}</td>
                  <td><div className="cell-main">{it.description}</div></td>
                  <td><Badge tone={TYPE_TONE[it.type] || 'slate'}>{TYPE_LABEL[it.type] || it.type}</Badge></td>
                  <td className="num">{faNum(it.quantity)}</td>
                  <td className="num">{faNum(it.unit_price)}</td>
                  <td className="num cell-main">{faNum(it.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="inv-totals">
          <div className="inv-totals-note">
            {inv.notes && <><b style={{ color: 'var(--text)' }}>توضیحات:</b> {inv.notes}<br /></>}
            {settings.invoice_note && <>{settings.invoice_note}<br /></>}
            {settings.tax_enabled === '1' && inv.tax_rate === 0 && <>مالیات این فاکتور با نرخ ۰٪ محاسبه شده است.<br /></>}
            {inv.payments.length > 0 && (
              <>
                <b style={{ color: 'var(--text)' }}>پرداخت‌های ثبت‌شده:</b>
                {inv.payments.map((p) => (
                  <span key={p.id} style={{ display: 'block', fontSize: 11 }}>
                    {faDateTime(p.paid_at)} — {PAY_METHOD[p.method]?.label || p.method} — {money(p.amount)}{p.reference ? ` (پیگیری: ${p.reference})` : ''}
                  </span>
                ))}
              </>
            )}
          </div>
          <div className="inv-totals-box">
            <div className="summary-line"><span>جمع خدمات</span><b>{money(inv.services_total)}</b></div>
            <div className="summary-line"><span>جمع قطعات</span><b>{money(inv.parts_total)}</b></div>
            {inv.labor_total > 0 && <div className="summary-line"><span>اجرت تعمیر</span><b>{money(inv.labor_total)}</b></div>}
            <div className="summary-line"><span>جمع کل اقلام</span><b>{money(inv.subtotal)}</b></div>
            {inv.discount > 0 && <div className="summary-line discount"><span>تخفیف</span><b>{money(inv.discount)}</b></div>}
            {inv.tax_amount > 0 && <div className="summary-line"><span>مالیات ({faNum(inv.tax_rate)}٪)</span><b>{money(inv.tax_amount)}</b></div>}
            <div className="summary-line total"><span>مبلغ نهایی</span><b>{money(inv.total)}</b></div>
            <div className="summary-line" style={{ color: 'var(--green)' }}><span>پرداخت‌شده</span><b style={{ color: 'var(--green)' }}>{money(inv.paid_total)}</b></div>
            <div className="summary-line" style={{ color: remaining > 0.009 ? 'var(--red)' : 'var(--green)' }}><span>مانده حساب</span><b style={{ color: remaining > 0.009 ? 'var(--red)' : 'var(--green)' }}>{money(remaining)}</b></div>
          </div>
        </div>

        {settings.invoice_footer && <div className="inv-foot">{settings.invoice_footer}</div>}
        <div className="inv-sign">
          <div>امضای مشتری</div>
          <div>مهر و امضای تعمیرگاه</div>
        </div>
      </div>

      <div className="no-print" style={{ marginTop: 18 }}>
        <div className="detail-grid">
          <Card title="تاریخچه پرداخت‌های این فاکتور" subtitle="پرداخت‌های نقدی، کارت‌خوان و انتقالی ثبت‌شده روی این فاکتور"
            action={canPay && remaining > 0.009 && <button type="button" className="btn btn-primary btn-sm" onClick={openPay}><PlusCircle size={14} /> ثبت پرداخت جدید</button>}>
            {inv.payments.length === 0 ? <EmptyState compact icon={CircleDollarSign} title="هنوز پرداختی برای این فاکتور ثبت نشده است" desc={remaining > 0.009 ? 'با دکمه «ثبت پرداخت جدید» می‌توانید پرداخت نقدی، کارت‌خوان یا انتقالی را ثبت کنید.' : undefined} /> : (
              <div>
                {inv.payments.map((p) => {
                  const Icon = METHOD_ICON[p.method] || CircleDollarSign;
                  return (
                    <div className="pay-row" key={p.id}>
                      <div className="row" style={{ gap: 10 }}>
                        <span className="stat-icon green" style={{ width: 36, height: 36, flexBasis: 36 }}><Icon size={17} /></span>
                        <div>
                          <div className="cell-main num">{money(p.amount)} <span className="method-chip">{PAY_METHOD[p.method]?.label || p.method}</span></div>
                          <div className="cell-sub">{faDateTime(p.paid_at)}{p.user_name ? ` · ثبت توسط ${p.user_name}` : ''}{p.reference ? ` · پیگیری: ${p.reference}` : ''}{p.note ? ` · ${p.note}` : ''}</div>
                        </div>
                      </div>
                      {canPay && <button type="button" className="btn btn-sm btn-danger-soft" onClick={() => deletePayment(p)} title="حذف پرداخت" aria-label="حذف پرداخت"><Trash2 size={14} /></button>}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card title="راهنمای فاکتور">
            <div className="list">
              <div className="list-row"><span className="tl-icon" style={{ width: 34, height: 34, flexBasis: 34 }}><Printer size={15} /></span><div className="list-main"><div className="list-title">چاپ و خروجی PDF</div><div className="list-sub">با دکمه «چاپ / خروجی PDF» می‌توانید فاکتور را چاپ کنید یا در پنجره چاپ، «ذخیره به‌صورت PDF» را انتخاب نمایید.</div></div></div>
              <div className="list-row"><span className="tl-icon service" style={{ width: 34, height: 34, flexBasis: 34 }}><Pencil size={15} /></span><div className="list-main"><div className="list-title">ویرایش تخفیف و مالیات</div><div className="list-sub">مبالغ فاکتور از اقلام سفارش محاسبه شده است؛ تخفیف، مالیات و تاریخ فاکتور قابل ویرایش است.</div></div></div>
              <div className="list-row"><span className="tl-icon payment" style={{ width: 34, height: 34, flexBasis: 34 }}><Wallet size={15} /></span><div className="list-main"><div className="list-title">پرداخت جزئی و بدهی</div><div className="list-sub">اگر مشتری بخشی از مبلغ را پرداخت کند، می‌توانید مبلغ کمتر از مانده را ثبت کنید؛ باقی‌مانده به‌عنوان بدهی مشتری پیگیری می‌شود.</div></div></div>
            </div>
          </Card>
        </div>
      </div>

      {/* Modal پرداخت */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="ثبت پرداخت جدید" subtitle={`فاکتور ${inv.invoice_no} — مانده فعلی: ${money(remaining)}`}
        footer={<><button type="button" className="btn btn-primary" onClick={submitPay} disabled={payBusy}><CircleDollarSign size={15} /> {payBusy ? 'در حال ثبت…' : 'ثبت پرداخت'}</button><button type="button" className="btn btn-secondary" onClick={() => setPayOpen(false)}>انصراف</button></>}>
        <div className="form-grid">
          <Field label="مبلغ پرداخت (تومان)" required hint={`حداکثر ${money(remaining)}`}>
            <input className="input" type="number" min="0" value={payForm.amount} onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))} autoFocus />
          </Field>
          <Field label="روش پرداخت" required>
            <div className="seg" style={{ width: '100%' }}>
              {PAY_METHODS.map((m) => {
                const Icon = METHOD_ICON[m.key] || CircleDollarSign;
                return <button type="button" key={m.key} className={payForm.method === m.key ? 'active' : ''} style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }} onClick={() => setPayForm((f) => ({ ...f, method: m.key }))}><Icon size={14} /> {m.label}</button>;
              })}
            </div>
          </Field>
          <Field label="تاریخ و ساعت پرداخت" hint="پیش‌فرض: همین حالا">
            <input className="input" type="datetime-local" value={payForm.paid_at} onChange={(e) => setPayForm((f) => ({ ...f, paid_at: e.target.value }))} />
          </Field>
          <Field label="شماره پیگیری / مرجع" hint="برای کارت‌خوان یا انتقالی">
            <input className="input" value={payForm.reference} onChange={(e) => setPayForm((f) => ({ ...f, reference: e.target.value }))} placeholder="مثلاً ۱۲۴۵۸۹" />
          </Field>
          <Field label="توضیحات (اختیاری)" className="span-2">
            <textarea className="input" rows={2} value={payForm.note} onChange={(e) => setPayForm((f) => ({ ...f, note: e.target.value }))} placeholder="مثلاً پرداخت علی‌الحساب" />
          </Field>
          {payErr && <div className="span-2"><FormError>{payErr}</FormError></div>}
        </div>
      </Modal>

      {/* Modal ویرایش فاکتور */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="ویرایش فاکتور" subtitle={`فاکتور ${inv.invoice_no} — ${inv.plate}`}
        footer={<><button type="button" className="btn btn-primary" onClick={submitEdit} disabled={editBusy}><Save size={15} /> {editBusy ? 'در حال ذخیره…' : 'ذخیره تغییرات'}</button><button type="button" className="btn btn-secondary" onClick={() => setEditOpen(false)}>انصراف</button></>}>
        <div className="form-grid">
          <Field label="تاریخ صدور فاکتور">
            <JalaliDateInput value={editForm.invoice_date} onChange={(v) => setEditForm((f) => ({ ...f, invoice_date: v }))} />
          </Field>
          <Field label="درصد مالیات" hint="بین ۰ تا ۱۰۰">
            <input className="input" type="number" min="0" max="100" value={editForm.tax_rate} onChange={(e) => setEditForm((f) => ({ ...f, tax_rate: e.target.value }))} />
          </Field>
          <Field label="تخفیف (تومان)" hint={`حداکثر ${money(editPreview.subtotal)}`}>
            <input className="input" type="number" min="0" value={editForm.discount} onChange={(e) => setEditForm((f) => ({ ...f, discount: e.target.value }))} />
          </Field>
          <Field label="توضیحات فاکتور">
            <input className="input" value={editForm.notes} onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))} placeholder="توضیح اختیاری" />
          </Field>
          <div className="span-2">
            <div className="summary-box">
              <div className="summary-line"><span>جمع اقلام</span><b>{money(editPreview.subtotal)}</b></div>
              <div className="summary-line discount"><span>تخفیف</span><b>{money(editPreview.disc)}</b></div>
              <div className="summary-line"><span>مالیات ({faNum(toNum(editForm.tax_rate))}٪)</span><b>{money(editPreview.tax)}</b></div>
              <div className="summary-line total"><span>مبلغ نهایی جدید</span><b>{money(editPreview.total)}</b></div>
              {inv.paid_total > 0 && <div className="muted small" style={{ marginTop: 6 }}>مبلغ پرداخت‌شده تاکنون: {money(inv.paid_total)} — مبلغ نهایی نمی‌تواند کمتر از این مقدار باشد.</div>}
            </div>
          </div>
          {editErr && <div className="span-2"><FormError>{editErr}</FormError></div>}
        </div>
      </Modal>
    </div>
  );
}
