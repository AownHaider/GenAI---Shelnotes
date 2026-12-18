// Real-shopper test: background (WVS items) -> 5-second exposure -> same questions as synthetic consumers.
import { esc, $, $$, blob } from './core.js';

const id = location.pathname.split('/').filter(Boolean).pop();
const main = $('#main');
const A = { demographics: {}, screener: {}, unaided: {}, claims: [], stated: {}, benefits: {} };
let info, step = 0;
const page = html => { main.innerHTML = `<section class="st-page" style="max-width:680px">${html}</section>`; window.scrollTo(0, 0); };

async function start() {
  try { info = await (await fetch('/api/v2/public/studies/' + id)).json(); if (info.error) throw new Error(info.error); }
  catch (e) { return page(`<div class="st-empty"><h2>This survey isn't available</h2><p>${esc(e.message)}</p></div>`); }
  next();
}
const steps = [intro, demographics, screener, ready, unaided, stated, benefits, claims, submit];
function next() { steps[step++](); }

function intro() {
  page(`<div class="st-hero" style="text-align:left;padding-top:10px">${blob(0, 60)}<h1 class="st-h1" style="font-size:40px">Help test a new pack</h1>
    <p class="lede">You'll answer a few questions about yourself, see a product package for <b>5 seconds</b>, and tell us what you noticed and thought. There are no right answers. It's anonymous: we don't ask for your name or email.</p>
    <button class="button dark" id="go" style="margin-top:20px">Start</button></div>`);
  $('#go').onclick = next;
}

function demographics() {
  page(`<p class="eyebrow"><i></i>1 of 4 · About you</p><h2 class="st-h2" style="margin:12px 0 18px">A little about you</h2>
    <div class="grid2"><div class="field"><label for="age">Age</label><input id="age" type="number" inputmode="numeric" min="16" max="100" step="1"></div>
    <div class="field"><label for="sex">Sex</label><select id="sex"><option value="">Choose…</option><option value="female">Female</option><option value="male">Male</option></select></div></div>
    <div class="field"><label for="region">${esc(info.region_label || 'Region')}</label><select id="region"><option value="">Choose…</option>${info.regions.map(r => `<option>${esc(r)}</option>`).join('')}</select></div>
    <div class="grid2"><div class="field"><label for="urban">Where you live</label><select id="urban"><option value="">Choose…</option><option value="urban">City or town</option><option value="rural">Village / rural area</option></select></div>
    <div class="field"><label for="edu">Education</label><select id="edu"><option value="">Choose…</option>${['lower', 'middle', 'higher'].map(k => `<option value="${k}">${esc(info.education_labels?.[k] || k)}</option>`).join('')}</select></div></div>
    <p class="err" id="err"></p><button class="button dark" id="go">Continue</button>`);
  $('#go').onclick = () => {
    A.demographics = { age: Number($('#age').value), sex: $('#sex').value, region: $('#region').value, urban: $('#urban').value, education: $('#edu').value };
    if (!$('#age').value || !A.demographics.sex) { $('#err').textContent = 'Please add your age and sex.'; return; }
    if (!Number.isInteger(A.demographics.age) || A.demographics.age < 16 || A.demographics.age > 100) { $('#err').textContent = 'Please enter your age in years, from 16 to 100.'; return; }
    next();
  };
}

function screener() {
  const q = info.screener;
  page(`<p class="eyebrow"><i></i>2 of 4 · Your views</p><h2 class="st-h2" style="margin:12px 0 6px">How you see things</h2><p class="note" style="margin-bottom:18px">${q.length} quick questions from the World Values Survey. If one doesn't fit your life, choose Not applicable.</p>
    ${q.map((it, i) => `<div class="card" style="margin-bottom:12px;padding:16px"><div class="label" style="font-weight:500;font-size:14px;margin-bottom:10px">${i + 1}. ${esc(it.text.replace(/\s*\(1 .*\)$/, ''))}</div>
      ${it.options ? `<div class="chips">${it.options.map((o, j) => `<button class="chip" data-q="${it.code}" data-v="${it.scale[0] + j}">${esc(o)}</button>`).join('')}</div>`
        : `<div class="chips">${Array.from({ length: it.scale[1] - it.scale[0] + 1 }, (_, j) => `<button class="chip" data-q="${it.code}" data-v="${it.scale[0] + j}">${it.scale[0] + j}</button>`).join('')}</div><p class="note" style="margin-top:6px">${esc((it.text.match(/\((1 .*)\)$/) || [])[1] || '')}</p>`}
      <div class="chips" style="margin-top:8px"><button class="chip" data-q="${it.code}" data-v="na">Not applicable to me</button></div></div>`).join('')}
    <p class="err" id="err"></p><button class="button dark" id="go">Continue</button>`);
  main.onclick = e => { const c = e.target.closest('[data-q]'); if (!c) return; A.screener[c.dataset.q] = c.dataset.v === 'na' ? null : Number(c.dataset.v); $$(`[data-q="${c.dataset.q}"]`).forEach(b => b.setAttribute('aria-pressed', String(b === c))); };
  $('#go').onclick = () => {
    const n = Object.keys(A.screener).length, real = Object.values(A.screener).filter(v => v !== null).length;
    if (n < q.length) { $('#err').textContent = `Please answer every question, or choose Not applicable (${n} of ${q.length} so far).`; return; }
    if (real < q.length * 0.5) { $('#err').textContent = 'Please answer at least half of the questions so we can match you to a group.'; return; }
    main.onclick = null; next();
  };
}

