import React, { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, PlusCircle, Pencil, Trash2, Users as UsersIcon, KeyRound, History, RotateCcw, UserCog } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useAuth, useConfirm, useToast } from '../context.jsx';
import { Card, PageHeader, Tabs, Loading, EmptyState, Badge, Modal, Field, FormError, SearchBox, Pagination, JalaliDateInput } from '../components/ui.jsx';
import { cx, faDateTime, faNum } from '../utils.js';

const ENTITY_LABEL = {
  auth: 'ورود و خروج', customer: 'مشتری', vehicle: 'خودرو', service: 'خدمت', service_category: 'دسته‌بندی خدمات',
  part: 'قطعه', work_order: 'سفارش تعمیر', invoice: 'فاکتور', reminder: 'یادآوری سرویس', checklist_template: 'چک‌لیست',
  settings: 'تنظیمات', user: 'کاربر', role: 'نقش', backup: 'پشتیبان‌گیری', vehicles: 'خروجی خودروها', customers: 'خروجی مشتریان',
  repairs: 'خروجی سوابق تعمیرات', invoices: 'خروجی فاکتورها', services: 'خروجی خدمات', parts: 'خروجی قطعات', revenue: 'خروجی درآمد', workorders: 'خروجی سفارش‌ها', reminders: 'خروجی یادآوری‌ها', report: 'خروجی گزارش جامع'
};

