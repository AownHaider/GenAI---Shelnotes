import { state, esc, pct, num, $, api, getMeta, route, render, go, startAuth, onAuth, signOut, blob, SEG_COLORS, toast } from './core.js';
import { installTooltip, marketMap, traitBars, shareBar } from './charts.js';
import { wizardView, listDrafts, removeDraft } from './wizard.js';
import { studyView } from './study.js';
import { methodView } from './method.js';
import { adminView, ownerNav } from './admin.js';
import { usagePanel } from './usage.js';
import { pricingView } from './pricing.js';
import { signinView } from './signin.js';

const FEATURE_LABEL = {
  wellbeing: 'Wellbeing & health', financial_security: 'Financial security', economic_anxiety: 'Economic anxiety', scepticism: 'Institutional scepticism',
  religiosity: 'Religiosity', agency: 'Felt control', science_optimism: 'Science optimism', digital: 'Digital media reliance', leisure: 'Leisure orientation',
};
export { FEATURE_LABEL };

function sessionBar() {
  const el = $('#session');
  if (!state.user) { el.innerHTML = state.authReady ? '<a class="button outline small" href="#/signin">Sign in</a><a class="button dark small" href="#/signin?create">Start free</a>' : ''; document.querySelector('.site-nav [data-nav="/admin"]')?.remove(); return; }
  void ownerNav();
  el.innerHTML = `<a class="button dark small" href="#/new">+ New study</a><span>${esc(state.user.email || '')}</span>${state.devAuth ? '' : '<button class="button outline small" data-act="signout">Sign out</button>'}`;
}

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'signout') { await signOut(); go('#/'); }
});

// ---------------------------------------------------------------- landing + workspace
route(/^\/$/, async main => landing(main, await getMeta()));

