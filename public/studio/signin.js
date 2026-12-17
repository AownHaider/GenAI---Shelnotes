import { state, esc, $, getMeta, go, signIn, blob } from './core.js';

// Sign in or create an account. One compact page, opened from the header and the landing page.
export async function signinView(main, mode) {
  const meta = await getMeta();
  if (state.authReady && state.user) return go('#/studies');
  const create = mode === 'create';
  const free = meta.plans?.free;
  main.innerHTML = `<section class="st-page"><div class="signin">
    ${blob(0, 46)}
    <h1 class="st-h2" style="margin:14px 0 6px">${create ? 'Create your account' : 'Sign in to ShelfNotes'}</h1>
    <p class="note">${create ? `Free to start: ${free ? `${free.studies_per_30d} studies every 30 days, up to ${free.max_per_design} consumers per design` : 'no payment needed'}. <a href="#/pricing">See pricing</a>` : 'Welcome back. Your studies are saved to your account.'}</p>
    ${state.setupError ? `<p class="err" style="margin-top:14px">${esc(state.setupError)}</p>` : `
    <form id="si-form" class="stack" style="margin-top:18px" novalidate>
      <div class="field"><label for="si-email">Email</label><input id="si-email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="si-pw">Password</label><input id="si-pw" type="password" autocomplete="${create ? 'new-password' : 'current-password'}" required>${create ? '<small>At least six characters.</small>' : ''}</div>
      <p class="err" id="si-err" role="alert"></p>
      <button class="button dark" type="submit" id="si-go">${create ? 'Create account' : 'Sign in'}</button>
    </form>
    <div class="signin-or"><span>or</span></div>
    <button class="button outline" id="si-google" style="width:100%">Continue with Google</button>
    <p class="note" style="margin-top:16px;text-align:center">${create ? 'Already have an account? <a href="#/signin">Sign in</a>' : 'New to ShelfNotes? <a href="#/signin?create">Create an account</a>'}</p>`}
  </div></section>`;
  const form = $('#si-form');
  if (!form) return;
  const err = $('#si-err');
  const run = async (kind, btn) => {
    err.textContent = '';
    if (kind !== 'google') {
      const email = $('#si-email').value.trim(), pw = $('#si-pw').value;
      if (!email || !pw) { err.textContent = 'Enter your email and password.'; return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = 'Enter a valid email address.'; return; }
      if (create && pw.length < 6) { err.textContent = 'Use at least six characters for the password.'; return; }
    }
    btn.disabled = true;
    try { await signIn(kind, $('#si-email').value.trim(), $('#si-pw').value); go('#/studies'); }
    catch { err.textContent = state.authError || 'Sign-in failed. Try again.'; }
    finally { btn.disabled = false; }
  };
  form.onsubmit = e => { e.preventDefault(); run(create ? 'create' : 'email', $('#si-go')); };
  $('#si-google').onclick = () => run('google', $('#si-google'));
}
