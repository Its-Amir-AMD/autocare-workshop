import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Car, Users, ClipboardList, ReceiptText, Package, ArrowLeft, RotateCcw } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useToast } from '../context.jsx';
import { Card, PageHeader, Loading, EmptyState, Badge, SearchBox } from '../components/ui.jsx';
import { faNum, money, vehicleName, WO_STATUS, INVOICE_STATUS } from '../utils.js';

export default function SearchResults() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') || '').trim();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [input, setInput] = useState(q);

  const run = async (term) => {
    if (term.length < 2) { setData(null); return; }
    setLoading(true);
    try { setData(await api(`/search?q=${encodeURIComponent(term)}`)); }
    catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };
  useEffect(() => { setInput(q); run(q); }, [q]);

  const submit = (e) => {
    e.preventDefault();
    const t = input.trim();
    if (t.length < 2) { toast.error('برای جست‌وجو حداقل ۲ کاراکتر وارد کنید.'); return; }
    setParams({ q: t });
  };

  const total = data ? ['vehicles', 'customers', 'orders', 'invoices', 'parts'].reduce((s, k) => s + (data[k]?.length || 0), 0) : 0;

  return (
    <div>
      <PageHeader title="نتایج جست‌وجوی سراسری" subtitle="جست‌وجو در پلاک، شاسی، مشتریان، سفارش‌های تعمیر، فاکتورها و قطعات" icon={Search} />

      <Card>
        <form onSubmit={submit} className="row wrap" style={{ gap: 8 }}>
          <div className="grow" style={{ minWidth: 240 }}>
            <SearchBox value={input} onChange={setInput} placeholder="پلاک، نام مشتری، شماره سفارش، شماره فاکتور یا نام قطعه…" />
          </div>
          <button type="submit" className="btn btn-primary"><Search size={16} /> جست‌وجو</button>
          {q && <button type="button" className="btn btn-secondary" onClick={() => { setInput(''); setParams({}); }}><RotateCcw size={15} /> پاک‌کردن</button>}
        </form>
      </Card>

      {q.length < 2 ? (
        <Card><EmptyState icon={Search} title="عبارت جست‌وجو را وارد کنید" desc="حداقل ۲ کاراکتر وارد کنید تا نتایج از میان خودروها، مشتریان، سفارش‌ها، فاکتورها و قطعات نمایش داده شود." /></Card>
      ) : loading && !data ? <Loading label="در حال جست‌وجو…" /> : data && total === 0 ? (
        <Card><EmptyState icon={Search} title={`نتیجه‌ای برای «${q}» پیدا نشد`} desc="املای عبارت را بررسی کنید یا با بخشی از پلاک، نام مشتری یا شماره سند جست‌وجو کنید." /></Card>
      ) : data && (
        <div className="stack" style={{ marginTop: 16 }}>
          <div className="muted small">{faNum(total)} نتیجه برای «<b>{q}</b>» پیدا شد.</div>

          {data.vehicles.length > 0 && (
            <Card title={<span className="row" style={{ gap: 7 }}><Car size={17} /> خودروها <Badge tone="blue">{faNum(data.vehicles.length)}</Badge></span>} noPad>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>پلاک</th><th>خودرو</th><th>مالک</th><th>شماره تماس</th><th>کیلومتر</th><th></th></tr></thead>
                  <tbody>
                    {data.vehicles.map((v) => (
                      <tr key={v.id} className="row-link" onClick={() => { window.location.assign(`/vehicles/${v.id}`); }}>
                        <td><span className="plate">{v.plate}</span></td>
                        <td className="cell-main">{vehicleName(v)} {v.year ? <span className="muted small">({faNum(v.year)})</span> : null}</td>
                        <td>{v.customer_name}</td>
                        <td dir="ltr" style={{ textAlign: 'right' }}>{v.customer_phone || '—'}</td>
                        <td className="num">{faNum(v.mileage)} کیلومتر</td>
                        <td><Link to={`/vehicles/${v.id}`} className="btn btn-sm btn-secondary">پرونده خودرو <ArrowLeft size={13} /></Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {data.customers.length > 0 && (
            <Card title={<span className="row" style={{ gap: 7 }}><Users size={17} /> مشتریان <Badge tone="blue">{faNum(data.customers.length)}</Badge></span>} noPad>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>نام مشتری</th><th>شماره تماس</th><th>تعداد خودرو</th><th></th></tr></thead>
                  <tbody>
                    {data.customers.map((c) => (
                      <tr key={c.id}>
                        <td className="cell-main">{c.full_name}</td>
                        <td dir="ltr" style={{ textAlign: 'right' }}>{c.phone || '—'}</td>
                        <td>{faNum(c.vehicle_count)} خودرو</td>
                        <td><Link to={`/customers/${c.id}`} className="btn btn-sm btn-secondary">پرونده مشتری <ArrowLeft size={13} /></Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {data.orders.length > 0 && (
            <Card title={<span className="row" style={{ gap: 7 }}><ClipboardList size={17} /> سفارش‌های تعمیر <Badge tone="blue">{faNum(data.orders.length)}</Badge></span>} noPad>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>شماره سفارش</th><th>پلاک</th><th>مشتری</th><th>وضعیت</th><th></th></tr></thead>
                  <tbody>
                    {data.orders.map((o) => (
                      <tr key={o.id}>
                        <td className="cell-main" dir="ltr" style={{ textAlign: 'right' }}>{o.order_no}</td>
                        <td><span className="plate">{o.plate}</span></td>
                        <td>{o.customer_name}</td>
                        <td><Badge tone={WO_STATUS[o.status]?.tone}>{WO_STATUS[o.status]?.label || o.status}</Badge></td>
                        <td><Link to={`/work-orders/${o.id}`} className="btn btn-sm btn-secondary">مشاهده سفارش <ArrowLeft size={13} /></Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {data.invoices.length > 0 && (
            <Card title={<span className="row" style={{ gap: 7 }}><ReceiptText size={17} /> فاکتورها <Badge tone="blue">{faNum(data.invoices.length)}</Badge></span>} noPad>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>شماره فاکتور</th><th>پلاک</th><th>مشتری</th><th>مبلغ کل</th><th>وضعیت</th><th></th></tr></thead>
                  <tbody>
                    {data.invoices.map((i) => (
                      <tr key={i.id}>
                        <td className="cell-main" dir="ltr" style={{ textAlign: 'right' }}>{i.invoice_no}</td>
                        <td><span className="plate">{i.plate}</span></td>
                        <td>{i.customer_name}</td>
                        <td className="num">{money(i.total)}</td>
                        <td><Badge tone={INVOICE_STATUS[i.status]?.tone}>{INVOICE_STATUS[i.status]?.label || i.status}</Badge></td>
                        <td><Link to={`/invoices/${i.id}`} className="btn btn-sm btn-secondary">مشاهده فاکتور <ArrowLeft size={13} /></Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {data.parts.length > 0 && (
            <Card title={<span className="row" style={{ gap: 7 }}><Package size={17} /> قطعات <Badge tone="blue">{faNum(data.parts.length)}</Badge></span>} noPad>
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>نام قطعه</th><th>کد</th><th>موجودی</th><th>قیمت فروش</th><th></th></tr></thead>
                  <tbody>
                    {data.parts.map((p) => (
                      <tr key={p.id}>
                        <td className="cell-main">{p.name}</td>
                        <td dir="ltr" style={{ textAlign: 'right' }}>{p.code || '—'}</td>
                        <td><Badge tone={p.stock <= 0 ? 'red' : 'slate'}>{faNum(p.stock)} {p.unit}</Badge></td>
                        <td className="num">{money(p.sale_price)}</td>
                        <td><Link to={`/parts?q=${encodeURIComponent(p.name)}`} className="btn btn-sm btn-secondary">انبار قطعات <ArrowLeft size={13} /></Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
