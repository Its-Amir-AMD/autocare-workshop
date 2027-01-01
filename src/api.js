export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(path, options = {}) {
  const { method = 'GET', body, form, noAuthEvent = false } = options;
  const init = { method, credentials: 'same-origin', headers: {} };
  if (form) {
    init.body = form;
  } else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError('ارتباط با سرور برقرار نشد. اتصال شبکه را بررسی کنید.', 0);
  }
  if (res.status === 401 && !noAuthEvent) {
    window.dispatchEvent(new CustomEvent('auth:expired'));
  }
  const ct = res.headers.get('content-type') || '';
  let data = null;
  if (ct.includes('application/json')) {
    try { data = await res.json(); } catch { data = null; }
  }
  if (!res.ok) {
    let msg = data?.error || '';
    if (!msg) {
      if (res.status === 403) msg = 'شما اجازه انجام این عملیات را ندارید.';
      else if (res.status === 404) msg = 'مورد درخواستی پیدا نشد.';
      else if (res.status >= 500) msg = 'خطای داخلی سرور رخ داد. لطفاً دوباره تلاش کنید.';
      else msg = 'خطا در انجام عملیات.';
    }
    throw new ApiError(msg, res.status);
  }
  return data;
}

export function errMsg(e) {
  return e?.message || 'خطای نامشخصی رخ داد.';
}

export function fileUrl(url) {
  if (!url) return '';
  return url;
}

export async function downloadFile(path, fallbackName = 'download.xlsx') {
  let res;
  try {
    res = await fetch(`/api${path}`, { credentials: 'same-origin' });
  } catch {
    throw new ApiError('ارتباط با سرور برقرار نشد.', 0);
  }
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new CustomEvent('auth:expired'));
    let msg = 'خطا در دریافت فایل.';
    try { const j = await res.json(); if (j?.error) msg = j.error; } catch { /* ignore */ }
    throw new ApiError(msg, res.status);
  }
  const blob = await res.blob();
  let name = fallbackName;
  const cd = res.headers.get('content-disposition') || '';
  const m = cd.match(/filename="?([^";]+)"?/i);
  if (m) name = m[1];
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
