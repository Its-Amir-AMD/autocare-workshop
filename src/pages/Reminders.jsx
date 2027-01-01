import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BellRing, PlusCircle, CheckCircle2, Pencil, Trash2, AlertTriangle, Clock, Car, RotateCcw } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useConfirm, useToast } from '../context.jsx';
import { Card, PageHeader, SearchBox, Loading, EmptyState, Badge } from '../components/ui.jsx';
import { ReminderModal } from '../components/forms.jsx';
import { cx, faDate, faNum, vehicleName, REMINDER_STATUS } from '../utils.js';

export default function Reminders() {
  const { hasPerm } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState(searchParams.get('status') || 'all');
  const [q, setQ] = useState('');
  const [data, setData] = useState({ items: [], counts: { total: 0, overdue: 0, due_soon: 0, ok: 0 } });
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState({ open: false, mode: 'create', reminder: null });

  const canManage = hasPerm('reminders.manage');

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      setData(await api(`/reminders${qs.toString() ? '?' + qs.toString() : ''}`));
    } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [q]);

  const setStatusFilter = (v) => {
    setStatus(v);
    if (v === 'all') setSearchParams({}); else setSearchParams({ status: v });
  };

  const items = status === 'all' ? data.items : data.items.filter((r) => r.status === status);
  const counts = data.counts;

  const remove = async (r) => {
    const ok = await confirm(`یادآوری «${r.title}» برای خودرو ${r.plate} حذف شود؟`, { title: 'حذف یادآوری سرویس' });
    if (!ok) return;
    try { await api(`/reminders/${r.id}`, { method: 'DELETE' }); toast.success('یادآوری حذف شد.'); load(); }
    catch (e) { toast.error(errMsg(e)); }
  };

  const cards = [
    { key: 'all', label: 'کل یادآوری‌ها', tone: '', icon: BellRing },
    { key: 'overdue', label: 'سرویس‌های عقب‌افتاده', tone: 'red', icon: AlertTriangle },
    { key: 'due_soon', label: 'نزدیک به موعد', tone: 'amber', icon: Clock },
    { key: 'ok', label: 'در محدوده عادی', tone: 'green', icon: CheckCircle2 }
  ];

  return (
    <div>
      <PageHeader
        title="سرویس‌های دوره‌ای و یادآوری‌ها"
        subtitle="سیستم به‌صورت خودکار سرویس‌های نزدیک به موعد و عقب‌افتاده را بر اساس تاریخ و کیلومتر فعلی خودرو شناسایی می‌کند."
        icon={BellRing}
        actions={canManage && <button type="button" className="btn btn-primary" onClick={() => setModal({ open: true, mode: 'create', reminder: null })}><PlusCircle size={16} /> افزودن سرویس دوره‌ای</button>}
      />

      <div className="summary-strip">
        {cards.map((c) => (
          <button type="button" key={c.key} className={cx('summary-cell', c.tone)} onClick={() => setStatusFilter(c.key)}
            style={{ textAlign: 'right', cursor: 'pointer', fontFamily: 'inherit', outline: status === c.key ? '2px solid var(--accent)' : 'none', outlineOffset: -1 }}>
            <span className="row" style={{ gap: 6 }}><c.icon size={14} /> {c.label}</span>
            <b>{faNum(c.key === 'all' ? counts.total : counts[c.key])} مورد</b>
          </button>
        ))}
      </div>

      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="جست‌وجو با پلاک، نام مشتری یا عنوان سرویس…" />
        <div className="seg">
          {[{ k: 'all', l: 'همه' }, { k: 'overdue', l: 'عقب‌افتاده' }, { k: 'due_soon', l: 'نزدیک به موعد' }, { k: 'ok', l: 'عادی' }].map((o) => (
            <button type="button" key={o.k} className={status === o.k ? 'active' : ''} onClick={() => setStatusFilter(o.k)}>{o.l}</button>
          ))}
        </div>
        {(q || status !== 'all') && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQ(''); setStatusFilter('all'); }}><RotateCcw size={14} /> حذف فیلترها</button>}
        <div className="spacer" />
        <span className="muted small">{faNum(items.length)} مورد</span>
      </div>

      <Card noPad>
        {loading && !data.items.length ? <Loading /> : items.length === 0 ? (
          <EmptyState icon={BellRing} title="یادآوری‌ای پیدا نشد"
            desc={q || status !== 'all' ? 'فیلترها را تغییر دهید.' : 'برای خودروها سرویس دوره‌ای تعریف کنید تا موعد سرویس‌های بعدی به‌صورت خودکار پیگیری شود.'}
            action={canManage ? <button type="button" className="btn btn-primary" onClick={() => setModal({ open: true, mode: 'create', reminder: null })}><PlusCircle size={16} /> افزودن سرویس دوره‌ای</button> : null} />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>خودرو</th><th>مالک</th><th>عنوان سرویس</th><th>آخرین سرویس</th><th>موعد بعدی</th><th>وضعیت</th><th></th></tr></thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/vehicles/${r.vehicle_id}`} className="cell-main"><span className="plate">{r.plate}</span></Link>
                      <div className="cell-sub">{vehicleName(r)} · کیلومتر فعلی {faNum(r.vehicle_mileage)}</div>
                    </td>
                    <td><div className="cell-main">{r.customer_name}</div><div className="cell-sub" dir="ltr" style={{ textAlign: 'right' }}>{r.customer_phone || '—'}</div></td>
                    <td><div className="cell-main">{r.title}</div>{r.notes && <div className="cell-sub">{r.notes}</div>}</td>
                    <td className="nowrap"><div className="cell-main">{r.last_service_date ? faDate(r.last_service_date) : '—'}</div><div className="cell-sub">{r.last_mileage !== null && r.last_mileage !== undefined ? `${faNum(r.last_mileage)} کیلومتر` : 'کیلومتر ثبت نشده'}</div></td>
                    <td className="nowrap">
                      <div className="cell-main">{r.next_date ? faDate(r.next_date) : '—'}</div>
                      <div className="cell-sub">{r.next_mileage !== null && r.next_mileage !== undefined ? `${faNum(r.next_mileage)} کیلومتر` : 'فقط بر اساس تاریخ'}</div>
                    </td>
                    <td><Badge tone={REMINDER_STATUS[r.status]?.tone}>{REMINDER_STATUS[r.status]?.label || 'عادی'}</Badge>{r.reason && <div className="cell-sub">{r.reason}</div>}</td>
                    <td>
                      {canManage && (
                        <div className="cell-actions">
                          <button type="button" className="btn btn-success btn-sm" onClick={() => setModal({ open: true, mode: 'complete', reminder: r })}><CheckCircle2 size={14} /> انجام شد</button>
                          <button type="button" className="btn btn-sm btn-secondary" onClick={() => setModal({ open: true, mode: 'edit', reminder: r })} aria-label="ویرایش"><Pencil size={14} /></button>
                          <button type="button" className="btn btn-sm btn-danger-soft" onClick={() => remove(r)} aria-label="حذف"><Trash2 size={14} /></button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ReminderModal open={modal.open} mode={modal.mode} reminder={modal.reminder} onClose={() => setModal({ open: false, mode: 'create', reminder: null })} onSaved={load} />
    </div>
  );
}
