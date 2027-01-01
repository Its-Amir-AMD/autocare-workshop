import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import {
  Wallet, CalendarDays, CalendarRange, ReceiptText, Car, Users, Wrench, ClipboardCheck, PlusCircle,
  AlertTriangle, Clock, PackageX, ArrowLeft, RefreshCw, Info, Activity, TrendingUp, CircleDollarSign,
  PackageCheck, Timer, Hammer
} from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Card, PageHeader, Badge, Loading, EmptyState } from '../components/ui.jsx';
import { faDate, faDateTime, faNum, faTime, gregorianToJalaliFa, money, faTime as fmtTime, WO_STATUS, vehicleName, cx } from '../utils.js';

const DEG = ['#f97316', '#2563eb', '#0d9488', '#7c3aed', '#dc2626', '#64748b'];

function StatCard({ label, value, unit, icon: Icon, tone = 'orange', foot, hero = false }) {
  return (
    <div className={cx('stat-card', hero && 'hero')}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        <span className={cx('stat-icon', tone)}><Icon size={19} /></span>
      </div>
      <div className="stat-value">{value}{unit && <small>{unit}</small>}</div>
      {foot && <div className="stat-foot">{foot}</div>}
    </div>
  );
}

function ChartTip({ active, payload, label, rows }) {
  if (!active || !payload || !payload.length) return null;
  const p = payload[0];
  return (
    <div className="chart-tooltip">
      <div style={{ marginBottom: 3, color: '#cbd5e1' }}>{label}</div>
      {rows ? rows(p) : (
        <div className="tt-row"><span>{p.name}</span><b>{typeof p.value === 'number' ? faNum(p.value) : p.value}</b></div>
      )}
    </div>
  );
}

