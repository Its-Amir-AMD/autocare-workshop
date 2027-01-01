import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Car, PlusCircle, Search, Filter, Eye, StickyNote, Gauge } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Card, PageHeader, SearchBox, Pagination, Loading, EmptyState, Badge, Modal } from '../components/ui.jsx';
import { VehicleModal } from '../components/forms.jsx';
import { cx, faDate, faNum, money, vehicleName, WO_STATUS } from '../utils.js';

export default function Vehicles() {
  const { hasPerm } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [brand, setBrand] = useState('');
  const [sort, setSort] = useState('v.created_at');
  const [dir, setDir] = useState('desc');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, brands: [] });
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState({ open: false, vehicle: null });

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '12', sort, dir });
      if (q.trim()) qs.set('q', q.trim());
      if (brand) qs.set('brand', brand);
      setData(await api(`/vehicles?${qs.toString()}`));
    } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [q, brand, sort, dir, page]);

  return (
    <div>
      <PageHeader
        title="پرونده خودروها"
        subtitle="پرونده دیجیتال دائمی هر خودرو؛ با جست‌وجوی پلاک، شاسی، برند یا نام مالک، خودرو را سریع پیدا کنید."
        icon={Car}
        actions={(
          <>
            {hasPerm('workorders.manage') && <Link to="/reception" className="btn btn-secondary"><PlusCircle size={16} /> پذیرش خودرو</Link>}
            {hasPerm('vehicles.manage') && <button type="button" className="btn btn-primary" onClick={() => setModal({ open: true, vehicle: null })}><PlusCircle size={16} /> ثبت خودرو جدید</button>}
          </>
        )}
      />

      <div className="toolbar">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="جست‌وجو با پلاک، شاسی، برند، مدل یا نام مالک…" />
        <select className="input filter-select" value={brand} onChange={(e) => { setBrand(e.target.value); setPage(1); }} aria-label="فیلتر برند">
          <option value="">همه برندها</option>
          {data.brands.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <select className="input filter-select" value={`${sort}|${dir}`} onChange={(e) => { const [s, d] = e.target.value.split('|'); setSort(s); setDir(d); setPage(1); }} aria-label="مرتب‌سازی">
          <option value="v.created_at|desc">جدیدترین خودروها</option>
          <option value="v.plate|asc">پلاک (الفبا)</option>
          <option value="v.mileage|desc">بیشترین کیلومتر</option>
          <option value="c.full_name|asc">نام مالک (الفبا)</option>
        </select>
        <div className="spacer" />
        <span className="muted small">{faNum(data.total || 0)} خودرو</span>
      </div>

      <Card noPad>
        {loading && !data.items.length ? <Loading /> : data.items.length === 0 ? (
          <EmptyState
            icon={Car} title="خودرویی پیدا نشد"
            desc={q || brand ? 'فیلترها را تغییر دهید یا عبارت دیگری جست‌وجو کنید.' : 'برای شروع، اولین پرونده خودرو را ثبت کنید یا از بخش پذیرش خودرو اقدام نمایید.'}
            action={hasPerm('vehicles.manage') ? <button type="button" className="btn btn-primary" onClick={() => setModal({ open: true, vehicle: null })}><PlusCircle size={16} /> ثبت خودرو جدید</button> : null}
          />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr><th>خودرو</th><th>مالک</th><th>کیلومتر فعلی</th><th>مراجعات</th><th>آخرین مراجعه</th><th>بدهی</th><th></th></tr>
              </thead>
              <tbody>
                {data.items.map((v) => (
                  <tr key={v.id} className="clickable" onClick={() => navigate(`/vehicles/${v.id}`)}>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        <div className="hero-avatar" style={{ width: 42, height: 42, flexBasis: 42, borderRadius: 12 }}>
                          {v.image_url ? <img src={v.image_url} alt="" /> : <Car size={19} />}
                        </div>
                        <div>
                          <div className="cell-main"><span className="plate">{v.plate}</span></div>
                          <div className="cell-sub">{vehicleName(v)} · {v.color || 'رنگ نامشخص'} {v.year ? `· ${v.year}` : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td><div className="cell-main">{v.customer_name}</div><div className="cell-sub" dir="ltr" style={{ textAlign: 'right' }}>{v.customer_phone || 'بدون شماره'}</div></td>
                    <td><div className="cell-main num">{faNum(v.mileage)}</div><div className="cell-sub">کیلومتر</div></td>
                    <td><div className="cell-main num">{faNum(v.order_count)}</div><div className="cell-sub">مراجعه</div></td>
                    <td>
                      {v.last_visit ? (<><div className="cell-main nowrap">{faDate(v.last_visit)}</div><div className="cell-sub">{WO_STATUS[v.last_status]?.label || '—'}</div></>) : <span className="muted">بدون مراجعه</span>}
                    </td>
                    <td>{v.debt > 0 ? <Badge tone="red">{money(v.debt)}</Badge> : <Badge tone="green">تسویه</Badge>}</td>
                    <td onClick={(e) => e.stopPropagation()}><Link to={`/vehicles/${v.id}`} className="btn btn-sm btn-secondary"><Eye size={14} /> پرونده</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} limit={12} total={data.total} onChange={setPage} />
      </Card>

      <VehicleModal open={modal.open} vehicle={modal.vehicle} onClose={() => setModal({ open: false, vehicle: null })} onSaved={() => load()} />
    </div>
  );
}
