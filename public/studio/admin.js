// Owner admin page (#/admin): who signed up, what each customer used and cost, failed runs,
// and the latest daily health check from the scheduled n8n workflow. The API refuses anyone
// who is not the owner, so this page only renders what that API returns.
import { state, esc, $, api } from './core.js';

const KIND = { fieldwork: 'Interviews', analyse: 'Analysis', ask: 'Follow-up question', shopper: 'Real shopper scored', compare: 'Real-shopper comparison', check: 'Packaging check', redesign: 'Suggested redesign', competitors: 'Competitor search' };
const when = t => (t ? new Date(t).toLocaleString() : 'n/a');
const day = t => (t ? new Date(t).toLocaleDateString() : 'n/a');
const rs = v => 'Rs ' + (v < 10 ? v.toFixed(2) : Math.round(v).toLocaleString());
const usd = v => '$' + v.toFixed(v < 1 ? 4 : 2);

/** Adds "Admin" to the menu for the owner only. */
export async function ownerNav() {
  const nav = document.querySelector('.site-nav');
  if (!nav || !state.user || nav.querySelector('[data-nav="/admin"]')) return;
  try {
    const me = state.me ?? await api('/api/v2/me');
    state.me = me;
    if (me.is_owner && !nav.querySelector('[data-nav="/admin"]')) nav.insertAdjacentHTML('beforeend', '<a href="#/admin" data-nav="/admin">Admin</a>');
  } catch { /* not signed in yet */ }
}

export async function adminView(main) {
  main.innerHTML = '<section class="st-page"><h1 class="st-h1">Admin</h1><p class="note" style="margin-top:12px">Loading…</p></section>';
  let d;
  try { d = await api('/api/v2/owner/overview'); }
  catch (e) {
    main.innerHTML = `<section class="st-page"><div class="st-empty"><h2>${e.status === 403 ? 'This page is only for the owner' : 'The admin page could not load'}</h2><p>${esc(e.message)}</p><a class="button outline" href="#/studies">Back to your studies</a></div></section>`;
    return;
  }
  const t = d.totals, rate = d.pkr_per_usd;
  const failedRuns = d.runs.filter(r => r.status === 'failed');
  main.innerHTML = `<section class="st-page">
    <h1 class="st-h1">Admin</h1>
    <p class="lede">Who signed up, what they used and cost, and what failed. Rupees use an estimated Rs ${rate} per US dollar.</p>
    <div class="grid4 section" style="margin-top:18px">
      ${kpi(t.customers, 'customers signed up')}${kpi(t.studies, 'studies run')}${kpi(t.runs_7d, 'runs in the last 7 days')}${kpi(t.failed_7d, 'failed runs in the last 7 days', t.failed_7d > 0)}
    </div>
    <p class="note" style="margin-top:10px">Total AI cost so far: <b>${usd(t.cost_usd)}</b> (about ${rs(t.cost_usd * rate)}, estimate).</p>

    <div class="grid2 section" style="margin-top:22px;align-items:stretch">
      <div class="card"><h3 class="st-h3">Runs in the last 14 days</h3>
        <div class="legend-row"><span><i style="background:#171717"></i>Worked</span><span><i style="background:#c0362c"></i>Failed</span></div>
        ${dayChart(d.runs)}</div>
      <div class="card"><h3 class="st-h3">AI cost by customer</h3><p class="note">Top customers by total cost, in rupees (estimate).</p>
        ${costBars(d.customers)}</div></div>
    <div class="card section" style="margin-top:20px"><h3 class="st-h3">Runs by step</h3><p class="note">Every workflow call in the run log, with failures in red.</p>${stepBars(d.runs)}</div>

    <div class="card section" style="margin-top:22px"><h3 class="st-h3">Daily health check</h3>
      ${d.digest ? `<p class="note">Written by the scheduled n8n workflow "G09 Daily health check" on ${when(d.digest.created_at)}.</p><p style="margin-top:8px;white-space:pre-line">${esc(d.digest.digest)}</p>`
        : '<p class="note">No health check has run yet. The scheduled n8n workflow "G09 Daily health check" writes one every morning.</p>'}</div>

    <h2 class="st-h2 section">Customers</h2>
    <div class="card" style="margin-top:12px;overflow-x:auto"><table class="tbl"><tr><th>Customer</th><th>Plan</th><th>Signed up</th><th>Last sign-in</th><th class="num">Studies, last 30 days</th><th class="num">Studies in total</th><th class="num">Follow-up questions</th><th class="num">Real shoppers</th><th class="num">Failed runs</th><th class="num">AI cost</th></tr>
      ${d.customers.map(c => `<tr><td>${esc(c.email || c.uid)}</td><td>${c.plan === 'pro' ? 'Pro' : c.plan === 'owner' ? 'Owner' : 'Free'}</td><td>${day(c.signed_up)}</td><td>${day(c.last_sign_in)}</td>
        <td class="num">${c.studies_30d}</td><td class="num">${c.studies_total}</td><td class="num">${c.questions}</td><td class="num">${c.real_shoppers}</td>
        <td class="num">${c.failed_runs ? `<span class="err">${c.failed_runs}</span>` : 0}</td><td class="num">${rs(c.cost_pkr)}<br><span class="note">${usd(c.cost_usd)}</span></td></tr>`).join('')}</table></div>

    <h2 class="st-h2 section">Flagged or refused inputs</h2>
    <p class="note">Questions, study set-up text and shopper answers that the guardrails refused or flagged, newest first. Shopper answers come from the public survey link and are listed under the study's owner.</p>
    <div class="card" style="margin-top:12px;overflow-x:auto"><table class="tbl"><tr><th>When</th><th>What happened</th><th>Where</th><th>Customer</th><th>Reason</th><th>What was typed</th></tr>
      ${d.flags?.length ? d.flags.map(f => `<tr><td>${when(f.created_at)}</td><td>${f.verdict === 'refused' ? '<b class="err">Refused</b>' : 'Flagged'}</td>
        <td>${esc(FLAG_KIND[f.kind] || f.kind)}${f.study_id ? `<br><span class="note">study ${esc(f.study_id.slice(0, 8))}</span>` : ''}</td>
        <td>${esc(f.email || 'n/a')}</td><td>${esc(f.reason || '')}</td><td style="max-width:360px">${esc(f.text || '')}</td></tr>`).join('')
        : '<tr><td colspan="6" class="note">Nothing has been flagged or refused yet.</td></tr>'}</table></div>

    <h2 class="st-h2 section">Runs</h2>
    <p class="note">Every call to an n8n workflow, newest first, with failed runs at the top (${failedRuns.length} failed in the last 90 days). Shopper runs come from the public survey link and are billed to the study's owner.</p>
    <div class="card" style="margin-top:12px;overflow-x:auto"><table class="tbl"><tr><th>When</th><th>Result</th><th>What ran</th><th>Customer</th><th class="num">Time taken</th><th class="num">Model calls</th><th class="num">Cost</th><th>Error</th></tr>
      ${d.runs.length ? d.runs.map(r => `<tr><td>${when(r.started_at)}</td><td>${r.status === 'failed' ? '<b class="err">Failed</b>' : 'Worked'}</td><td>${esc(KIND[r.kind] || r.kind)}${r.study_id ? `<br><span class="note">study ${esc(r.study_id.slice(0, 8))}</span>` : ''}</td>
        <td>${esc(r.owner_email || 'n/a')}</td><td class="num">${(r.duration_ms / 1000).toFixed(1)} s</td><td class="num">${r.calls}</td><td class="num">${usd(r.cost_usd)}</td><td>${r.error ? `<span class="err">${esc(r.error)}</span>` : ''}</td></tr>`).join('')
        : '<tr><td colspan="8" class="note">No runs recorded yet.</td></tr>'}</table></div>
  </section>`;
}