export default function Dashboard() {
  const { hasPerm } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      setData(await api('/dashboard'));
    } catch (e) {
      toast.error(errMsg(e));
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  if (loading && !data) return <Loading label="در حال آماده‌سازی داشبورد…" />;
  if (!data) return <EmptyState title="داشبورد بارگذاری نشد" desc="لطفاً دوباره تلاش کنید." action={<button className="btn btn-primary" onClick={() => load()}>تلاش مجدد</button>} />;

  const { counts, revenue, invoiceStats, statusCounts, revenueSeries, topServices, rem } = data;
  const overdue = data.remindersOverdue || [];
  const dueSoon = data.remindersDueSoon || [];
  const pipeline = [
    { label: 'در انتظار تعمیر', value: counts.waitingRepair, tone: 'blue', icon: Timer },
    { label: 'در حال تعمیر', value: counts.inProgress, tone: 'orange', icon: Hammer },
    { label: 'در انتظار قطعه', value: counts.waitingPart, tone: 'purple', icon: PackageX },
    { label: 'آماده تحویل', value: counts.ready, tone: 'green', icon: PackageCheck }
  ];

  const dayLabel = (d) => gregorianToJalaliFa(d).slice(-5);

  return (
    <div>
      <PageHeader
        title="داشبورد مدیریتی"
        subtitle={`نمای کلی وضعیت تعمیرگاه در تاریخ ${faDate(new Date())}`}
        icon={Activity}
        actions={(
          <>
            <button type="button" className="btn btn-secondary" onClick={() => load(true)}><RefreshCw size={15} /> به‌روزرسانی</button>
            {hasPerm('workorders.manage') && <Link to="/reception" className="btn btn-primary"><PlusCircle size={16} /> پذیرش خودرو</Link>}
          </>
        )}
      />

      {data.demoData && (
        <div className="demo-banner">
          <Info size={17} />
          <span>داده‌های نمایشی برای آشنایی با سامانه فعال است. این داده‌ها با برچسب نمونه ذخیره شده‌اند و با داده‌های واقعی تعمیرگاه ترکیب نمی‌شوند.</span>
          {hasPerm('settings.manage') && <Link to="/settings?tab=demo">مدیریت داده‌های نمونه</Link>}
        </div>
      )}

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        <StatCard hero label="درآمد امروز" value={money(revenue.today)} icon={Wallet} foot={<span>پرداخت‌های ثبت‌شده امروز</span>} />
        <StatCard label="درآمد این هفته" value={money(revenue.week)} icon={CalendarDays} tone="blue" foot={<span>۷ روز اخیر</span>} />
        <StatCard label="درآمد این ماه" value={money(revenue.month)} icon={CalendarRange} tone="green" foot={<span>از ابتدای ماه میلادی جاری</span>} />
        <StatCard label="فاکتورهای پرداخت‌نشده" value={faNum(invoiceStats.unpaid_count || 0)} unit="فاکتور" icon={ReceiptText} tone="red"
          foot={<span>پرداخت‌شده: {faNum(invoiceStats.paid_count || 0)} · مانده کل: {money(invoiceStats.debt)}</span>} />
        <StatCard label="خودروهای ثبت‌شده" value={faNum(counts.vehicles)} unit="خودرو" icon={Car} tone="navy" foot={<span>پرونده‌های دیجیتال دائمی</span>} />
        <StatCard label="مشتریان" value={faNum(counts.customers)} unit="نفر" icon={Users} tone="teal" foot={<span>تعداد سرویس‌های انجام‌شده: {faNum(counts.servicesDone)}</span>} />
        <StatCard label="حاضر در تعمیرگاه" value={faNum(counts.inWorkshop)} unit="خودرو" icon={Wrench} tone="orange"
          foot={<span>در انتظار تعمیر: {faNum(counts.waitingRepair)} · در حال تعمیر: {faNum(counts.inProgress)}</span>} />
        <StatCard label="عملیات تکمیل‌شده" value={faNum(counts.servicesDone)} unit="خدمت" icon={ClipboardCheck} tone="green"
          foot={<span>تحویل‌شده: {faNum(counts.delivered)} سفارش</span>} />
      </div>

      <div className="detail-grid">
        <div className="stack">
          <Card
            title="نمودار درآمد ۱۴ روز اخیر"
            subtitle="مجموع پرداخت‌های دریافتی به تفکیک روز"
            action={<Badge tone="orange">جمع دوره: {money(revenueSeries.reduce((s, d) => s + d.revenue, 0))}</Badge>}
          >
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={250}>
                <AreaChart data={revenueSeries} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f97316" stopOpacity={0.34} />
                      <stop offset="100%" stopColor="#f97316" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />
                  <XAxis dataKey="date" tickFormatter={dayLabel} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
                  <YAxis tickFormatter={(v) => (v >= 1000000 ? `${faNum(Math.round(v / 1000000))}م` : v >= 1000 ? `${faNum(Math.round(v / 1000))}ه` : faNum(v))} tickLine={false} axisLine={false} width={42} />
                  <Tooltip content={<ChartTip rows={(p) => (<div className="tt-row"><span>درآمد</span><b>{money(p.value)}</b></div>)} />} labelFormatter={(l) => faDate(l)} />
                  <Area type="monotone" dataKey="revenue" name="درآمد" stroke="#f97316" strokeWidth={2.5} fill="url(#revGrad)" dot={{ r: 2.5, fill: '#f97316', strokeWidth: 0 }} activeDot={{ r: 5, fill: '#ea580c', stroke: '#fff', strokeWidth: 2 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="grid cols-2">
            <Card title="تعداد مراجعات ۱۴ روز اخیر" subtitle="خودروهای پذیرش‌شده در هر روز">
              <div className="chart-box">
                <ResponsiveContainer width="100%" height={210}>
                  <BarChart data={revenueSeries} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />
                    <XAxis dataKey="date" tickFormatter={dayLabel} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={20} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={26} />
                    <Tooltip cursor={{ fill: 'rgba(37,99,235,.06)' }} content={<ChartTip rows={(p) => (<div className="tt-row"><span>مراجعه</span><b>{faNum(p.value)} خودرو</b></div>)} />} labelFormatter={(l) => faDate(l)} />
                    <Bar dataKey="visits" name="مراجعه" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="خدمات پرتقاضا" subtitle="بر اساس تعداد دفعات انجام در سفارش‌ها">
              {topServices.length === 0 ? <EmptyState compact icon={Wrench} title="هنوز خدمتی ثبت نشده" /> : (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height={210}>
                    <BarChart data={topServices} layout="vertical" margin={{ top: 2, right: 12, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#eef2f7" />
                      <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
                      <YAxis type="category" dataKey="name" width={116} tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
                      <Tooltip cursor={{ fill: 'rgba(249,115,22,.06)' }} content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const it = payload[0].payload;
                        return <div className="chart-tooltip"><div style={{ marginBottom: 3 }}>{it.name}</div><div className="tt-row"><span>تعداد</span><b>{faNum(it.count)} بار</b></div><div className="tt-row"><span>مبلغ</span><b>{money(it.revenue)}</b></div></div>;
                      }} />
                      <Bar dataKey="count" fill="#f97316" radius={[0, 6, 6, 0]} maxBarSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          <Card
            title="آخرین مراجعات ثبت‌شده"
            subtitle="جدیدترین خودروهای پذیرش‌شده در تعمیرگاه"
            action={<Link to="/work-orders" className="btn btn-ghost btn-sm">مشاهده همه <ArrowLeft size={14} /></Link>}
            noPad
          >
            {data.recentOrders.length === 0 ? <EmptyState compact icon={Car} title="هنوز مراجعه‌ای ثبت نشده" desc="با دکمه «پذیرش خودرو» اولین سفارش تعمیر را ثبت کنید." /> : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>سفارش</th><th>خودرو</th><th>مشتری</th><th>زمان پذیرش</th><th>وضعیت</th><th></th></tr></thead>
                  <tbody>
                    {data.recentOrders.map((o) => (
                      <tr key={o.id}>
                        <td><div className="cell-main">{o.order_no}</div><div className="cell-sub">کیلومتر {faNum(o.mileage)}</div></td>
                        <td><div className="cell-main"><span className="plate">{o.plate}</span></div><div className="cell-sub">{vehicleName({ brand: o.brand, model: o.model })}</div></td>
                        <td><div className="cell-main">{o.customer_name}</div></td>
                        <td className="nowrap"><div className="cell-main">{faDate(o.received_at)}</div><div className="cell-sub">{faTime(o.received_at)}</div></td>
                        <td><Badge tone={WO_STATUS[o.status]?.tone}>{WO_STATUS[o.status]?.label || o.status}</Badge></td>
                        <td><Link to={`/work-orders/${o.id}`} className="btn btn-sm btn-secondary">پرونده</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="stack">
          <Card title="وضعیت خط تولید تعمیرگاه" subtitle="خودروهای حاضر به تفکیک مرحله">
            <div className="pipeline">
              {pipeline.map((p) => (
                <div className="pipeline-item" key={p.label}>
                  <span>{p.label}</span>
                  <b>{faNum(p.value)}</b>
                </div>
              ))}
            </div>
            <div className="divider" />
            <div className="summary-line"><span>کل خودروهای حاضر در تعمیرگاه</span><b>{faNum(counts.inWorkshop)} خودرو</b></div>
            <div className="quick-actions mt-2">
              {hasPerm('workorders.manage') && <Link to="/reception" className="btn btn-primary btn-sm"><PlusCircle size={15} /> پذیرش جدید</Link>}
              {hasPerm('invoices.view') && <Link to="/invoices" className="btn btn-secondary btn-sm"><ReceiptText size={15} /> فاکتورها</Link>}
              {hasPerm('vehicles.view') && <Link to="/vehicles" className="btn btn-secondary btn-sm"><Car size={15} /> خودروها</Link>}
            </div>
          </Card>

          <Card
            title="یادآوری سرویس‌های دوره‌ای"
            subtitle="موارد عقب‌افتاده و نزدیک به موعد"
            action={<Link to="/reminders" className="btn btn-ghost btn-sm">همه <ArrowLeft size={14} /></Link>}
          >
            {overdue.length === 0 && dueSoon.length === 0 ? (
              <div className="notice notice-green"><PackageCheck size={16} /> سرویس عقب‌افتاده یا نزدیک به موعدی وجود ندارد.</div>
            ) : (
              <div className="list">
                {overdue.map((r) => (
                  <Link to="/reminders?status=overdue" key={`o${r.id}`} className="list-row">
                    <span className="tl-icon" style={{ background: 'var(--red-soft)', color: 'var(--red)', width: 34, height: 34, flexBasis: 34 }}><AlertTriangle size={16} /></span>
                    <div className="list-main"><div className="list-title">{r.title} · <span className="plate">{r.plate}</span></div><div className="list-sub">{r.customer_name} — {r.reason}</div></div>
                    <div className="list-side"><Badge tone="red">عقب‌افتاده</Badge></div>
                  </Link>
                ))}
                {dueSoon.map((r) => (
                  <Link to="/reminders?status=due_soon" key={`d${r.id}`} className="list-row">
                    <span className="tl-icon" style={{ background: 'var(--amber-soft)', color: 'var(--amber)', width: 34, height: 34, flexBasis: 34 }}><Clock size={16} /></span>
                    <div className="list-main"><div className="list-title">{r.title} · <span className="plate">{r.plate}</span></div><div className="list-sub">{r.customer_name} — {r.reason}</div></div>
                    <div className="list-side"><Badge tone="amber">نزدیک به موعد</Badge></div>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card
            title="آخرین عملیات تعمیراتی"
            subtitle="خدمات ثبت‌شده روی سفارش‌ها"
            action={<Link to="/work-orders" className="btn btn-ghost btn-sm">بیشتر <ArrowLeft size={14} /></Link>}
          >
            {data.recentServices.length === 0 ? <EmptyState compact icon={Wrench} title="هنوز عملیاتی ثبت نشده" /> : (
              <div className="list">
                {data.recentServices.map((s) => (
                  <Link to={`/work-orders/${s.order_id}`} key={s.id} className="list-row">
                    <span className="tl-icon service" style={{ width: 34, height: 34, flexBasis: 34 }}><Wrench size={15} /></span>
                    <div className="list-main">
                      <div className="list-title">{s.name}</div>
                      <div className="list-sub">{s.order_no} · {s.plate} · {s.customer_name}</div>
                    </div>
                    <div className="list-side"><div className="cell-main num">{money(s.unit_price * s.quantity)}</div><div className="cell-sub">{faDate(s.created_at)}</div></div>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          {data.lowStockParts.length > 0 && (
            <Card title="هشدار کمبود موجودی" subtitle="قطعاتی که به حداقل موجودی رسیده‌اند"
              action={<Link to="/parts?low_stock=1" className="btn btn-ghost btn-sm">انبار <ArrowLeft size={14} /></Link>}>
              <div className="list">
                {data.lowStockParts.map((p) => (
                  <div className="list-row" key={p.id}>
                    <span className="tl-icon" style={{ background: 'var(--amber-soft)', color: 'var(--amber)', width: 34, height: 34, flexBasis: 34 }}><PackageX size={16} /></span>
                    <div className="list-main"><div className="list-title">{p.name}</div><div className="list-sub">کد: {p.code || '—'} · حداقل موجودی: {faNum(p.min_stock)} {p.unit}</div></div>
                    <div className="list-side"><Badge tone={p.stock <= 0 ? 'red' : 'amber'}>موجودی {faNum(p.stock)} {p.unit}</Badge></div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card title="آخرین تغییرات سفارش‌ها" subtitle="تاریخچه فعالیت‌های اخیر">
            {data.recentActivity.length === 0 ? <div className="muted small">فعالیتی ثبت نشده است.</div> : (
              <div className="list">
                {data.recentActivity.slice(0, 6).map((a) => (
                  <Link to={`/work-orders/${a.order_id}`} key={a.id} className="list-row">
                    <span className="tl-icon status" style={{ width: 32, height: 32, flexBasis: 32 }}><TrendingUp size={14} /></span>
                    <div className="list-main">
                      <div className="list-title">{a.order_no} · <span className="plate">{a.plate}</span></div>
                      <div className="list-sub">{a.from_status ? `${WO_STATUS[a.from_status]?.label} ← ` : ''}{WO_STATUS[a.to_status]?.label || a.to_status}{a.user_name ? ` · ${a.user_name}` : ''}</div>
                    </div>
                    <div className="list-side cell-sub nowrap">{faDateTime(a.created_at).slice(-5)}</div>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
