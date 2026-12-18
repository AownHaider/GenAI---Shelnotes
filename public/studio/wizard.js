import { state, esc, pct, $, $$, api, getMeta, go, toast, blob, SEG_COLORS, loadImage, toDataUrl } from './core.js';
import { shareBar } from './charts.js';

const STEPS = ['Market', 'Product', 'Objective', 'Designs & claims', 'Audience', 'Review'];
// Unfinished studies are kept as drafts in this browser (without images, which are too large to store).
const DRAFTS = 'shelfnotes.drafts.v1';
let W = null;

// Example text shown in empty fields, matched to the chosen category.
const EXAMPLES = {
  snacks: { product: 'After Hours Protein Bar', title: 'After Hours bar: packaging v1', message: 'A high-protein bar with no added sugar, for a guilt-free late-night snack', claims: ['20g protein', 'No added sugar', 'Made with real dates'], competitors: 'Snickers Protein, local granola bars' },
  beverages: { product: 'Sunrise Mango Juice', title: 'Sunrise juice: new label', message: 'Real mango juice with nothing artificial, the refreshing choice for the whole family', claims: ['100% real fruit', 'No added sugar', 'Source of vitamin C'], competitors: 'Nestle Fruita Vitals, Shezan' },
  personal_care: { product: 'Clearline Anti-Dandruff Shampoo', title: 'Clearline shampoo: packaging refresh', message: 'Visibly reduces dandruff from the first wash while staying gentle on the scalp', claims: ['Up to 100% dandruff free', 'Gentle for daily use', 'With natural tea tree'], competitors: 'Head & Shoulders, Sunsilk' },
  household: { product: 'Sparkle Dishwash Liquid', title: 'Sparkle dishwash: packaging v1', message: 'Cuts through grease in one wipe, so a small bottle lasts longer', claims: ['Removes grease in one wipe', 'Lasts 2x longer', 'Gentle on hands'], competitors: 'Lemon Max, Vim' },
  other: { product: 'Your product name', title: 'Product: packaging v1', message: 'The one thing you want shoppers to take away from the packaging', claims: ['Your main claim', 'A second claim', 'A third claim'], competitors: 'Your main competitors' },
};
const ex = () => EXAMPLES[W.category] || EXAMPLES.other;

// The same limits the server applies (service.ts), so mistakes show up on the step where they are made.
const MAX = { title: 80, product: 80, message: 400, claim: 140, competitors: 400, label: 60 };
const MAX_FILE = 25 * 1024 * 1024, MAX_IMAGE = 880_000, MIN_SIDE = 120;
const money = (v, cur) => `${cur} ${Number.isFinite(Number(v)) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }) : v}`;
/** Reads a typed price: a plain number, optionally with the currency, Rs or $ and thousands commas
 *  (1,200 or 1,00,000). Scientific notation, other letters and more than two decimals are refused. */
