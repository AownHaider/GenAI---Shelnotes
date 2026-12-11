'use strict';
function reportList(title, items = []) {
  return `<details class="finding"><summary>${escape(title)} · ${items.length}</summary><div><ul>${items.map(item => `<li>${escape(item)}</li>`).join('')}</ul></div></details>`;
}
function evidenceList(items = []) {
  return items.length
    ? `<ul class="evidence-list">${items.map(item => `<li>${escape(item)}</li>`).join('')}</ul>`
    : '<p>No observations available.</p>';
}
function canOpenChat(study) { return !!focusShoppers(study).length && (!(study.variants?.length > 1) || !!study.multi_design_comparison); }
function findingsEvidence(study) {
  const c = study.report.comparison, e = study.report.extraction;
  return {
    agreements:{title:'What landed',body:evidenceList(c.agreements)},
    disagreements:{title:'What needs attention',body:evidenceList(c.disagreements)},
    suggested_revisions:{title:'Ideas to try',body:evidenceList(c.suggested_revisions)},
    extraction:{title:'What the AI saw',body:`<div class="visible-cue-groups">${[
      ['Visible claims', e.visible_claims],
      ['Prominent text', e.prominent_text],
      ['Design cues', e.design_cues],
      ['Unclear details', e.unclear_details]
    ].filter(([, items]) => items?.length).map(([label, items]) => `
      <section><h3>${label}</h3>${evidenceList(items)}</section>`
    ).join('') || '<p>No visible cues were recorded.</p>'}</div>`}
  };
}
function average(study,key) {
  const values=focusShoppers(study).map(r=>r[key+'_score']).filter(Number.isFinite);
  return values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
}
function scorePlot(study,label) {
  const key=label.toLowerCase(), avg=average(study,key);
  return `<article class="score-card"><header>${label}<strong>${avg===null?'—':avg.toFixed(1)}<small> / 5</small></strong></header><div class="score-track">${study.report.persona_results.map((r,i)=>r.status==='completed' && Number.isFinite(r[key+'_score']) ? `<button style="--position:${(r[key+'_score']-1)*25}%;--row:${i}" data-action="open-response" data-index="${i}" aria-label="${escape(r.persona_name)} ${label} ${r[key+'_score']} out of 5" title="${escape(r.persona_name)} · ${r[key+'_score']}/5">${blob(r.persona_id)}</button>`:'').join('')}</div><div class="scale"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></div></article>`;
}
function renderFindings(study) {
  const state=focusState(study);
  const nav=`<div class="findings-nav" role="group" aria-label="Explore findings">${[['overview','Overview'],['chat','Talk to the panel'],['human','Human comparison']].map(([id,label])=>`<button class="button ${state.view===id?'dark':'outline'}" data-action="findings-view" data-view="${id}" aria-pressed="${state.view===id}">${label}</button>`).join('')}</div>`;
  if(state.view==='chat') return nav+(canOpenChat(study)?renderFocusGroup(study):'<p class="notice">Complete the panel and any design vote to start a conversation.</p>');
  if(state.view==='human') return nav+renderHumanComparison(designView(study));
  return nav+(study.variants?.length>1?renderScoreboard(study):'')+renderDesignFindings(designView(study));
}
function renderScoreboard(study) {
  return `<div class="design-choices">${study.variants.map(v=>`<button class="design-choice" data-action="switch-design" data-variant="${v.id}" aria-pressed="${selectedDesign(study)?.id===v.id}">${thumbnail({src:v.image_data_url},v.label)}<strong>${escape(v.label)}</strong><span>${study.multi_design_comparison ? (study.multi_design_comparison.vote_counts[v.id]||0)+' panel votes' : escape(v.status)}</span></button>`).join('')}</div>${study.multi_design_comparison?`<details class="finding"><summary>Design vote details</summary><div><p>${escape(study.multi_design_comparison.executive_verdict)}</p>${study.multi_design_comparison.persona_votes.map(v=>`<p><strong>${escape(v.persona_name)} · ${v.winning_variant_id}</strong> ${escape(v.reason)}</p>`).join('')}</div></details>`:'<button class="button outline" data-action="run-panel">Continue evaluations and vote</button>'}`;
}
function renderDesignFindings(study) {
  if(study.status==='running'||submitting.has(study.id)) return renderProgress(study);
  if(!study.report) return `<div class="report-empty"><p>${escape(study.error||'Run the panel to see your findings.')}</p><button class="button dark" data-action="run-panel">Run panel</button></div>`;
  const {report} = study;
  const {comparison} = report;
  const insights = [
    ['agreements', 'What landed'],
    ['disagreements', 'Needs attention'],
    ['suggested_revisions', 'Ideas to try']
  ];
  const canAsk = canOpenChat(route().study);
  return `<div class="findings-overview">
    <div class="findings-heading"><div>
      <h2>Panel findings</h2>
      <p>${report.completed_count} simulated shoppers${report.failed_count ? ` · ${report.failed_count} failed` : ''}</p>
    </div></div>
    ${study.error || report.comparison_error ? `<p class="notice">${escape(study.error || report.comparison_error)}</p>${retryButton()}` : ''}
    <div class="overview-grid">
      <aside class="pack-card">
        ${packPreview(study.image,'Study packaging')}
        <strong>Intended message</strong><p>${escape(study.intent)}</p>
        <button class="button outline" data-action="findings-evidence" data-topic="extraction" aria-haspopup="dialog">Inspect visible cues</button>
      </aside>
      <div class="insight-stack">
        ${comparison.intent_vs_perception_summary ? `<p class="findings-synthesis">${escape(comparison.intent_vs_perception_summary)}</p>` : ''}
        ${insights.map(([key, label]) => `<button class="insight" data-action="findings-evidence" data-topic="${key}" aria-haspopup="dialog">
          <span><strong>${label}</strong><span class="clamp">${escape(comparison[key]?.[0] || 'No observations available.')}</span></span>
        </button>`).join('')}
      </div>
    </div>
    <div class="score-grid">${ratings.map(r => scorePlot(study,r)).join('')}</div>
    <p class="field-note">Each colored marker is a simulated shopper. Select one to explore their reasoning.</p>
    <h3 class="subheading">Notes from the panel</h3>
    <div class="report-notes">${report.persona_results.map((result, index) => renderPanelNote(result, index, canAsk)).join('')}</div>
  </div>`;
}