function ready() {
  page(`<p class="eyebrow"><i></i>3 of 4 · The packaging</p><h2 class="st-h2" style="margin:12px 0 10px">Imagine you're shopping</h2>
    <p class="lede">You'll see a package for <b>5 seconds</b>, like passing it on a shelf. Look at it naturally. You won't be able to see it again.</p>
    <button class="button dark" id="go" style="margin-top:18px">Show me the packaging</button>`);
  $('#go').onclick = () => {
    page(`<div style="text-align:center"><img src="${info.design.image}" alt="Product packaging" style="max-width:100%;max-height:70vh;border-radius:12px"><div class="progress" style="margin-top:14px"><span id="bar" style="width:100%;transition:width 5s linear"></span></div></div>`);
    const t0 = performance.now();
    requestAnimationFrame(() => requestAnimationFrame(() => ($('#bar').style.width = '0')));
    setTimeout(() => { A.exposure_ms = Math.round(performance.now() - t0); next(); }, 5000);
  };
}

const ta = (id, label, ph = '') => `<div class="field"><label for="${id}">${label}</label><textarea id="${id}" maxlength="500" style="min-height:60px" placeholder="${esc(ph)}"></textarea></div>`;
function unaided() {
  page(`<p class="eyebrow"><i></i>4 of 4 · What you noticed</p><h2 class="st-h2" style="margin:12px 0 16px">In your own words</h2>
    ${ta('first_noticed', 'What caught your eye first?')}
    ${ta('main_message', 'What is the main thing this packaging is telling you?')}${ta('appeal_text', 'How do you feel about the packaging overall?')}
    ${ta('clarity_text', 'How clear is it what this product is and what it offers you?')}
    ${info.price_shown === false ? ta('value_text', 'Does it look like good value for money? What would you expect to pay?') + ta('purchase_text', 'Would you buy it? Why or why not?')
      : ta('value_text', `It costs ${info.currency} ${info.price}. What do you think of that price?`) + ta('purchase_text', 'Would you buy it at that price? Why or why not?')}
    <p class="err" id="err"></p><button class="button dark" id="go">Continue</button>`);
  $('#go').onclick = () => {
    for (const k of ['first_noticed', 'main_message', 'appeal_text', 'clarity_text', 'value_text', 'purchase_text']) A.unaided[k] = $('#' + k).value.trim();
    if (!A.unaided.main_message || !A.unaided.purchase_text) { $('#err').textContent = 'Please answer at least the main message and whether you would buy it.'; return; }
    next();
  };
}

function scale(name, label, ends) {
  return `<div class="card" style="margin-bottom:12px;padding:16px"><div class="label" style="font-size:14px;font-weight:500;margin-bottom:10px">${label}</div><div class="chips">${[1, 2, 3, 4, 5].map(v => `<button class="chip" data-s="${name}" data-v="${v}">${v}</button>`).join('')}</div><p class="note" style="margin-top:6px">1 = ${ends[0]}, 5 = ${ends[1]}</p></div>`;
}
function stated() {
  page(`<h2 class="st-h2" style="margin:12px 0 16px">Two quick ratings</h2>${scale('purchase_intent', info.price_shown === false ? 'How likely would you be to buy it?' : 'How likely would you be to buy it at that price?', ['definitely not', 'definitely would'])}${scale('appeal', 'How much do you like the packaging?', ['dislike it a lot', 'love it'])}
    <button class="button dark" id="go">Continue</button>`);
  main.onclick = e => { const c = e.target.closest('[data-s]'); if (!c) return; A.stated[c.dataset.s] = Number(c.dataset.v); $$(`[data-s="${c.dataset.s}"]`).forEach(b => b.setAttribute('aria-pressed', String(b === c))); };
  $('#go').onclick = () => { main.onclick = null; next(); };
}

