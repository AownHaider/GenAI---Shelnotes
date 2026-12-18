import { state, esc, pct, num, $, $$, api, getMeta, go, toast, blob, SEG_COLORS } from './core.js';
import { ciRows, heatmap, funnel, shareBar, pmfBar, intentMap, traitBars } from './charts.js';
import { packAnalysis } from './pack.js';
import { modeTag } from './app.js';

// Competitor studies get their own tabs: every one compares your pack with the competitor's.
const CTABS = [['summary', 'Head to head'], ['claims', 'Your claims vs theirs'], ['segments', 'Who prefers which'], ['why', 'Why they pick one'], ['verbatims', 'What shoppers say about each'], ['method', 'How the study ran']];
const TABS = [['summary', 'Summary'], ['claims', 'Claims'], ['segments', 'Segments'], ['why', 'Why'], ['verbatims', 'In their words'], ['pack', 'Design analysis'], ['ask', 'Ask your market'], ['shoppers', 'Real shoppers'], ['method', 'Method']];
const CONSTRUCT_ORDER = ['purchase_intent', 'appeal', 'clarity', 'believability', 'uniqueness', 'value'];
const LABEL = { purchase_intent: 'Purchase intent', appeal: 'Appeal', clarity: 'Clarity', believability: 'Believability', uniqueness: 'Distinctiveness', value: 'Value for money' };

let cache = { id: null, data: null, market: null, design: 0, images: {}, humans: null };

export async function studyView(main, id, tab = 'summary') {
  if (cache.id !== id) cache = { id, data: null, market: null, design: 0, images: {}, humans: null };
  // A finished study never changes, so tab switches reuse it instead of fetching it again.
  if (!cache.data || cache.data.study.status !== 'complete' || tab === 'fieldwork') {
    if (!cache.data) main.innerHTML = '<section class="st-page"><p class="note">Loading study…</p></section>';
    cache.data = await api('/api/v2/studies/' + id);
  }
  const data = cache.data;
  const st = data.study;
  cache.market ??= await (await fetch('/api/v2/markets/' + st.config.market)).json();
  if (st.status !== 'complete' || tab === 'fieldwork') return fieldwork(main, data);
  const meta = await getMeta();
  const r = data.results;
  const comp = isCompetitorStudy(st) && !!r.choice;
  if (comp && !CTABS.some(([k]) => k === tab)) tab = 'summary';
  const d = r.designs[Math.min(cache.design, r.designs.length - 1)];
  const header = `<div class="spread"><div><a class="note" href="#/studies">Back to your studies</a><h1 class="st-h1" style="font-size:46px">${esc(st.title)}</h1>
      <p class="note">${esc(cache.market.name)} · ${esc(st.audience_label)} · ${st.plan_summary.total} consumers · ${esc(meta.objective_labels?.[st.objective] || meta.objectives.find(o => o.id === st.objective)?.label || '')} ${st.version > 1 ? `· version ${st.version}` : ''}</p>
      <p style="margin-top:8px">${modeTag(st.llm_mode)}</p></div>
    <div class="row"><a class="button outline small" href="#/new?from=${esc(id)}">Iterate (v${st.version + 1})</a><button class="button outline small" data-act2="export">Export report</button><button class="button quiet small" data-act2="delete">Delete</button></div></div>
    ${r.designs.length > 1 && !comp ? `<div class="chips" style="margin-top:14px">${r.designs.map((x, i) => `<button class="chip" data-design="${i}" aria-pressed="${i === cache.design}">${esc(x.label)}</button>`).join('')}</div>` : ''}
    <nav class="tabs" role="tablist">${(comp ? CTABS : TABS).map(([k, l]) => `<button role="tab" aria-selected="${k === tab}" data-tab="${k}">${l}</button>`).join('')}</nav>`;
  const views = comp ? { summary: vsSummary, claims: vsClaims, segments: vsSegments, why: vsWhy, verbatims: vsWords, method } : { summary, claims, segments, why, verbatims, pack, ask, shoppers, method };
  main.innerHTML = `<section class="st-page">${header}<div id="tab">${await views[tab](d, r, st)}</div></section>`;
  if (tab === 'pack') void runPack(d, st);
  // Fetch the real-shopper comparison in the background, so that tab opens at once when clicked.
  if (tab !== 'shoppers' && (!cache.humans || Date.now() - cache.humans.at > 20000)) {
    const at = Date.now();
    api(`/api/v2/studies/${st.id}/humans`).then(h => { if (cache.id === id) cache.humans = { at, h }; }).catch(() => {});
  }
  if (tab === 'ask') bindAsk(st);
  if (tab === 'summary') void bindRedesign(st, r);
  main.onclick = async e => {
    const t = e.target.closest('[data-tab],[data-design],[data-agent],[data-act2],[data-close]');
    if (!t) return;
    if (t.dataset.tab) go(`#/study/${id}/${t.dataset.tab}`);
    else if (t.dataset.design) { cache.design = Number(t.dataset.design); studyView(main, id, tab); }
    else if (t.dataset.agent) openRespondent(id, t.dataset.agent);
    else if (t.dataset.close !== undefined) $('.drawer')?.remove();
    else if (t.dataset.act2 === 'export') exportReport(st, r);
    else if (t.dataset.act2 === 'delete') { if (await deleteStudy(id, st.title)) go('#/studies'); }
    else if (t.dataset.act2 === 'copylink') { navigator.clipboard?.writeText(location.origin + '/s/' + id); toast('Test link copied.'); }
  };
}

/** Asks first, then deletes one of the customer's studies. Returns true when it was deleted. */
export async function deleteStudy(id, title) {
  if (!confirm(`Delete "${title || 'this study'}"? This cannot be undone. It does not give back a study on your plan.`)) return false;
  try { await api('/api/v2/studies/' + id, undefined, 'DELETE'); }
  catch (e) { toast(e.message); return false; }
  if (cache.id === id) cache = { id: null, data: null, market: null, design: 0, images: {}, humans: null };
  try { if (state.user) sessionStorage.removeItem('sn-studies-' + state.user.uid); } catch { /* ignore */ }
  toast('Study deleted.');
  return true;
}

