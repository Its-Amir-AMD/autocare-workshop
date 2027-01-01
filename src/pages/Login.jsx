import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wrench, Eye, EyeOff, User, Lock, Car, ClipboardList, ReceiptText, ShieldCheck, ArrowLeft, Download, Share, Smartphone } from 'lucide-react';
import { useAuth, useToast } from '../context.jsx';
import { errMsg } from '../api.js';
import { cx } from '../utils.js';
import { canInstall, isIos, isStandalone, promptInstall, subscribeInstall } from '../pwa.js';

export default function Login() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [installable, setInstallable] = useState(canInstall());
  const toast = useToast();

  useEffect(() => subscribeInstall(() => setInstallable(canInstall())), []);

  const install = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') toast.success('برنامه اتوکار روی گوشی نصب شد.');
  };

  useEffect(() => {
    if (!loading && user) navigate('/', { replace: true });
  }, [user, loading, navigate]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) { setError('نام کاربری و رمز عبور را وارد کنید.'); return; }
    setBusy(true);
    try {
      await login(username.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(errMsg(err));
    } finally { setBusy(false); }
  };

  return (
    <div className="login-page">
      <div className="login-hero">
        <div className="login-brand">
          <div className="brand-mark"><Wrench size={24} /></div>
          <div><strong>اتوکار</strong><span>سامانه جامع مدیریت تعمیرگاه خودرو</span></div>
        </div>
        <div className="login-hero-body">
          <h1>مدیریت حرفه‌ای تعمیرگاه،<br /><em>از پذیرش تا تحویل خودرو</em></h1>
          <p>پرونده دیجیتال هر خودرو، ثبت سفارش تعمیر، چک‌لیست بازرسی، انبار قطعات، صدور فاکتور و گزارش‌های مدیریتی — همه در یک سامانه یکپارچه.</p>
          <div className="login-features">
            <div className="login-feature"><Car size={17} /> پرونده دائمی و تاریخچه هر خودرو</div>
            <div className="login-feature"><ClipboardList size={17} /> سفارش تعمیر و چک‌لیست تعاملی</div>
            <div className="login-feature"><ReceiptText size={17} /> فاکتور رسمی و مدیریت پرداخت‌ها</div>
            <div className="login-feature"><ShieldCheck size={17} /> سطوح دسترسی و پشتیبان‌گیری</div>
          </div>
        </div>
        <div className="login-hero-foot"><ShieldCheck size={14} /> داده‌های تعمیرگاه شما به‌صورت محلی و امن نگهداری می‌شود.</div>
      </div>

      <div className="login-panel">
        <div className="login-card">
          <h2>ورود به سامانه</h2>
          <p>برای استفاده از نرم‌افزار، نام کاربری و رمز عبور خود را وارد کنید.</p>
          <form className="login-form" onSubmit={submit}>
            <label className="field">
              <span className="field-label">نام کاربری</span>
              <div className="login-input-wrap">
                <User size={17} />
                <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="مثلاً admin" autoComplete="username" autoFocus />
              </div>
            </label>
            <label className="field">
              <span className="field-label">رمز عبور</span>
              <div className="login-input-wrap">
                <Lock size={17} />
                <input className="input" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="رمز عبور خود را وارد کنید" autoComplete="current-password" style={{ paddingLeft: 42 }} />
                <button type="button" className="login-eye" onClick={() => setShow((s) => !s)} aria-label={show ? 'پنهان کردن رمز' : 'نمایش رمز'}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
              </div>
            </label>
            {error && <div className="form-error"><span>!</span>{error}</div>}
            <button type="submit" className={cx('btn btn-primary btn-lg btn-block')} disabled={busy} style={{ marginTop: 4 }}>
              {busy ? 'در حال بررسی…' : 'ورود به سامانه'} {!busy && <ArrowLeft size={17} />}
            </button>
          </form>
          {!isStandalone() && (installable || isIos()) && (
            <div className="install-box">
              <div className="install-box-head"><Smartphone size={17} /><strong>این برنامه را روی گوشی نصب کنید</strong></div>
              {installable ? (
                <button type="button" className="btn btn-dark btn-block" onClick={install}><Download size={16} /> نصب برنامه روی گوشی</button>
              ) : (
                <p className="install-ios"><Share size={14} /> در سافاری روی دکمه «اشتراک‌گذاری» بزنید و «افزودن به صفحه اصلی» را انتخاب کنید.</p>
              )}
              <small>برنامه نصب‌شده از همین نشانی به سرور وصل می‌شود.</small>
            </div>
          )}
          
          <div className="login-copyright">© اتوکار — سامانه جامع مدیریت تعمیرگاه خودرو</div>
        </div>
      </div>
    </div>
  );
}
