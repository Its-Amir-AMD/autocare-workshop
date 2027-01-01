import React, { useEffect, useMemo, useState } from 'react';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import {
  ChartColumnBig, FileSpreadsheet, Printer, Wallet, Car, Wrench, CircleDollarSign, CalendarDays,
  TrendingUp, ReceiptText, Package, HandCoins, Banknote, CreditCard, Landmark, RefreshCw
} from 'lucide-react';
import * as jalaali from 'jalaali-js';
import { api, downloadFile, errMsg } from '../api.js';
import { useToast } from '../context.jsx';
import { Card, PageHeader, Loading, EmptyState, Badge, JalaliDateInput } from '../components/ui.jsx';
import {
  addDaysIso, faDate, faNum, gregorianToJalaliFa, money, todayIso, WO_STATUS, PAY_METHODS, cx
} from '../utils.js';

const pad = (n) => String(n).padStart(2, '0');
const jalaliToIso = (jy, jm, jd) => { const g = jalaali.toGregorian(jy, jm, jd); return `${g.gy}-${pad(g.gm)}-${pad(g.gd)}`; };
const monthName = (ym) => {
  try { return new Intl.DateTimeFormat('fa-IR', { month: 'long' }).format(new Date(`${ym}-15T00:00:00Z`)); } catch { return ym; }
};

function StatCard({ label, value, unit, icon: Icon, tone, foot, hero }) {
  return (
    <div className={cx('stat-card', hero && 'hero')}>
      <div className="stat-top"><span className="stat-label">{label}</span><span className={cx('stat-icon', tone)}><Icon size={19} /></span></div>
      <div className="stat-value">{value}{unit && <small>{unit}</small>}</div>
      {foot && <div className="stat-foot">{foot}</div>}
    </div>
  );
}

