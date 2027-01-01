import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, errMsg } from './api.js';

/* ---------------- Auth ---------------- */
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    api('/auth/me', { noAuthEvent: true })
      .then((d) => { if (alive) setUser(d.user); })
      .catch(() => { if (alive) setUser(null); })
      .finally(() => { if (alive) setLoading(false); });
    const onExpired = () => setUser(null);
    window.addEventListener('auth:expired', onExpired);
    return () => { alive = false; window.removeEventListener('auth:expired', onExpired); };
  }, []);

  const login = useCallback(async (username, password) => {
    const d = await api('/auth/login', { method: 'POST', body: { username, password }, noAuthEvent: true });
    setUser(d.user);
    return d.user;
  }, []);

  const logout = useCallback(async () => {
    try { await api('/auth/logout', { method: 'POST', noAuthEvent: true }); } catch { /* ignore */ }
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    try { const d = await api('/auth/me', { noAuthEvent: true }); setUser(d.user); return d.user; } catch { setUser(null); return null; }
  }, []);

  const hasPerm = useCallback((perm) => {
    if (!user) return false;
    const p = user.permissions || [];
    return p.includes('*') || p.includes(perm);
  }, [user]);

  const value = useMemo(() => ({ user, loading, login, logout, refresh, hasPerm }), [user, loading, login, logout, refresh, hasPerm]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);

/* ---------------- Toast ---------------- */
const ToastContext = createContext(null);
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);
  const remove = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback((type, message) => {
    const id = ++idRef.current;
    setToasts((t) => [...t, { id, type, message }]);
    setTimeout(() => remove(id), type === 'error' ? 6000 : 3800);
  }, [remove]);
  const value = useMemo(() => ({
    success: (m) => toast('success', m),
    error: (m) => toast('error', typeof m === 'string' ? m : errMsg(m)),
    info: (m) => toast('info', m),
    toast
  }), [toast]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`} role="status">
            <span className="toast-dot" />
            <span className="toast-msg">{t.message}</span>
            <button type="button" className="toast-x" onClick={() => remove(t.id)} aria-label="بستن">×</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);

/* ---------------- Confirm ---------------- */
const ConfirmContext = createContext(null);
export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null);
  const confirm = useCallback((message, opts = {}) => new Promise((resolve) => {
    setState({ message, title: opts.title || 'تأیید عملیات', confirmLabel: opts.confirmLabel || 'بله، انجام شود', cancelLabel: opts.cancelLabel || 'انصراف', danger: opts.danger !== false, resolve });
  }), []);
  const close = (result) => {
    state?.resolve(result);
    setState(null);
  };
  useEffect(() => {
    if (!state) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state]);
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {state && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(false); }}>
          <div className="modal confirm-modal" role="alertdialog" aria-modal="true">
            <div className="confirm-icon"><span>!</span></div>
            <h3>{state.title}</h3>
            <p>{state.message}</p>
            <div className="modal-footer confirm-actions">
              <button type="button" className={`btn ${state.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)}>{state.confirmLabel}</button>
              <button type="button" className="btn btn-secondary" onClick={() => close(false)}>{state.cancelLabel}</button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmContext);
