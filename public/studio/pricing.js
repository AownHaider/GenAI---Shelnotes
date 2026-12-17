import { state, esc, api, getMeta, toast } from './core.js';

const rs = v => (v ? 'Rs ' + v.toLocaleString('en-US') : 'Rs 0');
const rows = p => [
  `${p.studies_per_30d} studies every 30 days`,
  `Up to ${p.max_per_design} consumers per design`,
  `Up to ${p.max_designs} designs per study`,
  `${p.asks_per_study} follow-up questions per study`,
  `${p.human_responses} real shoppers per study through your test link`,
];

// Public pricing page. The upgrade is in test mode: it changes the plan in the database, no payment.
export async function pricingView(main) {
  const meta = await getMeta();
  let me = null;
  if (state.authReady && state.user) { try { me = state.me = await api('/api/v2/me'); } catch { /* signed-out view */ } }
  const plans = meta.plans;
  const current = me?.plan;
  const card = id => {
    const p = plans[id], on = current === id;
    let action;
    if (!state.user) action = id === 'free' ? '<a class="button dark" href="#/signin?create">Start free</a>' : '<a class="button outline" href="#/signin">Sign in to upgrade</a>';
    else if (current === 'owner') action = '<p class="note">You are signed in as the owner, which has no customer limits.</p>';
    else if (on) action = '<p class="price-current">Your current plan</p>';
    else action = `<button class="button ${id === 'pro' ? 'dark' : 'outline'}" data-plan="${id}">${id === 'pro' ? 'Upgrade to Pro' : 'Switch to Free'}</button>`;
    return `<div class="card price-card${id === 'pro' ? ' price-pro' : ''}">
      <h2 class="st-h2" style="margin:0">${esc(p.label)}</h2>
      <p class="price"><b>${rs(p.price_pkr)}</b> a month</p>
      <p class="note">${id === 'free' ? 'For trying ShelfNotes on a few packaging ideas.' : 'For brand teams testing packaging every week.'}</p>
      <ul class="price-list">${rows(p).map(r => `<li>${esc(r)}</li>`).join('')}</ul>
      <div class="price-action">${action}</div></div>`;
  };
  main.innerHTML = `<section class="st-page">
    <h1 class="st-h1">Pricing</h1>
    <p class="lede">ShelfNotes is for brand and marketing teams who want to test packaging before they print it. Both plans include every market, every result tab and the real-shopper link; Pro adds larger samples and more studies.</p>
    <div class="grid2 section" style="margin-top:24px;align-items:stretch">${card('free')}${card('pro')}</div>
    <p class="note" style="margin-top:14px">Test mode: no payment is taken. Upgrading or switching back changes your plan straight away. Study counts cover the last 30 days.</p>
    <div class="card section" style="margin-top:24px"><h3 class="st-h3">How the limits work</h3>
      <p class="note">When you reach a limit, ShelfNotes tells you which one and does not start the study. Studies you have already run stay in your account on either plan. More consumers per design give tighter results: about ±14 points on a percentage at 50 consumers, about ±7 at 200.</p></div>
  </section>`;
  main.onclick = async e => {
    const b = e.target.closest('[data-plan]'); if (!b) return;
    b.disabled = true;
    try {
      state.me = await api('/api/v2/me/plan', { plan: b.dataset.plan });
      try { sessionStorage.removeItem('sn-studies-' + state.user.uid); } catch { /* ignore */ }
      toast(b.dataset.plan === 'pro' ? 'You are now on Pro.' : 'You are now on Free.');
      pricingView(main);
    } catch (err) { b.disabled = false; toast(err.message); }
  };
}
