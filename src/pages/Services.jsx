import React, { useEffect, useMemo, useState } from 'react';
import { Wrench, PlusCircle, Pencil, Trash2, Clock, FolderPlus, Layers } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useConfirm, useToast } from '../context.jsx';
import { Card, PageHeader, SearchBox, Loading, EmptyState, Badge, Modal, Field, FormError } from '../components/ui.jsx';
import { cx, faNum, fmtDuration, money, toNum } from '../utils.js';

export default function Services() {
  const { hasPerm } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [categories, setCategories] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCat, setActiveCat] = useState(0);
  const [q, setQ] = useState('');

  const [catModal, setCatModal] = useState({ open: false, category: null });
  const [catForm, setCatForm] = useState({ name: '', sort_order: '' });
  const [catErr, setCatErr] = useState('');
  const [catBusy, setCatBusy] = useState(false);

  const [svcModal, setSvcModal] = useState({ open: false, service: null });
  const [svcForm, setSvcForm] = useState({ name: '', category_id: '', base_price: '', duration_min: '30', description: '', active: true });
  const [svcErr, setSvcErr] = useState('');
  const [svcBusy, setSvcBusy] = useState(false);

  const canManage = hasPerm('services.manage');

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [c, s] = await Promise.all([api('/services/categories'), api('/services')]);
      setCategories(c.items); setServices(s.items);
    } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return services.filter((s) => {
      if (activeCat && s.category_id !== activeCat) return false;
      if (query && !(`${s.name} ${s.description || ''} ${s.category_name || ''}`.toLowerCase().includes(query))) return false;
      return true;
    });
  }, [services, activeCat, q]);

  /* ---------- دسته‌بندی ---------- */
  const openCat = (category = null) => {
    setCatErr('');
    setCatForm({ name: category?.name || '', sort_order: category?.sort_order ?? '' });
    setCatModal({ open: true, category });
  };
  const submitCat = async () => {
    setCatErr('');
    if (catForm.name.trim().length < 2) { setCatErr('نام دسته‌بندی را وارد کنید.'); return; }
    setCatBusy(true);
    try {
      if (catModal.category) await api(`/services/categories/${catModal.category.id}`, { method: 'PUT', body: catForm });
      else await api('/services/categories', { method: 'POST', body: catForm });
      toast.success(catModal.category ? 'دسته‌بندی ویرایش شد.' : 'دسته‌بندی جدید اضافه شد.');
      setCatModal({ open: false, category: null }); load(true);
    } catch (e) { setCatErr(errMsg(e)); } finally { setCatBusy(false); }
  };
  const removeCat = async (c) => {
    const ok = await confirm(`دسته‌بندی «${c.name}» حذف شود؟ فقط دسته‌های بدون خدمت قابل حذف هستند.`, { title: 'حذف دسته‌بندی' });
    if (!ok) return;
    try {
      await api(`/services/categories/${c.id}`, { method: 'DELETE' });
      toast.success('دسته‌بندی حذف شد.');
      if (activeCat === c.id) setActiveCat(0);
      load(true);
    } catch (e) { toast.error(errMsg(e)); }
  };

  /* ---------- خدمت ---------- */
  const openSvc = (service = null) => {
    setSvcErr('');
    setSvcForm({
      name: service?.name || '', category_id: service?.category_id || (activeCat || categories[0]?.id || ''),
      base_price: service?.base_price ?? '', duration_min: service?.duration_min ?? 30,
      description: service?.description || '', active: service ? service.active !== 0 : true
    });
    setSvcModal({ open: true, service });
  };
  const submitSvc = async () => {
    setSvcErr('');
    if (svcForm.name.trim().length < 2) { setSvcErr('نام خدمت را وارد کنید.'); return; }
    if (!svcForm.category_id) { setSvcErr('دسته‌بندی خدمت را انتخاب کنید.'); return; }
    if (svcForm.base_price === '' || toNum(svcForm.base_price) < 0) { setSvcErr('قیمت پایه خدمت را وارد کنید.'); return; }
    setSvcBusy(true);
    try {
      const body = { ...svcForm, category_id: Number(svcForm.category_id), base_price: toNum(svcForm.base_price), duration_min: toNum(svcForm.duration_min) };
      if (svcModal.service) await api(`/services/${svcModal.service.id}`, { method: 'PUT', body });
      else await api('/services', { method: 'POST', body });
      toast.success(svcModal.service ? 'خدمت ویرایش شد.' : 'خدمت جدید ثبت شد.');
      setSvcModal({ open: false, service: null }); load(true);
    } catch (e) { setSvcErr(errMsg(e)); } finally { setSvcBusy(false); }
  };
  const removeSvc = async (s) => {
    const ok = await confirm(`خدمت «${s.name}» حذف شود؟ سوابق قبلی آن در سفارش‌های گذشته حفظ می‌شود.`, { title: 'حذف خدمت' });
    if (!ok) return;
    try { await api(`/services/${s.id}`, { method: 'DELETE' }); toast.success('خدمت حذف شد.'); load(true); }
    catch (e) { toast.error(errMsg(e)); }
  };

  if (loading && !categories.length) return <Loading label="در حال بارگذاری خدمات…" />;

  return (
    <div>
      <PageHeader
        title="خدمات تعمیرگاهی"
        subtitle="تعریف و مدیریت خدمات در دسته‌بندی‌های مکانیکی، جلوبندی، برق، ترمز و سایر خدمات همراه با قیمت پایه و مدت زمان تقریبی."
        icon={Wrench}
        actions={canManage && (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => openCat(null)}><FolderPlus size={16} /> دسته‌بندی جدید</button>
            <button type="button" className="btn btn-primary" onClick={() => openSvc(null)}><PlusCircle size={16} /> ثبت خدمت جدید</button>
          </>
        )}
      />

      <div className="cat-layout">
        <Card title="دسته‌بندی خدمات" subtitle="برای مشاهده خدمات هر دسته، روی آن کلیک کنید.">
          <div className="cat-list">
            <button type="button" className={cx('cat-item', activeCat === 0 && 'active')} onClick={() => setActiveCat(0)}>
              <span className="row" style={{ gap: 7 }}><Layers size={15} /> همه خدمات</span>
              <span className="cnt">{faNum(services.length)}</span>
            </button>
            {categories.map((c) => (
              <div key={c.id} className={cx('cat-item', activeCat === c.id && 'active')}>
                <button type="button" className="cat-main" onClick={() => setActiveCat(c.id)}>
                  <span>{c.name}</span><span className="cnt">{faNum(c.service_count)}</span>
                </button>
                {canManage && (
                  <span className="cat-item-actions">
                    <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '4px 6px' }} onClick={() => openCat(c)} aria-label="ویرایش دسته‌بندی"><Pencil size={13} /></button>
                    <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '4px 6px', color: 'var(--red)' }} onClick={() => removeCat(c)} aria-label="حذف دسته‌بندی"><Trash2 size={13} /></button>
                  </span>
                )}
              </div>
            ))}
            {canManage && <button type="button" className="btn btn-secondary btn-sm btn-block mt-2" onClick={() => openCat(null)}><FolderPlus size={14} /> افزودن دسته‌بندی</button>}
          </div>
        </Card>

        <div className="stack">
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <SearchBox value={q} onChange={setQ} placeholder="جست‌وجوی نام خدمت یا توضیحات…" />
            <div className="spacer" />
            <span className="muted small">{faNum(filtered.length)} خدمت{activeCat ? ` در «${categories.find((c) => c.id === activeCat)?.name || ''}»` : ''}</span>
            {canManage && <button type="button" className="btn btn-primary btn-sm" onClick={() => openSvc(null)}><PlusCircle size={14} /> ثبت خدمت</button>}
          </div>

          <Card noPad>
            {filtered.length === 0 ? (
              <EmptyState icon={Wrench} title="خدمتی پیدا نشد" desc={q ? 'عبارت جست‌وجو را تغییر دهید.' : 'در این دسته‌بندی هنوز خدمتی ثبت نشده است.'}
                action={canManage ? <button type="button" className="btn btn-primary" onClick={() => openSvc(null)}><PlusCircle size={16} /> ثبت خدمت جدید</button> : null} />
            ) : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>نام خدمت</th><th>دسته‌بندی</th><th>قیمت پایه</th><th>مدت زمان تقریبی</th><th>وضعیت</th><th>تعداد استفاده</th><th></th></tr></thead>
                  <tbody>
                    {filtered.map((s) => (
                      <tr key={s.id}>
                        <td style={{ maxWidth: 330 }}>
                          <div className="cell-main">{s.name}</div>
                          {s.description && <div className="cell-sub" style={{ whiteSpace: 'normal' }}>{s.description}</div>}
                        </td>
                        <td><Badge tone="slate">{s.category_name || 'بدون دسته'}</Badge></td>
                        <td className="num cell-main">{money(s.base_price)}</td>
                        <td className="nowrap"><span className="row" style={{ gap: 5 }}><Clock size={14} className="muted" /> {fmtDuration(s.duration_min)}</span></td>
                        <td>{s.active !== 0 ? <Badge tone="green">فعال</Badge> : <Badge tone="slate">غیرفعال</Badge>}</td>
                        <td className="num">{faNum(s.usage_count || 0)} بار</td>
                        <td>
                          {canManage && (
                            <div className="cell-actions">
                              <button type="button" className="btn btn-sm btn-secondary" onClick={() => openSvc(s)} aria-label="ویرایش"><Pencil size={14} /></button>
                              <button type="button" className="btn btn-sm btn-danger-soft" onClick={() => removeSvc(s)} aria-label="حذف"><Trash2 size={14} /></button>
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
        </div>
      </div>

      {/* Modal دسته‌بندی */}
      <Modal open={catModal.open} onClose={() => setCatModal({ open: false, category: null })} title={catModal.category ? 'ویرایش دسته‌بندی' : 'افزودن دسته‌بندی خدمات'} size="sm"
        footer={<><button type="button" className="btn btn-primary" onClick={submitCat} disabled={catBusy}>{catBusy ? 'در حال ذخیره…' : catModal.category ? 'ذخیره تغییرات' : 'ثبت دسته‌بندی'}</button><button type="button" className="btn btn-secondary" onClick={() => setCatModal({ open: false, category: null })}>انصراف</button></>}>
        <div className="form-grid">
          <Field label="نام دسته‌بندی" required className="span-2">
            <input className="input" value={catForm.name} onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))} placeholder="مثلاً سیستم صوتی و مالتی‌مدیا" autoFocus />
          </Field>
          <Field label="ترتیب نمایش" hint="عدد کوچک‌تر = بالاتر">
            <input className="input" type="number" value={catForm.sort_order} onChange={(e) => setCatForm((f) => ({ ...f, sort_order: e.target.value }))} placeholder="خودکار" />
          </Field>
          {catErr && <div className="span-2"><FormError>{catErr}</FormError></div>}
        </div>
      </Modal>

      {/* Modal خدمت */}
      <Modal open={svcModal.open} onClose={() => setSvcModal({ open: false, service: null })} size="lg" title={svcModal.service ? 'ویرایش خدمت' : 'ثبت خدمت جدید'} subtitle="قیمت پایه هنگام افزودن خدمت به سفارش به‌صورت پیش‌فرض استفاده می‌شود و قابل تغییر است."
        footer={<><button type="button" className="btn btn-primary" onClick={submitSvc} disabled={svcBusy}><Wrench size={15} /> {svcBusy ? 'در حال ذخیره…' : svcModal.service ? 'ذخیره تغییرات' : 'ثبت خدمت'}</button><button type="button" className="btn btn-secondary" onClick={() => setSvcModal({ open: false, service: null })}>انصراف</button></>}>
        <div className="form-grid">
          <Field label="نام خدمت" required className="span-2">
            <input className="input" value={svcForm.name} onChange={(e) => setSvcForm((f) => ({ ...f, name: e.target.value }))} placeholder="مثلاً تعویض روغن موتور" autoFocus />
          </Field>
          <Field label="دسته‌بندی" required>
            <select className="input" value={svcForm.category_id} onChange={(e) => setSvcForm((f) => ({ ...f, category_id: e.target.value }))}>
              <option value="">— انتخاب دسته‌بندی —</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="قیمت پایه (تومان)" required>
            <input className="input" type="number" min="0" value={svcForm.base_price} onChange={(e) => setSvcForm((f) => ({ ...f, base_price: e.target.value }))} placeholder="مثلاً ۱۸۰۰۰۰" />
          </Field>
          <Field label="مدت زمان تقریبی (دقیقه)" required>
            <input className="input" type="number" min="0" value={svcForm.duration_min} onChange={(e) => setSvcForm((f) => ({ ...f, duration_min: e.target.value }))} placeholder="۳۰" />
          </Field>
          <Field label="وضعیت">
            <label className="check-row" style={{ minHeight: 40 }}>
              <input type="checkbox" checked={!!svcForm.active} onChange={(e) => setSvcForm((f) => ({ ...f, active: e.target.checked }))} />
              خدمت فعال است و در فهرست انتخاب سفارش‌ها نمایش داده شود
            </label>
          </Field>
          <Field label="توضیحات" className="span-2">
            <textarea className="input" rows={2} value={svcForm.description} onChange={(e) => setSvcForm((f) => ({ ...f, description: e.target.value }))} placeholder="شرح کوتاه خدمت برای راهنمایی پذیرش‌کننده و تعمیرکار" />
          </Field>
          {svcErr && <div className="span-2"><FormError>{svcErr}</FormError></div>}
        </div>
      </Modal>
    </div>
  );
}
