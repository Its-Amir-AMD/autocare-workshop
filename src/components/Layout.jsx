import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, PlusCircle, ClipboardList, Car, Users, BellRing, Wrench, Package, ReceiptText,
  ChartColumnBig, FileSpreadsheet, ShieldCheck, Settings, Search, Menu, X, LogOut, ChevronDown,
  CalendarDays, AlertTriangle, PackageX, Clock, KeyRound, Wrench as WrenchIcon, Loader2, ArrowLeft,
  Download, WifiOff
} from 'lucide-react';
import { api, errMsg } from '../api.js';
import { canInstall, promptInstall, subscribeInstall } from '../pwa.js';
import { useAuth, useToast } from '../context.jsx';
import { Modal, Field } from './ui.jsx';
import { cx, faDate, faNum, faTodayLong, money, setCurrency, WO_STATUS, vehicleName } from '../utils.js';

const MOBILE_NAV = [
  { to: '/', label: 'داشبورد', icon: LayoutDashboard, perm: 'dashboard.view', end: true },
  { to: '/work-orders', label: 'سفارش‌ها', icon: ClipboardList, perm: 'workorders.view' },
  { to: '/reception', label: 'پذیرش', icon: PlusCircle, perm: 'workorders.manage', cta: true },
  { to: '/vehicles', label: 'خودروها', icon: Car, perm: 'vehicles.view' }
];

const NAV = [
  { group: 'اصلی', items: [
    { to: '/', label: 'داشبورد', icon: LayoutDashboard, perm: 'dashboard.view', end: true }
  ] },
  { group: 'عملیات تعمیرگاه', items: [
    { to: '/reception', label: 'پذیرش خودرو', icon: PlusCircle, perm: 'workorders.manage', cta: true },
    { to: '/work-orders', label: 'سفارش‌های تعمیر', icon: ClipboardList, perm: 'workorders.view' },
    { to: '/vehicles', label: 'پرونده خودروها', icon: Car, perm: 'vehicles.view' },
    { to: '/customers', label: 'مشتریان', icon: Users, perm: 'customers.view' },
    { to: '/reminders', label: 'سرویس‌های دوره‌ای', icon: BellRing, perm: 'reminders.view', badge: 'reminders' },
    { to: '/services', label: 'خدمات تعمیرگاهی', icon: Wrench, perm: 'services.view' }
  ] },
  { group: 'انبار و مالی', items: [
    { to: '/parts', label: 'قطعات و انبار', icon: Package, perm: 'parts.view', badge: 'lowStock' },
    { to: '/invoices', label: 'فاکتورها و پرداخت', icon: ReceiptText, perm: 'invoices.view' },
    { to: '/reports', label: 'گزارش‌های مدیریتی', icon: ChartColumnBig, perm: 'reports.view' }
  ] },
  { group: 'سیستم', items: [
    { to: '/excel', label: 'ورود و خروج اکسل', icon: FileSpreadsheet, perm: 'import.export' },
    { to: '/users', label: 'کاربران و دسترسی‌ها', icon: ShieldCheck, perm: 'users.manage' },
    { to: '/settings', label: 'تنظیمات', icon: Settings, perm: 'settings.manage' }
  ] }
];

