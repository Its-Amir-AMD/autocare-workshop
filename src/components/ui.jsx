import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, ChevronLeft, Search, X, Inbox, Loader2, CalendarDays } from 'lucide-react';
import { cx, enDigits, faNum, gregorianToJalaliFa, jalaliToGregorian } from '../utils.js';

export function Card({ title, subtitle, action, children, className = '', bodyClass = '', noPad = false }) {
  return (
    <section className={cx('card', className)}>
      {(title || action) && (
        <div className="card-head">
          <div>
            {title && <h3 className="card-title">{title}</h3>}
            {subtitle && <div className="card-sub">{subtitle}</div>}
          </div>
          {action && <div className="card-action">{action}</div>}
        </div>
      )}
      <div className={cx('card-body', noPad && 'no-pad', bodyClass)}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions, icon: Icon }) {
  return (
    <div className="page-head">
      <div className="page-head-title">
        {Icon && <div className="page-head-icon"><Icon size={22} /></div>}
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Badge({ tone = 'slate', children, dot = false, className = '' }) {
  return <span className={cx('badge', `badge-${tone}`, className)}>{dot && <i className="badge-dot" />}{children}</span>;
}

export function Spinner({ size = 18 }) {
  return <Loader2 size={size} className="spin" />;
}

export function Loading({ label = 'در حال بارگذاری…' }) {
  return (
    <div className="loading-box">
      <Spinner size={26} />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title = 'موردی پیدا نشد', desc, action, compact = false }) {
  return (
    <div className={cx('empty', compact && 'empty-compact')}>
      <div className="empty-icon"><Icon size={26} /></div>
      <h4>{title}</h4>
      {desc && <p>{desc}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={cx('modal', `modal-${size}`)} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <div className="modal-sub">{subtitle}</div>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="بستن"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, required, hint, error, children, className = '' }) {
  return (
    <label className={cx('field', className)}>
      {label && <span className="field-label">{label}{required && <b className="req">*</b>}</span>}
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}

export function SearchBox({ value, onChange, placeholder = 'جست‌وجو…', className = '', onClear }) {
  return (
    <div className={cx('search-box', className)}>
      <Search size={17} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {value && <button type="button" className="search-clear" onClick={() => { onChange(''); onClear?.(); }} aria-label="پاک کردن جست‌وجو"><X size={14} /></button>}
    </div>
  );
}

export function JalaliDateInput({ value, onChange, placeholder = '۱۴۰۵/۰۵/۱۰', disabled = false, className = '', allowClear = true }) {
  const [text, setText] = useState(value ? gregorianToJalaliFa(value) : '');
  const [err, setErr] = useState('');
  const lastValue = useRef(value);
  useEffect(() => {
    if (value !== lastValue.current) {
      lastValue.current = value;
      setText(value ? gregorianToJalaliFa(value) : '');
      setErr('');
    }
  }, [value]);
  const commit = () => {
    const raw = text.trim();
    if (!raw) {
      if (!allowClear) return;
      setErr('');
      if (value) { lastValue.current = ''; onChange?.(''); }
      return;
    }
    const iso = jalaliToGregorian(raw);
    if (!iso) { setErr('تاریخ شمسی معتبر نیست؛ نمونه: ۱۴۰۵/۰۵/۱۰'); return; }
    setErr('');
    const pretty = gregorianToJalaliFa(iso);
    setText(pretty);
    if (iso !== value) { lastValue.current = iso; onChange?.(iso); }
  };
  return (
    <div className={cx('date-field', className)}>
      <div className="date-input-wrap">
        <CalendarDays size={15} className="date-icon" />
        <input
          className={cx('input has-icon', err && 'input-error')}
          value={text}
          disabled={disabled}
          inputMode="numeric"
          placeholder={placeholder}
          onChange={(e) => { setText(e.target.value); if (err) setErr(''); }}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}
        />
      </div>
      {err && <span className="field-error">{err}</span>}
    </div>
  );
}

export function Pagination({ page, limit, total, onChange }) {
  if (!total) return null;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  const pages = [];
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  const end = Math.min(totalPages, start + 4);
  for (let i = start; i <= end; i++) pages.push(i);
  return (
    <div className="pagination">
      <div className="pagination-info">نمایش {faNum(from)} تا {faNum(to)} از {faNum(total)} مورد</div>
      {totalPages > 1 && (
        <div className="pagination-btns">
          <button type="button" className="page-btn" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="صفحه قبلی"><ChevronRight size={16} /></button>
          {pages.map((p) => (
            <button type="button" key={p} className={cx('page-btn', p === page && 'active')} onClick={() => onChange(p)}>{faNum(p)}</button>
          ))}
          <button type="button" className="page-btn" disabled={page >= totalPages} onClick={() => onChange(page + 1)} aria-label="صفحه بعدی"><ChevronLeft size={16} /></button>
        </div>
      )}
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button type="button" role="tab" aria-selected={active === t.key} key={t.key} className={cx('tab', active === t.key && 'active')} onClick={() => onChange(t.key)}>
          {t.icon && <t.icon size={16} />}
          <span>{t.label}</span>
          {t.badge !== undefined && t.badge !== null && <span className="tab-badge">{typeof t.badge === 'number' ? faNum(t.badge) : t.badge}</span>}
        </button>
      ))}
    </div>
  );
}

export function Forbidden() {
  return (
    <div className="forbidden">
      <div className="forbidden-code">{faNum(403)}</div>
      <h2>دسترسی به این بخش مجاز نیست</h2>
      <p>نقش کاربری شما اجازه مشاهده این صفحه را ندارد. اگر به این بخش نیاز دارید، با مدیر کل تماس بگیرید.</p>
    </div>
  );
}

export function FormError({ children }) {
  if (!children) return null;
  return <div className="form-error"><span>!</span>{children}</div>;
}

export function NumInput({ value, onChange, className = '', min, step = 1, placeholder, disabled, ...rest }) {
  return (
    <input
      type="number"
      className={cx('input', className)}
      value={value}
      min={min}
      step={step}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value === '' ? '' : enDigits(e.target.value))}
      {...rest}
    />
  );
}