// ---------------------------------------------------------------- fieldwork
async function fieldwork(main, data) {
  const st = data.study;
  const segs = cache.market.segments;
  main.innerHTML = `<section class="st-page"><a class="note" href="#/studies">Back to your studies</a><h1 class="st-h1" style="font-size:46px">${esc(st.title)}</h1>
    <p class="lede">Fieldwork in ${esc(cache.market.name)}: ${st.plan_summary.total} synthetic consumers, ${st.plan_summary.glance} of whom will only glance at the packaging.</p>
    <div class="field-stage"><div class="card"><div class="spread"><b id="fw-status">Starting…</b><span class="note" id="fw-count"></span></div>
      <div class="progress" style="margin:12px 0 18px"><span id="fw-bar" style="width:0"></span></div>
      <div class="dots" id="fw-dots">${Array.from({ length: st.plan_summary.total }, () => '<i></i>').join('')}</div>
      <div class="legend" style="margin-top:16px">${segs.map((s, i) => `<span><i style="background:${SEG_COLORS[i]}"></i>${esc(s.name)}</span>`).join('')}</div>
      <p class="note" style="margin-top:12px">Each dot is one consumer, interviewed in small batches. Failed interviews are dropped, never rerun for a different answer.</p></div>
    <div class="card"><h3 class="st-h3">Live from the field</h3><div class="feed" id="fw-feed"><p class="note">Waiting for the first answers…</p></div></div></div></section>`;
  if (st.status === 'analysing') return pollAnalysing(main, st.id);
  if (st.status === 'failed' && st.batches_done.length === st.batches_total) $('#fw-status').textContent = 'Analysis failed: ' + (st.error || '') + ' Retrying…';
  const total = st.batches_total, done = new Set(st.batches_done);
  const dots = $$('#fw-dots i');
  let filled = 0;
  const paint = (n, fails = 0) => {
    for (let k = 0; k < n && filled < dots.length; k++, filled++) { dots[filled].className = 'done'; dots[filled].style.background = SEG_COLORS[(st.plan_summary.segments?.[filled] ?? 0) % SEG_COLORS.length]; }
    for (let k = 0; k < fails && filled > 0; k++) dots[filled - 1 - k].classList.add('fail');
    $('#fw-bar').style.width = (done.size / total * 100) + '%';
    $('#fw-count').textContent = `${done.size} of ${total} batches`;
  };
  paint(Math.min(st.plan_summary.total, done.size * 6));
  $('#fw-status').textContent = done.size ? 'Resuming fieldwork…' : 'Interviewing consumers…';
  const queue = [...Array(total).keys()].filter(b => !done.has(b));
  let firstFeed = true, errors = 0;
  const worker = async () => {
    while (queue.length) {
      const b = queue.shift();
      try {
        const res = await api(`/api/v2/studies/${st.id}/batch`, { batch: b });
        done.add(b); paint(6, res.failed || 0);
        if (res.preview?.length) {
          const feed = $('#fw-feed'); if (firstFeed) { feed.innerHTML = ''; firstFeed = false; }
          for (const p of res.preview) feed.insertAdjacentHTML('afterbegin', `<div class="feed-item">${blob(p.segment ?? 0, 28)}<div><b>${p.mode === 'glance' ? 'Glanced' : 'Looked closely'}</b> · “${esc(p.main_message)}”<p>${esc(p.purchase_text)}</p></div></div>`);
        }
      } catch (e) {
        if (e.status === 402) { $('#fw-status').textContent = e.message; queue.length = 0; return; }
        // A service that is down or switched off: stop and offer to carry on from where it stopped.
        if (e.status === 503 || ++errors > 6) { failNote('Fieldwork paused. ' + e.message, () => studyView(main, st.id, 'fieldwork')); queue.length = 0; return; }
        queue.push(b);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (done.size < total) return;
  $('#fw-status').textContent = 'Scoring answers and running the statistics…';
  try { await api(`/api/v2/studies/${st.id}/finalize`, {}); cache.data = null; go(`#/study/${st.id}/summary`); }
  catch (e) { failNote('The analysis did not finish. ' + e.message, () => studyView(main, st.id, 'fieldwork')); }
}

// A clear failure message with a way to try again; finished interviews are kept, so it carries on.
function failNote(msg, retry) {
  const el = $('#fw-status'); if (!el) return;
  el.innerHTML = `<span class="err">${esc(msg)}</span> <button class="button dark small" id="fw-retry" style="margin-left:8px">Try again</button>`;
  $('#fw-retry').onclick = retry;
}

async function pollAnalysing(main, id) {
  $('#fw-status').textContent = 'Analysing…';
  for (let i = 0; i < 60; i++) {
    await new Promise(r => setTimeout(r, 3000));
    const d = await api('/api/v2/studies/' + id);
    if (d.study.status === 'complete') return go(`#/study/${id}/summary`);
  }
}

// ---------------------------------------------------------------- tabs
const fmt2 = v => (v == null ? 'n/a' : Number(v).toFixed(2));
// Plain words for the share answering 4 or 5 out of 5 (market research calls this "top-2-box").
const TOP2 = { purchase_intent: 'would probably or definitely buy', appeal: 'like it or love it', clarity: 'find it clear', believability: 'believe it',
  uniqueness: 'find it different from others', value: 'think it is good value' };
function kpiCard(d, k) {
  const e = d.kpis[k];
  return `<div class="card kpi"><span class="label">${LABEL[k]}</span><span class="big">${fmt2(e.mean.value)}<small> / 5</small></span>
    <span class="ci">${pct(e.top2.value)} ${TOP2[k] ?? 'scored 4 or 5'} · 95% CI ${fmt2(e.mean.lo)} to ${fmt2(e.mean.hi)}</span></div>`;
}

const isCompetitorStudy = st => (st?.config?.designs || []).some(x => x.competitor);
const clearGap = (a, b) => a && b && a.lo != null && b.lo != null && (a.lo > b.hi || b.lo > a.hi);

// ---------------------------------------------------------------- competitor studies
// Your pack first, then the competitors, in every comparison.
const packsOf = (r, st) => { const id = ((st.config.designs.find(x => !x.competitor)) || st.config.designs[0]).id;
  return [...r.designs].sort((a, b) => (b.design_id === id) - (a.design_id === id)); };
const ownOf = (r, st) => packsOf(r, st)[0];
const lead = (a, b, higherIsBetter = true) => !clearGap(a, b) ? 'Too close to call' : ((a.value > b.value) === higherIsBetter ? 'You lead' : 'They lead');
const pickShare = (r, id) => r.choice.overall.find(c => c.design_id === id)?.share;
// One comparison table: a row per measure, a column per pack, and who leads (with two packs).
function vsTable(ps, rows, first = 'Measure') {
  return `<table class="tbl"><thead><tr><th>${first}</th>${ps.map((x, k) => `<th class="num">${k ? esc(x.label) : `${esc(x.label)} (you)`}</th>`).join('')}${ps.length === 2 ? '<th>Result</th>' : ''}</tr></thead><tbody>
    ${rows.map(([lab, get, f]) => `<tr><td>${lab}</td>${ps.map(x => `<td class="num">${f(get(x)?.value ?? get(x) ?? null)}</td>`).join('')}${ps.length === 2 ? `<td>${typeof get(ps[0]) === 'object' && get(ps[0]) ? lead(get(ps[0]), get(ps[1])) : ''}</td>` : ''}</tr>`).join('')}</tbody></table>`;
}
const twoCols = (ps, cell) => `<div class="grid2" style="margin-top:10px">${ps.map((x, k) => `<div><b>${esc(x.label)}${k ? '' : ' (you)'}</b>${cell(x)}</div>`).join('')}</div>`;
const themeLines = (t, n = 3) => (t || []).length ? t.slice(0, n).map(th => `<div class="theme"><span class="count">${th.count} ${th.count === 1 ? 'shopper' : 'shoppers'}</span><div>${esc(th.label)}</div></div>`).join('') : '<p class="note">Nothing came up.</p>';
const closeNote = '<p class="note" style="margin-top:8px">"Too close to call" means the two 95% ranges overlap, so the gap could be chance.</p>';

function vsSummary(d, r, st) {
  const v = r.verdict, ps = packsOf(r, st);
  const pick = ciRows(ps.map((x, i) => { const s = pickShare(r, x.design_id); return { label: x.label, value: s.value, lo: s.lo, hi: s.hi, n: s.n, color: SEG_COLORS[i] }; }), { min: 0, max: 1, fmt: x => Math.round(x * 100) + '%', ref: 1 / ps.length });
  return `<div class="verdict" style="align-items:start"><div class="card"><h2 class="st-h2">${esc(v.headline)}</h2>
      <div style="margin-top:14px">${v.actions.length ? v.actions.map((a, i) => `<div class="action"><b class="n">${i + 1}</b><div><b>${esc(a.title)}</b><p class="note">${esc(a.detail)}</p></div></div>`).join('') : '<p class="note">No major issues flagged for your pack.</p>'}</div>
      ${v.actions.length ? '<div id="redesign" class="redesign"></div>' : ''}</div>
    <div class="card"><h3 class="st-h3">Which pack shoppers would pick</h3><p class="note">After rating one pack, every shopper saw both packs side by side at the same price and picked the one they would buy.</p>${pick}</div></div>
    <div class="card section"><h3 class="st-h3">Scorecard</h3><p class="note">Each pack was rated by its own group of shoppers. The message row checks both packs against your intended message: how well the competitor already owns the position you want.</p>
    ${vsTable(ps, [['Picked when shown both packs', x => pickShare(r, x.design_id), pct], ...CONSTRUCT_ORDER.map(k => [LABEL[k], x => x.kpis[k].mean, fmt2]), ['Took away your intended message', x => x.message_match.matched, pct]])}${closeNote}</div>`;
}

function vsClaims(d, r, st) {
  const ps = packsOf(r, st), own = ps[0];
  return `<p class="lede">Your claims, checked on both packs. On the competitor's pack, a high figure means shoppers already credit them with your claim, so it does not set you apart. Named unprompted is the strict test: shoppers mentioned the claim in their own words before seeing a list.</p>
  <div class="grid2 section" style="margin-top:18px">${own.claims.map(c => { const of = x => x.claims.find(y => y.claim_id === c.claim_id) || {};
    return `<div class="card"><h3 class="st-h3">“${esc(c.text)}”</h3>${vsTable(ps, [['Named it unprompted', x => of(x).unaided, pct], ['Noticed it when asked', x => prompted(of(x)), pct], ['Understood it as meant', x => of(x).understood, pct], ['Believed it', x => of(x).believed, pct]], 'Shoppers who')}</div>`; }).join('')}</div>${closeNote}`;
}

function vsSegments(d, r, st) {
  const ps = packsOf(r, st), segs = r.choice.by_segment.filter(s => s.n > 0), idx = x => r.choice.overall.findIndex(c => c.design_id === x.design_id);
  const ns = r.need_states;
  return `<p class="lede">Where you win and where you lose. Each row is a group of shoppers: which pack they picked, and how likely they are to buy each one (1 to 5).</p>
  <div class="card section"><h3 class="st-h3">By value segment</h3><p class="note">Groups built from the country's World Values Survey answers. Read rows with few shoppers (n) with caution.</p>
  <table class="tbl"><thead><tr><th>Segment</th><th class="num">n</th>${ps.map((x, k) => `<th class="num">Picked ${esc(x.label)}${k ? '' : ' (you)'}</th>`).join('')}${ps.map(x => `<th class="num">Would buy ${esc(x.label)}</th>`).join('')}</tr></thead><tbody>
  ${segs.map(s => `<tr><td>${esc(s.name)}</td><td class="num">${s.n}</td>${ps.map(x => `<td class="num">${pct(s.shares[idx(x)])}</td>`).join('')}${ps.map(x => `<td class="num">${num(x.segments[s.segment]?.purchase_intent, 2)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  ${ns ? `<div class="card section"><h3 class="st-h3">By what shoppers want from the category</h3><p class="note">Shoppers grouped by the benefits that matter most to them in this category.</p>
  <table class="tbl"><thead><tr><th>Shoppers who care most about</th><th class="num">n</th>${ps.map(x => `<th class="num">Would buy ${esc(x.label)}</th>`).join('')}</tr></thead><tbody>
  ${ns.states.map(g => `<tr><td>${esc((t => t[0].toUpperCase() + t.slice(1))(g.stands_out ? g.stands_out.map(lc).join(' and ') : g.name))}</td><td class="num">${g.n}</td>${ps.map(x => { const b = g.by_design.find(y => y.design_id === x.design_id); return `<td class="num">${b ? num(b.purchase_intent, 2) : 'n/a'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>` : ''}`;
}

function vsWhy(d, r, st) {
  const ps = packsOf(r, st), rs = r.choice.reasons;
  const vals = x => { const top = x.ladders.values.slice(0, 4); return top.length ? top.map(v => `<div class="theme"><span class="count">${pct(x.n ? v.count / x.n : null)}</span><div>${esc(v.label)}</div></div>`).join('') : '<p class="note">Nothing came up.</p>'; };
  return `<div class="card"><h3 class="st-h3">Why shoppers picked each pack</h3><p class="note">The reason each shopper gave for their pick, in their own words, grouped by meaning. The number is how many gave that reason.</p>
    ${rs ? twoCols(ps, x => themeLines(rs.find(z => z.design_id === x.design_id)?.themes, 4)) : '<p class="note">This study was analysed before reasons were grouped. Run the analysis again to see them.</p>'}</div>
  <div class="card section"><h3 class="st-h3">The deeper motive each pack speaks to</h3><p class="note">Shoppers linked a feature of the pack to what it does for them and the personal value behind it. Share of each pack's shoppers who ended on that value.</p>${twoCols(ps, vals)}</div>`;
}

function vsWords(d, r, st) {
  const ps = packsOf(r, st);
  const row = (title, key, n = 3) => `<div class="card section"><h3 class="st-h3">${title}</h3>${twoCols(ps, x => themeLines(x.themes[key], n))}</div>`;
  return `<p class="lede">The same questions about each pack, side by side. The number is how many shoppers said something like it.</p>
  ${row('What they noticed first', 'first_noticed')}${row('The main message they took away', 'takeaways')}${row('What they liked', 'likes')}${row('What put them off', 'dislikes')}${row('What confused them', 'confusions', 2)}`;
}

function summary(d, r, st) {
  const v = r.verdict;
  const choice = r.choice ? `<div class="card"><h3 class="st-h3">Which design shoppers would pick</h3><p class="note">After rating one design, every consumer saw all of them side by side and picked one.</p>
    ${ciRows(r.choice.overall.map((c, i) => ({ label: c.label, value: c.share.value, lo: c.share.lo, hi: c.share.hi, n: c.share.n, color: SEG_COLORS[i] })), { min: 0, max: 1, fmt: x => Math.round(x * 100) + '%', ref: 1 / r.choice.overall.length })}
    ${(r.comparison || []).map(c => `<p class="note">Purchase intent, ${esc(r.designs.find(x => x.design_id === c.a)?.label || c.a)} vs ${esc(r.designs.find(x => x.design_id === c.b)?.label || c.b)}: difference ${fmt2(c.purchase.diff)} (permutation p = ${c.purchase.p}). ${c.purchase.p < 0.05 ? '<b>Significant.</b>' : 'Not significant at 5%.'}</p>`).join('')}</div>` : '';
  // "How closely they looked" goes under whichever card is shorter, so neither card leaves a gap.
  const depth = `<div class="label" style="margin-top:18px">How closely they looked</div><p class="note" style="margin-bottom:8px">Some shoppers only glance at a package; others take a closer look, depending on how much the category and price matter to them.</p>${shareBar([{ label: 'Glanced', value: d.n ? d.depth.glance / d.n : 0, color: '#ff821b' }, { label: 'Looked closely', value: d.n ? d.depth.considered / d.n : 0, color: '#2588fb' }])}
      ${d.by_depth.map(b => `<p class="note">${b.mode === 'glance' ? 'Glancers' : 'Close lookers'} (n=${b.n}): ${pct(b.message_hit ?? null)} got the message, clarity ${num(b.clarity, 2)}</p>`).join('')}`;
  const depthLeft = v.actions.length <= 1 && (d.message_match.took_away || []).length >= 2;
  // Benefits that are one point of the intended message are labelled as such, after the full message.
  const takeaways = (d.message_match.took_away || []).map(t => ({ ...t, part: t.id !== 'intended' && t.id !== 'unclear' && (t.part_of_message ?? partOfMsg(t.label, st?.config?.intended_message)) }))
    .sort((a, b) => (b.id === 'intended') - (a.id === 'intended') || b.part - a.part || b.share - a.share);
  const partShare = d.message_match.partial?.value ?? takeaways.filter(t => t.part).reduce((s, t) => s + t.share, 0);
  return `<div class="verdict" style="align-items:start"><div class="card"><h2 class="st-h2">${esc(v.headline)}</h2>
      <p class="note">Strongest with <b>${esc(v.strongest_segment || 'n/a')}</b>, weakest with <b>${esc(v.weakest_segment || 'n/a')}</b>.</p>
      <div style="margin-top:14px">${v.actions.length ? v.actions.map((a, i) => `<div class="action"><b class="n">${i + 1}</b><div><b>${esc(a.title)}</b><p class="note">${esc(a.detail)}</p></div></div>`).join('') : '<p class="note">No major issues flagged by the rules.</p>'}</div>
      ${v.actions.length && !isRedesignTest(st) ? '<div id="redesign" class="redesign"></div>' : ''}
      ${depthLeft ? depth : ''}</div>
    <div class="card"><h3 class="st-h3">Did the message land?</h3><div class="kpi"><span class="big">${pct(d.message_match.matched.value)}</span>
      <span class="ci">took away your intended message (95% CI ${pct(d.message_match.matched.lo)} to ${pct(d.message_match.matched.hi)})</span></div>
      ${partShare > 0 ? `<p class="note" style="margin-top:6px">Another ${pct(partShare)} took away one point of your message, not the whole of it.</p>` : ''}
      <p class="note" style="margin-top:10px">Consumers said in their own words what the packaging tells them. It counts as a match when that is closer to your message than to other typical messages in the category.</p>
      ${takeaways.length ? `<div class="label" style="margin-top:12px">What they took away</div>${takeaways.slice(0, 5).map(t => `<div class="takeaway"><span>${t.part ? `Part of your message: ${esc(lc(t.label))}` : esc(t.label)}<span class="bar"><span style="width:${Math.round(t.share * 100)}%"></span></span></span><b>${pct(t.share)}</b></div>`).join('')}` : ''}
      ${depthLeft ? '' : depth}</div></div>
    ${r.designs.length > 1 ? `<h3 class="st-h3 section" style="margin-bottom:0">Scores for ${esc(d.label)}</h3><p class="note">Each design was seen by its own group of consumers. Switch designs with the buttons above.</p>` : ''}
    <div class="grid3" style="margin-top:14px">${CONSTRUCT_ORDER.map(k => kpiCard(d, k)).join('')}</div>
    <p class="note" style="margin-top:8px">Each score is read from consumers' own words on a 1 to 5 scale. The ± range is the 95% margin of error.</p>
    ${choice ? `<div class="section">${choice}</div>` : ''}`;
}

// Funnel rule: whoever named a claim unprompted also noticed it. Studies analysed since 18 Dec already count it
// that way; for older ones the prompted figure is raised to the unprompted one (a lower bound on the true figure).
const prompted = c => ((c.noticed?.value ?? 0) < (c.unaided?.value ?? 0) ? c.unaided : c.noticed);

// Mirrors partOfMessage() in src/lib/engine/analysis.ts, for studies analysed before it existed.
const STOPW = new Set(['the', 'and', 'with', 'for', 'from', 'your', 'our', 'you', 'per', 'real', 'more', 'less', 'no', 'all', 'new', 'of', 'a', 'an', 'in', 'on', 'to', 'is', 'it']);
const GENERIC = new Set(['good', 'feel', 'feels', 'work', 'works', 'visible', 'results', 'makes', 'very', 'great']);
const wordsOf = t => (String(t || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
const sameStem = (w, x) => w === x || (w.length > 4 && x.length > 4 && (w.startsWith(x.slice(0, 5)) || x.startsWith(w.slice(0, 5)))) || (w.length >= 4 && x.length >= 4 && w.slice(0, 4) === x.slice(0, 4));
function partOfMsg(label, msg) {
  const ws = wordsOf(msg);
  return String(label).split(/\s+or\s+|\s*\/\s*|,\s*|\s+and\s+/i).some(ph => wordsOf(ph).filter(w => w.length >= 4 && !STOPW.has(w) && !GENERIC.has(w)).some(w => ws.some(x => sameStem(w, x))));
}

function claims(d) {
  return `<p class="lede">Each claim goes through a funnel: did shoppers <b>notice</b> it, did they <b>understand</b> it the way you meant, and do they <b>believe</b> it? <b>Noticed, unprompted</b> counts consumers who named the claim in their own words before seeing the list of claims. <b>Noticed, prompted</b> adds those who said yes once the claim was shown, so it is never lower. AI consumers say yes readily when prompted, so the unprompted figure is the stricter test.</p>
  <div class="grid2 section" style="margin-top:18px">${d.claims.map(c => `<div class="card"><h3 class="st-h3">“${esc(c.text)}”</h3>
    ${funnel([{ label: 'Noticed, unprompted', ...c.unaided }, { label: 'Noticed, prompted', ...prompted(c) }, { label: 'Understood', ...c.understood }, { label: 'Believed', ...c.believed }])}
    ${c.misreadings.length ? `<div class="label" style="margin-top:14px">How some read it instead</div>${c.misreadings.slice(0, 3).map(m => `<div class="quote">${esc(m.text)} <small><a href="javascript:void 0" data-agent="${esc(m.agent_id)}">See this consumer</a></small></div>`).join('')}` : ''}</div>`).join('')}</div>`;
}

function segments(d, r) {
  const m = cache.market, segs = m.segments;
  const cols = CONSTRUCT_ORDER;
  const names = segs.map(x => x.name);
  const ns = r.need_states;
  const pts = (r.respondent_map || []).filter(p => p.d === d.design_id);
  // Segments left out of the audience have no consumers in the study: leave them out of the results.
  const inStudy = d.segments.map((x, i) => ({ x, i })).filter(o => o.x.n > 0);
  const left = d.segments.filter(x => !x.n).map(x => x.name);
  const mapNames = names.map((nm, i) => (d.segments[i]?.n ? nm : ''));
  const nsAvg = ns ? ns.states[0].profile.map((_, bi) => ns.states.reduce((a, st) => a + st.profile[bi].mean * st.n, 0) / ns.states.reduce((a, st) => a + st.n, 0)) : [];
  return `<p class="lede">Two ways to cut the same consumers. <b>Value segments</b> describe who people are: their values, money pressures and media habits, built from the country's World Values Survey answers. <b>Need-states</b> describe what they want from <i>this category</i>, and are computed fresh for every study from their answers.</p>
  ${pts.length ? `<div class="grid2 section" style="margin-top:18px;grid-template-columns:1.25fr .75fr"><div class="card"><h3 class="st-h3">Where this design wins in the market</h3>
    <p class="note">Coloured dots are consumers who saw this design, placed by their values. Darker blue means more likely to buy. Grey dots are the rest of the market.</p>${intentMap(pts, m.map, mapNames)}</div>
    <div class="card read-card"><h3 class="st-h3">How to read it</h3><p>The map is the same one on the Markets page: the two axes are the main dimensions of difference in people's values (principal components). Clusters of dark dots show the kind of consumer the packaging speaks to; pale areas are where it falls flat.</p>
    <div class="label" style="margin-top:16px">Purchase intent by segment (1 to 5)</div>
    ${ciRows(inStudy.map(({ x, i }) => ({ label: x.name, value: x.purchase_intent, n: x.n, color: SEG_COLORS[i] })), { min: 1, max: 5, width: 380 })}
    ${left.length ? `<p class="note" style="margin-top:10px">Not in this study's audience: ${esc(left.join(', '))}.</p>` : ''}</div></div>` : ''}
  <h2 class="st-h2 section">Value segments</h2><p class="note">How each segment responded. Read cells with few consumers (n shown) with caution.</p>
  <div class="card" style="margin-top:12px">${heatmap(inStudy.map(({ x }) => `${x.name} (n=${x.n})`), cols.map(c => LABEL[c]), inStudy.map(({ x }) => cols.map(c => x[c])), { rowColors: inStudy.map(({ i }) => SEG_COLORS[i]) })}</div>
  <div class="grid2 section" style="margin-top:18px">${inStudy.map(({ x, i }) => `<div class="card"><div class="seg-head">${blob(i, 40)}<div><h3 class="st-h3" style="margin:0">${esc(x.name)}</h3><span class="note">${pct(segs[i].share)} of market · n=${x.n}</span></div></div>
    <p class="note" style="margin-top:8px">${esc(segs[i].summary || '')}</p>
    <p style="margin-top:8px">Would probably or definitely buy: <b>${pct(x.purchase_top2)}</b> · got the message: <b>${pct(x.message_hit ?? null)}</b></p>
    ${segs[i].index_z ? `<details style="margin-top:8px"><summary class="note">Profile vs market average</summary>${traitBars(m.features.map(f => ({ label: m.indices[f].label, z: segs[i].index_z[f] })))}</details>` : ''}</div>`).join('')}</div>
  ${ns ? `<h2 class="st-h2 section">Need-states in this category</h2>
  <p class="note">Consumers grouped by which benefits matter <i>more</i> to them than the others (benefit segmentation, Haley 1968). Ratings are centred within each person, then clustered with k-means (n = ${ns.n}). The number of groups, from 2 to 4, is the one that comes back most consistently when the consumers are resampled${ns.stability != null ? ` (here ${ns.k} groups, stability ${ns.stability}${ns.stable === false ? ', below the 0.7 target, so treat these groups as rough' : ''})` : ` (${ns.k} groups)`}. Each group is named after the two benefits it rates higher than the average consumer in this study does.</p>
  <div class="grid2" style="margin-top:12px">${ns.states.map(st => `<div class="card"><h3 class="st-h3" style="margin:0">${esc(st.name)}</h3><span class="note">${pct(st.share)} of consumers · n=${st.n}</span>
    ${st.stands_out ? `<p class="note" style="margin-top:8px">Compared with other shoppers in this study, they care more about <b>${esc(st.stands_out.map(lc).join(' and '))}</b>.</p>` : ''}
    ${ratingLine(st, nsAvg)}
    <p style="margin-top:8px">Purchase intent <b>${num(st.purchase_intent, 2)}</b> · would buy <b>${pct(st.purchase_top2)}</b> · got the message <b>${pct(st.message_hit)}</b></p>
    ${st.by_design.length > 1 ? `<p class="note">${st.by_design.map(b => `${esc(r.designs.find(x => x.design_id === b.design_id)?.label || b.design_id)}: ${num(b.purchase_intent, 2)} (n=${b.n})`).join(' · ')}</p>` : ''}
    <div class="label" style="margin-top:10px">Which value segments they come from</div>${shareBar(st.value_segments.map((v, i) => ({ label: names[i], value: v, color: SEG_COLORS[i] })).filter(x => x.value > 0))}</div>`).join('')}</div>
  <div class="card" style="margin-top:18px"><h3 class="st-h3">Benefit importance by need-state (1 to 5)</h3>${heatmap(ns.states[0].profile.map(b => b.label), ns.states.map(st => st.name), ns.states[0].profile.map((_, bi) => ns.states.map(st => st.profile[bi].mean)), {})}</div>` : ''}
  ${r.benefits?.length ? `<h2 class="st-h2 section">What each value segment wants from the category</h2><p class="note">Benefit importance (1 to 5), asked of every consumer after the test.</p>
  <div class="card" style="margin-top:12px">${heatmap(r.benefits.map(b => b.label), inStudy.map(o => o.x.name), r.benefits.map(b => inStudy.map(o => b.by_segment[o.i])), {})}</div>` : ''}`;
}

// A need-state is named by what it rates higher than other shoppers, which can still be low on its own list.
function ratingLine(st, avg) {
  const p = st.profile.map((b, bi) => ({ ...b, avg: avg[bi] })).sort((a, b) => b.mean - a.mean);
  const f = b => `${esc(lc(b.label.split(/ \/ | or /)[0]))} ${b.mean.toFixed(1)}`;
  const low = p.slice(-2), apart = new Set(st.stands_out || []);
  const odd = low.filter(b => b.mean > b.avg + 0.05 && [...apart].some(a => b.label.startsWith(a)));
  return `<p class="note" style="margin-top:4px">Their own ratings (1 to 5): highest ${p.slice(0, 2).map(f).join(', ')}; lowest ${low.map(f).join(', ')}.${odd.map(b => ` ${esc(b.label.split(/ \/ | or /)[0])} is low on their list, but higher than for other shoppers (${b.mean.toFixed(1)} vs ${b.avg.toFixed(1)}).`).join('')}</p>`;
}

function why(d) {
  // No key-driver regression here: with synthetic consumers it explained under 10% of purchase intent and changed
  // direction between runs of the same study, so it is not shown.
  return `<div class="card"><h3 class="st-h3">The deeper reasons they care</h3><p class="note">The feature that matters most to each consumer, what it does for them, and the value behind it (for example: 15g protein, keeps me full, so I stay healthy). It shows which deeper motives the packaging should speak to.</p>
    <div class="label" style="margin-top:12px">Personal values mentioned most</div>
    ${ciRows(d.ladders.values.slice(0, 6).map(v => ({ label: v.label, value: d.n ? v.count / d.n : null })), { min: 0, max: Math.min(1, Math.max(0.3, ...d.ladders.values.map(v => (d.n ? v.count / d.n : 0)))), fmt: v => Math.round(v * 100) + '%' })}
    <div class="label" style="margin-top:14px">How consumers connect the product to their lives</div>
    
    ${d.ladders.chains.map(c => `<div class="theme"><span class="count">${c.count} ${c.count === 1 ? 'consumer' : 'consumers'}</span><div>${esc(c.label)}</div></div>`).join('')}</div>`;
}

function themeList(title, items) {
  return `<div class="card"><h3 class="st-h3">${title}</h3>${items.length ? items.map(t => `<div class="theme"><div class="spread"><b>${esc(t.label)}</b><span class="count">${t.count} · ${pct(t.share)}</span></div>
    ${t.quotes.slice(0, 2).map(q => `<div class="quote">${esc(q.text)} <small><a href="javascript:void 0" data-agent="${esc(q.agent_id)}">Open interview</a></small></div>`).join('')}</div>`).join('') : '<p class="note">Nothing notable.</p>'}</div>`;
}
function verbatims(d) {
  return `<p class="lede">What consumers wrote in their own words, with similar answers grouped together. Open any interview to see who said it and everything they answered.</p>
  <div class="grid2 section" style="margin-top:18px">${themeList('What they took away', d.themes.takeaways)}${themeList('What they liked', d.themes.likes)}${themeList('What put them off', d.themes.dislikes)}${themeList('What confused them', d.themes.confusions)}</div>`;
}

function noticed(d) {
  const fn = d.themes?.first_noticed || [], pe = d.pack_elements;
  const top = fn[0] ? `<p class="note" style="margin-top:4px">Most common first answer: “${esc(fn[0].label)}”, given in much the same words by ${pct(fn[0].share)}.</p>` : '';
  if (!pe) return `<h3 class="st-h3">What consumers say caught their eye first</h3>${top}${fn.length ? '' : '<p class="note">No answers yet.</p>'}
    <p class="note" style="margin-top:8px">Studies run from today also break these answers down by part of the packaging.</p>`;
  const bar = v => `<span class="bar"><span style="width:${Math.round(v * 100)}%"></span></span>`;
  const rows = [...pe.elements].sort((a, b) => b.first - a.first || b.recall - a.recall);
  return `<h3 class="st-h3">What consumers noticed on the packaging</h3>${top}
    <table class="tbl noticed" style="margin-top:12px"><tr><th>Part of the packaging</th><th class="num">Noticed first</th><th class="num">Remembered at all</th></tr>
    ${rows.map(e => `<tr${e.recall ? '' : ' class="muted"'}><td>${esc(e.label)}${bar(e.first)}</td><td class="num">${pct(e.first)}</td><td class="num">${pct(e.recall)}</td></tr>`).join('')}
    ${pe.claims.map(c => `<tr${c.recall ? '' : ' class="muted"'}><td>Your claim “${esc(c.text)}”${bar(c.first)}</td><td class="num">${pct(c.first)}</td><td class="num">${pct(c.recall)}</td></tr>`).join('')}</table>
    <p class="note" style="margin-top:10px">${pct(pe.any_claim_first)} mentioned one of your claims as the first thing they noticed. Coded from “What caught your eye first?” and “What do you remember seeing?”, both asked before any claims were shown; one answer can mention several parts. Consumers shown the same image tend to agree on its most visible feature, so look at which parts registered at all, not only at the top answer.</p>`;
}

function pack(d) {
  return `<p class="lede">Two views of attention. The map is computed from the image alone (a computer-vision saliency model, no AI and no personas): where contrast and colour pull the eye first. Next to it, what this study's consumers said they noticed.</p>
  <div class="grid2 section" style="margin-top:18px;align-items:start"><div class="card"><div id="pack-visual"><p class="note">Analysing image…</p></div></div>
  <div class="stack"><div class="card">${noticed(d)}</div>
  <div class="card" id="pack-metrics"></div></div></div>
  <p class="note" style="margin-top:10px">The map predicts where contrast and colour pull the eye first (a saliency model from eye-tracking research). It does not read words or recognise faces or brands, so treat it as a contrast check, not eye tracking.</p>`;
}
// ---------------------------------------------------------------- suggested redesign
// A study that is itself a redesign test (current vs suggested) does not offer another redesign.
const isRedesignTest = st => !!st?.redesign_test || (st?.config?.designs || []).some(d => d.label === 'Suggested redesign');
// The fixes above, drawn onto the leading design by an image model (n8n workflow "G09 Suggest redesign").
async function bindRedesign(st, r) {
  const box = $('#redesign'); if (!box) return;
  const intro = `<div class="spread" style="gap:16px;flex-wrap:wrap"><div><b>See these fixes on your packaging</b><p class="note">An image model redraws your design with only these changes, keeping the brand, colours and layout.</p></div>
    <button class="button dark small" data-rd="make">Draw a suggested redesign</button></div>`;
  const show = async rd => {
    const key = st.id + rd.design_id;
    if (!cache.images[key]) cache.images[key] = await api(`/api/v2/studies/${st.id}/designs/${rd.design_id}`).catch(() => null);
    const now = cache.images[key]?.image;
    box.innerHTML = `<div class="spread" style="gap:16px;flex-wrap:wrap"><b>Suggested redesign of ${esc(rd.design_label)}</b>
      <span class="row" style="gap:8px"><button class="button dark small" data-rd="test">Test this redesign</button><button class="button outline small" data-rd="make">Draw another</button><a class="button quiet small" download="${esc(st.title)} redesign.jpg" href="${rd.image}">Download</a></span></div>
      <div class="rd-pair">${now ? `<figure><img src="${now}" alt="Current design"><figcaption>Now</figcaption></figure>` : ''}<figure><img src="${rd.image}" alt="Suggested redesign"><figcaption>Suggested</figcaption></figure></div>
      <p class="note"><b>Changes asked for:</b> ${(rd.fixes || []).map(f => esc(f.title)).join('; ')}.${rd.notes?.length ? ` <b>The model says it:</b> ${rd.notes.map(esc).join(' ')}` : ''}</p>
      <p class="note">A concept mock-up for discussion, not print-ready artwork. Any new wording is an example: check it is true before you print. Test this redesign runs it against your current design straight away, with this study's settings and consumers per design; it counts as one study on your plan.</p>`;
    // Runs straight away with this study's settings and goes to fieldwork.
    box.querySelector('[data-rd="test"]').onclick = async ev => {
      const b = ev.currentTarget; b.disabled = true; b.textContent = 'Building the market…';
      try { const ns = await api(`/api/v2/studies/${st.id}/redesign/${rd.id}`, {}); go('#/study/' + ns.id + '/fieldwork'); }
      catch (e) { b.disabled = false; b.textContent = 'Test this redesign'; toast((e.message || 'The study could not be started.') + (e.status === 402 ? ' See the Pricing page.' : '')); }
    };
    bindMake();
  };
  const bindMake = () => {
    const b = box.querySelector('[data-rd="make"]'); if (!b) return;
    b.onclick = async () => {
      b.disabled = true; b.textContent = 'Drawing, about 15 seconds…';
      try { await show(await api(`/api/v2/studies/${st.id}/redesign`, {})); }
      catch (e) { b.disabled = false; b.textContent = 'Try again'; toast(e.message || 'The redesign could not be drawn.'); }
    };
  };
  box.innerHTML = intro; bindMake();
  try { const { redesigns } = await api(`/api/v2/studies/${st.id}/redesign`); if (redesigns?.[0] && document.body.contains(box)) await show(redesigns[0]); } catch { /* keep the button */ }
}

async function runPack(d, st) {
  const key = st.id + d.design_id;
  if (!cache.images[key]) cache.images[key] = await api(`/api/v2/studies/${st.id}/designs/${d.design_id}`);
  await packAnalysis(cache.images[key].image, $('#pack-visual'), $('#pack-metrics'), d.claims.map(c => c.text));
}

function ask(d, r, st) {
  const segs = cache.market.segments;
  const ns = (r.need_states?.states ?? []).filter(n => n.agent_ids?.length);
  return `<p class="lede">Ask the consumers from this study anything. They remember what they saw and said, and answer from their own circumstances.</p>
  <div class="card section" style="margin-top:18px"><form id="ask-form" class="stack"><div class="ask-box"><input type="text" id="ask-q" maxlength="400" placeholder="Would a smaller package at a lower price change your mind?"><button class="button dark" type="submit">Ask</button></div>
    <div class="row"><span class="label">Ask:</span><select id="ask-n" style="width:auto" aria-label="How many consumers to ask">${[6, 12, 18, 24].map(n => `<option value="${n}" ${n === 12 ? 'selected' : ''}>${n} consumers</option>`).join('')}</select>
      <span class="label">from</span><select id="ask-target" style="width:auto"><option value="all">A mix of everyone</option>
      <optgroup label="Value segments (who they are)">${segs.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join('')}</optgroup>
      ${ns.length ? `<optgroup label="Need-states (what they want)">${ns.map(n => `<option value="n${n.id}">${esc(n.name)}</option>`).join('')}</optgroup>` : ''}</select>
    <span class="note">${(st.asks_used ?? 0)} questions asked</span></div>
    <p class="note">Each question goes to the number of consumers you choose, picked at random from the group (fewer if the group is smaller).${ns.length ? '' : ' Need-states can be asked in studies run from today on.'}</p></form></div>
  <div id="ask-out" class="section"></div><div id="ask-history"></div>`;
}
function askedWho(t) {
  if (t?.need_state !== undefined) return `from the need-state ${t.name}`;
  if (t?.segment !== undefined) return `from ${cache.market.segments[t.segment]?.name ?? 'one segment'}`;
  if (t?.agent_id) return 'consumer';
  return 'consumers from across the study';
}
function renderAsk(a) {
  const segs = cache.market.segments;
  const c = a.counts;
  return `<div class="card" style="margin-bottom:16px"><p class="eyebrow"><i></i>${new Date(a.created_at).toLocaleString()}</p><h3 class="st-h3" style="margin-top:8px">“${esc(a.question)}”</h3><p class="note">Asked ${a.answers.length} ${esc(askedWho(a.target))}</p>
    ${a.flag ? `<p class="note" style="margin-top:4px">Flagged: this question may not be about the product or shopping, so read the answers with care.</p>` : ''}
    ${a.summary ? `<p>${esc(a.summary)}</p>` : ''}
    ${shareBar([{ label: 'Positive', value: c.positive / a.answers.length, color: '#2588fb' }, { label: 'Mixed', value: c.mixed / a.answers.length, color: '#8d5cf6' }, { label: 'Negative', value: c.negative / a.answers.length, color: '#ff821b' }, { label: 'Unsure', value: c.unsure / a.answers.length, color: '#c9c9c5' }])}
    ${a.answers.map(x => `<div class="answer">${blob(x.segment, 30)}<div><span class="who">${esc(x.who)} · ${esc(segs[x.segment]?.name || '')} · ${esc(x.stance)}</span><p>${esc(x.answer)}</p><a class="note" href="javascript:void 0" data-agent="${esc(x.agent_id)}">Open interview</a></div></div>`).join('')}</div>`;
}
async function bindAsk(st) {
  // Bind the form first: if the past questions load slowly, pressing Ask must not reload the page.
  $('#ask-form').onsubmit = async e => {
    e.preventDefault();
    const q = $('#ask-q').value.trim();
    if (q.length < 5) { $('#ask-out').innerHTML = '<p class="err">Type a question of at least 5 characters.</p>'; return; }
    const tgt = $('#ask-target').value;
    $('#ask-out').innerHTML = '<p class="note">Asking consumers…</p>';
    try { const a = await api(`/api/v2/studies/${st.id}/ask`, { question: q, n: Number($('#ask-n').value), ...(tgt === 'all' ? {} : tgt[0] === 'n' ? { need_state: Number(tgt.slice(1)) } : { segment: Number(tgt) }) }); $('#ask-out').innerHTML = renderAsk(a); $('#ask-q').value = ''; st.asks_used = (st.asks_used ?? 0) + 1; }
    catch (err) { $('#ask-out').innerHTML = `<p class="err">${esc(err.message)}</p><p class="note">Your question is still in the box: press Ask to try again.</p>`; }
  };
  const hist = await api(`/api/v2/studies/${st.id}/ask`).catch(() => []);
  if ($('#ask-history')) $('#ask-history').innerHTML = hist.map(renderAsk).join('');
}

const lc = t => t ? t[0].toLowerCase() + t.slice(1) : t; // sentence case that keeps 'I'
function needStateCard(h) {
  const ns = h.need_states;
  if (!ns) return `<div class="card section"><h3 class="st-h3">Real shoppers by need-state</h3><p class="note">This study was run before real shoppers could be matched to need-states. Run it again to see this comparison.</p></div>`;
  return `<div class="card section"><h3 class="st-h3">Real shoppers by need-state</h3>
    <p class="note">Each shopper rates the same list of benefits as the synthetic consumers and is placed in the closest need-state. ${ns.unplaced ? `${ns.unplaced} shopper${ns.unplaced === 1 ? ' was' : 's were'} not matched (answered before this was added, or rated everything the same).` : ''}</p>
    <table class="tbl" style="margin-top:10px"><tr><th>Need-state</th><th class="num">Share of synthetic consumers</th><th class="num">Real shoppers</th><th class="num">Share of real shoppers</th><th class="num">Purchase intent, synthetic</th><th class="num">Purchase intent, real</th></tr>
    ${ns.states.map(s => `<tr><td>${esc(s.name)}</td><td class="num">${pct(s.synthetic_share)}</td><td class="num">${s.humans}</td><td class="num">${s.human_share == null ? 'n/a' : pct(s.human_share)}</td><td class="num">${num(s.synthetic_pi, 2)}</td><td class="num">${s.human_pi == null ? 'n/a' : num(s.human_pi, 2)}</td></tr>`).join('')}</table></div>`;
}

async function shoppers(d, r, st) {
  let h;
  // Real shoppers keep arriving, so this is refetched, but at most every 20 seconds.
  if (!cache.humans || Date.now() - cache.humans.at > 20000) {
    try { cache.humans = { at: Date.now(), h: await api(`/api/v2/studies/${st.id}/humans`) }; } catch (e) { return `<p class="err">${esc(e.message)}</p>`; }
  }
  h = cache.humans.h;
  const link = location.origin + '/s/' + st.id;
  const metrics = ['purchase_intent', 'appeal', 'clarity', 'value', 'believability'];
  return `<div class="grid2"><div class="card"><h3 class="st-h3">Recruit real shoppers</h3><p class="note">Share this link. Shoppers answer 12 background questions that place them in a segment, see the packaging for 5 seconds, then answer the same questions as the synthetic consumers. About five minutes.</p>
    <div class="row" style="margin-top:12px"><input type="text" readonly value="${esc(link)}"><button class="button dark small" data-act2="copylink">Copy link</button></div>
    ${state.me?.limits ? `<p class="note" style="margin-top:10px">Your ${esc(state.me.limits.label)} plan takes up to ${state.me.limits.human_responses} real shoppers per study${state.me.plan === 'free' ? '. <a href="#/pricing">Pro takes 300</a>' : ''}.</p>` : ''}</div>
    <div class="card"><h3 class="st-h3">${h.n} real shopper${h.n === 1 ? '' : 's'} so far</h3>${h.coverage.map((c, i) => `<p class="note">${blob(i, 18)} ${esc(c.name)}: <b>${c.humans}</b> (market share ${pct(c.market_share)})</p>`).join('')}
    ${h.warnings.length ? `<div class="banner" style="margin-top:10px">${h.warnings.map(esc).join('<br>')}</div>` : ''}</div></div>
  ${h.n ? `<h2 class="st-h2 section">Synthetic versus real, by segment</h2><p class="note">Each segment's synthetic score is moved by the gap between real and synthetic answers. With few real shoppers, the move leans on the overall gap instead. The weight shows how much the segment's own shoppers count.</p>
  ${metrics.map(k => `<div class="card" style="margin-top:12px"><h3 class="st-h3">${LABEL[k]}: synthetic ${num(h.raw_market[k], 2)}, calibrated ${num(h.calibrated_market[k], 2)}</h3>
    <table class="tbl"><tr><th>Segment</th><th class="num">Synthetic</th><th class="num">Humans</th><th class="num">n</th><th class="num">Weight</th><th class="num">Calibrated</th><th class="num">95% interval</th></tr>
    ${h.calibration[k].map(c => `<tr><td>${esc(c.name)}</td><td class="num">${num(c.agent, 2)}</td><td class="num">${num(c.human, 2)}</td><td class="num">${c.n}</td><td class="num">${num(c.weight, 2)}</td><td class="num"><b>${num(c.calibrated, 2)}</b></td><td class="num">${c.lo != null ? num(c.lo, 2) + 'n/a' + num(c.hi, 2) : 'n/a'}</td></tr>`).join('')}</table></div>`).join('')}
  ${needStateCard(h)}
  <div class="grid2 section"><div class="card"><h3 class="st-h3">How close synthetic answers are to real ones</h3>
    <p>Purchase intent match: <b>${h.fidelity.purchase_intent_jsd == null ? 'needs 5 or more shoppers' : Math.round((1 - h.fidelity.purchase_intent_jsd) * 100) + '%'}</b></p>
    <p class="note">How alike real and synthetic buying answers are spread out. 100% means identical.</p>
    <p style="margin-top:10px">Scoring check: <b>${h.ssr_validity.pearson_r ?? 'needs 4 or more shoppers'}</b> (n = ${h.ssr_validity.n})</p>
    <p class="note">Does our score for a shopper's written answer match the 1 to 5 rating they gave themselves? Close to 1 means yes.</p></div>
  <div class="card"><h3 class="st-h3">Shoppers and their synthetic twins</h3>${h.twins.map(t => `<div class="theme"><span class="note">${esc(t.human.segment)}</span><div class="quote">${esc(t.human.main_message || '')}<small>Human PI ${num(t.human.pi, 2)}${t.human.stated_pi ? ` (stated ${t.human.stated_pi})` : ''} · twin PI ${num(t.twin?.pi, 2)} ${t.twin ? `<a href="javascript:void 0" data-agent="${esc(t.twin.agent_id)}">open twin</a>` : ''}</small></div></div>`).join('')}</div></div>` : ''}`;
}

function method(d, r, st) {
  const u = st.usage;
  return `<div class="grid2"><div class="card"><h3 class="st-h3">This study</h3><table class="tbl">
    <tr><td>Population</td><td>${esc(cache.market.name)}: ${esc(cache.market.source.survey)}</td></tr>
    <tr><td>Calibration</td><td>${esc(cache.market.calibration.method)}; design effect ${cache.market.calibration.design_effect}</td></tr>
    <tr><td>Sample</td><td>${st.plan_summary.total} consumers, stratified by segment within: ${esc(st.audience_label)}. Seed ${st.seed} (iterations reuse it).</td></tr>
    <tr><td>Exposure</td><td>ELM processing depth: ${st.plan_summary.glance} glance (low-resolution image, 2 to 3 s framing), ${st.plan_summary.total - st.plan_summary.glance} considered.</td></tr>
    <tr><td>Model</td><td>${esc(st.model)} (${esc(st.llm_mode)}); embeddings via OpenRouter</td></tr>
    <tr><td>Pipeline</td><td>${st.backend === 'n8n' ? 'Run by the ShelfNotes n8n workflows (fieldwork, analysis, follow-up questions, real shoppers, comparison)' : 'Run by the app directly (development mode, same pipeline code as the n8n workflows)'}</td></tr>
    <tr><td>Model calls</td><td>${u.calls.toLocaleString()} calls · ${(u.prompt_tokens + u.completion_tokens).toLocaleString()} tokens · $${u.cost_usd.toFixed(4)}</td></tr>
    <tr><td>Scoring</td><td>Semantic similarity rating: answers embedded and compared with five anchor statements per scale point, averaged over three anchor sets (Maier et al., 2025).</td></tr>
    <tr><td>Statistics</td><td>Bootstrap 95% CIs (1,000 resamples), Wilson intervals for proportions, permutation tests for design differences.</td></tr></table></div>
    <div class="card"><h3 class="st-h3">Read with care</h3><ul class="note" style="padding-left:18px">
    <li>These are simulated consumers grounded in real survey answers, not real people. Use them to screen and iterate, then confirm with real shoppers (Real shoppers tab).</li>
    <li>Language models are known to be less faithful for non-Western populations, so results for those markets should lean more on calibration with real shoppers.</li>
    <li>Psychographic traits are WVS proxy indices, not validated consumer scales.</li>
    <li>Segment cells with small n have wide intervals.</li></ul><a class="button outline small" href="#/method" style="margin-top:10px">Full method & validation</a></div></div>`;
}

// ---------------------------------------------------------------- respondent drawer
async function openRespondent(id, agentId) {
  $('.drawer')?.remove();
  const el = document.createElement('aside'); el.className = 'drawer'; el.innerHTML = '<p class="note">Loading…</p>'; document.body.append(el);
  el.onclick = e => { if (e.target.closest('[data-close]')) el.remove(); };
  try {
    cache.people ??= {};
    const r = cache.people[agentId] ??= await api(`/api/v2/studies/${id}/respondents/${agentId}`);
    const a = r.agent, x = r.response;
    el.innerHTML = `<button class="button quiet small drawer-close" data-close>Close</button>
      <div class="seg-head">${blob(a.segment, 54)}<div><h2 class="st-h2" style="margin:0">${a.age}, ${a.sex === 'female' ? 'woman' : 'man'}</h2><span class="note">${esc(a.urban || '')} · ${esc(a.region || '')} · ${esc(a.education || '')} education · ${esc(a.income || '')} income</span></div></div>
      <p style="margin-top:10px"><span class="pill">${esc(r.segment.name)}</span> <span class="note">segment probability ${pct(Math.max(...a.segment_posterior))}</span></p>
      ${x ? `<p class="note" style="margin-top:10px">${x.depth.mode === 'glance' ? 'Glanced at the packaging' : 'Looked closely at the packaging'} (motivation ${x.depth.motivation}, ability ${x.depth.ability}).</p>
      ${x.unaided ? `<h3 class="st-h3" style="margin-top:16px">Unprompted</h3><table class="tbl">${[['First noticed', x.unaided.first_noticed], ['Remembered', (x.unaided.recall || []).join('; ')], ['What it is', x.unaided.what_is_it], ['Main message', x.unaided.main_message], ['Overall', x.unaided.appeal_text], ['Clarity', x.unaided.clarity_text], ['Different?', x.unaided.uniqueness_text], ['Price', x.unaided.value_text], ['Would buy?', x.unaided.purchase_text], ['Liked', x.unaided.likes], ['Disliked', x.unaided.dislikes], ['Confusing', x.unaided.confusions]].map(([k, v]) => `<tr><td class="note">${k}</td><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}
      ${x.aided ? `<h3 class="st-h3" style="margin-top:16px">Prompted: claims</h3>${x.aided.claims.map(c => `<div class="theme"><b>${esc(c.claim_id)}</b> noticed: ${esc(c.noticed)}<div class="quote">${esc(c.understood_as)}<small>${esc(c.belief_text)}</small></div></div>`).join('')}
      <h3 class="st-h3" style="margin-top:16px">Ladder</h3><p>${esc(x.aided.ladder.attribute)} → ${esc(x.aided.ladder.consequence)} → <b>${esc(x.aided.ladder.value_id.replace('_', ' '))}</b></p><p class="note">${esc(x.aided.ladder.why)}</p>
      ${x.aided.choice ? `<p>Chose design <b>${esc(x.aided.choice.design_id)}</b>: ${esc(x.aided.choice.reason)}</p>` : ''}` : ''}` : '<p class="note">No interview recorded.</p>'}
      <details style="margin-top:16px"><summary class="note">Their values profile (0 to 1 indices)</summary><table class="tbl">${Object.entries(a.indices).map(([k, v]) => `<tr><td>${esc(k.replace('_', ' '))}</td><td class="num">${v == null ? 'n/a' : v.toFixed(2)}</td></tr>`).join('')}</table></details>`;
  } catch (e) { el.innerHTML = `<button class="button quiet small drawer-close" data-close>Close</button><p class="err">${esc(e.message)}</p>`; }
}

// ---------------------------------------------------------------- export
function exportReport(st, r) {
  const L = [];
  L.push(`# ${st.title}`, '', `Market: ${cache.market.name} · Audience: ${st.audience_label} · ${st.plan_summary.total} synthetic consumers · model ${st.model}`, '');
  L.push(`## Verdict`, '', r.verdict.headline, '', ...r.verdict.actions.map((a, i) => `${i + 1}. **${a.title}**: ${a.detail}`), '');
  for (const d of r.designs) {
    L.push(`## ${d.label}`, '', '| Measure | Mean (1 to 5) | 95% CI | Share scoring 4 or 5 |', '|---|---|---|---|');
    for (const k of CONSTRUCT_ORDER) L.push(`| ${LABEL[k]} | ${fmt2(d.kpis[k].mean.value)} | ${fmt2(d.kpis[k].mean.lo)} to ${fmt2(d.kpis[k].mean.hi)} | ${pct(d.kpis[k].top2.value)} |`);
    L.push('', `Message match: ${pct(d.message_match.matched.value)} took away the intended message.`, '', '| Claim | Noticed, unprompted | Noticed, prompted | Understood | Believed |', '|---|---|---|---|---|');
    for (const c of d.claims) L.push(`| ${c.text} | ${pct(c.unaided.value)} | ${pct(prompted(c).value)} | ${pct(c.understood.value)} | ${pct(c.believed.value)} |`);
    L.push('', '| Segment | n | Purchase intent | Would probably or definitely buy |', '|---|---|---|---|');
    for (const s of d.segments) L.push(`| ${s.name} | ${s.n} | ${fmt2(s.purchase_intent)} | ${pct(s.purchase_top2)} |`);
    L.push('');
  }
  L.push('## Method', '', 'Synthetic consumers sampled from WVS-7 respondents raked to census marginals, segmented with PCA + Gaussian mixture, interviewed with an ELM-based exposure and a two-stage packaging test protocol, scored by semantic similarity rating; bootstrap and permutation statistics.');
  const blobUrl = URL.createObjectURL(new Blob([L.join('\n')], { type: 'text/markdown' }));
  const a = document.createElement('a'); a.href = blobUrl; a.download = st.title.replace(/[^\w-]+/g, '_') + '.md'; a.click();
  void pmfBar; void state;
}