route(/^\/studies$/, async main => {
  const meta = await getMeta();
  if (!state.authReady) { main.innerHTML = '<section class="st-page"><p class="st-loading">Loading…</p></section>'; return; }
  if (!state.user) return go('#/');
  // Show the last list we had straight away, then refresh it: the page no longer waits on the network.
  const key = 'sn-studies-' + state.user.uid;
  let cached = null;
  try { cached = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { /* ignore */ }
  if (cached && state.me) drawStudies(main, meta, cached, state.me);
  else main.innerHTML = '<section class="st-page"><h1 class="st-h1">Your studies</h1><p class="note" style="margin-top:12px">Loading your studies…</p></section>';
  const shown = cached && state.me ? JSON.stringify([cached, state.me]) : '';
  const [studies, me] = await Promise.all([api('/api/v2/studies'), api('/api/v2/me')]);
  state.me = me;
  try { sessionStorage.setItem(key, JSON.stringify(studies)); } catch { /* ignore */ }
  if (location.hash.replace(/^#/, '') !== '/studies') return;
  if (JSON.stringify([studies, me]) !== shown) drawStudies(main, meta, studies, me);
});

function drawStudies(main, meta, studies, me) {
  main.onclick = e => { const b = e.target.closest('[data-discard]'); if (b) { removeDraft(b.dataset.discard); drawStudies(main, meta, studies, me); } };
  const used = me.used.studies_30d, lim = me.limits.studies_per_30d;
  main.innerHTML = `<section class="st-page">
    <div class="spread"><div><h1 class="st-h1">Your studies</h1>
      <p class="lede">Each study fields a synthetic population grounded in real survey answers through a standard packaging test, then lets you question the market and check it against real shoppers.</p></div>
      <div class="card" style="min-width:260px"><div class="label">${esc(me.limits.label)} plan</div>
        <div class="usage" style="margin-top:10px"><div class="meter"><span style="width:${Math.min(100, used / lim * 100)}%"></span></div>${used >= lim ? `Limit reached: ${lim} of ${lim}` : `${used} of ${lim}`} studies in 30 days</div>
        <p class="note" style="margin-top:8px">Up to ${me.limits.max_per_design} consumers per design · ${me.limits.asks_per_study} follow-up questions per study · ${me.limits.human_responses} real shoppers per study</p>
        ${me.plan === 'free' ? '<p style="margin-top:8px"><a href="#/pricing">Upgrade to Pro</a> <span class="note">for 50 studies and up to 200 consumers per design</span></p>' : me.plan === 'pro' ? '<p style="margin-top:8px"><a href="#/pricing">Manage plan</a></p>' : ''}
        <p style="margin-top:8px">${modeTag(me.llm_mode)}</p></div></div>
    <div class="study-list">
      <a class="card study-card" href="#/new" style="border-style:dashed;align-items:center;justify-content:center;text-align:center">${blob(0, 46)}<b>New study</b><span class="note">Set up a packaging test in six short steps</span></a>
      ${listDrafts().map(d => `<div class="card study-card draft-card"><h3 class="st-h3">${esc(d.title || d.product_name || 'Untitled study')}</h3>
        <span class="note">Draft${d.parent_id ? ', a new version of an earlier study' : ''} · ${esc(meta.markets.find(x => x.code === d.market)?.name || 'no market yet')} · saved ${new Date(d.saved_at).toLocaleDateString()}</span>
        <span class="note">Step ${d.step + 1} of 6. Designs need uploading again.</span>
        <div class="row" style="margin-top:auto"><a class="button dark small" href="#/new?draft=${esc(d.draft_id)}">Continue</a><button class="button quiet small" data-discard="${esc(d.draft_id)}">Discard</button></div></div>`).join('')}
      ${studies.map(s => `<a class="card study-card" href="#/study/${esc(s.id)}">
        <h3 class="st-h3">${esc(s.title)}${s.version > 1 ? ` <span class="note">v${s.version}</span>` : ''}</h3>
        <span class="note">${esc(objLabel(meta, s.objective))}</span>
        <span class="note">${esc(meta.markets.find(x => x.code === s.market)?.name || s.market)} · ${s.designs} design${s.designs > 1 ? 's' : ''} · ${s.n} consumers · ${new Date(s.created_at).toLocaleDateString()}</span>
        <span class="tag ${s.status === 'complete' ? 'live' : ''}">${s.status === 'complete' ? 'Complete' : 'In progress'}</span></a>`).join('')}
    </div>
    <div id="usage"></div>
    <h2 class="st-h2 section">Markets</h2>
    <table class="tbl" style="margin-top:12px"><tr><th>Market</th><th class="num">Respondents</th><th class="num">Value segments</th><th style="width:40%">Segment sizes</th></tr>
    ${meta.markets.map(m => `<tr><td><a href="#/markets/${m.code}">${esc(m.name)}</a></td><td class="num">${m.n.toLocaleString()}</td><td class="num">${m.segments.length}</td>
      <td>${shareBar(m.segments.map((s, i) => ({ label: s.name, value: s.share, color: SEG_COLORS[i] })), { compact: true })}</td></tr>`).join('')}</table>
  </section>`;
  void usagePanel($('#usage'));
}

function objLabel(meta, id) { return meta.objective_labels?.[id] ?? meta.objectives.find(o => o.id === id)?.label ?? id; }
export function modeTag(mode) {
  return mode === 'live' ? '<span class="tag live">Live AI</span>' : mode === 'mock' ? '<span class="tag mock">Demo mode. Answers are simulated, not from the AI model.</span>' : '<span class="tag warn">The AI model is not configured yet.</span>';
}

function landing(main, meta) {
  const pak = meta.markets.find(m => m.code === 'PAK') || meta.markets[0];
  const signedIn = !!state.user;
  const cta = signedIn ? '<a class="button dark" href="#/new">Start a study</a><a class="button outline" href="#/studies">Your studies</a>'
    : '<a class="button dark" href="#/signin?create">Start free</a><a class="button outline" href="#/signin">Sign in</a><a class="button quiet" href="#/method">How it works</a>';
  main.innerHTML = `<section class="st-page">
    <div class="st-hero">
      <h1>Test a package on a whole market<br><span>before you print it.</span></h1>
      <p class="lede"><b>For brand and marketing teams at packaged-goods companies.</b> ShelfNotes fields your packaging designs to hundreds of synthetic shoppers built from real survey data in ${meta.markets.length} countries. You see what they notice, what they take away, what they believe and whether they would buy, with the uncertainty shown.</p>
      <div class="row">${cta}</div>
      <div class="seg-cast">${pak.segments.map((s, i) => `<figure style="--i:${i}">${blob(i, 70 + s.share * 160)}<figcaption><b>${esc(s.name)}</b>${pct(s.share)} of adults</figcaption></figure>`).join('')}</div>
      <p class="note">${esc(pak.name)}'s ${pak.segments.length} value segments, sized by their share of the adult population.</p>
    </div>

    <div class="landing-sec"><h2>How a study works</h2>
      <p>The same steps a research agency follows for a packaging test, done in minutes instead of weeks.</p>
      <div class="how">
        <div><h3>Describe the product</h3><p>Upload one or more packaging designs, list the claims, and write the message you want shoppers to take away. That message is kept from the shoppers.</p></div>
        <div><h3>Choose the market</h3><p>Pick one of ${meta.markets.length} countries and narrow the audience by segment, age, sex, area, region, education or income.</p></div>
        <div><h3>Run the test</h3><p>Each synthetic shopper sees one design, either at a glance or up close depending on who they are and where they shop, then answers in their own words.</p></div>
        <div><h3>Read and ask</h3><p>Scores with confidence intervals, a claim funnel, what drives purchase, results by segment, and follow-up questions to the same shoppers.</p></div>
      </div></div>

    <div class="landing-sec"><h2>Pricing</h2>
      <p>Start free, upgrade when you need larger samples. Test mode: no payment is taken.</p>
      <div class="grid2" style="margin-top:20px">
        <div class="card"><h3 class="st-h3">Free: Rs 0 a month</h3><p class="note">${meta.plans.free.studies_per_30d} studies every 30 days, up to ${meta.plans.free.max_per_design} consumers per design, ${meta.plans.free.asks_per_study} follow-up questions per study.</p></div>
        <div class="card"><h3 class="st-h3">Pro: Rs ${meta.plans.pro.price_pkr.toLocaleString('en-US')} a month</h3><p class="note">${meta.plans.pro.studies_per_30d} studies every 30 days, up to ${meta.plans.pro.max_per_design} consumers per design, ${meta.plans.pro.asks_per_study} follow-up questions per study.</p></div>
      </div>
      <p style="margin-top:12px"><a href="#/pricing">See full pricing</a></p></div>

    <div class="landing-sec"><h2>Two kinds of segments</h2>
      <p>Shoppers differ in who they are and in what they want from a product. ShelfNotes measures both.</p>
      <div class="grid2" style="margin-top:20px">
        <div class="card"><h3 class="st-h3">Value segments: who people are</h3><p class="note">Found once per country from the World Values Survey: money worries, religiosity, trust in institutions, optimism, media use and more. They stay the same across categories, like any market segmentation, and let you compare studies.</p></div>
        <div class="card"><h3 class="st-h3">Need-states: what they want here</h3><p class="note">Found fresh in every study from what each shopper says matters to them in that category, such as taste and price, or health and low sugar. A protein bar study and a detergent study produce different need-states.</p></div>
      </div></div>

    <div class="landing-sec"><h2>Built on real people</h2>
      <p>Every synthetic shopper is grounded in survey answers, not in a made-up persona.</p>
      <table class="tbl mkt-tbl" style="margin-top:20px"><colgroup><col style="width:18%"><col class="hide-sm" style="width:13%"><col class="hide-sm" style="width:24%"><col style="width:11%"><col></colgroup>
        <tr><th>Market</th><th class="num hide-sm">Respondents</th><th class="hide-sm">Weighting</th><th class="num">Segments</th><th>Segment sizes</th></tr>
        ${meta.markets.map(m => `<tr><td><a href="#/markets/${m.code}">${esc(m.name)}</a></td><td class="num hide-sm">${m.n.toLocaleString()}</td><td class="hide-sm">${m.census ? 'Census age, sex, area and region' : 'Survey weights'}</td><td class="num">${m.segments.length}</td>
        <td>${shareBar(m.segments.map((s, i) => ({ label: s.name, value: s.share, color: SEG_COLORS[i] })), { compact: true })}</td></tr>`).join('')}</table>
      <p class="note" style="margin-top:14px">You can also send a link to real shoppers. They answer the same questions, are placed in the same segments, and their answers are used to check and correct the synthetic results.</p></div>

  </section>`;
}

// ---------------------------------------------------------------- market explorer
route(/^\/markets\/([A-Z]{3})$/, async (main, code) => {
  const meta = await getMeta();
  const res = await fetch('/api/v2/markets/' + code);
  if (!res.ok) { main.innerHTML = `<section class="st-page"><h1 class="st-h1">Market not found</h1><p class="lede"><a href="#/markets/PAK">See the markets</a></p></section>`; return; }
  const m = await res.json();
  let focus = null;
  const draw = () => {
    main.innerHTML = `<section class="st-page">
    <div class="spread"><div><h1 class="st-h1">${esc(m.name)}</h1>
      <p class="lede">${m.segments.length} value segments found in ${m.source.used_n.toLocaleString()} World Values Survey respondents, ${Object.keys(m.calibration.margins).length ? 'weighted to the census' : 'using the survey\'s own weights'}. Each dot on the map is a synthetic consumer you can field a study on.</p></div>
      <div class="field" style="min-width:220px"><label for="mkt-pick">Market</label><select id="mkt-pick">${meta.markets.map(x => `<option value="${x.code}" ${x.code === code ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div></div>
    <div class="grid2 section" style="margin-top:24px">
      <div class="card"><h3 class="st-h3">Market map</h3><p class="note">Consumers placed on the first two principal components of their values (PC1 explains ${pct(m.pca.explained[0])}, PC2 ${pct(m.pca.explained[1])}). Select a segment to highlight it.</p>
        ${marketMap(m.map, m.segments.map(s => s.name), { highlight: focus })}
        <div class="chips" style="margin-top:10px">${m.segments.map((s, i) => `<button class="chip" data-seg="${i}" aria-pressed="${focus === i}"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${SEG_COLORS[i]};margin-right:6px"></span>${esc(s.name)}</button>`).join('')}</div></div>
      <div class="card"><h3 class="st-h3">How this population was built</h3>
        <table class="tbl"><tr><td>Source</td><td>${esc(m.source.survey)}</td></tr>
        <tr><td>Calibration</td><td>${esc(m.calibration.method)}; design effect ${m.calibration.design_effect}, effective n ${m.calibration.effective_n.toLocaleString()}</td></tr>
        ${Object.keys(m.calibration.margins).length ? `<tr><td>Census targets</td><td>${esc(m.source.census)}</td></tr>` : ''}
        <tr><td>Segmentation</td><td>${esc(m.segmentation.method)}. k = ${m.segmentation.k}; bootstrap stability (ARI) ${m.segmentation.stability_ari}; silhouette ${m.segmentation.silhouette}.</td></tr></table>
        ${Object.keys(m.calibration.margins).length ? `<details style="margin-top:12px"><summary class="note">Census fit: sample, weighted and census shares</summary>
        <table class="tbl"><tr><th>Group</th><th class="num">Sample</th><th class="num">Weighted</th><th class="num">Census</th></tr>
        ${Object.entries(m.calibration.margins).flatMap(([dim, cats]) => Object.entries(cats).map(([c, v]) => `<tr><td>${esc(dim.replace('_', ' '))}: ${esc(c)}</td><td class="num">${pct(v.sample, 1)}</td><td class="num">${pct(v.weighted, 1)}</td><td class="num">${pct(v.target, 1)}</td></tr>`)).join('')}</table></details>` : ''}
      </div></div>
    <h2 class="st-h2 section">Value segments</h2>
    <p class="note" style="max-width:760px">These describe who people are: their values, worries and circumstances. They are the same for every study in this market. What people want from a particular category (taste, price, health and so on) is found separately in each study as need-states, shown in the study's Segments tab.</p>
    <p class="note" style="margin-top:6px">Bars show how each segment differs from the market average, in standard deviations, on the indices it was built from.</p>
    <div class="seg-cards" style="margin-top:16px">${m.segments.map((s, i) => `<div class="card seg-card">
      <div class="seg-head">${blob(i, 54)}<div><div class="seg-share">${pct(s.share)}</div><span class="note">of adults · ${s.n_respondents} respondents</span></div></div>
      <h3 class="st-h3">${esc(s.name)}</h3><p class="note">${esc(s.summary || s.descriptor)}</p>
      ${traitBars(m.features.map(f => ({ label: m.indices[f].label, z: s.index_z[f] })))}
      <details><summary class="note">Who they are</summary>${demoTable(s.demographics)}</details></div>`).join('')}</div>
    <h2 class="st-h2 section">Indices</h2>
    <table class="tbl" style="margin-top:12px"><tr><th>Index</th><th>WVS items</th><th>What it captures</th><th class="num">Cronbach α</th></tr>
    ${Object.entries(m.indices).map(([k, v]) => `<tr><td>${esc(v.label)}${m.features.includes(k) ? '' : ' <span class="note">(trait)</span>'}</td><td>${esc(v.items.join(', '))}</td><td>${esc(v.note)}</td><td class="num">${v.alpha ?? '1 item'}</td></tr>`).join('')}</table>
    <p class="note" style="margin-top:8px">These are proxy indices built from WVS items, not validated consumer scales. Low alphas are reported, not hidden. They are common for religiosity in very religious countries, where almost everyone answers at the top of the scale, so the items barely vary. Validated short scales are used in the real-shopper screener.</p>
    </section>`;
  };
  draw();
  main.onclick = e => { const c = e.target.closest('[data-seg]'); if (c) { const v = Number(c.dataset.seg); focus = focus === v ? null : v; draw(); } };
  main.onchange = e => { if (e.target.id === 'mkt-pick') go('#/markets/' + e.target.value); };
});

function demoTable(d) {
  const row = (k, label) => d[k] ? `<tr><td>${label}</td><td>${Object.entries(d[k]).sort((a, b) => b[1] - a[1]).map(([c, v]) => `${esc(c)} ${pct(v)}`).join(' · ')}</td></tr>` : '';
  return `<table class="tbl">${row('age_band', 'Age')}${row('sex', 'Sex')}${row('urban', 'Area')}${row('education', 'Education')}${row('income', 'Income')}${row('region', 'Region')}${row('employment', 'Work')}</table>`;
}

// Wait for auth before deciding: a deep link or refresh must not bounce to the workspace.
const gated = view => (main, ...a) => (!state.authReady ? (main.innerHTML = '<section class="st-page"><p class="note">Loading…</p></section>') : state.user ? view(main, ...a) : go('#/'));
route(/^\/new(?:\?from=([\w-]+)|\?draft=(\w+))?$/, gated(wizardView));
route(/^\/study\/([\w-]+)(?:\/(\w+))?$/, gated(studyView));
route(/^\/method$/, main => methodView(main));
route(/^\/admin$/, gated(adminView));
route(/^\/pricing$/, main => pricingView(main));
route(/^\/signin(?:\?(create))?$/, (main, mode) => signinView(main, mode));
route(/^auth$/, () => go('#/signin'));

installTooltip();
onAuth(() => { sessionBar(); render(); });
window.addEventListener('hashchange', render);
startAuth();
render();
void num; void toast;
