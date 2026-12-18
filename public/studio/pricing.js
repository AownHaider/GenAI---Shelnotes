import { state, esc, api, getMeta, toast } from './core.js';

const rs = v => (v ? 'Rs ' + v.toLocaleString('en-US') : 'Rs 0');
const LIMITS = [
  ['studies_per_30d', 'Studies every 30 days'],
  ['max_per_design', 'Consumers per design'],
  ['asks_per_study', 'Follow-up questions per study'],
  ['human_responses', 'Real shoppers per study'],
  ['redesigns_per_study', 'Suggested redesigns per study'],
  ['redesigns_per_30d', 'Suggested redesigns every 30 days'],
  ['max_designs', 'Designs per study'],
];
const BOTH = ['All 9 markets and their segments', 'Every result tab, including need-states and design analysis', 'A link for real shoppers to check the results', 'Follow-up questions to the same consumers', 'Export of every study'];
const moe = n => Math.round(196 * Math.sqrt(0.25 / n));

// Public pricing page. The upgrade is in test mode: it changes the plan in the database, no payment.
export async function pricingView(main) {
  const meta = await getMeta();
  let me = null;
  if (state.authReady && state.user) { try { me = state.me = await api('/api/v2/me'); } catch { /* signed-out view */ } }
  const plans = meta.plans, current = me?.plan;
  const card = id => {
    const p = plans[id], on = current === id;
    let action;
    if (!state.user) action = id === 'free' ? '<a class="button dark" href="#/signin?create">Start free</a>' : '<a class="button outline" href="#/signin">Sign in to upgrade</a>';
    else if (current === 'owner') action = '<p class="note">You are the owner, with no customer limits.</p>';
    else if (on) action = '<p class="price-current">Your current plan</p>';
    else action = `<button class="button ${id === 'pro' ? 'dark' : 'outline'}" data-plan="${id}">${id === 'pro' ? 'Upgrade to Pro' : 'Switch to Free'}</button>`;
    return `<div class="card price-card${id === 'pro' ? ' price-pro' : ''}">
      <h2 class="st-h2" style="margin:0">${esc(p.label)}</h2>
      <p class="price"><b>${rs(p.price_pkr)}</b> a month</p>
      <p class="note">${id === 'free' ? 'Try ShelfNotes on a few packaging ideas.' : 'For brand teams testing packaging every week.'}</p>
      <div class="price-nums">${LIMITS.slice(0, 4).map(([k, l]) => `<div><b>${p[k]}</b><span>${esc(l.toLowerCase())}</span></div>`).join('')}</div>
      <div class="price-action">${action}</div></div>`;
  };
  // Free next to Pro for each limit, as bars scaled to Pro.
  const compare = LIMITS.map(([k, l]) => {
    const f = plans.free[k], pr = plans.pro[k], max = Math.max(f, pr) || 1;
    return `<div class="cmp-row"><span class="cmp-label">${esc(l)}</span>
      <div class="cmp-bars"><div class="cmp-bar"><i style="width:${(f / max) * 100}%;background:#b9b7ae"></i><span>${f}</span></div>
      <div class="cmp-bar"><i style="width:${(pr / max) * 100}%;background:#171717"></i><span>${pr}</span></div></div></div>`;
  }).join('');
  const sizes = [20, 50, 100, 150, 200], top = moe(20);
  const moeChart = sizes.map(n => `<div class="moe-col" title="${n} consumers: about ±${moe(n)} points">
      <span class="moe-val">±${moe(n)}</span><i style="height:${(moe(n) / top) * 120}px;background:${n <= plans.free.max_per_design ? '#b9b7ae' : '#171717'}"></i><span class="moe-n">${n}</span></div>`).join('');
  main.innerHTML = `<section class="st-page">
    <h1 class="st-h1">Pricing</h1>
    <p class="lede">Both plans include every market and every result. Pro adds more studies and larger samples.</p>
    <div class="grid2 section" style="margin-top:24px;align-items:stretch">${card('free')}${card('pro')}</div>
    <p class="note" style="margin-top:12px">Test mode: no payment is taken, and switching plans takes effect straight away.</p>

    <div class="grid2 section" style="margin-top:28px;align-items:stretch">
      <div class="card"><h3 class="st-h3">Free and Pro side by side</h3>
        <div class="legend-row"><span><i style="background:#b9b7ae"></i>Free</span><span><i style="background:#171717"></i>Pro</span></div>
        ${compare}</div>
      <div class="card"><h3 class="st-h3">Bigger samples, tighter results</h3>
        <p class="note">Margin of error on a percentage, by consumers per design. Free goes up to ${plans.free.max_per_design}, Pro to ${plans.pro.max_per_design}.</p>
        <div class="moe-chart">${moeChart}</div>
        <p class="note" style="text-align:center;margin-top:6px">Consumers per design</p></div></div>

    <div class="card section" style="margin-top:20px"><h3 class="st-h3">In both plans</h3>
      <ul class="tick-list">${BOTH.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
      <p class="note" style="margin-top:10px">At a limit, ShelfNotes says which one and does not start the study. Past studies stay in your account on either plan.</p></div>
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