export default function Reports() {
  const toast = useToast();
  const today = todayIso();
  const [from, setFrom] = useState(addDaysIso(today, -29));
  const [to, setTo] = useState(today);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');

  const load = async () => {
    if (!from || !to) return;
    if (from > to) { toast.error('تاریخ شروع نباید بعد از تاریخ پایان باشد.'); return; }
    setLoading(true);
    try { setData(await api(`/reports/summary?from=${from}&to=${to}`)); }
    catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [from, to]);

  const quick = (key) => {
    const t = todayIso();
    const [y, m, d] = t.split('-').map(Number);
    const j = jalaali.toJalaali(y, m, d);
    if (key === '7') { setFrom(addDaysIso(t, -6)); setTo(t); }
    else if (key === '30') { setFrom(addDaysIso(t, -29)); setTo(t); }
    else if (key === '90') { setFrom(addDaysIso(t, -89)); setTo(t); }
    else if (key === 'jmonth') { setFrom(jalaliToIso(j.jy, j.jm, 1)); setTo(t); }
    else if (key === 'jyear') { setFrom(jalaliToIso(j.jy, 1, 1)); setTo(t); }
  };

  const exportExcel = async () => {
    setBusy('excel');
    try {
      await downloadFile(`/excel/export/report?from=${from}&to=${to}`, `report-${from}-${to}.xlsx`);
      toast.success('فایل اکسل گزارش تهیه شد.');
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(''); }
  };

  const spanDays = useMemo(() => Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000), [from, to]);

  const chartData = useMemo(() => {
    if (!data) return [];
    if (spanDays > 62) {
      return data.monthlyRevenue.map((m) => ({ k: monthName(m.month), tip: `${monthName(m.month)} ${faNum(m.month.slice(0, 4))}`, revenue: m.revenue }));
    }
    return data.dailyRevenue.map((d) => ({ k: gregorianToJalaliFa(d.date).slice(-5), tip: faDate(d.date), revenue: d.revenue }));
  }, [data, spanDays]);

  if (loading && !data) return <Loading label="در حال تهیه گزارش…" />;
  if (!data) return <EmptyState icon={ChartColumnBig} title="گزارشی برای نمایش نیست" desc="بازه زمانی را تغییر دهید و دوباره تلاش کنید." />;

  const k = data.kpis;
  const pm = data.paymentsByMethod;
  const pmTotal = (pm.cash || 0) + (pm.card || 0) + (pm.transfer || 0) || 1;
  const methodIcons = { cash: Banknote, card: CreditCard, transfer: Landmark };
  const methodColors = { cash: '#16a34a', card: '#2563eb', transfer: '#7c3aed' };

  return (
    <div>
      <div className="no-print">
        <PageHeader
          title="گزارش‌های مدیریتی"
          subtitle={`گزارش جامع عملکرد تعمیرگاه از ${faDate(from)} تا ${faDate(to)} — قابل فیلتر، خروجی اکسل و چاپ / PDF`}
          icon={ChartColumnBig}
          actions={(
            <>
              <button type="button" className="btn btn-secondary" onClick={load} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : ''} /> به‌روزرسانی</button>
              <button type="button" className="btn btn-success" onClick={exportExcel} disabled={busy === 'excel'}><FileSpreadsheet size={16} /> {busy === 'excel' ? 'در حال تهیه…' : 'خروجی اکسل'}</button>
              <button type="button" className="btn btn-dark" onClick={() => window.print()}><Printer size={16} /> چاپ / خروجی PDF</button>
            </>
          )}
        />

        <Card>
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <div className="date-field" style={{ width: 160 }}>
              <span className="field-label">از تاریخ</span>
              <JalaliDateInput value={from} onChange={setFrom} />
            </div>
            <div className="date-field" style={{ width: 160 }}>
              <span className="field-label">تا تاریخ</span>
              <JalaliDateInput value={to} onChange={setTo} />
            </div>
            <div className="seg" style={{ flexWrap: 'wrap' }}>
              <button type="button" onClick={() => quick('7')}>۷ روز اخیر</button>
              <button type="button" onClick={() => quick('30')}>۳۰ روز اخیر</button>
              <button type="button" onClick={() => quick('90')}>۹۰ روز اخیر</button>
              <button type="button" onClick={() => quick('jmonth')}>ماه جاری</button>
              <button type="button" onClick={() => quick('jyear')}>سال جاری</button>
            </div>
            <div className="spacer" />
            <span className="muted small">{faNum(spanDays + 1)} روز</span>
          </div>
        </Card>
      </div>

      <div className="print-only" style={{ marginBottom: 12 }}>
        <h2 style={{ fontSize: 18 }}>گزارش مدیریتی تعمیرگاه</h2>
        <div className="muted small">بازه گزارش: {faDate(from)} تا {faDate(to)} — تاریخ تهیه: {faDate(data.generatedAt)}</div>
      </div>

      <div className="stat-grid" style={{ marginTop: 18, marginBottom: 16 }}>
        <StatCard hero label="درآمد دریافتی در بازه" value={money(k.revenue)} icon={Wallet} foot={<span>فاکتورهای تسویه‌شده در بازه: {faNum(k.invoiceCount)} فاکتور</span>} />
        <StatCard label="خودروهای پذیرش‌شده" value={faNum(k.acceptedOrders)} unit="خودرو" icon={Car} tone="blue" foot={<span>تحویل‌شده در بازه: {faNum(k.deliveredInRange)} سفارش</span>} />
        <StatCard label="خدمات انجام‌شده" value={faNum(k.repairsDone)} unit="خدمت" icon={Wrench} tone="orange" foot={<span>فاکتورهای صادرشده: {faNum(k.invoiceCount)} فاکتور</span>} />
        <StatCard label="بدهی کل مشتریان" value={money(k.overallDebt)} icon={CircleDollarSign} tone={k.overallDebt > 0 ? 'red' : 'green'} foot={<span>مانده فاکتورهای همین بازه: {money(k.invoicedRemaining)}</span>} />
      </div>

      <div className="summary-strip">
        <div className="summary-cell"><span>فروش کل فاکتورهای بازه</span><b>{money(k.invoiceTotal)}</b></div>
        <div className="summary-cell"><span>جمع خدمات فاکتورها</span><b>{money(k.servicesRevenue)}</b></div>
        <div className="summary-cell"><span>فروش قطعات</span><b>{money(k.partsRevenue)}</b></div>
        <div className="summary-cell"><span>بهای تمام‌شده قطعات مصرفی</span><b>{money(k.partsUsedCost)}</b></div>
      </div>

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <Card title={spanDays > 62 ? 'روند درآمد ماهانه ۱۲ ماه اخیر' : 'روند درآمد روزانه در بازه انتخابی'} subtitle={spanDays > 62 ? 'برای بازه‌های بیش از دو ماه، روند ماهانه نمایش داده می‌شود.' : 'مجموع پرداخت‌های دریافتی به تفکیک روز'}>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={252}>
              <AreaChart data={chartData} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="repGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eef2f7" />
                <XAxis dataKey="k" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={22} />
                <YAxis tickFormatter={(v) => (v >= 1000000 ? `${faNum(Math.round(v / 1000000))}م` : v >= 1000 ? `${faNum(Math.round(v / 1000))}ه` : faNum(v))} tickLine={false} axisLine={false} width={42} />
                <Tooltip cursor={{ stroke: '#93c5fd' }} content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload;
                  return <div className="chart-tooltip"><div style={{ marginBottom: 3, color: '#cbd5e1' }}>{p.tip}</div><div className="tt-row"><span>درآمد</span><b>{money(p.revenue)}</b></div></div>;
                }} />
                <Area type="monotone" dataKey="revenue" stroke="#2563eb" strokeWidth={2.5} fill="url(#repGrad)" dot={{ r: 2.5, fill: '#2563eb', strokeWidth: 0 }} activeDot={{ r: 5, fill: '#1d4ed8', stroke: '#fff', strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="ترکیب دریافتی‌ها و وضعیت فاکتورها" subtitle="سهم هر روش پرداخت از کل درآمد بازه">
          <div className="stack" style={{ gap: 12 }}>
            {PAY_METHODS.map((m) => {
              const Icon = methodIcons[m.key] || Wallet;
              const val = pm[m.key] || 0;
              const pct = Math.round((val / pmTotal) * 100);
              return (
                <div key={m.key}>
                  <div className="row-between" style={{ marginBottom: 4 }}>
                    <span className="row" style={{ gap: 7 }}><Icon size={16} style={{ color: methodColors[m.key] }} /><b style={{ fontWeight: 600, fontSize: 12.5 }}>{m.label}</b></span>
                    <span className="num" style={{ fontWeight: 700 }}>{money(val)} <span className="muted small">({faNum(pct)}٪)</span></span>
                  </div>
                  <div className="check-progress"><div style={{ width: `${pct}%`, background: methodColors[m.key] }} /></div>
                </div>
              );
            })}
          </div>
          <div className="divider" />
          <div className="summary-line"><span>جمع کل فاکتورهای بازه</span><b>{money(k.invoiceTotal)}</b></div>
          <div className="summary-line"><span>پرداخت‌شده از فاکتورهای بازه</span><b style={{ color: 'var(--green)' }}>{money(k.invoicedPaid)}</b></div>
          <div className="summary-line"><span>تخفیف اعطاشده</span><b style={{ color: 'var(--green)' }}>{money(k.discount)}</b></div>
          <div className="summary-line"><span>مالیات فاکتورها</span><b>{money(k.tax)}</b></div>
          <div className="summary-line"><span>اجرت تعمیر فاکتورها</span><b>{money(k.laborInvoiced)}</b></div>
          <div className="summary-line total"><span>درآمد دریافتی در بازه</span><b>{money(k.revenue)}</b></div>
        </Card>
      </div>

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <Card title="خدمات پرتقاضا" subtitle="بر اساس تعداد دفعات انجام در سفارش‌های بازه" noPad>
          {data.topServices.length === 0 ? <EmptyState compact icon={Wrench} title="خدمتی در این بازه ثبت نشده است" /> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>#</th><th>نام خدمت</th><th>تعداد انجام</th><th>مبلغ خدمات (تومان)</th></tr></thead>
                <tbody>
                  {data.topServices.map((s, i) => (
                    <tr key={s.name}><td className="muted">{faNum(i + 1)}</td><td className="cell-main">{s.name}</td><td><Badge tone="orange">{faNum(s.count)} بار</Badge></td><td className="num">{faNum(s.revenue)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="خودروهای پرتکرار" subtitle="خودروهایی که بیشترین مراجعه را در بازه داشته‌اند" noPad>
          {data.frequentVehicles.length === 0 ? <EmptyState compact icon={Car} title="مراجعه‌ای در این بازه ثبت نشده است" /> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>#</th><th>خودرو</th><th>مالک</th><th>تعداد مراجعه</th><th>مبلغ فاکتورها</th></tr></thead>
                <tbody>
                  {data.frequentVehicles.map((v, i) => (
                    <tr key={v.id}>
                      <td className="muted">{faNum(i + 1)}</td>
                      <td><div className="cell-main"><span className="plate">{v.plate}</span></div><div className="cell-sub">{v.brand} {v.model}</div></td>
                      <td>{v.customer_name}</td>
                      <td><Badge tone="blue">{faNum(v.visits)} بار</Badge></td>
                      <td className="num">{faNum(v.invoiced)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <Card title="عملکرد تعمیرکاران" subtitle="سفارش‌ها، تکمیل‌شده‌ها و مبلغ فاکتورها در بازه انتخابی" noPad>
          {data.technicians.length === 0 ? <EmptyState compact icon={Wrench} title="سفارشی در این بازه ثبت نشده است" /> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>تعمیرکار</th><th>سفارش‌ها</th><th>تکمیل‌شده</th><th>خدمات</th><th>مبلغ فاکتورها</th></tr></thead>
                <tbody>
                  {data.technicians.map((t, i) => (
                    <tr key={i}>
                      <td><div className="row" style={{ gap: 8 }}><span className={`avatar-initial ${['', 'blue', 'green', 'purple', 'navy'][i % 5]}`} style={{ width: 30, height: 30, flexBasis: 30, fontSize: 12 }}>{t.name.charAt(0)}</span><span className="cell-main">{t.name}</span></div></td>
                      <td className="num">{faNum(t.orders)}</td>
                      <td><Badge tone="green">{faNum(t.completed)}</Badge></td>
                      <td className="num">{faNum(t.service_count)}</td>
                      <td className="num cell-main">{money(t.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="بدهی مشتریان" subtitle="مشتریانی که مانده بدهی دارند (وضعیت فعلی)" noPad>
          {data.debtors.length === 0 ? <EmptyState compact icon={CircleDollarSign} title="همه مشتریان تسویه هستند" desc="هیچ فاکتور پرداخت‌نشده یا دارای مانده‌ای وجود ندارد." /> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>مشتری</th><th>شماره تماس</th><th>تعداد فاکتور</th><th>مانده بدهی</th></tr></thead>
                <tbody>
                  {data.debtors.map((d) => (
                    <tr key={d.id}>
                      <td className="cell-main">{d.full_name}</td>
                      <td dir="ltr" style={{ textAlign: 'right' }}>{d.phone || '—'}</td>
                      <td className="num">{faNum(d.invoice_count)}</td>
                      <td><Badge tone="red">{money(d.debt)}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="muted small" style={{ marginTop: 14, textAlign: 'center' }}>
        گزارش در تاریخ {faDate(data.generatedAt)} تهیه شده است. مبالغ به واحد پول تعمیرگاه (تومان) می‌باشد.
      </div>
    </div>
  );
}
