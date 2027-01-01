import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClipboardList, PlusCircle, Eye, CalendarDays, RotateCcw } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Card, PageHeader, SearchBox, Pagination, Loading, EmptyState, Badge, JalaliDateInput } from '../components/ui.jsx';
import { faDate, faTime, faNum, money, vehicleName, WO_STATUSES, WO_STATUS, INVOICE_STATUS, cx } from '../utils.js';

export default function WorkOrders() {
  const { hasPerm } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sortVal, setSortVal] = useState('w.received_at|desc');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [sort, dir] = sortVal.split('|');
      const qs = new URLSearchParams({ page: String(page), limit: '12', sort, dir });
      if (q.trim()) qs.set('q', q.trim());
      if (statusFilter === 'active') qs.set('active', '1');
      else if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (from) qs.set('date_from', from);
      if (to) qs.set('date_to', to);
      setData(await api(`/work-orders?${qs.toString()}`));
    } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [q, statusFilter, from, to, sortVal, page]);

  const resetFilters = () => { setQ(''); setStatusFilter('all'); setFrom(''); setTo(''); setSortVal('w.received_at|desc'); setPage(1); };
  const hasFilter = q || statusFilter !== 'all' || from || to;

  return (
    <div>
      <PageHeader
        title="سفارش‌های تعمیر"
        subtitle="مدیریت کامل سفارش‌ها از پذیرش تا تحویل؛ وضعیت، خدمات، قطعات، چک‌لیست و فاکتور هر خودرو."
        icon={ClipboardList}
        actions={hasPerm('workorders.manage') && <Link to="/reception" className="btn btn-primary"><PlusCircle size={16} /> پذیرش خودرو</Link>}
      />

      <div className="toolbar">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="جست‌وجو با شماره سفارش، پلاک، نام مشتری یا شرح مشکل…" />
        <select className="input filter-select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} aria-label="فیلتر وضعیت">
          <option value="all">همه وضعیت‌ها</option>
          <option value="active">در جریان (خودروهای حاضر)</option>
          {WO_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select className="input filter-select" value={sortVal} onChange={(e) => { setSortVal(e.target.value); setPage(1); }} aria-label="مرتب‌سازی">
          <option value="w.received_at|desc">جدیدترین پذیرش</option>
          <option value="w.received_at|asc">قدیمی‌ترین پذیرش</option>
          <option value="c.full_name|asc">نام مشتری (الفبا)</option>
          <option value="v.plate|asc">پلاک (الفبا)</option>
          <option value="w.status|asc">وضعیت</option>
        </select>
        <div className="date-field" style={{ width: 150 }}>
          <JalaliDateInput value={from} onChange={(v) => { setFrom(v); setPage(1); }} placeholder="از تاریخ" />
        </div>
        <div className="date-field" style={{ width: 150 }}>
          <JalaliDateInput value={to} onChange={(v) => { setTo(v); setPage(1); }} placeholder="تا تاریخ" />
        </div>
        {hasFilter && <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}><RotateCcw size={14} /> حذف فیلترها</button>}
        <div className="spacer" />
        <span className="muted small">{faNum(data.total || 0)} سفارش</span>
      </div>

      <Card noPad>
        {loading && !data.items.length ? <Loading /> : data.items.length === 0 ? (
          <EmptyState icon={ClipboardList} title="سفارشی پیدا نشد"
            desc={hasFilter ? 'فیلترها را تغییر دهید یا عبارت دیگری جست‌وجو کنید.' : 'برای ثبت اولین سفارش تعمیر، خودرو را از بخش پذیرش وارد کنید.'}
            action={hasPerm('workorders.manage') ? <Link to="/reception" className="btn btn-primary"><PlusCircle size={16} /> پذیرش خودرو</Link> : null} />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>سفارش</th><th>خودرو</th><th>مشتری</th><th>کیلومتر</th><th>وضعیت</th><th>فاکتور</th><th>تعمیرکار</th><th></th></tr></thead>
              <tbody>
                {data.items.map((o) => (
                  <tr key={o.id} className="clickable" onClick={() => navigate(`/work-orders/${o.id}`)}>
                    <td>
                      <div className="cell-main">{o.order_no}</div>
                      <div className="cell-sub">{faDate(o.received_at)} · {faTime(o.received_at)}</div>
                    </td>
                    <td>
                      <div className="cell-main"><span className="plate">{o.plate}</span></div>
                      <div className="cell-sub">{vehicleName(o)} {o.year ? `· ${o.year}` : ''}</div>
                    </td>
                    <td><div className="cell-main">{o.customer_name}</div><div className="cell-sub" dir="ltr" style={{ textAlign: 'right' }}>{o.customer_phone || '—'}</div></td>
                    <td className="num">{faNum(o.mileage)}</td>
                    <td><Badge tone={WO_STATUS[o.status]?.tone}>{WO_STATUS[o.status]?.label || o.status}</Badge></td>
                    <td>
                      {o.invoice_id ? (
                        <><div className="cell-main num">{money(o.invoice_total)}</div><div className="cell-sub"><Badge tone={INVOICE_STATUS[o.invoice_status]?.tone}>{INVOICE_STATUS[o.invoice_status]?.label || o.invoice_status}</Badge></div></>
                      ) : <span className="muted small">صادر نشده</span>}
                    </td>
                    <td>{o.technician_name ? <span className="cell-main" style={{ fontWeight: 500 }}>{o.technician_name}</span> : <span className="muted small">تعیین‌نشده</span>}</td>
                    <td onClick={(e) => e.stopPropagation()}><Link to={`/work-orders/${o.id}`} className="btn btn-sm btn-secondary"><Eye size={14} /> جزئیات</Link></td>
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
