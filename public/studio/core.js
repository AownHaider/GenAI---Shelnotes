// ShelfNotes Studio core: auth, API, router, small render helpers.
export const BLOBS = ['rafa', 'jules', 'noor', 'sam', 'mina'];
export const SEG_COLORS = ['#2588fb', '#ff821b', '#08b6a0', '#8d5cf6', '#f342a6', '#008a17']; // order validated for CVD separation (dataviz validator)

export const state = {
  user: null, authReady: false, authError: '', setupError: '', busy: false,
  meta: null, me: null, devAuth: false,
};

// Model answers sometimes use em dashes; the site style uses commas instead.
export const esc = (v = '') => String(v ?? '').replace(/\s*—\s*/g, ', ').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Missing, NaN or infinite values print as n/a rather than NaN% or Infinity.
export const pct = (v, d = 0) => (v == null || !Number.isFinite(Number(v)) ? 'n/a' : (v * 100).toFixed(d) + '%');
export const num = (v, d = 1) => (v == null || !Number.isFinite(Number(v)) ? 'n/a' : Number(v).toFixed(d));
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function blob(seg, size = 40, extra = '') {
  return `<span class="blob ${BLOBS[seg % BLOBS.length]} ${extra}" style="--size:${size}px;--blob:${SEG_COLORS[seg % SEG_COLORS.length]}" aria-hidden="true"><span class="eyes"><i></i><i></i></span></span>`;
}

let firebaseAuth, sdk;
const listeners = new Set();
export const onAuth = fn => listeners.add(fn);

export async function startAuth() {
  try {
    const probe = await fetch('/api/v2/me', { cache: 'no-store' });
    if (probe.ok) { // dev auth bypass active
      state.devAuth = true; state.user = { uid: 'dev-user', email: 'dev@example.com', getIdToken: async () => 'dev' };
      state.authReady = true; listeners.forEach(f => f()); return;
    }
  } catch { /* ignore */ }
  try {
    const cfg = await (await fetch('/api/public/auth-config', { cache: 'no-store' })).json();
    if (!cfg.configured) { state.setupError = 'Sign-in is not configured on this server.'; state.authReady = true; listeners.forEach(f => f()); return; }
    const [app, auth] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js'),
    ]);
    sdk = auth;
    firebaseAuth = auth.getAuth(app.initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, appId: cfg.appId }));
    auth.onAuthStateChanged(firebaseAuth, u => { state.user = u; state.authReady = true; state.me = null; listeners.forEach(f => f()); });
  } catch {
    state.setupError = 'Sign-in could not start. Reload the page.'; state.authReady = true; listeners.forEach(f => f());
  }
}

const AUTH_MSG = {
  'auth/invalid-credential': 'The email or password did not match.', 'auth/email-already-in-use': 'An account already uses this email. Sign in instead.',
  'auth/invalid-email': 'Enter a valid email address.', 'auth/weak-password': 'Use at least six characters.',
  'auth/popup-closed-by-user': 'The Google window was closed. Try again.', 'auth/too-many-requests': 'Too many attempts. Wait a moment.',
};
export async function signIn(kind, email, password) {
  state.authError = '';
  try {
    if (kind === 'google') await sdk.signInWithPopup(firebaseAuth, new sdk.GoogleAuthProvider());
    else if (kind === 'create') await sdk.createUserWithEmailAndPassword(firebaseAuth, email, password);
    else await sdk.signInWithEmailAndPassword(firebaseAuth, email, password);
  } catch (e) { state.authError = AUTH_MSG[e.code] || 'Sign-in failed. Try again.'; throw e; }
}
export async function signOut() { if (sdk && firebaseAuth) await sdk.signOut(firebaseAuth); }

export async function api(path, data, method) {
  const headers = {};
  if (state.user && !state.devAuth) headers.Authorization = 'Bearer ' + await state.user.getIdToken();
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { cache: 'no-store', method: method || (data === undefined ? 'GET' : 'POST'), headers, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const out = await res.json().catch(() => null);
  if (!res.ok) { const e = new Error(out?.error || `Request failed (${res.status}).`); e.status = res.status; throw e; }
  return out;
}

export async function getMeta() {
  if (!state.meta) state.meta = await (await fetch('/api/v2/meta', { cache: 'no-store' })).json();
  return state.meta;
}

let toastTimer;
export function toast(msg) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.hidden = false; clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 4200);
}

// --- router ---
const routes = [];
export const route = (pattern, view) => routes.push({ pattern, view });
export function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
export async function render() {
  const h = location.hash.replace(/^#/, '') || '/';
  for (const r of routes) {
    const m = h.match(r.pattern);
    if (m) {
      const main = $('#main');
      updateNav(h);
      try { await r.view(main, ...m.slice(1)); }
      catch (e) { main.innerHTML = `<section class="st-page"><div class="st-empty"><h2>Something went wrong</h2><p>${esc(e.message)}</p><a class="button outline" href="#/studies">Back to your studies</a></div></section>`; }
      window.scrollTo({ top: 0 });
      return;
    }
  }
  go('#/');
}
function updateNav(h) {
  $$('.site-nav a').forEach(a => a.toggleAttribute('aria-current', a.dataset.nav.split(' ').some(p => (p[0] === '=' ? h === p.slice(1) : h.startsWith(p)))));
}

// --- images: compress main + make a low-resolution "glance" version ---
export function loadImage(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = r.result; };
    r.onerror = reject; r.readAsDataURL(file);
  });
}
export function toDataUrl(img, maxSide, quality = 0.85, blurPx = 0) {
  const s = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const c = document.createElement('canvas');
  c.width = Math.round((img.naturalWidth || img.width) * s); c.height = Math.round((img.naturalHeight || img.height) * s);
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  if (blurPx) x.filter = `blur(${blurPx}px)`;
  x.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}