function renderPanelNote(result, index, canAsk) {
  const name = escape(result.persona_name);
  const preview = `<small>${blob(result.persona_id)} ${name}</small>
    <span class="clamp">${escape(result.caught_eye || result.error_message || 'Evaluation unavailable.')}</span>`;
  if (result.status !== 'completed') return `<article class="sticky">${preview}${retryButton()}</article>`;
  return `<article class="sticky panel-note">
    <button type="button" class="panel-note-details" data-action="open-response" data-index="${index}"
      aria-haspopup="dialog" aria-label="Open notes from ${name}">${preview}</button>
    ${canAsk ? `<button type="button" class="button outline panel-note-ask" data-action="ask-persona"
      data-target="${escape(result.persona_id)}" aria-label="Ask about this, ${name}">Ask about this</button>` : ''}
  </article>`;
}

function renderFocusGroup(study) {
  const state=focusState(study), completed=focusShoppers(study);
  const turns=(study.focus_group_turns||[]).filter(t=>state.target==='all'||t.replies.some(r=>r.persona_id===state.target));
  const name=completed.find(r=>r.persona_id===state.target)?.persona_name||'the panel';
  return `<section id="focus-group" class="chat-room"><div class="findings-heading"><div><h2>Talk to ${escape(name)}</h2></div><button class="button outline" data-action="focus-target" data-target="all" ${state.sending?'disabled':''} aria-pressed="${state.target==='all'}">Everyone</button></div><div class="chat-cast">${completed.map((r,i)=>`<button style="--i:${i}" class="chat-person ${state.sending&&(state.target==='all'||state.target===r.persona_id)?'responding':''}" data-action="focus-target" data-target="${escape(r.persona_id)}" aria-pressed="${state.target===r.persona_id}" ${state.sending?'disabled':''}>${blob(r.persona_id)}<strong>${escape(r.persona_name)}</strong><small>${escape(study.profiles.find(p=>p.id===r.persona_id)?.role||'')}</small></button>`).join('')}</div><div class="chat-log" tabindex="0" aria-label="Conversation" ${turns.length || state.sending ? '' : 'hidden'}>${turns.length?turns.map(t=>`<div class="founder-message"><small>You · ${escape(t.target_label)}</small><p>${escape(t.question)}</p></div>${t.replies.filter(r=>state.target==='all'||r.persona_id===state.target).map(r=>`<article class="chat-reply">${blob(r.persona_id)}<div><strong>${escape(r.persona_name)}</strong><p>${escape(r.response)}</p>${r.visual_cue_referenced?`<details><summary>Packaging cue</summary><p>${escape(r.visual_cue_referenced)}</p></details>`:''}</div></article>`).join('')}`).join(''):''}${state.sending?`<div class="pending" role="status">Considering your question<span>•••</span></div>`:''}</div><form id="focus-group-form"><div id="focus-suggestions">${renderFocusSuggestions(study)}</div><label for="focus-question">Ask ${escape(name)}</label><div class="chat-compose"><textarea id="focus-question" required maxlength="500" rows="2" placeholder="What made you feel that way?" ${state.sending?'disabled':''}>${escape(state.question)}</textarea><button class="button dark" ${state.sending?'disabled':''}>${state.sending?'Thinking…':'Send'}</button></div>${state.error?`<p class="notice" role="alert">${escape(state.error)}</p>`:''}</form></section>`;
}
function humanGap(study,key) {
  const ai=average(study,key), human=study.humanRatings?.['avg_'+key];
  if(ai===null||!Number.isFinite(human)) return 'Collect both panel and human ratings to compare.';
  const gap=human-ai;
  return `${key[0].toUpperCase()+key.slice(1)} · Human average is ${Math.abs(gap).toFixed(1)} points ${gap<0?'lower':'higher'} than the simulated panel on a 1–5 scale.`;
}
function renderHumanComparison(study) {
  const human=study.humanRatings, count=human?.participant_count||0;
  const summary=study.humanComparisonCurrent?study.humanComparison:null;
  return `<section class="human-chart"><div class="findings-heading"><div><h2>Two perspectives. One pack.</h2><p>${focusShoppers(study).length} simulated shoppers · ${count} human participant${count===1?'':'s'}</p></div><button class="button outline" data-action="copy-test-link" ${selectedDesign(study)?`data-variant="${selectedDesign(study).id}"`:''}>Invite participants</button></div><div class="comparison-legend"><span>● Simulated panel</span><span>◇ Human respondents</span></div>${count?`<div class="human-metrics">${ratings.map((label,i)=>{const key=label.toLowerCase(),a=average(study,key),h=human['avg_'+key];return `<button data-action="human-metric" data-metric="${key}" aria-pressed="${i===0}"><header><strong>${label}</strong><span>${a===null?'—':a.toFixed(1)} / ${Number.isFinite(h)?h.toFixed(1):'—'}</span></header><div class="comparison-track">${a===null?'':`<i style="left:${(a-1)*25}%" class="ai-marker"></i>`}${Number.isFinite(h)?`<i style="left:${(h-1)*25}%" class="human-marker"></i>`:''}</div><div class="scale"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></div></button>`}).join('')}</div><p class="human-gap" aria-live="polite">${humanGap(study,'clarity')}</p>`:'<div class="report-empty"><p>Your human perspective starts here. Share the test link, then refresh to see their ratings alongside your panel.</p></div>'}${summary?`<div class="theme-grid">${summary.themes.map(t=>`<details class="theme-card"><summary>${escape(t.theme)} <small>${t.count} mentions</small></summary><blockquote>${escape(t.sample_quote)}</blockquote></details>`).join('')}</div><p class="field-note">Themes cover ${summary.themed_response_count} responses. Averages use ${count}.</p>${reportList('Shared observations',summary.ai_vs_human_agreements)}${reportList('Different perspectives',summary.ai_vs_human_differences)}`:count?'<p class="field-note">Refresh to generate themes from the saved human responses.</p>':''}<div class="paper-actions"><button class="button dark" data-action="refresh-human" ${refreshingHuman.has(study.id)?'disabled':''}>${refreshingHuman.has(study.id)?'Refreshing…':'Refresh comparison'}</button></div></section>`;
}