export default function Users() {
  const { user: me, refresh, hasPerm } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [perms, setPerms] = useState([]);
  const [loading, setLoading] = useState(true);

  // user modal
  const [userModal, setUserModal] = useState({ open: false, user: null });
  const [userForm, setUserForm] = useState({ full_name: '', username: '', phone: '', role_id: '', password: '', active: true });
  const [userErr, setUserErr] = useState('');
  const [userBusy, setUserBusy] = useState(false);

  // role modal
  const [roleModal, setRoleModal] = useState({ open: false, role: null });
  const [roleForm, setRoleForm] = useState({ name: '', description: '', permissions: [] });
  const [roleErr, setRoleErr] = useState('');
  const [roleBusy, setRoleBusy] = useState(false);

  // audit
  const [audit, setAudit] = useState({ items: [], total: 0 });
  const [auditQ, setAuditQ] = useState('');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const [auditPage, setAuditPage] = useState(1);
  const [auditLoading, setAuditLoading] = useState(false);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [u, r, p] = await Promise.all([api('/users'), api('/roles'), api('/permissions')]);
      setUsers(u.items); setRoles(r.items); setPerms(p.items);
    } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const loadAudit = async () => {
    setAuditLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(auditPage), limit: '25' });
      if (auditQ.trim()) qs.set('q', auditQ.trim());
      if (auditFrom) qs.set('date_from', auditFrom);
      if (auditTo) qs.set('date_to', auditTo);
      setAudit(await api(`/audit-logs?${qs.toString()}`));
    } catch (e) { toast.error(errMsg(e)); } finally { setAuditLoading(false); }
  };
  useEffect(() => {
    if (tab !== 'audit' || !hasPerm('audit.view')) return undefined;
    const t = setTimeout(loadAudit, 250);
    return () => clearTimeout(t);
  }, [tab, auditQ, auditFrom, auditTo, auditPage]);

  const permGroups = useMemo(() => {
    const groups = [];
    for (const p of perms) {
      let g = groups.find((x) => x.name === p.group);
      if (!g) { g = { name: p.group, items: [] }; groups.push(g); }
      g.items.push(p);
    }
    return groups;
  }, [perms]);

  /* ---------- کاربر ---------- */
  const openUser = (u = null) => {
    setUserErr('');
    setUserForm({ full_name: u?.full_name || '', username: u?.username || '', phone: u?.phone || '', role_id: u?.role_id || '', password: '', active: u ? !!u.active : true });
    setUserModal({ open: true, user: u });
  };
  const submitUser = async () => {
    setUserErr('');
    if (userForm.full_name.trim().length < 3) { setUserErr('نام و نام خانوادگی کاربر را وارد کنید.'); return; }
    if (!userModal.user && !/^[a-z0-9_.-]{3,30}$/.test(userForm.username.trim().toLowerCase())) { setUserErr('نام کاربری باید ۳ تا ۳۰ کاراکتر انگلیسی، عدد، نقطه یا خط تیره باشد.'); return; }
    if (!userModal.user && userForm.password.length < 6) { setUserErr('رمز عبور باید حداقل ۶ کاراکتر باشد.'); return; }
    if (userModal.user && userForm.password && userForm.password.length < 6) { setUserErr('رمز عبور جدید باید حداقل ۶ کاراکتر باشد.'); return; }
    if (!userForm.role_id) { setUserErr('نقش کاربر را انتخاب کنید.'); return; }
    setUserBusy(true);
    try {
      const body = { full_name: userForm.full_name.trim(), phone: userForm.phone.trim(), role_id: Number(userForm.role_id), active: userForm.active };
      if (userModal.user) {
        if (userForm.password) body.password = userForm.password;
        await api(`/users/${userModal.user.id}`, { method: 'PUT', body });
        toast.success('اطلاعات کاربر به‌روزرسانی شد.');
        if (userModal.user.id === me.id) await refresh();
      } else {
        body.username = userForm.username.trim().toLowerCase(); body.password = userForm.password;
        await api('/users', { method: 'POST', body });
        toast.success('کاربر جدید ایجاد شد.');
      }
      setUserModal({ open: false, user: null }); load(true);
    } catch (e) { setUserErr(errMsg(e)); } finally { setUserBusy(false); }
  };
  const removeUser = async (u) => {
    const ok = await confirm(`کاربر «${u.full_name}» (@${u.username}) حذف شود؟ سوابق ثبت‌شده توسط او حفظ می‌شود.`, { title: 'حذف کاربر' });
    if (!ok) return;
    try { await api(`/users/${u.id}`, { method: 'DELETE' }); toast.success('کاربر حذف شد.'); load(true); }
    catch (e) { toast.error(errMsg(e)); }
  };

  /* ---------- نقش ---------- */
  const openRole = (r = null) => {
    setRoleErr('');
    setRoleForm({ name: r?.name || '', description: r?.description || '', permissions: r ? [...(r.permissions || [])] : [] });
    setRoleModal({ open: true, role: r });
  };
  const togglePerm = (key) => setRoleForm((f) => ({ ...f, permissions: f.permissions.includes(key) ? f.permissions.filter((p) => p !== key) : [...f.permissions, key] }));
  const submitRole = async () => {
    setRoleErr('');
    if (roleForm.name.trim().length < 2) { setRoleErr('نام نقش را وارد کنید.'); return; }
    setRoleBusy(true);
    try {
      const body = { name: roleForm.name.trim(), description: roleForm.description, permissions: roleForm.permissions };
      if (roleModal.role) await api(`/roles/${roleModal.role.id}`, { method: 'PUT', body });
      else await api('/roles', { method: 'POST', body });
      toast.success(roleModal.role ? 'نقش ویرایش شد. کاربران این نقش برای اعمال دسترسی جدید باید دوباره وارد شوند.' : 'نقش جدید ایجاد شد.');
      setRoleModal({ open: false, role: null });
      await load(true);
      await refresh();
    } catch (e) { setRoleErr(errMsg(e)); } finally { setRoleBusy(false); }
  };
  const removeRole = async (r) => {
    const ok = await confirm(`نقش «${r.name}» حذف شود؟ فقط نقش‌های بدون کاربر قابل حذف هستند.`, { title: 'حذف نقش' });
    if (!ok) return;
    try { await api(`/roles/${r.id}`, { method: 'DELETE' }); toast.success('نقش حذف شد.'); load(true); }
    catch (e) { toast.error(errMsg(e)); }
  };

  if (loading && !users.length) return <Loading label="در حال بارگذاری کاربران…" />;

  const isAdminRole = roleModal.role?.name === 'مدیر کل';
  const isSelf = userModal.user?.id === me.id;

  const tabs = [
    { key: 'users', label: 'کاربران', icon: UsersIcon, badge: users.length },
    { key: 'roles', label: 'نقش‌ها و سطوح دسترسی', icon: ShieldCheck, badge: roles.length },
    ...(hasPerm('audit.view') ? [{ key: 'audit', label: 'تاریخچه فعالیت کاربران', icon: History }] : [])
  ];

  return (
    <div>
      <PageHeader
        title="مدیریت کاربران و سطوح دسترسی"
        subtitle="تعریف کاربر، تعیین نقش و دسترسی اختصاصی برای هر بخش، و پیگیری تاریخچه فعالیت کاربران."
        icon={ShieldCheck}
        actions={(
          <>
            {tab === 'users' && <button type="button" className="btn btn-primary" onClick={() => openUser(null)}><PlusCircle size={16} /> کاربر جدید</button>}
            {tab === 'roles' && <button type="button" className="btn btn-primary" onClick={() => openRole(null)}><PlusCircle size={16} /> نقش جدید</button>}
          </>
        )}
      />

      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'users' && (
        <Card noPad>
          {users.length === 0 ? <EmptyState icon={UsersIcon} title="کاربری ثبت نشده است" /> : (
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>کاربر</th><th>نام کاربری</th><th>نقش</th><th>شماره تماس</th><th>وضعیت</th><th>آخرین ورود</th><th></th></tr></thead>
                <tbody>
                  {users.map((u, i) => (
                    <tr key={u.id}>
                      <td><div className="row" style={{ gap: 9 }}><span className={`avatar-initial ${['', 'blue', 'green', 'purple', 'navy'][i % 5]}`}>{u.full_name.trim().charAt(0)}</span><div><div className="cell-main">{u.full_name}{u.id === me.id && <Badge tone="orange" className="ml-1" >شما</Badge>}</div><div className="cell-sub">تاریخ ایجاد: {faDateTime(u.created_at).slice(0, 12)}</div></div></div></td>
                      <td dir="ltr" style={{ textAlign: 'right' }}>@{u.username}</td>
                      <td><Badge tone={u.role_name === 'مدیر کل' ? 'orange' : 'blue'}>{u.role_name}</Badge></td>
                      <td dir="ltr" style={{ textAlign: 'right' }}>{u.phone || '—'}</td>
                      <td>{u.active ? <Badge tone="green">فعال</Badge> : <Badge tone="red">غیرفعال</Badge>}</td>
                      <td className="nowrap">{u.last_login ? faDateTime(u.last_login) : <span className="muted">هنوز وارد نشده</span>}</td>
                      <td>
                        <div className="cell-actions">
                          <button type="button" className="btn btn-sm btn-secondary" onClick={() => openUser(u)}><Pencil size={14} /> ویرایش</button>
                          {u.id !== me.id && <button type="button" className="btn btn-sm btn-danger-soft" onClick={() => removeUser(u)} aria-label="حذف کاربر"><Trash2 size={14} /></button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'roles' && (
        <div className="grid cols-2">
          {roles.map((r) => (
            <Card key={r.id} title={<span className="row" style={{ gap: 7 }}>{r.name} {r.is_system ? <Badge tone="slate">پیش‌فرض</Badge> : <Badge tone="purple">اختصاصی</Badge>}</span>} subtitle={r.description || 'بدون توضیح'}
              action={(
                <>
                  <Badge tone="blue">{faNum(r.user_count)} کاربر</Badge>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => openRole(r)}><Pencil size={14} /> ویرایش</button>
                  {!r.is_system && <button type="button" className="btn btn-sm btn-danger-soft" onClick={() => removeRole(r)} aria-label="حذف نقش"><Trash2 size={14} /></button>}
                </>
              )}>
              {r.permissions.includes('*') ? (
                <div className="notice notice-orange" style={{ background: 'var(--accent-soft)', borderColor: '#fed7aa', color: 'var(--accent-dark)' }}><ShieldCheck size={16} /><span>دسترسی کامل به تمام بخش‌های نرم‌افزار</span></div>
              ) : r.permissions.length === 0 ? (
                <div className="muted small">هیچ دسترسی‌ای برای این نقش انتخاب نشده است.</div>
              ) : (
                <div className="row wrap" style={{ gap: 6 }}>
                  {r.permissions.map((p) => {
                    const info = perms.find((x) => x.key === p);
                    return <Badge key={p} tone="slate">{info?.label || p}</Badge>;
                  })}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div>
          <div className="toolbar">
            <SearchBox value={auditQ} onChange={(v) => { setAuditQ(v); setAuditPage(1); }} placeholder="جست‌وجو در فعالیت، کاربر یا جزئیات…" />
            <div className="date-field" style={{ width: 150 }}><JalaliDateInput value={auditFrom} onChange={(v) => { setAuditFrom(v); setAuditPage(1); }} placeholder="از تاریخ" /></div>
            <div className="date-field" style={{ width: 150 }}><JalaliDateInput value={auditTo} onChange={(v) => { setAuditTo(v); setAuditPage(1); }} placeholder="تا تاریخ" /></div>
            {(auditQ || auditFrom || auditTo) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAuditQ(''); setAuditFrom(''); setAuditTo(''); setAuditPage(1); }}><RotateCcw size={14} /> حذف فیلترها</button>}
            <div className="spacer" />
            <span className="muted small">{faNum(audit.total || 0)} فعالیت</span>
          </div>
          <Card noPad>
            {auditLoading && !audit.items.length ? <Loading /> : audit.items.length === 0 ? <EmptyState icon={History} title="فعالیتی پیدا نشد" desc="با انجام عملیات در نرم‌افزار، تاریخچه فعالیت کاربران اینجا ثبت می‌شود." /> : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr><th>زمان</th><th>کاربر</th><th>فعالیت</th><th>بخش</th><th>جزئیات</th></tr></thead>
                  <tbody>
                    {audit.items.map((a) => (
                      <tr key={a.id}>
                        <td className="nowrap"><div className="cell-main">{faDateTime(a.created_at)}</div></td>
                        <td><div className="cell-main">{a.user_name || 'سیستم / کاربر حذف‌شده'}</div><div className="cell-sub" dir="ltr" style={{ textAlign: 'right' }}>{a.username ? `@${a.username}` : ''}</div></td>
                        <td><Badge tone={/حذف/.test(a.action) ? 'red' : /ورود|ایجاد|ثبت/.test(a.action) ? 'green' : 'blue'}>{a.action}</Badge></td>
                        <td>{ENTITY_LABEL[a.entity] || a.entity || '—'}</td>
                        <td style={{ maxWidth: 340 }}><span className="cell-sub" style={{ whiteSpace: 'normal', fontSize: 12, color: 'var(--text)' }}>{a.details || '—'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination page={auditPage} limit={25} total={audit.total || 0} onChange={setAuditPage} />
          </Card>
        </div>
      )}

      {/* Modal کاربر */}
      <Modal open={userModal.open} onClose={() => setUserModal({ open: false, user: null })} title={userModal.user ? 'ویرایش کاربر' : 'ایجاد کاربر جدید'} subtitle={userModal.user ? `نام کاربری: ${userModal.user.username}` : 'برای کاربر نام کاربری و رمز عبور اولیه تعیین کنید.'}
        footer={<><button type="button" className="btn btn-primary" onClick={submitUser} disabled={userBusy}><UserCog size={15} /> {userBusy ? 'در حال ذخیره…' : userModal.user ? 'ذخیره تغییرات' : 'ایجاد کاربر'}</button><button type="button" className="btn btn-secondary" onClick={() => setUserModal({ open: false, user: null })}>انصراف</button></>}>
        <div className="form-grid">
          <Field label="نام و نام خانوادگی" required>
            <input className="input" value={userForm.full_name} onChange={(e) => setUserForm((f) => ({ ...f, full_name: e.target.value }))} placeholder="مثلاً علی رضایی" autoFocus />
          </Field>
          <Field label="نام کاربری" required hint={userModal.user ? 'نام کاربری قابل تغییر نیست.' : 'حروف انگلیسی کوچک، عدد، نقطه یا خط تیره (۳ تا ۳۰ کاراکتر)'}>
            <input className="input" value={userForm.username} disabled={!!userModal.user} onChange={(e) => setUserForm((f) => ({ ...f, username: e.target.value }))} placeholder="ali.rezaei" dir="ltr" style={{ textAlign: 'right' }} />
          </Field>
          <Field label="شماره تماس">
            <input className="input" value={userForm.phone} onChange={(e) => setUserForm((f) => ({ ...f, phone: e.target.value }))} placeholder="۰۹۱۲…" dir="ltr" style={{ textAlign: 'right' }} />
          </Field>
          <Field label="نقش کاربر" required hint={isSelf ? 'نمی‌توانید نقش خودتان را تغییر دهید.' : undefined}>
            <select className="input" value={userForm.role_id} disabled={isSelf} onChange={(e) => setUserForm((f) => ({ ...f, role_id: e.target.value }))}>
              <option value="">— انتخاب نقش —</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <Field label={userModal.user ? 'رمز عبور جدید (اختیاری)' : 'رمز عبور اولیه'} required={!userModal.user} hint={userModal.user ? 'در صورت خالی‌بودن، رمز فعلی حفظ می‌شود.' : 'حداقل ۶ کاراکتر'}>
            <input type="password" className="input" value={userForm.password} onChange={(e) => setUserForm((f) => ({ ...f, password: e.target.value }))} autoComplete="new-password" placeholder="••••••" />
          </Field>
          <Field label="وضعیت حساب">
            <label className="check-row" style={{ minHeight: 40 }}>
              <input type="checkbox" checked={!!userForm.active} disabled={isSelf} onChange={(e) => setUserForm((f) => ({ ...f, active: e.target.checked }))} />
              حساب فعال است و کاربر می‌تواند وارد شود
            </label>
          </Field>
          {isSelf && <div className="notice notice-slate span-2"><KeyRound size={16} /><span>برای تغییر رمز عبور خود، از منوی کاربری بالای صفحه گزینه «تغییر رمز عبور» را انتخاب کنید.</span></div>}
          {userErr && <div className="span-2"><FormError>{userErr}</FormError></div>}
        </div>
      </Modal>

      {/* Modal نقش */}
      <Modal open={roleModal.open} onClose={() => setRoleModal({ open: false, role: null })} size="lg" title={roleModal.role ? 'ویرایش نقش و سطح دسترسی' : 'ایجاد نقش جدید'} subtitle="دسترسی‌های موردنیاز این نقش را انتخاب کنید."
        footer={<><button type="button" className="btn btn-primary" onClick={submitRole} disabled={roleBusy}><ShieldCheck size={15} /> {roleBusy ? 'در حال ذخیره…' : roleModal.role ? 'ذخیره تغییرات' : 'ایجاد نقش'}</button><button type="button" className="btn btn-secondary" onClick={() => setRoleModal({ open: false, role: null })}>انصراف</button></>}>
        <div className="form-grid" style={{ marginBottom: 12 }}>
          <Field label="نام نقش" required hint={roleModal.role?.is_system ? 'نام نقش‌های پیش‌فرض قابل تغییر نیست.' : undefined}>
            <input className="input" value={roleForm.name} disabled={!!roleModal.role?.is_system} onChange={(e) => setRoleForm((f) => ({ ...f, name: e.target.value }))} placeholder="مثلاً انباردار" autoFocus />
          </Field>
          <Field label="توضیح نقش">
            <input className="input" value={roleForm.description} onChange={(e) => setRoleForm((f) => ({ ...f, description: e.target.value }))} placeholder="شرح کوتاه وظایف این نقش" />
          </Field>
        </div>
        {isAdminRole ? (
          <div className="notice notice-orange" style={{ background: 'var(--accent-soft)', borderColor: '#fed7aa', color: 'var(--accent-dark)' }}><ShieldCheck size={17} /><span>نقش «مدیر کل» همواره دسترسی کامل به تمام بخش‌های نرم‌افزار دارد و دسترسی‌های آن قابل محدودکردن نیست.</span></div>
        ) : (
          <div className="perm-grid">
            {permGroups.map((g) => (
              <React.Fragment key={g.name}>
                <div className="perm-group-title">{g.name}</div>
                {g.items.map((p) => (
                  <label className="perm-item" key={p.key}>
                    <input type="checkbox" checked={roleForm.permissions.includes(p.key)} onChange={() => togglePerm(p.key)} />
                    <span>{p.label}</span>
                  </label>
                ))}
              </React.Fragment>
            ))}
          </div>
        )}
        {roleErr && <div className="form-error mt-2"><span>!</span>{roleErr}</div>}
      </Modal>
    </div>
  );
}
