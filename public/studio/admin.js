// Owner admin page (#/admin): who signed up, what each customer used and cost, failed runs,
// and the latest daily health check from the scheduled n8n workflow. The API refuses anyone
// who is not the owner, so this page only renders what that API returns.
import { state, esc, $, api } from './core.js';

const KIND = { fieldwork: 'Interviews (fieldwork batch)', analyse: 'Analysis', ask: 'Follow-up question', shopper: 'Real shopper scored', compare: 'Real-shopper comparison' };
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
    <p class="lede">Everyone who has signed up, what they used, what their AI calls cost, and every run that failed. Costs come from the model provider's own figures for each call; rupees use an estimated rate of Rs ${rate} per US dollar.</p>
    <div class="grid4 section" style="margin-top:18px">
      ${kpi(t.customers, 'customers signed up')}${kpi(t.studies, 'studies run')}${kpi(t.runs_7d, 'runs in the last 7 days')}${kpi(t.failed_7d, 'failed runs in the last 7 days', t.failed_7d > 0)}
    </div>
    <p class="note" style="margin-top:10px">Total AI cost so far: <b>${usd(t.cost_usd)}</b> (about ${rs(t.cost_usd * rate)}, estimate).</p>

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
