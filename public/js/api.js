// ── XTRADE API CLIENT ────────────────────────────────────────
const API_BASE = '/api';

const api = {
  _token: () => localStorage.getItem('xtrade_token'),

  _headers() {
    const h = { 'Content-Type': 'application/json' };
    if (this._token()) h['Authorization'] = 'Bearer ' + this._token();
    return h;
  },

  async _request(method, url, data) {
    try {
      const opts = { method, headers: this._headers() };
      if (data instanceof FormData) {
        delete opts.headers['Content-Type'];
        opts.body = data;
      } else if (data) {
        opts.body = JSON.stringify(data);
      }
      const res  = await fetch(API_BASE + url, opts);
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Request failed');
      return json;
    } catch (e) { throw e; }
  },

  get:    (url)       => api._request('GET',    url),
  post:   (url, data) => api._request('POST',   url, data),
  put:    (url, data) => api._request('PUT',    url, data),
  delete: (url)       => api._request('DELETE', url),

  // ── AUTH ──────────────────────────────────────
  login:    (d) => api.post('/auth/login',    d),
  register: (d) => api.post('/auth/register', d),

  // ── USER ──────────────────────────────────────
  getProfile:    ()  => api.get('/user/profile'),
  getDashboard:  ()  => api.get('/user/dashboard'),
  updateProfile: (d) => api.put('/user/profile', d),
  changePassword:(d) => api.put('/user/password', d),

  // ── MARKETS ───────────────────────────────────
  getMarkets: () => api.get('/markets'),

  // ── TRADES ────────────────────────────────────
  placeTrade: (d) => api.post('/trades', d),
  getTrades:  (s) => api.get('/trades' + (s ? '?status='+s : '')),

  // ── WITHDRAWALS ───────────────────────────────
  requestWithdrawal: (d) => api.post('/withdrawals', d),
  getWithdrawals:    ()  => api.get('/withdrawals'),

  // ── KYC ───────────────────────────────────────
  submitKYC:  (fd) => api._request('POST', '/kyc/submit', fd),
  getKYC:     ()   => api.get('/kyc/status'),

  // ── ADMIN ─────────────────────────────────────
  admin: {
    getStats:       ()        => api.get('/admin/stats'),
    getActivity:    ()        => api.get('/admin/activity'),
    getUsers:       (q)       => api.get('/admin/users'+(q||'')),
    getUser:        (id)      => api.get('/admin/users/'+id),
    setUserStatus:  (id,d)    => api.put('/admin/users/'+id+'/status', d),
    adjustBalance:  (id,d)    => api.post('/admin/users/'+id+'/balance', d),
    getTrades:      (q)       => api.get('/admin/trades'+(q||'')),
    setTradeOutcome:(id,d)    => api.put('/admin/trades/'+id+'/outcome', d),
    getWithdrawals: (q)       => api.get('/admin/withdrawals'+(q||'')),
    processWithdrawal:(id,d)  => api.put('/admin/withdrawals/'+id, d),
    getKYC:         (q)       => api.get('/admin/kyc'+(q||'')),
    reviewKYC:      (id,d)    => api.put('/admin/kyc/'+id, d),
    getMarkets:     ()        => api.get('/admin/markets'),
    addMarket:      (d)       => api.post('/admin/markets', d),
    updateMarket:   (id,d)    => api.put('/admin/markets/'+id, d),
    deleteMarket:   (id)      => api.delete('/admin/markets/'+id),
    getReports:     ()        => api.get('/admin/reports/summary'),
  }
};

// ── HELPERS ──────────────────────────────────────────────────
function fmtUSD(n) { return '$'+parseFloat(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
function ago(ts) {
  const s = Math.floor((Date.now()-new Date(ts))/1000);
  if (s<60) return s+'s ago'; if (s<3600) return Math.floor(s/60)+'m ago';
  if (s<86400) return Math.floor(s/3600)+'h ago'; return Math.floor(s/86400)+'d ago';
}
function pill(status) {
  const map = {
    active:    'pill-green', approved: 'pill-green', verified:  'pill-green',
    win:       'pill-green', completed:'pill-green', open:      'pill-blue',
    pending:   'pill-amber', suspended:'pill-red',   banned:    'pill-red',
    rejected:  'pill-red',  loss:     'pill-red',   paused:    'pill-red',
    unverified:'pill-muted',cancelled: 'pill-muted'
  };
  return `<span class="pill ${map[status]||'pill-muted'}">${status}</span>`;
}
function toast(msg, type='success') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = 'toast show ' + type;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3500);
}
function setLoading(btn, loading, text='') {
  if (!btn) return;
  btn.disabled = loading;
  btn.textContent = loading ? 'Loading...' : (text || btn.dataset.label || btn.textContent);
}
function saveUser(user)  { localStorage.setItem('xtrade_user', JSON.stringify(user)); }
function getUser()       { try { return JSON.parse(localStorage.getItem('xtrade_user')||'null'); } catch { return null; } }
function logout()        { localStorage.clear(); location.href='/'; }
function requireAuth(adminRequired=false) {
  const t = localStorage.getItem('xtrade_token');
  const u = getUser();
  if (!t || !u) { location.href='/'; return null; }
  if (adminRequired && u.role !== 'admin') { location.href='/'; return null; }
  return u;
}