function benefits() {
  const b = info.benefits?.items || [];
  if (!b.length) return next();
  page(`<h2 class="st-h2" style="margin:12px 0 6px">What matters to you</h2><p class="note" style="margin-bottom:16px">When you buy ${esc((info.benefits.category || 'this kind of product').toLowerCase())}, how important is each of these? 1 = not at all, 5 = extremely.</p>
    ${b.map(x => `<div class="card" style="margin-bottom:10px;padding:14px 16px"><div style="font-size:14px;font-weight:500;margin-bottom:8px">${esc(x.label)}</div>
      <div class="chips">${[1, 2, 3, 4, 5].map(v => `<button class="chip" data-bn="${x.id}" data-v="${v}">${v}</button>`).join('')}</div></div>`).join('')}
    <p class="err" id="err"></p><button class="button dark" id="go">Continue</button>`);
  main.onclick = e => { const c = e.target.closest('[data-bn]'); if (!c) return; A.benefits[c.dataset.bn] = Number(c.dataset.v); $$(`[data-bn="${c.dataset.bn}"]`).forEach(x => x.setAttribute('aria-pressed', String(x === c))); };
  $('#go').onclick = () => {
    const n = Object.keys(A.benefits).length;
    if (n < b.length) { $('#err').textContent = `Please rate every item (${n} of ${b.length} so far).`; return; }
    main.onclick = null; next();
  };
}

function claims() {
  page(`<h2 class="st-h2" style="margin:12px 0 6px">The brand's claims</h2><p class="note" style="margin-bottom:16px">The brand says the packaging communicates these. Be honest: it's fine if you didn't notice them.</p>
    ${info.claims.map(c => `<div class="card" style="margin-bottom:12px;padding:16px"><b>“${esc(c.text)}”</b>
      <div class="chips" style="margin:10px 0">${['yes', 'no', 'unsure'].map(v => `<button class="chip" data-c="${c.id}" data-v="${v}">${v === 'yes' ? 'I noticed it' : v === 'no' ? "Didn't notice" : 'Not sure'}</button>`).join('')}</div>
      <input type="text" data-b="${c.id}" maxlength="500" placeholder="Do you believe it? Why?"></div>`).join('')}
    <p class="err" id="err"></p><button class="button dark" id="go">Submit</button>`);
  const noticed = {};
  main.onclick = e => { const c = e.target.closest('[data-c]'); if (!c) return; noticed[c.dataset.c] = c.dataset.v; $$(`[data-c="${c.dataset.c}"]`).forEach(b => b.setAttribute('aria-pressed', String(b === c))); };
  $('#go').onclick = async () => {
    A.claims = info.claims.map(c => ({ claim_id: c.id, noticed: noticed[c.id] || 'unsure', belief_text: $(`[data-b="${c.id}"]`).value }));
    main.onclick = null; $('#go').disabled = true; $('#go').textContent = 'Sending…'; next();
  };
}

async function submit() {
  try {
    const r = await fetch(`/api/v2/public/studies/${id}/responses`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...A, design_id: info.design.id }) });
    const out = await r.json();
    if (!r.ok) throw new Error(out.error || 'Could not submit.');
    page(`<div class="st-hero" style="text-align:left">${blob(0, 70)}<h1 class="st-h1" style="font-size:40px">Thank you!</h1>
      <p class="lede">Based on your answers, the group of shoppers you're closest to is <b>${esc(out.segment.name)}</b> (${out.segment.probability}% match).</p><p class="note" style="margin-top:10px">${esc(out.segment.summary || '')}</p>${out.need_state ? `<p class="lede" style="margin-top:14px">For this kind of product, you shop most like the <b>${esc(out.need_state.name)}</b>.</p>` : ''}</div>`);
  } catch (e) {
    // Answers stay in memory, so the shopper can send them again without starting over.
    page(`<div class="st-empty"><h2>Your answers were not sent yet</h2><p>${esc(e.message)}</p><button class="button dark" id="resend" style="margin-top:14px">Try again</button></div>`);
    $('#resend').onclick = () => { $('#resend').disabled = true; $('#resend').textContent = 'Sending…'; submit(); };
  }
}

start();