const FLAG_KIND = { ask: 'Follow-up question', study_text: 'Study set-up text', shopper: 'Real shopper answer' };

function kpi(v, label, bad = false) {
  return `<div class="card"><div class="kpi"><span class="big"${bad ? ' style="color:#c0362c"' : ''}>${Number(v).toLocaleString()}</span><span class="ci">${label}</span></div></div>`;
}

function dayChart(runs) {
  const days = Array.from({ length: 14 }, (_, i) => { const t = new Date(); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() - 13 + i); return t; });
  const counts = days.map(t => { const end = +t + 864e5, rs = runs.filter(r => { const s = Date.parse(r.started_at); return s >= +t && s < end; });
    return { ok: rs.filter(r => r.status !== 'failed').length, bad: rs.filter(r => r.status === 'failed').length }; });
  const max = Math.max(1, ...counts.map(c => c.ok + c.bad));
  return `<div class="adm-bars">${counts.map((c, i) => `<div class="adm-day" title="${days[i].toLocaleDateString()}: ${c.ok} worked, ${c.bad} failed">
      <i style="height:${(c.ok / max) * 100}%;background:#171717"></i><i style="height:${(c.bad / max) * 100}%;background:#c0362c"></i></div>`).join('')}</div>
    <div class="adm-days">${days.map((t, i) => `<span>${i % 2 ? '' : t.getDate() + '/' + (t.getMonth() + 1)}</span>`).join('')}</div>
    <p class="note" style="margin-top:6px">Busiest day: ${max} runs.</p>`;
}

function costBars(customers) {
  const top = [...customers].sort((a, b) => b.cost_pkr - a.cost_pkr).slice(0, 6).filter(c => c.cost_pkr > 0);
  if (!top.length) return '<p class="note">No AI cost yet.</p>';
  const max = top[0].cost_pkr;
  return top.map(c => `<div class="hrow"><span title="${esc(c.email || c.uid)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc((c.email || c.uid).split('@')[0])}</span>
    <div class="track"><i style="width:${(c.cost_pkr / max) * 100}%;background:#171717"></i></div><span class="v">${rs(c.cost_pkr)}</span></div>`).join('');
}

function stepBars(runs) {
  const by = Object.keys(KIND).map(k => ({ k, ok: runs.filter(r => r.kind === k && r.status !== 'failed').length, bad: runs.filter(r => r.kind === k && r.status === 'failed').length })).filter(x => x.ok + x.bad);
  if (!by.length) return '<p class="note">No runs recorded yet.</p>';
  const max = Math.max(...by.map(x => x.ok + x.bad));
  return by.map(x => `<div class="hrow"><span>${esc(KIND[x.k])}</span><div class="track"><i style="width:${(x.ok / max) * 100}%;background:#171717"></i><i style="width:${(x.bad / max) * 100}%;background:#c0362c"></i></div>
    <span class="v">${x.ok + x.bad}${x.bad ? ` <span class="err">(${x.bad})</span>` : ''}</span></div>`).join('');
}