export function parsePrice(raw, cur) {
  let s = String(raw ?? '').trim().replace(new RegExp('^(' + [cur, 'Rs\\.?', 'Rp', 'Tk', 'E£', '[$₹৳£€]'].filter(Boolean).join('|') + ')\\s*', 'i'), '').trim();
  if (/^\d{1,3}(,\d{2,3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Number(s);
}
function priceError(raw, mk) {
  if (!String(raw ?? '').trim()) return 'Enter a shelf price, or tick "Judge the packaging without a price".';
  const v = parsePrice(raw, mk?.currency);
  if (!Number.isFinite(v)) return `Enter the price as a plain number, for example ${mk ? money(mk.price_max / 400, mk.currency) : '250'}.`;
  if (mk && (v < mk.price_min || v > mk.price_max)) return `Enter a shelf price between ${money(mk.price_min, mk.currency)} and ${money(mk.price_max, mk.currency)}.`;
  return '';
}

function fresh() {
  return { step: 0, title: '', product_name: '', category: 'snacks', price: '', price_shown: true, channels: ['supermarket'], market: '', objective: 'communication',
    intended_message: '', claims: ['', ''], competitors: '', designs: [], audience: {}, n_per_design: 60, parent_id: null, draft_id: null };
}
export function listDrafts() {
  try { return Object.values(JSON.parse(localStorage.getItem(DRAFTS) || '{}')).sort((a, b) => b.saved_at.localeCompare(a.saved_at)); } catch { return []; }
}
export function removeDraft(id) {
  try { const all = JSON.parse(localStorage.getItem(DRAFTS) || '{}'); delete all[id]; localStorage.setItem(DRAFTS, JSON.stringify(all)); } catch { /* ignore */ }
}
const hasContent = w => !!(w.market || w.title?.trim() || w.product_name?.trim() || w.intended_message?.trim() || w.claims.some(c => c.trim()));
const save = () => {
  if (!W || !hasContent(W)) return;
  try {
    const all = JSON.parse(localStorage.getItem(DRAFTS) || '{}');
    if (!W.draft_id) { W.draft_id = Math.random().toString(36).slice(2, 10); history.replaceState(null, '', '#/new?draft=' + W.draft_id); }
    all[W.draft_id] = { ...W, designs: [], saved_at: new Date().toISOString() };
    localStorage.setItem(DRAFTS, JSON.stringify(all));
  } catch { /* quota */ }
};

export async function wizardView(main, from, draftId) {
  const meta = await getMeta();
  // The plan sets the most consumers per design; load it before the slider is drawn.
  if (!state.me) { try { state.me = await api('/api/v2/me'); } catch { /* fall back to the smallest plan */ } }
  // "New study" always starts empty; an unfinished one stays in Your studies as a draft.
  const draft = draftId && listDrafts().find(d => d.draft_id === draftId);
  if (draft) { if (W?.draft_id !== draftId) W = { ...fresh(), ...draft, designs: [] }; }
  else W = fresh();
  if (from) {
    // iterate: prefill from an existing study (same seed/population)
    const prev = await api('/api/v2/studies/' + from);
    const c = prev.study.config;
    W = { ...fresh(), title: prev.study.title + ' v' + (prev.study.version + 1), product_name: c.product_name, category: c.category, price: c.price_shown === false ? '' : c.price, price_shown: c.price_shown !== false, channels: c.channels?.length ? c.channels : [c.channel],
      market: c.market, objective: prev.study.objective, intended_message: c.intended_message, claims: c.claims.map(x => x.text), competitors: (c.competitors || []).join(', '),
      audience: prev.study.audience, n_per_design: prev.study.n_per_design, parent_id: from, step: 3 };
    history.replaceState(null, '', '#/new');
  }
  const markets = {};
  const loadMarket = async code => (markets[code] ??= await (await fetch('/api/v2/markets/' + code)).json());
  let audienceInfo = null;

  const mkt = () => meta.markets.find(x => x.code === W.market);
  const cur = () => mkt()?.currency || '';

  async function draw() {
    if (!W.channels?.length) W.channels = [W.channel || 'supermarket']; // older drafts had one place
    if (W.audience?.segments) delete W.audience.segments; // segments are found by the study, not chosen before it
    if (W.objective === 'redesign') W.objective = 'pick_winner'; // older drafts and iterations
    if (W.objective === 'claims') W.objective = 'communication';
    const m = W.market ? await loadMarket(W.market) : null;
    const limit = state.me?.limits?.max_per_design ?? 50;
    W.n_per_design = Math.min(W.n_per_design, limit);
    const body = [stepMarket, stepProduct, stepObjective, stepDesigns, stepAudience, stepReview][W.step](meta, m, limit);
    main.innerHTML = `<section class="st-page">
      <p class="note">${W.parent_id ? 'Iterate on a study' : 'New study'}</p><h1 class="st-h1" style="font-size:44px">${esc(STEPS[W.step])}</h1>
      <div class="wiz"><ol class="wiz-steps">${STEPS.map((s, i) => `<li class="${i === W.step ? 'on' : i < W.step ? 'done' : ''}"><b>${i + 1}</b>${s}</li>`).join('')}</ol>
      <div>${body}<p class="err" id="wiz-err"></p>
        <div class="wiz-nav"><button class="button outline" data-w="back" ${W.step === 0 ? 'disabled' : ''}>Back</button>
        ${W.step < 5 ? '<button class="button dark" data-w="next">Continue</button>' : `<button class="button dark" data-w="launch">Launch fieldwork</button>`}</div></div></div></section>`;
    if (W.step === 4) void refreshAudience();
  }

  function stepProduct(meta) {
    return `<div class="field"><label for="w-title">Study name</label><input id="w-title" type="text" maxlength="${MAX.title}" value="${esc(W.title)}" placeholder="e.g. ${esc(ex().title)}"></div>
    <div class="grid2"><div class="field"><label for="w-product">Product name</label><input id="w-product" type="text" maxlength="${MAX.product}" value="${esc(W.product_name)}" placeholder="${esc(ex().product)}"></div>
    <div class="field"><label for="w-price">Shelf price (${esc(cur())})</label><input id="w-price" type="text" inputmode="decimal" maxlength="20" autocomplete="off" value="${esc(W.price)}" ${W.price_shown ? '' : 'disabled placeholder="Not shown"'}>
      <label class="check-row" for="w-noprice"><input type="checkbox" id="w-noprice" ${W.price_shown ? '' : 'checked'}><span>Judge the packaging without a price</span></label>
      <small>${W.price_shown ? 'Consumers are told this price, as on a shelf label. Value for money and purchase intent are judged at it.' : 'Consumers are not told a price. They judge whether it looks like good value, and purchase intent tends to come out higher than with a price.'}</small></div></div>
    <div class="label" style="margin:8px 0">Category</div>
    <div class="choice-grid">${meta.categories.map(c => `<button class="choice" data-cat="${c.id}" aria-pressed="${W.category === c.id}"><b>${esc(c.label)}</b>${esc(c.examples)}<span class="note">Typical involvement: ${c.involvement < 0.35 ? 'low' : c.involvement < 0.5 ? 'medium' : 'higher'}</span></button>`).join('')}</div>
    <div class="label" style="margin:18px 0 8px">Where shoppers meet the packaging <span class="note">(choose one or more)</span></div>
    <div class="chips">${meta.channels.map(c => `<button class="chip" data-chan="${c.id}" aria-pressed="${W.channels.includes(c.id)}">${esc(c.label)}</button>`).join('')}</div>
    <p class="note" style="margin-top:8px">Each place gives shoppers a different amount of time, which decides who only glances and who looks closely. With several places, consumers are split evenly between them.</p>`;
  }

  function stepMarket(meta) {
    return `<div class="grid2">${meta.markets.map(mk => `<button class="choice" data-mkt="${mk.code}" aria-pressed="${W.market === mk.code}"><b>${esc(mk.name)}</b>
      <span>${mk.n.toLocaleString()} survey respondents, ${mk.census ? 'weighted to the census' : 'with the survey\'s own weights'}, ${mk.segments.length} value segments</span>
      ${shareBar(mk.segments.map((s, i) => ({ label: s.name, value: s.share, color: SEG_COLORS[i] })))}</button>`).join('')}</div>
      <p class="note" style="margin-top:14px">Markets are the countries in the World Values Survey that pass our quality screen; the Method page explains the rule.${W.market ? ` <a href="#/markets/${W.market}">Explore this market</a>` : ''}</p>`;
  }

  function stepObjective(meta) {
    const help = { communication: 'Upload one design. See whether it gets your message across, which claims are noticed, understood and believed, and how each segment reacts.',
      pick_winner: 'Upload two or three designs, for example your current packaging and a new one. Each consumer sees one design in full, then picks their favourite from all of them.',
      competitor: 'Upload your design and name your main competitor. We find their packaging in open product databases and you confirm the photo. Each consumer sees one pack in full, then picks between yours and theirs.' };
    return `<div class="choice-grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">${meta.objectives.map(o => `<button class="choice" data-obj="${o.id}" aria-pressed="${W.objective === o.id}"><b>${esc(o.label)}</b>${esc(help[o.id] || '')}</button>`).join('')}</div>
    <p class="note" style="margin-top:12px">All three run the same full test: message, claims, segments, need-states and the design analysis. Comparing adds a head-to-head result.</p>`;
  }

  function stepDesigns() {
    const comp = W.objective === 'competitor';
    const max = W.objective === 'pick_winner' || comp ? 3 : 1;
    const names = comp ? ['Your packaging', 'Bullseye competitor', 'Another competitor'] : ['Design A', 'Design B', 'Design C'];
    // Competitor slots: find the pack in the open product databases, or upload it.
    const finder = i => `<div class="design-slot comp-find">${blob(i, 32)}<b>${esc(names[i])}${i === 2 ? ' <span class="note">(optional)</span>' : ''}</b>
      <input type="text" id="cf-brand-${i}" maxlength="60" placeholder="Brand, e.g. Nestle" value="${esc(i === 1 ? (W.competitors.split(',')[0] || '').trim() : '')}">
      <input type="text" id="cf-prod-${i}" maxlength="80" placeholder="Product, e.g. Fitness protein bar">
      <span class="row" style="gap:8px;justify-content:center"><button class="button dark small" data-cfind="${i}">Find their packaging</button><button class="button quiet small" data-dadd="${i}">Upload it</button></span>
      <div id="cf-res-${i}" class="cf-res"></div></div>`;
    return `<div class="label" style="margin-bottom:8px">Packaging design${max > 1 ? 's' : ''} ${W.parent_id && !W.designs.length ? '<span class="note">(upload again: images are not copied between versions)</span>' : ''}</div>
    <div class="designs">${Array.from({ length: max }, (_, i) => { const d = W.designs[i]; if (!d && comp && i > 0) return i <= W.designs.length ? finder(i) : ''; return `<div class="design-slot">${d ? `<img src="${d.image}" alt="Design ${i + 1}"><input type="text" data-dlabel="${i}" maxlength="${MAX.label}" value="${esc(d.label)}">${d.source ? `<a class="note" href="${esc(d.source)}" target="_blank" rel="noopener">Photo source</a>` : ''}<button class="button quiet small" data-drm="${i}">Remove</button>` : `${blob(i, 40)}<button class="button outline small" data-dadd="${i}">Upload ${esc(names[i])}</button><span class="note">PNG, JPEG or WebP, front of the package</span>`}</div>`; }).join('')}</div>
    ${comp ? '<p class="note" style="margin-top:10px">Consumers are not told which pack is yours. Competitor photos come from open product databases (Open Food Facts, Open Beauty Facts, Open Products Facts) or, when those do not have the product, from its own web pages found by a web search. They are used only inside this study.</p>' : ''}
    <div class="field" style="margin-top:20px"><label for="w-msg">The one message ${comp ? 'your' : 'the'} packaging should land</label><textarea id="w-msg" maxlength="${MAX.message}" placeholder="${esc(ex().message)}">${esc(W.intended_message)}</textarea><small>Withheld from consumers. We measure how close their own takeaway comes to this.</small></div>
    <div class="label">Claims on the packaging, most important first</div>
    <div id="claims" style="margin-top:8px">${W.claims.map((c, i) => `<div class="claim-row"><b>${i + 1}</b><input type="text" data-claim="${i}" maxlength="${MAX.claim}" value="${esc(c)}" placeholder="${esc(ex().claims[i] || 'Another claim')}"><button class="button quiet small" data-cup="${i}" aria-label="Move up">↑</button><button class="button quiet small" data-crm="${i}" aria-label="Remove">✕</button></div>`).join('')}</div>
    ${W.claims.length < 6 ? '<button class="button outline small" data-cadd>Add claim</button>' : ''}
    ${comp ? '' : `<div class="field" style="margin-top:18px"><label for="w-comp">Main competitors on the shelf (optional)</label><input id="w-comp" type="text" maxlength="${MAX.competitors}" value="${esc(W.competitors)}" placeholder="e.g. ${esc(ex().competitors)}"><small>Consumers think of these when they judge how different your packaging looks.</small></div>`}`;
  }

  function stepAudience(meta, m, limit) {
    const a = W.audience;
    const chips = (key, opts) => `<div class="chips">${opts.map(([v, l]) => `<button class="chip" data-aud="${key}" data-val="${esc(v)}" aria-pressed="${(a[key] || []).includes(v)}">${esc(l)}</button>`).join('')}</div>`;
    const moe = n => Math.round(196 * Math.sqrt(0.25 / n) * 10) / 10;
    return `<div class="grid2" style="grid-template-columns:1.2fr .8fr"><div>
      <p class="note" style="margin-bottom:14px">Leave everything unselected to test on all adults. Segments and need-states are not chosen here: the study finds them and shows which ones respond best.</p>
      <div class="label">Age</div>${chips('age_bands', ['18-29', '30-44', '45-59', '60+'].map(x => [x, x]))}
      <div class="label" style="margin-top:14px">Sex</div>${chips('sexes', [['female', 'Women'], ['male', 'Men']])}
      <div class="label" style="margin-top:14px">Area</div>${chips('urban', [['urban', 'Urban'], ['rural', 'Rural']])}
      <div class="label" style="margin-top:14px">Region</div>${chips('regions', m.regions.map(r => [r, r]))}
      <div class="label" style="margin-top:14px">Education</div>${chips('education', [['lower', 'Lower'], ['middle', 'Middle'], ['higher', 'Higher']])}
      <div class="label" style="margin-top:14px">Household income</div>${chips('income', [['low', 'Low'], ['middle', 'Middle'], ['high', 'High']])}
      <div class="field" style="margin-top:18px"><label for="w-n">Consumers per design: <b id="w-nv">${W.n_per_design}</b></label><input id="w-n" type="range" min="20" max="${limit}" step="10" value="${W.n_per_design}">
      <small>About ±<span id="w-moe">${moe(W.n_per_design)}</span> points of margin on a percentage, per design. Your plan allows up to ${limit}${limit < 200 ? ' (<a href="#/pricing">Pro allows 200</a>)' : ''}.</small></div>
    </div><div><div class="card aud-box" id="aud-box"><p class="note">Calculating audience…</p></div></div></div>`;
  }

  async function refreshAudience() {
    const box = $('#aud-box'); if (!box) return;
    try {
      const m = await loadMarket(W.market);
      audienceInfo = await (await fetch(`/api/v2/markets/${W.market}/audience`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(W.audience) })).json();
      box.innerHTML = `<div class="label">Your audience</div><div class="kpi"><span class="big">${pct(audienceInfo.share_of_market)}</span><span class="ci">of ${esc(m.name)}'s adults · ${audienceInfo.available} synthetic consumers available</span></div>
        <div class="label" style="margin-top:14px">Segment mix</div>${shareBar(m.segments.map((s, i) => ({ label: s.name, value: audienceInfo.by_segment[i] || 0, color: SEG_COLORS[i] })))}
        ${audienceInfo.available < 20 ? '<p class="err" style="margin-top:10px">Too narrow: loosen the filters.</p>' : ''}`;
    } catch { box.innerHTML = '<p class="err">Could not size the audience.</p>'; }
  }

  function audienceLabel(m) {
    const a = W.audience, parts = [];
    if (a.age_bands?.length) parts.push('aged ' + a.age_bands.join(', '));
    if (a.sexes?.length === 1) parts.push(a.sexes[0] === 'female' ? 'women' : 'men');
    if (a.urban?.length === 1) parts.push(a.urban[0]);
    if (a.regions?.length) parts.push(a.regions.join(', '));
    if (a.education?.length) parts.push(a.education.join('/') + ' education');
    if (a.income?.length) parts.push(a.income.join('/') + ' income');
    return parts.length ? parts.join(' · ') : 'All adults in ' + m.name;
  }

  function stepReview(meta, m) {
    const nD = W.designs.length || 1, total = W.n_per_design * nD;
    const cat = meta.categories.find(c => c.id === W.category);
    return `<div class="grid2"><div class="card stack">
      <div><div class="label">Product</div>${esc(W.product_name)} · ${esc(cat?.label)} · ${W.price_shown ? esc(money(Number.isFinite(parsePrice(W.price, cur())) ? parsePrice(W.price, cur()) : W.price, cur())) : 'no price shown'} · ${W.channels.map(id => esc(meta.channels.find(c => c.id === id)?.label || id)).join(', ')}</div>
      <div><div class="label">Objective</div>${esc(meta.objectives.find(o => o.id === W.objective)?.label)}</div>
      <div><div class="label">Intended message</div>${esc(W.intended_message)}</div>
      <div><div class="label">Claims</div>${W.claims.filter(Boolean).map((c, i) => `${i + 1}. ${esc(c)}`).join('<br>')}</div>
      <div><div class="label">Audience</div>${esc(audienceLabel(m))}</div>
      <div class="row">${W.designs.map(d => `<img src="${d.image}" alt="" style="height:70px;border-radius:8px">`).join('')}</div></div>
      <div class="card stack"><div class="label">Fieldwork plan</div>
      <p>${total} synthetic consumers from ${esc(m.name)} (${W.n_per_design} per design), sampled in proportion to the segments.</p>
      <ol class="note" style="padding-left:18px"><li>Each consumer is grounded in their own survey answers and the local shopping context.</li>
      <li>They meet the packaging at their processing depth: a 2 to 3 second glance at a low-resolution view, or a closer look.</li>
      <li>Unprompted: first noticed, recall, takeaway, appeal, clarity, distinctiveness, value, purchase intent.</li>
      <li>Prompted: each claim noticed, understood and believed; a means-end ladder; benefit importance${nD > 1 ? '; forced choice between designs' : ''}.</li>
      <li>Free-text answers are scored on 1 to 5 scales by semantic similarity rating, then analysed with bootstrap intervals.</li></ol>
      <p class="note">About ${total * 2} model calls · runs in roughly ${Math.max(1, Math.round(total / 30))} to ${Math.max(2, Math.round(total / 15))} minutes.</p></div></div>`;
  }

  function collect() {
    const v = id => $(id)?.value;
    if ($('#w-title')) { W.title = v('#w-title'); W.product_name = v('#w-product'); W.price = v('#w-price'); W.price_shown = !$('#w-noprice')?.checked; }
    if ($('#w-msg')) {
      W.intended_message = v('#w-msg'); if ($('#w-comp')) W.competitors = v('#w-comp');
      $$('[data-claim]').forEach(el => (W.claims[+el.dataset.claim] = el.value));
      $$('[data-dlabel]').forEach(el => { if (W.designs[+el.dataset.dlabel]) W.designs[+el.dataset.dlabel].label = el.value; });
    }
    save();
  }

  function validate() {
    const e = [];
    if (W.step === 0 && !W.market) e.push('Choose a market.');
    if (W.step === 1) {
      if (!W.product_name?.trim()) e.push('Enter the product name.');
      if (W.price_shown) { const pe = priceError(W.price, mkt()); if (pe) e.push(pe); }
    }
    if (W.step === 3) {
      const need = W.objective === 'pick_winner' || W.objective === 'competitor' ? 2 : 1;
      if (W.objective === 'competitor' && (W.designs[0]?.competitor || !W.designs.some(x => x.competitor))) e.push('Add your packaging first, then at least one competitor\'s packaging.');
      else if (W.designs.length < need) e.push(need > 1 ? 'Upload at least two designs to compare.' : 'Upload your design.');
      if (!W.intended_message?.trim()) e.push('Write the intended message.');
      const claims = W.claims.map(c => c.trim()).filter(Boolean);
      if (!claims.length) e.push('Add at least one claim.');
      const dup = claims.find((c, i) => claims.findIndex(x => x.toLowerCase().replace(/\s+/g, ' ') === c.toLowerCase().replace(/\s+/g, ' ')) !== i);
      if (dup) e.push(`The claim "${dup}" is listed twice. Each claim should be different.`);
    }
    if (W.step === 4 && audienceInfo && audienceInfo.available < 20) e.push('The audience is too narrow.');
    $('#wiz-err').textContent = e.join(' ');
    return !e.length;
  }

  main.onclick = async ev => {
    const t = ev.target.closest('button'); if (!t) return;
    const d = t.dataset;
    if (d.cat) { collect(); W.category = d.cat; return draw(); }
    if (d.chan) { collect(); W.channels = W.channels.includes(d.chan) ? (W.channels.length > 1 ? W.channels.filter(x => x !== d.chan) : W.channels) : [...W.channels, d.chan]; return draw(); }
    if (d.mkt) { W.market = d.mkt; W.audience = {}; save(); return draw(); }
    if (d.obj) { W.objective = d.obj; save(); return draw(); }
    if (d.aud) {
      const key = d.aud, val = d.val;
      const cur = W.audience[key] || [];
      W.audience[key] = cur.includes(val) ? cur.filter(x => x !== val) : [...cur, val];
      t.setAttribute('aria-pressed', String(W.audience[key].includes(val))); save(); return refreshAudience();
    }
    if (d.dadd !== undefined) return pickImage(Number(d.dadd));
    if (d.cfind !== undefined) return findCompetitor(Number(d.cfind), t);
    if (d.cuse !== undefined) return useCompetitor(Number(d.cuse), Number(d.k), t);
    if (d.drm !== undefined) { collect(); W.designs.splice(Number(d.drm), 1); return draw(); }
    if (d.cadd !== undefined) { collect(); W.claims.push(''); return draw(); }
    if (d.crm !== undefined) { collect(); W.claims.splice(Number(d.crm), 1); if (!W.claims.length) W.claims.push(''); return draw(); }
    if (d.cup !== undefined) { collect(); const i = Number(d.cup); if (i > 0) [W.claims[i - 1], W.claims[i]] = [W.claims[i], W.claims[i - 1]]; return draw(); }
    if (d.w === 'back') { collect(); W.step--; return draw(); }
    if (d.w === 'toprice') { W.step = 1; save(); return draw(); }
    if (d.w === 'recheck') { $('#wiz-err').textContent = ''; if (await designsLookRight($('[data-w="next"]'))) { W.step++; save(); draw(); } return; }
    if (d.w === 'skipcheck') { W.designs.forEach(x => (x.checked = true)); W.step++; save(); return draw(); }
    if (d.w === 'next') {
      collect(); if (!validate()) return;
      if (W.step === 3 && !(await designsLookRight(t))) return;
      W.step++; save(); draw(); return;
    }
    if (d.w === 'launch') {
      collect();
      // An iterated study starts at the designs step, so its copied price is checked again here.
      const pe = W.price_shown ? priceError(W.price, mkt()) : '';
      if (pe) { $('#wiz-err').innerHTML = esc(pe) + ' <button class="button quiet small" data-w="toprice" style="color:var(--ink)">Change the price</button>'; return; }
      t.disabled = true; t.textContent = 'Building your market…';
      try {
        const m = await loadMarket(W.market);
        const st = await api('/api/v2/studies', {
          title: W.title.trim() || W.product_name, objective: W.objective, market: W.market, product_name: W.product_name, category: W.category, price: W.price_shown ? parsePrice(W.price, cur()) : null, price_shown: W.price_shown, channel: W.channels[0], channels: W.channels,
          intended_message: W.intended_message, claims: W.claims.map(c => c.trim()).filter(Boolean), competitors: W.objective === 'competitor' ? W.designs.filter(x => x.competitor).map(x => x.label.trim()).filter(Boolean) : W.competitors.split(',').map(s => s.trim()).filter(Boolean),
          designs: W.designs.map(x => ({ label: x.label, image: x.image, glance_image: x.glance_image, competitor: !!x.competitor, source: x.source })), audience: W.audience, audience_label: audienceLabel(m),
          n_per_design: W.n_per_design, parent_id: W.parent_id || undefined,
        });
        if (W.draft_id) removeDraft(W.draft_id);
        W = fresh();
        go('#/study/' + st.id + '/fieldwork');
      } catch (e) {
        $('#wiz-err').innerHTML = esc(e.message) + (e.status === 402 ? ' <a href="#/pricing">See pricing</a>' : '');
        if (e.status === 402) state.me = null; // limits may have changed
        t.disabled = false; t.textContent = 'Launch fieldwork';
      }
    }
  };
  main.onchange = ev => { if (ev.target.id === 'w-noprice') { collect(); draw(); } };
  main.oninput = ev => {
    if (ev.target.id === 'w-n') { W.n_per_design = Number(ev.target.value); $('#w-nv').textContent = W.n_per_design; $('#w-moe').textContent = Math.round(196 * Math.sqrt(0.25 / W.n_per_design) * 10) / 10; save(); }
  };

  // Ask the server whether each upload is packaging before moving on. A failed check never blocks.
  async function designsLookRight(btn) {
    const todo = W.designs.filter(x => !x.checked);
    if (!todo.length) return true;
    btn.disabled = true; btn.textContent = 'Checking your designs…';
    try {
      const r = await api('/api/v2/designs/check', { category: W.category, designs: todo.map(x => ({ label: x.label, image: x.glance_image || x.image })) });
      const bad = r.designs.filter(x => !x.ok);
      todo.forEach((x, i) => { if (r.designs[i]?.ok && r.designs[i]?.checked) x.checked = true; });
      if (bad.length) {
        $('#wiz-err').textContent = bad.map(x => `${x.label} does not look like product packaging${x.what ? ` (it looks like ${x.what.replace(/\.$/, '').toLowerCase()})` : ''}.`).join(' ') + ' Upload a photo or design of the front of the package.';
        return false;
      }
      if (r.designs.some(x => !x.checked)) { unchecked(); return false; }
      return true;
    } catch { unchecked(); return false; }
    finally { btn.disabled = false; btn.textContent = 'Continue'; }
  }
  // The AI did not answer: say so, and let the user try again or choose to go on without the check.
  function unchecked() {
    $('#wiz-err').innerHTML = 'We couldn\'t check your images just now. The AI service is busy.<span class="row" style="margin-top:10px;gap:10px"><button class="button outline small" data-w="recheck" style="color:var(--ink)">Check again</button><button class="button quiet small" data-w="skipcheck" style="color:var(--ink)">Continue without checking</button></span>';
  }

  // Competitor packaging: search (n8n workflow "G09 Find competitor packaging"), then the customer confirms a photo.
  const found = {};
  async function findCompetitor(i, btn) {
    const brand = ($(`#cf-brand-${i}`)?.value || '').trim(), product = ($(`#cf-prod-${i}`)?.value || '').trim();
    const out = $(`#cf-res-${i}`);
    if (brand.length < 2) { out.innerHTML = '<p class="note">Enter the competitor\'s brand name.</p>'; return; }
    btn.disabled = true; btn.textContent = 'Searching, up to a minute…';
    try {
      const r = await api('/api/v2/competitors/search', { brand, product, category: W.category, market: W.market });
      found[i] = { brand, product, list: r.candidates || [] };
      out.innerHTML = found[i].list.length
        ? `<p class="note">Is one of these their pack? Choose the one that matches what is on the shelf.</p><div class="cf-grid">${found[i].list.map((c, k) => `<button class="cf-pick" data-cuse="${i}" data-k="${k}"><img src="${esc(c.thumb)}" alt="${esc(c.title)}" loading="lazy" referrerpolicy="no-referrer"><span>${esc(c.title)}</span><span class="note">${esc(c.source)}</span></button>`).join('')}</div>`
        : '<p class="note">We could not find a clear front-of-pack photo of that product in the open product databases or on the web. Check the spelling, try the brand alone, or upload a photo of it.</p>';
    } catch (e) { out.innerHTML = `<p class="note">${esc(e.message || 'The search did not work just now.')} You can upload a photo of their pack instead.</p>`; }
    btn.disabled = false; btn.textContent = 'Search again';
  }
  async function useCompetitor(i, k, btn) {
    const f = found[i], c = f?.list?.[k]; if (!c) return;
    btn.disabled = true;
    try {
      let r = null;
      for (const [url, sig] of [[c.image, c.sig], [c.thumb, c.thumb_sig]]) { try { r = await api('/api/v2/competitors/image', { url, sig }); break; } catch { /* try the smaller photo */ } }
      if (!r) throw new Error('The photo could not be downloaded. Try another one, or upload it yourself.');
      const img = await new Promise((ok, no) => { const x = new Image(); x.onload = () => ok(x); x.onerror = no; x.src = r.image; });
      let image = '';
      for (const [side, q] of [[1024, 0.82], [900, 0.7], [768, 0.6]]) { image = toDataUrl(img, side, q); if (image.length <= MAX_IMAGE) break; }
      collect();
      W.designs[i] = { label: `${f.brand} ${f.product}`.trim().slice(0, 60), image, glance_image: toDataUrl(img, 220, 0.7, 1.2), competitor: true, source: c.page };
      W.designs = W.designs.filter(Boolean);
      draw();
    } catch (e) { btn.disabled = false; toast(e.message || 'That photo could not be used.'); }
  }

  function pickImage(i) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp';
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return;
      if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return toast('Upload a PNG, JPEG or WebP image.');
      if (f.size > MAX_FILE) return toast('That image is over 25 MB. Upload a smaller copy.');
      try {
        collect();
        const img = await loadImage(f);
        const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (Math.min(w, h) < MIN_SIDE) return toast(`That image is too small (${w} by ${h} pixels). Use one at least ${MIN_SIDE} pixels on each side.`);
        // Busy photos can come out above the server's size limit at the first quality, so step down until they fit.
        let image = '';
        for (const [side, q] of [[1024, 0.82], [1024, 0.7], [900, 0.62], [768, 0.55]]) { image = toDataUrl(img, side, q); if (image.length <= MAX_IMAGE) break; }
        if (image.length > MAX_IMAGE) return toast('That image could not be made small enough. Try a simpler or smaller copy.');
        const comp = W.objective === 'competitor' && i > 0;
        const names = W.objective === 'competitor' ? ['Your packaging', 'Bullseye competitor', 'Another competitor'] : ['Design A', 'Design B', 'Design C'];
        const brand = comp ? ($(`#cf-brand-${i}`)?.value || '').trim() : '';
        W.designs[i] = { label: W.designs[i]?.label || (brand ? `${brand} ${($(`#cf-prod-${i}`)?.value || '').trim()}`.trim().slice(0, 60) : names[i]), image, glance_image: toDataUrl(img, 220, 0.7, 1.2), ...(comp ? { competitor: true } : {}) };
        W.designs = W.designs.filter(Boolean);
        draw();
      } catch { toast('That image could not be read.'); }
    };
    inp.click();
  }

  await draw();
}
