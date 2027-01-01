import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Users, Phone, MapPin, Car, Pencil, Trash2, PlusCircle, ClipboardList, ReceiptText, Wallet, ArrowLeft, StickyNote, CalendarDays, MessageSquareText } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useConfirm, useToast } from '../context.jsx';
import { Card, PageHeader, Loading, EmptyState, Badge, Tabs } from '../components/ui.jsx';
import { CustomerModal, VehicleModal } from '../components/forms.jsx';
import { cx, faDate, faNum, money, vehicleName, WO_STATUS, INVOICE_STATUS } from '../utils.js';

export default function CustomerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPerm } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [c, setC] = useState(null);
  const [loading, setLoading] = useState(true);
  const [customerModal, setCustomerModal] = useState(false);
  const [vehicleModal, setVehicleModal] = useState(false);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try { setC(await api(`/customers/${id}`)); }
    catch (e) { if (e.status !== 404) toast.error(errMsg(e)); setC(null); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [id]);

  if (loading && !c) return <Loading label="در حال بارگذاری پروفایل مشتری…" />;
  if (!c) return <EmptyState icon={Users} title="مشتری پیدا نشد" desc="ممکن است این مشتری حذف شده باشد." action={<Link to="/customers" className="btn btn-primary">بازگشت به مشتریان</Link>} />;

  const remove = async () => {
    const ok = await confirm(`مشتری «${c.full_name}» حذف شود؟ این عملیات قابل بازگشت نیست.`, { title: 'حذف مشتری' });
    if (!ok) return;
    try { await api(`/customers/${c.id}`, { method: 'DELETE' }); toast.success('مشتری حذف شد.'); navigate('/customers'); }
    catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div>
      <div className="mb-2" style={{ marginBottom: 14 }}>
        <Link to="/customers" className="btn btn-ghost btn-sm"><ArrowRight size={15} /> بازگشت به مشتریان</Link>
      </div>
      <div className="hero-card">
        <div className="hero-avatar blue"><Users size={30} /></div>
        <div className="hero-info">
          <div className="hero-title"><h1>{c.full_name}</h1><Badge tone="blue">مشتری</Badge>{c.debt > 0.009 && <Badge tone="red">بدهکار</Badge>}</div>
          <div className="hero-sub">
            <span><Phone size={13} /> <b dir="ltr">{c.phone || 'بدون شماره تماس'}</b></span>
            <span>·</span>
            <span><CalendarDays size={13} /> عضو از {faDate(c.created_at)}</span>
            <span>·</span>
            <span><MapPin size={13} /> {c.address || 'آدرس ثبت نشده'}</span>
          </div>
        </div>
        <div className="hero-actions">
          {hasPerm('customers.manage') && <button type="button" className="btn btn-secondary" onClick={() => setCustomerModal(true)}><Pencil size={15} /> ویرایش مشتری</button>}
          {hasPerm('vehicles.manage') && <button type="button" className="btn btn-primary" onClick={() => setVehicleModal(true)}><PlusCircle size={15} /> افزودن خودرو</button>}
          {hasPerm('customers.manage') && c.vehicles.length === 0 && c.orders.length === 0 && <button type="button" className="btn btn-danger-soft" onClick={remove}><Trash2 size={15} /> حذف</button>}
        </div>
      </div>

      <div className="summary-strip">
        <div className="summary-cell"><span>خودروهای متعلق به مشتری</span><b>{faNum(c.vehicles.length)} خودرو</b></div>
        <div className="summary-cell"><span>تعداد مراجعات</span><b>{faNum(c.orders.length)} مراجعه</b></div>
        <div className={`summary-cell ${c.total_paid > 0 ? 'green' : ''}`}><span>مجموع پرداختی</span><b>{money(c.total_paid)}</b></div>
        <div className={`summary-cell ${c.debt > 0.009 ? 'red' : ''}`}><span>مانده بدهی</span><b>{money(c.debt)}</b></div>
      </div>

      <div className="detail-grid">
        <div className="stack">
          <Card title="خودروهای این مشتری" subtitle="برای مشاهده پرونده کامل و تاریخچه، روی خودرو کلیک کنید."
            action={hasPerm('vehicles.manage') && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setVehicleModal(true)}><PlusCircle size={14} /> خودروی جدید</button>}>
            {c.vehicles.length === 0 ? (
              <EmptyState compact icon={Car} title="این مشتری هنوز خودرویی ندارد" desc="با دکمه «افزودن خودرو» پرونده خودرو را برای او ایجاد کنید."
                action={hasPerm('vehicles.manage') ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setVehicleModal(true)}><PlusCircle size={14} /> افزودن خودرو</button> : null} />
            ) : (
              <div className="grid cols-2">
                {c.vehicles.map((v) => (
                  <Link to={`/vehicles/${v.id}`} key={v.id} className="choice-card">
                    <div className="hero-avatar" style={{ width: 48, height: 48, flexBasis: 48, borderRadius: 13 }}>
                      {v.image_url ? <img src={v.image_url} alt="" /> : <Car size={21} />}
                    </div>
                    <div className="grow">
                      <div className="row wrap" style={{ gap: 6 }}><span className="plate">{v.plate}</span>{v.debt > 0.009 && <Badge tone="red">بدهی {money(v.debt)}</Badge>}</div>
                      <div className="cell-sub">{vehicleName(v)} · {v.color || 'رنگ نامشخص'} {v.year ? `· ${v.year}` : ''}</div>
                      <div className="cell-sub">کیلومتر {faNum(v.mileage)} · {faNum(v.order_count)} مراجعه{v.last_visit ? ` · آخرین: ${faDate(v.last_visit)}` : ''}</div>
                    </div>
                    <ArrowLeft size={17} className="muted" />
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card title="سوابق مراجعات مشتری" subtitle="تمام سفارش‌های تعمیر ثبت‌شده برای خودروهای این مشتری" noPad
            action={<Badge tone="slate">{faNum(c.orders.length)} مورد</Badge>}>
            {c.orders.length === 0 ? <EmptyState compact icon={ClipboardList} title="هنوز مراجعه‌ای ثبت نشده است" /> : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>سفارش</th><th>خودرو</th><th>تاریخ پذیرش</th><th>وضعیت</th><th>فاکتور</th><th></th></tr></thead>
                  <tbody>
                    {c.orders.map((o) => (
                      <tr key={o.id}>
                        <td><div className="cell-main">{o.order_no}</div><div className="cell-sub">کیلومتر {faNum(o.mileage)}</div></td>
                        <td><div className="cell-main"><span className="plate">{o.plate}</span></div><div className="cell-sub">{vehicleName({ brand: o.brand, model: o.model })}</div></td>
                        <td className="nowrap"><div className="cell-main">{faDate(o.received_at)}</div></td>
                        <td><Badge tone={WO_STATUS[o.status]?.tone}>{WO_STATUS[o.status]?.label || o.status}</Badge></td>
                        <td>
                          {o.invoice_id ? (
                            <><div className="cell-main num">{money(o.invoice_total)}</div><div className="cell-sub"><Badge tone={INVOICE_STATUS[o.invoice_status]?.tone}>{INVOICE_STATUS[o.invoice_status]?.label}</Badge></div></>
                          ) : <span className="muted small">بدون فاکتور</span>}
                        </td>
                        <td><div className="cell-actions"><Link to={`/work-orders/${o.id}`} className="btn btn-sm btn-secondary">سفارش</Link>{o.invoice_id && <Link to={`/invoices/${o.invoice_id}`} className="btn btn-sm btn-ghost"><ReceiptText size={14} /></Link>}</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="stack">
          <Card title="اطلاعات مشتری" subtitle="اطلاعات تماس و یادداشت‌ها" action={hasPerm('customers.manage') && <button type="button" className="icon-btn" onClick={() => setCustomerModal(true)} aria-label="ویرایش مشتری"><Pencil size={16} /></button>}>
            <div className="dl">
              <div className="dl-item"><dt>نام و نام خانوادگی</dt><dd>{c.full_name}</dd></div>
              <div className="dl-item"><dt>شماره تماس</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{c.phone || '—'}</dd></div>
              <div className="dl-item"><dt>تاریخ ثبت‌نام</dt><dd>{faDate(c.created_at)}</dd></div>
              <div className="dl-item"><dt>کد مشتری</dt><dd>C-{String(c.id).padStart(4, '0')}</dd></div>
              <div className="dl-item" style={{ gridColumn: '1 / -1' }}><dt>آدرس</dt><dd style={{ fontWeight: 500 }}>{c.address || 'آدرس ثبت نشده است.'}</dd></div>
              <div className="dl-item" style={{ gridColumn: '1 / -1' }}><dt>توضیحات</dt><dd style={{ fontWeight: 500 }}>{c.notes || 'توضیحی ثبت نشده است.'}</dd></div>
            </div>
            {c.debt > 0.009 && (
              <div className="notice notice-red mt-2"><Wallet size={16} /><span>این مشتری در مجموع <b>{money(c.debt)}</b> بدهی دارد. برای مشاهده فاکتورها به پرونده خودروها مراجعه کنید.</span></div>
            )}
          </Card>
          <Card title="راهنمای سریع">
            <div className="list">
              <div className="list-row"><span className="tl-icon blue" style={{ width: 34, height: 34, flexBasis: 34 }}><Car size={15} /></span><div className="list-main"><div className="list-title">پرونده خودرو</div><div className="list-sub">هر خودرو پرونده مستقل با تاریخچه کامل دارد.</div></div></div>
              <div className="list-row"><span className="tl-icon service" style={{ width: 34, height: 34, flexBasis: 34 }}><ClipboardList size={15} /></span><div className="list-main"><div className="list-title">پذیرش خودرو</div><div className="list-sub">هنگام مراجعه بعدی، از بخش پذیرش خودرو سفارش جدید ثبت کنید.</div></div></div>
            </div>
          </Card>
        </div>
      </div>

      <CustomerModal open={customerModal} customer={c} onClose={() => setCustomerModal(false)} onSaved={() => load(true)} />
      <VehicleModal open={vehicleModal} customerId={c.id} ownerName={c.full_name} onClose={() => setVehicleModal(false)} onSaved={() => load(true)} />
    </div>
  );
}