export default function Layout() {
  const { user, hasPerm, logout } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [settings, setSettings] = useState({ workshop_name: 'تعمیرگاه اتوکار', logo_url: '' });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [badges, setBadges] = useState({ reminders: 0, lowStock: 0 });
  const [notif, setNotif] = useState({ overdue: [], dueSoon: [], low: [], total: 0 });
  const [notifOpen, setNotifOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);

  // mobile app: offline + install
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  const [installable, setInstallable] = useState(canInstall());
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    const offInstall = subscribeInstall(() => setInstallable(canInstall()));
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); offInstall(); };
  }, []);
  const installApp = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') toast.success('برنامه اتوکار روی گوشی نصب شد.');
  };

  // global search
  const [q, setQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [results, setResults] = useState(null);
  const searchRef = useRef(null);
  const notifRef = useRef(null);
  const userRef = useRef(null);
  const searchInputRef = useRef(null);

  // password modal
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm: '' });
  const [pwErr, setPwErr] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  useEffect(() => {
    const apply = (s) => { setSettings((prev) => ({ ...prev, ...s })); setCurrency(s.currency || 'تومان'); };
    api('/settings').then(apply).catch(() => {});
    const onUpdated = () => api('/settings').then(apply).catch(() => {});
    window.addEventListener('settings:updated', onUpdated);
    return () => window.removeEventListener('settings:updated', onUpdated);
  }, [location.pathname === '/settings']);

  const loadBadges = () => {
    if (hasPerm('reminders.view')) {
      api('/reminders').then((d) => setBadges((b) => ({ ...b, reminders: d.counts.overdue }))).catch(() => {});
      api('/reminders').then((d) => {
        const overdue = d.items.filter((r) => r.status === 'overdue').slice(0, 4);
        const dueSoon = d.items.filter((r) => r.status === 'due_soon').slice(0, 3);
        setNotif((n) => ({ ...n, overdue, dueSoon }));
      }).catch(() => {});
    } else {
      setNotif((n) => ({ ...n, overdue: [], dueSoon: [] }));
    }
    if (hasPerm('parts.view')) {
      api('/parts?low_stock=1&limit=4&sort=p.stock&dir=asc').then((d) => {
        setBadges((b) => ({ ...b, lowStock: d.summary.low_count || 0 }));
        setNotif((n) => ({ ...n, low: d.items.slice(0, 4) }));
      }).catch(() => {});
    } else {
      setNotif((n) => ({ ...n, low: [] }));
    }
  };
  useEffect(() => { loadBadges(); }, [location.pathname, location.search, hasPerm]);
  useEffect(() => {
    setNotif((n) => ({ ...n, total: n.overdue.length + n.dueSoon.length + n.low.length }));
  }, [notif.overdue, notif.dueSoon, notif.low]);

  useEffect(() => {
    setMobileOpen(false);
    setNotifOpen(false);
    setUserOpen(false);
    setSearchOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onDown = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) setSearchOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (userRef.current && !userRef.current.contains(e.target)) setUserOpen(false);
    };
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchInputRef.current?.focus(); }
      if (e.key === 'Escape') { setSearchOpen(false); setNotifOpen(false); setUserOpen(false); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, []);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setResults(null); setSearchLoading(false); return undefined; }
    setSearchLoading(true);
    const timer = setTimeout(() => {
      api(`/search?q=${encodeURIComponent(query)}`)
        .then((d) => { setResults(d); setSearchLoading(false); })
        .catch(() => { setResults(null); setSearchLoading(false); });
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  const closeSearch = () => { setSearchOpen(false); setQ(''); setResults(null); };
  const resultCount = useMemo(() => {
    if (!results) return 0;
    return ['vehicles', 'customers', 'orders', 'invoices', 'parts'].reduce((s, k) => s + (results[k]?.length || 0), 0);
  }, [results]);

  const submitSearch = (e) => {
    e.preventDefault();
    if (q.trim().length >= 2) { closeSearch(); navigate(`/search?q=${encodeURIComponent(q.trim())}`); }
  };

  const doLogout = async () => {
    setUserOpen(false);
    await logout();
  };

  const openPw = () => { setUserOpen(false); setPw({ current_password: '', new_password: '', confirm: '' }); setPwErr(''); setPwOpen(true); };
  const submitPw = async (e) => {
    e.preventDefault();
    setPwErr('');
    if (pw.new_password.length < 6) return setPwErr('رمز عبور جدید باید حداقل ۶ کاراکتر باشد.');
    if (pw.new_password !== pw.confirm) return setPwErr('تکرار رمز عبور جدید مطابقت ندارد.');
    setPwBusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { current_password: pw.current_password, new_password: pw.new_password } });
      toast.success('رمز عبور با موفقیت تغییر کرد.');
      setPwOpen(false);
    } catch (err) {
      setPwErr(errMsg(err));
    } finally { setPwBusy(false); }
  };

  const showBadge = (key) => badges[key] > 0;

  return (
    <div className="app-shell">
      {mobileOpen && <div className="sidebar-overlay" onClick={() => setMobileOpen(false)} />}
      <aside className={cx('sidebar', mobileOpen && 'open')}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            {settings.logo_url ? <img src={settings.logo_url} alt="لوگو" /> : <WrenchIcon size={22} />}
          </div>
          <div className="brand-text">
            <strong>{settings.workshop_name || 'تعمیرگاه اتوکار'}</strong>
            <span>سامانه مدیریت تعمیرگاه</span>
          </div>
          <button type="button" className="sidebar-close" onClick={() => setMobileOpen(false)} aria-label="بستن منو"><X size={18} /></button>
        </div>
        <nav className="sidebar-nav">
          {NAV.map((sec) => {
            const items = sec.items.filter((it) => hasPerm(it.perm));
            if (!items.length) return null;
            return (
              <div className="nav-group" key={sec.group}>
                <div className="nav-group-title">{sec.group}</div>
                {items.map((it) => (
                  <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => cx('nav-item', isActive && 'active', it.cta && 'nav-cta')}>
                    <it.icon size={18} />
                    <span className="nav-label">{it.label}</span>
                    {it.badge && showBadge(it.badge) && <span className="nav-badge">{faNum(badges[it.badge])}</span>}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          {installable && (
            <button type="button" className="btn btn-primary btn-block sidebar-install" onClick={installApp}>
              <Download size={16} /> نصب برنامه روی گوشی
            </button>
          )}
          <div className="sidebar-foot-box">
            <ShieldCheck size={18} />
            <div>
              <strong>داده‌های شما محفوظ است</strong>
              <span>پشتیبان‌گیری منظم را فراموش نکنید.</span>
            </div>
          </div>
          <div className="sidebar-version">اتوکار نسخه {faNum(1)}.{faNum(0)}</div>
        </div>
      </aside>

      <div className="main-area">
        {!online && (
          <div className="offline-bar" role="status"><WifiOff size={15} /> اتصال شبکه قطع است. برنامه در حالت آفلاین کار می‌کند.</div>
        )}
        <header className="topbar">
          <button type="button" className="icon-btn mobile-menu-btn" onClick={() => setMobileOpen(true)} aria-label="باز کردن منو"><Menu size={20} /></button>

          <div className="topbar-search" ref={searchRef}>
            <form onSubmit={submitSearch}>
              <Search size={17} className="topbar-search-icon" />
              <input
                ref={searchInputRef}
                value={q}
                onChange={(e) => { setQ(e.target.value); setSearchOpen(true); }}
                onFocus={() => setSearchOpen(true)}
                placeholder="جست‌وجوی پلاک، شاسی، مشتری، سفارش یا فاکتور…"
                aria-label="جست‌وجوی سراسری"
              />
              <kbd>Ctrl K</kbd>
            </form>
            {searchOpen && q.trim().length >= 2 && (
              <div className="search-dropdown">
                {searchLoading ? (
                  <div className="search-state"><Loader2 size={18} className="spin" /> در حال جست‌وجو…</div>
                ) : !results || resultCount === 0 ? (
                  <div className="search-state">نتیجه‌ای برای «{q.trim()}» پیدا نشد.</div>
                ) : (
                  <>
                    {results.vehicles?.length > 0 && (
                      <div className="search-group">
                        <div className="search-group-title"><Car size={14} /> خودروها</div>
                        {results.vehicles.map((v) => (
                          <Link key={`v${v.id}`} to={`/vehicles/${v.id}`} className="search-row" onClick={closeSearch}>
                            <span className="search-row-main"><b>{v.plate}</b><small>{vehicleName(v)} · {v.customer_name}</small></span>
                            <ArrowLeft size={15} />
                          </Link>
                        ))}
                      </div>
                    )}
                    {results.customers?.length > 0 && (
                      <div className="search-group">
                        <div className="search-group-title"><Users size={14} /> مشتریان</div>
                        {results.customers.map((c) => (
                          <Link key={`c${c.id}`} to={`/customers/${c.id}`} className="search-row" onClick={closeSearch}>
                            <span className="search-row-main"><b>{c.full_name}</b><small>{c.phone || 'بدون شماره'} · {faNum(c.vehicle_count)} خودرو</small></span>
                            <ArrowLeft size={15} />
                          </Link>
                        ))}
                      </div>
                    )}
                    {results.orders?.length > 0 && (
                      <div className="search-group">
                        <div className="search-group-title"><ClipboardList size={14} /> سفارش‌های تعمیر</div>
                        {results.orders.map((o) => (
                          <Link key={`o${o.id}`} to={`/work-orders/${o.id}`} className="search-row" onClick={closeSearch}>
                            <span className="search-row-main"><b>{o.order_no} · {o.plate}</b><small>{o.customer_name} · {WO_STATUS[o.status]?.label || o.status}</small></span>
                            <ArrowLeft size={15} />
                          </Link>
                        ))}
                      </div>
                    )}
                    {results.invoices?.length > 0 && (
                      <div className="search-group">
                        <div className="search-group-title"><ReceiptText size={14} /> فاکتورها</div>
                        {results.invoices.map((i) => (
                          <Link key={`i${i.id}`} to={`/invoices/${i.id}`} className="search-row" onClick={closeSearch}>
                            <span className="search-row-main"><b>{i.invoice_no} · {i.plate}</b><small>{i.customer_name} · {money(i.total)}</small></span>
                            <ArrowLeft size={15} />
                          </Link>
                        ))}
                      </div>
                    )}
                    {results.parts?.length > 0 && (
                      <div className="search-group">
                        <div className="search-group-title"><Package size={14} /> قطعات</div>
                        {results.parts.map((p) => (
                          <Link key={`p${p.id}`} to={`/parts?q=${encodeURIComponent(p.name)}`} className="search-row" onClick={closeSearch}>
                            <span className="search-row-main"><b>{p.name}</b><small>{p.code || 'بدون کد'} · موجودی {faNum(p.stock)} {p.unit}</small></span>
                            <ArrowLeft size={15} />
                          </Link>
                        ))}
                      </div>
                    )}
                    <Link to={`/search?q=${encodeURIComponent(q.trim())}`} className="search-all" onClick={closeSearch}>مشاهده همه نتایج «{q.trim()}»</Link>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="topbar-left">
            <div className="topbar-date"><CalendarDays size={16} /><span>{faTodayLong()}</span></div>

            <div className="dropdown-wrap" ref={notifRef}>
              <button type="button" className={cx('icon-btn bell-btn', notifOpen && 'active')} onClick={() => setNotifOpen((v) => !v)} aria-label="اعلان‌ها">
                <BellRing size={19} />
                {notif.total > 0 && <span className="bell-count">{faNum(notif.total)}</span>}
              </button>
              {notifOpen && (
                <div className="dropdown notif-dropdown">
                  <div className="dropdown-head"><strong>اعلان‌های مهم</strong><span>{faNum(notif.total)} مورد</span></div>
                  {notif.overdue.length === 0 && notif.dueSoon.length === 0 && notif.low.length === 0 && (
                    <div className="dropdown-empty">اعلان مهمی وجود ندارد. همه چیز مرتب است.</div>
                  )}
                  {notif.overdue.length > 0 && (
                    <div className="notif-section">
                      <div className="notif-title red"><AlertTriangle size={14} /> سرویس‌های عقب‌افتاده</div>
                      {notif.overdue.map((r) => (
                        <Link key={r.id} to={`/reminders?status=overdue`} className="notif-row" onClick={() => setNotifOpen(false)}>
                          <b>{r.title} · {r.plate}</b><small>{r.customer_name} — {r.reason}</small>
                        </Link>
                      ))}
                    </div>
                  )}
                  {notif.dueSoon.length > 0 && (
                    <div className="notif-section">
                      <div className="notif-title amber"><Clock size={14} /> نزدیک به موعد سرویس</div>
                      {notif.dueSoon.map((r) => (
                        <Link key={r.id} to={`/reminders?status=due_soon`} className="notif-row" onClick={() => setNotifOpen(false)}>
                          <b>{r.title} · {r.plate}</b><small>{r.customer_name} — {r.reason}</small>
                        </Link>
                      ))}
                    </div>
                  )}
                  {notif.low.length > 0 && (
                    <div className="notif-section">
                      <div className="notif-title purple"><PackageX size={14} /> کمبود موجودی قطعات</div>
                      {notif.low.map((p) => (
                        <Link key={p.id} to={`/parts?low_stock=1`} className="notif-row" onClick={() => setNotifOpen(false)}>
                          <b>{p.name}</b><small>موجودی {faNum(p.stock)} {p.unit} — حداقل {faNum(p.min_stock)} {p.unit}</small>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="dropdown-wrap" ref={userRef}>
              <button type="button" className="user-chip" onClick={() => setUserOpen((v) => !v)}>
                <span className="user-avatar">{(user?.full_name || 'ک').trim().charAt(0)}</span>
                <span className="user-meta"><strong>{user?.full_name}</strong><small>{user?.role_name}</small></span>
                <ChevronDown size={15} />
              </button>
              {userOpen && (
                <div className="dropdown user-dropdown">
                  <div className="user-drop-info">
                    <span className="user-avatar lg">{(user?.full_name || 'ک').trim().charAt(0)}</span>
                    <div><strong>{user?.full_name}</strong><small>@{user?.username} · {user?.role_name}</small></div>
                  </div>
                  <button type="button" className="dropdown-item" onClick={openPw}><KeyRound size={16} /> تغییر رمز عبور</button>
                  <button type="button" className="dropdown-item danger" onClick={doLogout}><LogOut size={16} /> خروج از حساب</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="page">
          <Outlet />
        </main>
      </div>

      <nav className="bottom-nav" aria-label="منوی برنامه گوشی">
        {MOBILE_NAV.filter((it) => hasPerm(it.perm)).map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => cx('bn-item', isActive && 'active', it.cta && 'bn-cta')}>
            <it.icon size={21} />
            <span>{it.label}</span>
          </NavLink>
        ))}
        <button type="button" className="bn-item" onClick={() => setMobileOpen(true)}>
          <Menu size={21} />
          <span>منو</span>
        </button>
      </nav>

      <Modal
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        title="تغییر رمز عبور"
        subtitle="رمز عبور جدید باید حداقل ۶ کاراکتر باشد."
        footer={(
          <>
            <button type="button" className="btn btn-primary" onClick={submitPw} disabled={pwBusy}>{pwBusy ? 'در حال ذخیره…' : 'ذخیره رمز جدید'}</button>
            <button type="button" className="btn btn-secondary" onClick={() => setPwOpen(false)}>انصراف</button>
          </>
        )}
      >
        <form onSubmit={submitPw} className="form-grid">
          <Field label="رمز عبور فعلی" required className="span-2">
            <input type="password" className="input" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} autoComplete="current-password" />
          </Field>
          <Field label="رمز عبور جدید" required>
            <input type="password" className="input" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} autoComplete="new-password" />
          </Field>
          <Field label="تکرار رمز عبور جدید" required>
            <input type="password" className="input" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" />
          </Field>
          {pwErr && <div className="form-error span-2"><span>!</span>{pwErr}</div>}
          <button type="submit" style={{ display: 'none' }} aria-hidden="true" tabIndex={-1} />
        </form>
      </Modal>
    </div>
  );
}
