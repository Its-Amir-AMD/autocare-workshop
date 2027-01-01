import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Package, PlusCircle, Pencil, Trash2, ArrowDownToLine, ArrowUpFromLine, History, RotateCcw, AlertTriangle, PackageX, Info } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useConfirm, useToast } from '../context.jsx';
import { Card, PageHeader, SearchBox, Pagination, Loading, EmptyState, Badge, Modal, Field, FormError } from '../components/ui.jsx';
import { cx, faDateTime, faNum, money, toNum, PART_UNITS as UNITS } from '../utils.js';

const MOVE_TYPE = { in: { label: 'ورود به انبار', tone: 'green' }, out: { label: 'خروج از انبار', tone: 'red' }, return: { label: 'برگشت به انبار', tone: 'blue' }, adjust: { label: 'اصلاح موجودی', tone: 'amber' } };
const EMPTY_PART = { name: '', code: '', category: '', brand: '', purchase_price: '', sale_price: '', stock: '', min_stock: '', unit: 'عدد', location: '' };

export default function Parts() {
  const { hasPerm } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [searchParams] = useSearchParams();
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [lowOnly, setLowOnly] = useState(searchParams.get('low_stock') === '1');
  const [category, setCategory] = useState('');
  const [sortVal, setSortVal] = useState('p.name|asc');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, categories: [], summary: {} });
  const [loading, setLoading] = useState(true);
  const [partModal, setPartModal] = useState({ open: false, part: null });
  const [partForm, setPartForm] = useState(EMPTY_PART);
  const [partErr, setPartErr] = useState('');
  const [partBusy, setPartBusy] = useState(false);
  const [stockModal, setStockModal] = useState({ open: false, part: null, type: 'in', quantity: '', unit_price: '', reference: '', note: '', err: '', busy: false });
  const [moveModal, setMoveModal] = useState({ open: false, part: null, items: [], loading: false });

  const canManage = hasPerm('parts.manage');

  const load = async () => {
    setLoading(true);
    try {
      const [sort, dir] = sortVal.split('|');
      const qs = new URLSearchParams({ page: String(page), limit: '12', sort, dir });
      if (q.trim()) qs.set('q', q.trim());
      if (lowOnly) qs.set('low_stock', '1');
      if (category) qs.set('category', category);
      setData(await api(`/parts?${qs.toString()}`));
    } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [q, lowOnly, category, sortVal, page]);

  const s = data.summary || {};

  const openPart = (part = null) => {
    setPartErr('');
    setPartForm(part ? {
      name: part.name || '', code: part.code || '', category: part.category || '', brand: part.brand || '',
      purchase_price: part.purchase_price ?? '', sale_price: part.sale_price ?? '', stock: part.stock ?? '', min_stock: part.min_stock ?? '',
      unit: part.unit || 'عدد', location: part.location || ''
    } : { ...EMPTY_PART });
    setPartModal({ open: true, part });
  };
  const submitPart = async () => {
    setPartErr('');
    if (partForm.name.trim().length < 2) { setPartErr('نام قطعه را وارد کنید.'); return; }
    setPartBusy(true);
    try {
      const body = { ...partForm, stock: partForm.stock === '' ? 0 : toNum(partForm.stock) };
      if (partModal.part) await api(`/parts/${partModal.part.id}`, { method: 'PUT', body });
      else await api('/parts', { method: 'POST', body });
      toast.success(partModal.part ? 'اطلاعات قطعه به‌روزرسانی شد.' : 'قطعه جدید به انبار اضافه شد.');
      setPartModal({ open: false, part: null }); load();
    } catch (e) { setPartErr(errMsg(e)); } finally { setPartBusy(false); }
  };

  const removePart = async (p) => {
    const ok = await confirm(`قطعه «${p.name}» از انبار حذف شود؟ فقط قطعاتی که سابقه مصرف یا گردش ندارند قابل حذف هستند.`, { title: 'حذف قطعه' });
    if (!ok) return;
    try { await api(`/parts/${p.id}`, { method: 'DELETE' }); toast.success('قطعه حذف شد.'); load(); }
    catch (e) { toast.error(errMsg(e)); }
  };

  const openStock = (part, type = 'in') => {
    setStockModal({ open: true, part, type, quantity: '', unit_price: type === 'in' ? part.purchase_price : '', reference: '', note: '', err: '', busy: false });
  };
  const setStock = (k, v) => setStockModal((m) => ({ ...m, [k]: v }));
  const submitStock = async () => {
    const m = stockModal;
    const qty = toNum(m.quantity);
    if (m.quantity === '' || qty < 0 || (m.type !== 'adjust' && qty <= 0)) { setStockModal((x) => ({ ...x, err: m.type === 'adjust' ? 'موجودی جدید را وارد کنید.' : 'مقدار باید بیشتر از صفر باشد.' })); return; }
    setStockModal((x) => ({ ...x, busy: true, err: '' }));
    try {
      await api(`/parts/${m.part.id}/stock`, { method: 'POST', body: { type: m.type, quantity: qty, unit_price: m.unit_price === '' ? undefined : toNum(m.unit_price), reference: m.reference, note: m.note } });
      toast.success(m.type === 'in' ? 'ورود قطعه به انبار ثبت شد.' : m.type === 'out' ? 'خروج قطعه از انبار ثبت شد.' : 'موجودی قطعه اصلاح شد.');
      setStockModal((x) => ({ ...x, open: false })); load();
    } catch (e) { setStockModal((x) => ({ ...x, busy: false, err: errMsg(e) })); }
  };

  const openMoves = async (part) => {
    setMoveModal({ open: true, part, items: [], loading: true });
    try {
      const d = await api(`/parts/${part.id}/movements`);
      setMoveModal({ open: true, part, items: d.items, loading: false });
    } catch (e) { toast.error(errMsg(e)); setMoveModal({ open: false, part: null, items: [], loading: false }); }
  };

  return (
    <div>
      <PageHeader
        title="مدیریت قطعات و انبار"
        subtitle="ثبت قطعات، ورود و خروج انبار، حداقل موجودی و تاریخچه مصرف؛ با استفاده قطعه در سفارش تعمیر، موجودی به‌صورت خودکار کم می‌شود."
        icon={Package}
        actions={canManage && <button type="button" className="btn btn-primary" onClick={() => openPart(null)}><PlusCircle size={16} /> ثبت قطعه جدید</button>}
      />

      <div className="summary-strip">
        <div className="summary-cell"><span>تعداد اقلام انبار</span><b>{faNum(s.count || 0)} قلم</b></div>
        <div className="summary-cell"><span>ارزش موجودی (به قیمت خرید)</span><b>{money(s.value || 0)}</b></div>
        <div className={cx('summary-cell', s.low_count > 0 && 'red')}><span>اقلام در حداقل موجودی یا کمتر</span><b>{faNum(s.low_count || 0)} قلم</b></div>
        <div className="summary-cell green"><span>وضعیت انبار</span><b>{s.low_count > 0 ? 'نیازمند تأمین' : 'مطلوب'}</b></div>
      </div>

      <div className="toolbar">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="جست‌وجو با نام قطعه، کد، برند یا دسته‌بندی…" />
        <select className="input filter-select" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} aria-label="دسته‌بندی">
          <option value="">همه دسته‌ها</option>
          {data.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="input filter-select" value={lowOnly ? 'low' : 'all'} onChange={(e) => { setLowOnly(e.target.value === 'low'); setPage(1); }} aria-label="وضعیت موجودی">
          <option value="all">همه اقلام</option>
          <option value="low">فقط کمبود موجودی</option>
        </select>
        <select className="input filter-select" value={sortVal} onChange={(e) => { setSortVal(e.target.value); setPage(1); }} aria-label="مرتب‌سازی">
          <option value="p.name|asc">نام قطعه (الفبا)</option>
          <option value="p.stock|asc">کمترین موجودی</option>
          <option value="p.stock|desc">بیشترین موجودی</option>
          <option value="p.sale_price|desc">گران‌ترین</option>
          <option value="p.created_at|desc">جدیدترین</option>
        </select>
        {(q || category || lowOnly) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQ(''); setCategory(''); setLowOnly(false); setPage(1); }}><RotateCcw size={14} /> حذف فیلترها</button>}
        <div className="spacer" />
        <span className="muted small">{faNum(data.total || 0)} قلم</span>
      </div>

      <Card noPad>
        {loading && !data.items.length ? <Loading /> : data.items.length === 0 ? (
          <EmptyState icon={Package} title="قطعه‌ای پیدا نشد" desc={q || category || lowOnly ? 'فیلترها را تغییر دهید.' : 'برای شروع، قطعات پرمصرف تعمیرگاه را به انبار اضافه کنید.'}
            action={canManage ? <button type="button" className="btn btn-primary" onClick={() => openPart(null)}><PlusCircle size={16} /> ثبت قطعه جدید</button> : null} />
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>قطعه</th><th>دسته‌بندی</th><th>قیمت خرید</th><th>قیمت فروش</th><th>موجودی</th><th>حداقل موجودی</th><th>محل نگهداری</th><th></th></tr></thead>
              <tbody>
                {data.items.map((p) => {
                  const low = p.stock <= p.min_stock;
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="cell-main">{p.name} {low && <Badge tone={p.stock <= 0 ? 'red' : 'amber'}>{p.stock <= 0 ? 'ناموجود' : 'کمبود موجودی'}</Badge>}</div>
                        <div className="cell-sub">کد: {p.code || '—'}{p.brand ? ` · برند: ${p.brand}` : ''}</div>
                      </td>
                      <td>{p.category || '—'}</td>
                      <td className="num">{faNum(p.purchase_price)}</td>
                      <td className="num cell-main">{faNum(p.sale_price)}</td>
                      <td><span className={cx('stock-pill', low ? 'low' : 'ok')}>{low ? <AlertTriangle size={14} /> : null} {faNum(p.stock)} {p.unit}</span></td>
                      <td className="num">{faNum(p.min_stock)} {p.unit}</td>
                      <td>{p.location || '—'}</td>
                      <td>
                        <div className="cell-actions">
                          {canManage && <button type="button" className="btn btn-sm btn-success" onClick={() => openStock(p, 'in')} title="ورود به انبار"><ArrowDownToLine size={14} /> ورود</button>}
                          {canManage && <button type="button" className="btn btn-sm btn-secondary" onClick={() => openStock(p, 'out')} title="خروج از انبار">خروج</button>}
                          <button type="button" className="btn btn-sm btn-secondary" onClick={() => openMoves(p)} title="تاریخچه گردش"><History size={14} /></button>
                          {canManage && <button type="button" className="btn btn-sm btn-secondary" onClick={() => openPart(p)} title="ویرایش"><Pencil size={14} /></button>}
                          {canManage && <button type="button" className="btn btn-sm btn-danger-soft" onClick={() => removePart(p)} title="حذف"><Trash2 size={14} /></button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} limit={12} total={data.total} onChange={setPage} />
      </Card>

      {/* Modal ثبت/ویرایش قطعه */}
      <Modal open={partModal.open} onClose={() => setPartModal({ open: false, part: null })} size="lg"
        title={partModal.part ? 'ویرایش اطلاعات قطعه' : 'ثبت قطعه جدید در انبار'} subtitle={partModal.part ? `کد داخلی قطعه: ${partModal.part.id}` : 'با ثبت موجودی اولیه، سند ورود به انبار به‌صورت خودکار ثبت می‌شود.'}
        footer={<><button type="button" className="btn btn-primary" onClick={submitPart} disabled={partBusy}><Package size={15} /> {partBusy ? 'در حال ذخیره…' : partModal.part ? 'ذخیره تغییرات' : 'ثبت قطعه'}</button><button type="button" className="btn btn-secondary" onClick={() => setPartModal({ open: false, part: null })}>انصراف</button></>}>
        <div className="form-grid cols-3">
          <Field label="نام قطعه" required className="span-2">
            <input className="input" value={partForm.name} onChange={(e) => setPartForm((f) => ({ ...f, name: e.target.value }))} placeholder="مثلاً فیلتر روغن" autoFocus />
          </Field>
          <Field label="کد قطعه" hint="اختیاری — یکتا">
            <input className="input" value={partForm.code} onChange={(e) => setPartForm((f) => ({ ...f, code: e.target.value }))} placeholder="OIL-F-01" dir="ltr" style={{ textAlign: 'right' }} />
          </Field>
          <Field label="دسته‌بندی" hint="می‌توانید دسته جدید بنویسید.">
            <input className="input" list="part-cats" value={partForm.category} onChange={(e) => setPartForm((f) => ({ ...f, category: e.target.value }))} placeholder="فیلترها، روانکارها…" />
            <datalist id="part-cats">{[...new Set(['فیلترها', 'روانکارها', 'سیستم ترمز', 'جلوبندی', 'برق و باتری', 'بدنه و ظاهری', ...data.categories])].map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
          <Field label="برند قطعه">
            <input className="input" value={partForm.brand} onChange={(e) => setPartForm((f) => ({ ...f, brand: e.target.value }))} placeholder="ایساکو، سرکان…" />
          </Field>
          <Field label="واحد شمارش">
            <select className="input" value={partForm.unit} onChange={(e) => setPartForm((f) => ({ ...f, unit: e.target.value }))}>
              {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </Field>
          <Field label="قیمت خرید (تومان)" required>
            <input className="input" type="number" min="0" value={partForm.purchase_price} onChange={(e) => setPartForm((f) => ({ ...f, purchase_price: e.target.value }))} placeholder="۰" />
          </Field>
          <Field label="قیمت فروش (تومان)" required>
            <input className="input" type="number" min="0" value={partForm.sale_price} onChange={(e) => setPartForm((f) => ({ ...f, sale_price: e.target.value }))} placeholder="۰" />
          </Field>
          <Field label="حداقل موجودی" required hint="هنگام رسیدن به این مقدار هشدار نمایش داده می‌شود.">
            <input className="input" type="number" min="0" value={partForm.min_stock} onChange={(e) => setPartForm((f) => ({ ...f, min_stock: e.target.value }))} placeholder="۰" />
          </Field>
          <Field label="موجودی فعلی" hint={partModal.part ? 'برای تغییر موجودی از دکمه‌های ورود/خروج استفاده کنید.' : 'موجودی اولیه هنگام ثبت قطعه'}>
            <input className="input" type="number" min="0" value={partForm.stock} disabled={!!partModal.part} onChange={(e) => setPartForm((f) => ({ ...f, stock: e.target.value }))} placeholder="۰" />
          </Field>
          <Field label="محل نگهداری در انبار" className="span-2">
            <input className="input" value={partForm.location} onChange={(e) => setPartForm((f) => ({ ...f, location: e.target.value }))} placeholder="مثلاً قفسه A، ردیف ۲" />
          </Field>
          {partErr && <div style={{ gridColumn: '1 / -1' }}><FormError>{partErr}</FormError></div>}
        </div>
      </Modal>

      {/* Modal ورود/خروج/اصلاح موجودی */}
      <Modal open={stockModal.open} onClose={() => setStockModal((m) => ({ ...m, open: false }))} title="عملیات انبار" subtitle={stockModal.part ? `${stockModal.part.name} — موجودی فعلی: ${faNum(stockModal.part.stock)} ${stockModal.part.unit}` : ''}
        footer={<><button type="button" className="btn btn-primary" onClick={submitStock} disabled={stockModal.busy}>{stockModal.busy ? 'در حال ثبت…' : 'ثبت عملیات انبار'}</button><button type="button" className="btn btn-secondary" onClick={() => setStockModal((m) => ({ ...m, open: false }))}>انصراف</button></>}>
        <div className="form-grid">
          <div className="span-2">
            <div className="seg" style={{ width: '100%' }}>
              {[{ k: 'in', l: 'ورود به انبار' }, { k: 'out', l: 'خروج از انبار' }, { k: 'adjust', l: 'اصلاح موجودی (شمارش)' }].map((o) => (
                <button type="button" key={o.k} className={stockModal.type === o.k ? 'active' : ''} style={{ flex: 1 }} onClick={() => setStockModal((m) => ({ ...m, type: o.k, quantity: '', unit_price: o.k === 'in' ? m.part?.purchase_price ?? '' : '', err: '' }))}>{o.l}</button>
              ))}
            </div>
          </div>
          <Field label={stockModal.type === 'adjust' ? 'موجودی واقعی جدید' : stockModal.type === 'in' ? 'تعداد / مقدار ورودی' : 'تعداد / مقدار خروجی'} required hint={stockModal.part ? `واحد: ${stockModal.part.unit}` : ''}>
            <input className="input" type="number" min="0" step="0.5" value={stockModal.quantity} onChange={(e) => setStockModal((m) => ({ ...m, quantity: e.target.value }))} placeholder="۰" autoFocus />
          </Field>
          <Field label="قیمت واحد خرید (تومان)" hint="اختیاری — برای ثبت در سابقه گردش">
            <input className="input" type="number" min="0" value={stockModal.unit_price} onChange={(e) => setStockModal((m) => ({ ...m, unit_price: e.target.value }))} disabled={stockModal.type === 'adjust'} />
          </Field>
          <Field label="شماره فاکتور / مرجع">
            <input className="input" value={stockModal.reference} onChange={(e) => setStockModal((m) => ({ ...m, reference: e.target.value }))} placeholder="مثلاً فاکتور خرید ۱۲۳۴" />
          </Field>
          <Field label="توضیحات">
            <input className="input" value={stockModal.note} onChange={(e) => setStockModal((m) => ({ ...m, note: e.target.value }))} placeholder="دلیل عملیات یا توضیح تکمیلی" />
          </Field>
          {stockModal.type === 'adjust' && <div className="notice notice-blue span-2"><Info size={16} /><span>در حالت اصلاح موجودی، عدد واردشده به‌عنوان موجودی واقعی جدید ثبت می‌شود (نه مقدار اختلاف).</span></div>}
          {stockModal.err && <div className="span-2"><FormError>{stockModal.err}</FormError></div>}
        </div>
      </Modal>

      {/* Modal تاریخچه گردش قطعه */}
      <Modal open={moveModal.open} onClose={() => setMoveModal((m) => ({ ...m, open: false }))} size="lg" title="تاریخچه گردش و مصرف قطعه" subtitle={moveModal.part ? `${moveModal.part.name} — موجودی فعلی: ${faNum(moveModal.part.stock)} ${moveModal.part.unit}` : ''}
        footer={<button type="button" className="btn btn-secondary" onClick={() => setMoveModal((m) => ({ ...m, open: false }))}>بستن</button>}>
        {moveModal.loading ? <Loading /> : moveModal.items.length === 0 ? <EmptyState compact icon={History} title="هنوز گردشی برای این قطعه ثبت نشده است" /> : (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>تاریخ</th><th>نوع عملیات</th><th>مقدار</th><th>مرجع / سفارش</th><th>ثبت‌کننده</th><th>توضیحات</th></tr></thead>
              <tbody>
                {moveModal.items.map((m) => (
                  <tr key={m.id}>
                    <td className="nowrap"><div className="cell-main">{faDateTime(m.created_at)}</div></td>
                    <td><Badge tone={MOVE_TYPE[m.type]?.tone || 'slate'}>{MOVE_TYPE[m.type]?.label || m.type}</Badge></td>
                    <td className="num cell-main">{faNum(m.quantity)}</td>
                    <td>{m.order_no ? <span className="cell-main">{m.order_no}</span> : (m.reference || '—')}</td>
                    <td>{m.user_name || '—'}</td>
                    <td className="cell-sub" style={{ whiteSpace: 'normal', color: 'var(--text)', fontSize: 12 }}>{m.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
