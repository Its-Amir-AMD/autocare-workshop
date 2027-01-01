import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ReceiptText, Eye, RotateCcw, ClipboardList, Wallet, CircleDollarSign, AlertTriangle } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Card, PageHeader, SearchBox, Pagination, Loading, EmptyState, Badge, JalaliDateInput } from '../components/ui.jsx';
import { faDate, faNum, money, vehicleName, INVOICE_STATUS } from '../utils.js';

export default function Invoices() {
  const { hasPerm } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, summary: {} });
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '12', sort: 'i.invoice_date', dir: 'desc' });
      if (q.trim()) qs.set('q', q.trim());
      if (status !== 'all') qs.set('status', status);
      if (from) qs.set('date_from', from);
      if (to) qs.set('date_to', to);
      setData(await api(`/invoices?${qs.toString()}`));
    } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [q, status, from, to, page]);

  const s = data.summary || {};
  const hasFilter = q || status !== 'all' || from || to;
  const reset = () => { setQ(''); setStatus('all'); setFrom(''); setTo(''); setPage(1); };

  return (
    <div>
      <PageHeader
        title="فاکتورها و پرداخت‌ها"
        subtitle="مدیریت فاکتورهای صادرشده، پرداخت‌های نقدی، کارت‌خوان و انتقالی، بدهی مشتریان و چاپ فاکتور رسمی."
        icon={ReceiptText}
        actions={hasPerm('workorders.view') && <Link to="/work-orders" className="btn btn-secondary"><ClipboardList size={16} /> سفارش‌ها برای صدور فاکتور</Link>}
      />

      <div className="summary-strip">
        <div className="summary-cell"><span>تعداد کل فاکتورها</span><b>{faNum(s.count || 0)} فاکتور</b></div>
        <div className="summary-cell"><span>جمع مبلغ فاکتورها</span><b>{money(s.total || 0)}</b></div>
        <div className="summary-cell green"><span>مجموع پرداخت‌شده</span><b>{money(s.paid || 0)}</b></div>
        <div className={`summary-cell ${s.remaining > 0.009 ? 'red' : 'green'}`}><span>مانده مطالبات</span><b>{money(s.remaining || 0)}</b></div>
      </div>

      <div className="toolbar">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="جست‌وجو با شماره فاکتور، پلاک، نام مشتری یا شماره سفارش…" />
        <select className="input filter-select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="فیلتر وضعیت">
          <option value="all">همه فاکتورها</option>
          <option value="unsettled">تسویه‌نشده (بدهی دارد)</option>
          <option value="unpaid">پرداخت‌نشده</option>
          <option value="partial">پرداخت جزئی</option>
          <option value="paid">پرداخت‌شده</option>
        </select>
        <div className="date-field" style={{ width: 150 }}><JalaliDateInput value={from} onChange={(v) => { setFrom(v); setPage(1); }} placeholder="از تاریخ" /></div>
        <div className="date-field" style={{ width: 150 }}><JalaliDateInput value={to} onChange={(v) => { setTo(v); setPage(1); }} placeholder="تا تاریخ" /></div>
        {hasFilter && <button type="button" className="btn btn-ghost btn-sm" onClick={reset}><RotateCcw size={14} /> حذف فیلترها</button>}
        <div className="spacer" />
        <span className="muted small">{faNum(data.total || 0)} فاکتور</span>
      </div>

      <Card noPad>
        {loading && !data.items.length ? <Loading /> : data.items.length === 0 ? (
          <EmptyState icon={ReceiptText} title="فاکتوری پیدا نشد"
            desc={hasFilter ? 'فیلترها را تغییر دهید.' : 'فاکتور از داخل هر سفارش تعمیر و پس از ثبت خدمات و قطعات صادر می‌شود.'}
            action={hasPerm('workorders.view') ? <Link to="/work-orders" className="btn btn-primary"><ClipboardList size={16} /> رفتن به سفارش‌های تعمیر</Link> : null} />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>فاکتور</th><th>تاریخ صدور</th><th>خودرو</th><th>مشتری</th><th>مبلغ کل</th><th>پرداختی</th><th>مانده</th><th>وضعیت</th><th></th></tr></thead>
              <tbody>
                {data.items.map((i) => (
                  <tr key={i.id} className="clickable" onClick={() => navigate(`/invoices/${i.id}`)}>
                    <td><div className="cell-main">{i.invoice_no}</div><div className="cell-sub">سفارش {i.order_no}</div></td>
                    <td className="nowrap"><div className="cell-main">{faDate(i.invoice_date)}</div></td>
                    <td><div className="cell-main"><span className="plate">{i.plate}</span></div><div className="cell-sub">{vehicleName(i)}</div></td>
                    <td><div className="cell-main">{i.customer_name}</div><div className="cell-sub" dir="ltr" style={{ textAlign: 'right' }}>{i.customer_phone || '—'}</div></td>
                    <td className="num cell-main">{money(i.total)}</td>
                    <td className="num" style={{ color: 'var(--green)', fontWeight: 600 }}>{money(i.paid_total)}</td>
                    <td className="num" style={{ color: i.remaining > 0.009 ? 'var(--red)' : 'var(--muted)', fontWeight: 600 }}>{money(i.remaining)}</td>
                    <td><Badge tone={INVOICE_STATUS[i.status]?.tone}>{INVOICE_STATUS[i.status]?.label || i.status}</Badge></td>
                    <td onClick={(e) => e.stopPropagation()}><Link to={`/invoices/${i.id}`} className="btn btn-sm btn-secondary"><Eye size={14} /> مشاهده</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} limit={12} total={data.total} onChange={setPage} />
      </Card>
    </div>
  );
}
