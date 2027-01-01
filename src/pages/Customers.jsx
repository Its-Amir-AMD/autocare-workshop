import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, PlusCircle, Eye, Phone, MapPin, Car } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Card, PageHeader, SearchBox, Pagination, Loading, EmptyState, Badge } from '../components/ui.jsx';
import { CustomerModal } from '../components/forms.jsx';
import { faDate, faNum, money } from '../utils.js';

export default function Customers() {
  const { hasPerm } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('c.created_at|desc');
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState({ open: false, customer: null });

  const load = async () => {
    setLoading(true);
    try {
      const [s, d] = sort.split('|');
      const qs = new URLSearchParams({ page: String(page), limit: '12', sort: s, dir: d });
      if (q.trim()) qs.set('q', q.trim());
      setData(await api(`/customers?${qs.toString()}`));
    } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [q, page, sort]);

  return (
    <div>
      <PageHeader
        title="مدیریت مشتریان"
        subtitle="پروفایل اختصاصی هر مشتری همراه با خودروها، مراجعات و وضعیت حساب."
        icon={Users}
        actions={hasPerm('customers.manage') && <button type="button" className="btn btn-primary" onClick={() => setModal({ open: true, customer: null })}><PlusCircle size={16} /> ثبت مشتری جدید</button>}
      />

      <div className="toolbar">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="جست‌وجو با نام مشتری، شماره تماس یا آدرس…" />
        <select className="input filter-select" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="مرتب‌سازی">
          <option value="c.created_at|desc">جدیدترین مشتریان</option>
          <option value="c.full_name|asc">نام (الفبا)</option>
          <option value="c.full_name|desc">نام (برعکس)</option>
        </select>
        <div className="spacer" />
        <span className="muted small">{faNum(data.total || 0)} مشتری</span>
      </div>

      <Card noPad>
        {loading && !data.items.length ? <Loading /> : data.items.length === 0 ? (
          <EmptyState icon={Users} title="مشتری‌ی پیدا نشد" desc={q ? 'عبارت جست‌وجو را تغییر دهید.' : 'اولین مشتری را ثبت کنید تا بتوانید خودروها و مراجعات او را مدیریت نمایید.'}
            action={hasPerm('customers.manage') ? <button type="button" className="btn btn-primary" onClick={() => setModal({ open: true, customer: null })}><PlusCircle size={16} /> ثبت مشتری جدید</button> : null} />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>مشتری</th><th>شماره تماس</th><th>آدرس</th><th>خودروها</th><th>مراجعات</th><th>مجموع پرداختی</th><th>بدهی</th><th></th></tr></thead>
              <tbody>
                {data.items.map((c, i) => (
                  <tr key={c.id} className="clickable" onClick={() => navigate(`/customers/${c.id}`)}>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        <span className={`avatar-initial ${['', 'blue', 'green', 'purple', 'navy'][i % 5]}`}>{c.full_name.trim().charAt(0)}</span>
                        <div><div className="cell-main">{c.full_name}</div><div className="cell-sub">ثبت‌نام: {faDate(c.created_at)}</div></div>
                      </div>
                    </td>
                    <td className="nowrap"><span dir="ltr" style={{ display: 'inline-block' }}>{c.phone || '—'}</span></td>
                    <td style={{ maxWidth: 230 }}><div className="cell-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={c.address}>{c.address || '—'}</div></td>
                    <td><Badge tone="blue">{faNum(c.vehicle_count)} خودرو</Badge></td>
                    <td className="num">{faNum(c.order_count)}</td>
                    <td className="num cell-main">{money(c.total_paid)}</td>
                    <td>{c.debt > 0.009 ? <Badge tone="red">{money(c.debt)}</Badge> : <Badge tone="green">بدون بدهی</Badge>}</td>
                    <td onClick={(e) => e.stopPropagation()}><button type="button" className="btn btn-sm btn-secondary" onClick={() => navigate(`/customers/${c.id}`)}><Eye size={14} /> پروفایل</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} limit={12} total={data.total} onChange={setPage} />
      </Card>

      <CustomerModal open={modal.open} customer={modal.customer} onClose={() => setModal({ open: false, customer: null })} onSaved={() => load()} />
    </div>
  );
}
