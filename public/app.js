'use strict';

const main = document.querySelector('#main');
const dialog = document.querySelector('#detail-dialog');
const imageInput = document.querySelector('#image-input');
const categories = ['Protein snacks', 'Other snacks', 'Beverages', 'Other packaged goods'];
const questions = [
  'What catches your attention first?',
  'What is the product and its main promise?',
  'What makes that promise feel believable or doubtful?',
  'What would make you consider it or pass it over?'
];
const personas = [
  { id:'sam', name:'Sam', role:'Checks protein first', goal:'Find a snack with enough protein after training.', first:'Looks for grams of protein per serving before reading the flavour.', doubt:'A fitness claim with no number or serving size.' },
  { id:'jules', name:'Jules', role:'Shops for flavour', goal:'Find a satisfying afternoon treat.', first:'Checks the flavour name and whether the food looks appetising.', doubt:'A design that makes taste feel like an afterthought.' },
  { id:'noor', name:'Noor', role:'Looks for good value', goal:'Get a snack that fits a student budget and keeps me going.', first:'Looks for pack size, servings, or a clear reason to spend more.', doubt:'Premium signals with no explanation of what makes it worth it.' },
  { id:'mina', name:'Mina', role:'Reads the ingredients', goal:'Find a snack with ingredients I recognise.', first:'Looks for ingredient cues and where to find the full ingredient list.', doubt:'Health language that says little about what is inside.' },
  { id:'rafa', name:'Rafa', role:'Questions big claims', goal:'Buy something whose claims I can understand and verify.', first:'Checks the exact wording and any visible evidence for it.', doubt:'Badges or broad claims whose meaning is unclear.' }
];
const ratings = ['Clarity', 'Appeal', 'Credibility'];
const submitting = new Set();
let studies = [];
let draft;
let libraryError = '';
let libraryLoading = true;
let detailError = '';
let runError;
let pollTimer;
let requestVersion = 0;
let toastTimer;
let dialogTrigger;
let imageTarget;

function copyPersonas() { return personas.map(persona => ({...persona})); }
function escape(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
}
async function api(path, data) {
  const response = await fetch(path, data === undefined ? {cache:'no-store'} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'ShelfNotes could not reach the server.');
  return result;
}
function fromServer(saved) {
  return {
    ...saved, category:saved.productCategory, intent:saved.intendedMessage,
    image:{src:saved.imageDataUrl}, profiles:saved.personas.map(p => ({
      id:p.id, name:p.name, role:p.focus_area, goal:p.buying_goal,
      first:p.checks_first, doubt:p.reason_for_doubt
    }))
  };
}
function remember(saved) {
  const study = fromServer(saved);
  studies = [study, ...studies.filter(item => item.id !== study.id)]
    .sort((a,b) => b.createdAt.localeCompare(a.createdAt));
  return study;
}

function toast(message) {
  const node = document.querySelector('#toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 3300);
}
function announce(message) { document.querySelector('#announcement').textContent = message; }
function studyUrl(study, tab = 'brief') { return '#study/' + study.id + '/' + tab; }
function route() {
  const parts = location.hash.slice(1).split('/');
  if (parts[0] === 'study') {
    const study = draft?.id === parts[1] ? draft : studies.find(item => item.id === parts[1]);
    return { page:'study', id:parts[1], study, tab:['brief','panel','findings'].includes(parts[2]) ? parts[2] : 'brief' };
  }
  return { page:parts[0] === 'library' ? 'library' : 'home' };
}
function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}
function newStudy() {
  const id = crypto.randomUUID();
  draft = { id, title:'', category:'Protein snacks', intent:'', image:null, profiles:copyPersonas(), report:null };
  navigate(studyUrl(draft));
}
function blob(id, options = {}) {
  const matching = personas.some(persona => persona.id === id) ? id : 'sam';
  return '<span class="blob ' + matching + (options.working ? ' working' : '') + '"' +
    (options.delay ? ' style="--delay:' + options.delay + 's"' : '') + ' aria-hidden="true"><span class="eyes"><i></i><i></i></span></span>';
}
function imageSrc(image) { return image?.src || ''; }
function thumbnail(image, alt) {
  const src = imageSrc(image);
  return src ? '<img src="' + escape(src) + '" alt="' + escape(alt) + '">' : '<span class="empty-pack">No image yet</span>';
}
function packPreview(image, alt) {
  return '<div class="pack-preview"><span class="tape" aria-hidden="true"></span>' + thumbnail(image,alt) + '</div>';
}
function titleOf(study) { return study.title.trim() || 'Untitled study'; }
function renderLibrary(page) {
  const displayed = page ? studies : studies.slice(0,2);
  const ready = studies.filter(s=>s.report).length;
  return `<section class="container library ${page ? 'page' : ''}" id="studies">
    ${page ? `<div class="library-welcome"><div><p class="eyebrow">YOUR RESEARCH SPACE</p><h1>Good ideas deserve<br>a second opinion.</h1><p>Bring a new pack. Revisit a reaction. Find your next direction.</p><button class="button dark" data-action="new-study">Start a study ↗</button></div><div class="library-cast" aria-hidden="true">${personas.slice(0,3).map(p=>blob(p.id)).join('')}<span>Ready when you are.</span></div></div><div class="library-stats"><span><strong>${studies.length}</strong> studies</span><span><strong>${ready}</strong> reports ready</span><span><strong>5</strong> perspectives per panel</span></div>` : ''}
    <div class="section-heading"><div><${page?'h2':'h2'}>${page?'Your studies':'Study library'}</h2><p>${page?'Pick up where you left off.':'Your ideas, explored from different perspectives.'}</p></div>${!page && studies.length>2?'<a class="button outline" href="#library">View all studies →</a>':''}</div>
    ${libraryLoading ? '<p class="notice">Loading studies…</p>' : libraryError
      ? '<p class="notice" role="alert">' + escape(libraryError) + '</p><button class="button outline" data-action="reload-library">Reload library</button>'
      : !studies.length ? '<p class="report-empty">Upload an image of packaging to start.</p>' : ''}
    <div class="library-grid">${displayed.map(study=>{
      const status = {pending:'Pending', running:'Panel running', completed:'Findings ready', partial:'Partial findings', failed:'Failed'}[study.status];
      return `<a href="${studyUrl(study,'findings')}" class="folder-card study-card"><div class="card-topline"><span>${escape(study.category)}</span><span class="study-status ${study.report?'ready':''}">${status}</span></div><div class="folder-thumbnail">${study.image?thumbnail(study.image,''): `<div class="draft-illustration">${blob('mina')}<span>Your next big idea<br>starts here.</span></div>`}</div><h3>${escape(titleOf(study))}</h3><p class="card-intent">${escape(study.intent||'Add your packaging and tell the panel what it should say.')}</p><div class="card-bottom"><span class="mini-panel">${study.profiles.map(p=>blob(p.id)).join('')}</span><span>${study.report?'Explore findings':'Continue study'} ↗</span></div></a>`;
    }).join('')}<button class="folder-card new-folder" data-action="new-study"><div class="new-study-art">${blob('rafa')}<span>+</span></div><h3>A fresh perspective?</h3><span class="meta">Drop a new idea into the mix.</span><span class="new-study-link">Create a study ↗</span></button></div>
  </section>`;
}
function renderHome() {
  return `<section class="minimal-hero container">
    <p class="eyebrow"><span></span> A little perspective goes a long way</p>
    <h1>Meet your next<br><span>first impression.</span></h1>
    <p class="intro">Five different minds. One fresh perspective on your packaging.<br>See what stands out, what lands, and what gets lost.</p>
    <div class="hero-actions"><button class="button dark" data-action="new-study">Try your packaging <span aria-hidden="true">↗</span></button></div>
    <div class="cast-stage" aria-label="Meet the five simulated shoppers">${personas.map((p,i)=>`<a href="#library" class="cast-member cast-${p.id}" style="--i:${i}" aria-label="Meet ${p.name}"><span class="cast-thought">${['Protein per bar?','Sounds delicious.','Worth the price?','What’s inside?','Show me the proof.'][i]}</span>${blob(p.id)}<span class="cast-caption"><strong>${p.name}</strong><span>${p.role}</span></span></a>`).join('')}</div>
    <div class="hero-bottom"><span>Different priorities. More useful questions.</span><span>01 — 05 / Your simulated panel</span></div>
  </section>
  <section class="how-it-works container"><h2>A fresh set of eyes.<br>Without the guesswork.</h2><div class="how-steps"><div><span>01</span><h3>Show your idea</h3><p>Upload a pack and set the message you want to get across.</p></div><div><span>02</span><h3>Meet your panel</h3><p>Edit five shoppers, each with their own priorities.</p></div><div><span>03</span><h3>See what lands</h3><p>Explore individual reactions and the patterns between them.</p></div></div></section>
  ${renderLibrary(false)}`;
}
function renderWorkspace(study, tab) {
  const sections = {brief:'Brief',panel:'Panel',findings:'Findings'};
  const body = tab === 'brief' ? renderBrief(study) : tab === 'panel' ? renderPanel(study) : renderFindings(study);
  return `<section class="container workspace">
    <a class="crumb" href="#library"><span aria-hidden="true">←</span> Study library</a>
    <div class="study-header"><div><p class="mono">Packaging study</p><h1 id="study-title">${escape(titleOf(study))}</h1></div></div>
    <nav class="folder-tabs" aria-label="Study sections">${Object.entries(sections).map(([id,label]) => `<a class="folder-tab" href="${studyUrl(study,id)}" ${tab === id ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
    <div class="folder-shell"><div class="inner-paper">${body}</div></div>
  </section>`;
}
function renderBrief(study) {
  if (study.createdAt) {
    return `<div class="paper-heading"><div><h2>Study brief</h2><p>${escape(study.category)}</p></div></div>
      <div class="brief-grid">${packPreview(study.image,'Saved packaging image')}<div><h3>Intended message</h3><p>${escape(study.intent)}</p></div></div>
      <div class="paper-actions"><a class="button dark" href="${studyUrl(study,'findings')}">View findings →</a></div>`;
  }
  return `<div class="paper-heading"><div><h2>Set the brief</h2><p>Upload the front of the pack and capture what it should communicate.</p></div></div>
    <form id="brief-form" novalidate>
      <div class="brief-grid">
        <div>
          ${study.image ? packPreview(study.image,'Packaging image for ' + titleOf(study)) +
          `<div class="pack-controls"><button type="button" class="button quiet" data-action="choose-image">Replace image</button><button type="button" class="button quiet" data-action="remove-image">Remove image</button></div>` :
          `<button type="button" class="drop-zone" data-action="choose-image"><span class="drop-icon" aria-hidden="true">↑</span><strong>Choose a packaging image</strong><span>or drag a photo here</span><small>JPG, PNG or WebP · Up to 10 MB</small></button>`}
          <p class="form-error" data-error="image" role="alert"></p>
        </div>
        <div>
          <div class="field"><label for="title-input">Study name</label><input id="title-input" name="title" maxlength="80" placeholder="e.g. Chocolate bar redesign" value="${escape(study.title)}"></div>
          <div class="field"><label for="category-input">Product category</label><select id="category-input" name="category">${categories.map(category => `<option ${study.category === category ? 'selected' : ''}>${category}</option>`).join('')}</select></div>
          <div class="field"><label for="intent-input">What should the packaging communicate?</label><textarea id="intent-input" name="intent" maxlength="500" placeholder="e.g. A high-protein snack that still feels like a treat." required>${escape(study.intent)}</textarea><small>Shown in the findings after first impressions.</small></div>
          <p class="form-error" data-error="intent" role="alert"></p>
        </div>
      </div>
      <div class="paper-actions"><p>The brief and panel are saved when you run the study.</p><button type="submit" class="button dark">Continue to panel <span aria-hidden="true">→</span></button></div>
    </form>`;
}
function renderPanel(study) {
  const missing = !study.image || !study.intent.trim();
  const cards = study.profiles.map(profile => {
    const portrait = `<span class="portrait">${blob(profile.id)}</span><h3>${escape(profile.name)}</h3><p class="role">${escape(profile.role)}</p>`;
    return study.createdAt
      ? `<article class="persona" data-persona="${escape(profile.id)}">${portrait}<p>${escape(profile.goal)}</p><p>${escape(profile.first)}</p><p>${escape(profile.doubt)}</p></article>`
      : `<button type="button" class="persona" data-persona="${escape(profile.id)}" data-action="edit-persona" data-id="${escape(profile.id)}">${portrait}<span class="edit-label">Edit profile ↗</span></button>`;
  }).join('');
  return `<div class="paper-heading"><div><h2>Meet your panel</h2><p>Five simulated shoppers with different priorities.</p></div></div>
    <div class="panel-grid">${cards}</div>
    <details class="question-list"><summary>Questions each shopper gets</summary><ol>${questions.map(q => `<li>${q}</li>`).join('')}</ol></details>
    <div class="paper-actions"><p>${missing ? 'Add an image and an intended message in the Brief.' : 'Each shopper answers independently.'}</p>
    ${study.createdAt ? `<a class="button dark" href="${studyUrl(study,'findings')}">View findings →</a>`
      : `<button class="button dark" data-action="run-panel" ${missing || submitting.has(study.id) ? 'disabled' : ''}>Run panel →</button>`}
    </div>`;
}
function renderProgress(study) {
  const stage = {extraction:'Inspecting the packaging', personas:'Collecting independent reactions', synthesis:'Comparing intent and perception'};
  const count = study.evaluatedCount || 0;
  return `<div class="paper-heading"><div><h2>Panel in progress</h2><p>${stage[study.stage] || 'Preparing the study'}</p></div><span class="session-live"><i></i> Running</span></div>
    <div class="session-stage"><div class="session-pack">${thumbnail(study.image,'Packaging being reviewed')}</div>
    <div class="panel-grid live-panel">${study.profiles.map(p => `<div class="persona ${study.stage === 'personas' ? 'thinking' : 'waiting'}" data-persona="${escape(p.id)}"><span class="portrait">${blob(p.id)}</span><h3>${escape(p.name)}</h3><p class="role">${escape(p.role)}</p></div>`).join('')}</div></div>
    <div class="session-footer"><p role="status">${count} of 5 evaluations processed</p><progress value="${count}" max="5" aria-label="Evaluations processed"></progress></div>`;
}
function reportList(title, items) {
  const contents = items.length
    ? '<ul>' + items.map(item => '<li>' + escape(item) + '</li>').join('') + '</ul>'
    : '<p>None reported.</p>';
  return `<details class="finding" open><summary>${title}</summary><div>${contents}</div></details>`;
}
function retryButton() {
  return '<button class="button outline" data-action="retry-run">Retry</button>';
}
function renderFindings(study) {
  if (submitting.has(study.id) || study.status === 'running') return renderProgress(study);
  const report = study.report;
  if (!report) {
    const message = study.error || (study.image ? 'Run the panel to see how shoppers read this pack.' : 'Upload an image of packaging to start.');
    const action = study.status === 'failed' ? retryButton() : study.image && study.intent.trim()
      ? '<button class="button dark" data-action="run-panel">Run panel</button>'
      : `<a class="button dark" href="${studyUrl(study,'brief')}">Set the brief →</a>`;
    return `<div class="paper-heading"><h2>Findings</h2></div><div class="report-empty"><p>${escape(message)}</p>${action}</div>`;
  }
  const {extraction, comparison} = report;
  return `<p class="notice">${report.completed_count} completed · ${report.failed_count} failed · AI-simulated shopper feedback</p>
    ${study.error ? '<p class="notice" role="alert">' + escape(study.error) + '</p>' + retryButton() : ''}
    <div class="report-layout">
      <div><div class="report-head"><h2>Intent vs. perception</h2><p>${escape(comparison.intent_vs_perception_summary)}</p></div>
      ${report.comparison_error ? retryButton() : ''}
      <div class="findings-list">
        ${reportList('Agreements', comparison.agreements)}
        ${reportList('Disagreements', comparison.disagreements)}
        ${reportList('Suggested revisions', comparison.suggested_revisions)}
      </div></div>
      <div class="report-pack">${packPreview(study.image,'Packaging from this study')}<dl><dt>Intended message</dt><dd>${escape(study.intent)}</dd><dt>Category</dt><dd>${escape(study.category)}</dd></dl></div>
    </div>
    <h3 class="subheading">What the AI Saw on Pack</h3>
    <div class="findings-list">
      ${reportList('Visible claims', extraction.visible_claims)}
      ${reportList('Prominent text', extraction.prominent_text)}
      ${reportList('Design cues', extraction.design_cues)}
      ${reportList('Unclear details', extraction.unclear_details)}
    </div>
    <h3 class="subheading">Notes from the panel</h3>
    <div class="report-notes">${report.persona_results.map((result, index) => {
      const id = escape(result.persona_id);
      const name = escape(result.persona_name);
      if (result.status === 'failed') {
        return `<article class="sticky tint-${id}"><strong>${name} · Failed</strong><p>${escape(result.error_message || 'Evaluation could not complete.')}</p>${retryButton()}</article>`;
      }
      const scores = ratings.map(r => r + ' ' + escape(result[r.toLowerCase() + '_score']) + '/5').join(' · ');
      return `<button class="sticky tint-${id}" data-action="open-response" data-index="${index}" aria-label="Read ${name}’s answers, scores and evidence"><span>${escape(result.caught_eye)}</span><span>${scores}</span><small>${blob(id)} ${name} · View answers and cues</small></button>`;
    }).join('')}</div>
    <div class="paper-actions"><a class="button outline" href="${studyUrl(study,'panel')}">Back to panel</a></div>`;
}
function render() {
  const view = route();
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.dataset.nav === view.page || (link.dataset.nav === 'library' && view.page === 'study')) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  if (view.page !== 'study') {
    main.innerHTML = view.page === 'home' ? renderHome() : renderLibrary(true);
    return;
  }
  const errorMessage = detailError || (runError?.id === view.id ? runError.message : '');
  const error = errorMessage ? `<p class="notice" role="alert">${escape(errorMessage)}</p><button class="button outline" data-action="reload-study">Reload study</button>` : '';
  main.innerHTML = view.study
    ? renderWorkspace(view.study,view.tab) + (error ? '<section class="container">' + error + '</section>' : '')
    : `<section class="container workspace">${error || '<p role="status">Loading study…</p>'}<a class="button outline" href="#library">Study library</a></section>`;
}

async function refreshRoute() {
  clearTimeout(pollTimer);
  const version = ++requestVersion;
  const view = route();
  detailError = '';
  if (view.page === 'study' && draft?.id === view.id) { render(); return; }
  if (view.page === 'study') {
    try {
      const saved = await api('/api/studies/' + encodeURIComponent(view.id));
      if (version !== requestVersion) return;
      remember(saved);
      if (saved.status === 'running' || submitting.has(saved.id)) {
        pollTimer = setTimeout(refreshRoute, 1800);
      }
    } catch (error) {
      if (version !== requestVersion) return;
      studies = studies.filter(item => item.id !== view.id);
      detailError = error.message;
    }
  } else {
    libraryLoading = true;
    libraryError = '';
    render();
    try {
      const saved = await api('/api/studies');
      if (version !== requestVersion) return;
      studies = saved.map(fromServer);
    } catch (error) {
      if (version !== requestVersion) return;
      studies = [];
      libraryError = error.message;
    }
    libraryLoading = false;
  }
  if (!dialog.open) render();
}

function formError(type,message) {
  const node = main.querySelector('[data-error="' + type + '"]');
  if (node) node.textContent = message;
}
function goToPanel(study) {
  formError('image',study.image ? '' : 'Choose a packaging image to continue.');
  formError('intent',study.intent.trim() ? '' : 'Enter the message you want shoppers to pick up.');
  const upload = main.querySelector('.drop-zone');
  const intent = main.querySelector('#intent-input');
  if (!study.image) { upload?.focus(); return; }
  if (!study.intent.trim()) { intent?.focus(); return; }
  navigate(studyUrl(study,'panel'));
}

async function startRun(study, retry = false) {
  if (!study.image || !study.intent.trim() || submitting.has(study.id)) return;
  submitting.add(study.id);
  detailError = '';
  runError = undefined;
  navigate(studyUrl(study,'findings'));
  try {
    if (!study.createdAt) {
      const saved = await api('/api/studies', {
        id:study.id, title:study.title.trim(), productCategory:study.category,
        intendedMessage:study.intent, imageDataUrl:study.image.src, personas:study.profiles.map(p => ({
          id:p.id, name:p.name, focus_area:p.role, buying_goal:p.goal,
          checks_first:p.first, reason_for_doubt:p.doubt
        }))
      });
      remember(saved);
      if (draft?.id === study.id) draft = undefined;
    }
    const path = retry ? '/api/runs/' + encodeURIComponent(study.id) + '/retry' : '/api/runs';
    const pending = api(path, retry ? {} : {studyId:study.id});
    if (route().id === study.id) void refreshRoute();
    const saved = await pending;
    remember(saved);
    announce(saved.status === 'failed' ? 'The study failed. See findings for details.' : 'Findings saved.');
  } catch (error) {
    runError = {id:study.id, message:error.message};
    toast(error.message);
  } finally {
    submitting.delete(study.id);
    if (route().id === study.id || route().page === 'library') await refreshRoute();
  }
}
async function prepareImage(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG or WebP image.');
  if (file.size > 10*1024*1024) throw new Error('Choose an image smaller than 10 MB.');
  const objectUrl = URL.createObjectURL(file);
  try {
    const picture = new Image();
    picture.src = objectUrl;
    await picture.decode().catch(() => { throw new Error('This image could not be opened. Try a different file.'); });
    const scale = Math.min(1, 1250 / Math.max(picture.naturalWidth,picture.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(picture.naturalWidth * scale));
    canvas.height = Math.max(1,Math.round(picture.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not prepare the image.');
    context.fillStyle = '#fffdf7';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(picture,0,0,canvas.width,canvas.height);
    for (const quality of [.81, .68, .55, .42]) {
      const src = canvas.toDataURL('image/jpeg', quality);
      if (src.length <= 750 * 1024) return {name:file.name,src};
    }
    throw new Error('The compressed image is too large. Crop the image or choose a smaller file.');
  } finally { URL.revokeObjectURL(objectUrl); }
}
async function attachImage(study,file) {
  if (!file) return;
  try {
    const image = await prepareImage(file);
    if (draft !== study || submitting.has(study.id)) return;
    study.image = image;
    const view = route();
    if (view.study?.id === study.id && view.tab === 'brief') render();
      announce('Packaging image added.');
  } catch (error) {
    if (route().study?.id === study.id) formError('image',error.message);
  }
}
function dialogHead(profile,title,subtext) {
  return `<div class="dialog-top"><span class="dialog-portrait tint-${escape(profile.id)}"><span class="tape" aria-hidden="true"></span>${blob(profile.id)}</span>
    <div><h2 id="dialog-heading">${escape(title)}</h2><p>${escape(subtext)}</p></div>
    <button class="dialog-close" data-action="close-dialog" type="button" aria-label="Close" autofocus>×</button></div>`;
}
function openEditor(study,id,trigger) {
  const profile = study.profiles.find(p => p.id === id);
  if (!profile) return;
  dialogTrigger = trigger;
  dialog.dataset.persona = id;
  dialog.innerHTML = `<div class="dialog-content">${dialogHead(profile,profile.name,profile.role)}
    <form id="persona-form">
      <div class="field"><label for="profile-name">Name</label><input id="profile-name" name="name" value="${escape(profile.name)}" required maxlength="28"></div>
      <div class="field"><label for="profile-role">Shopping priority</label><input id="profile-role" name="role" value="${escape(profile.role)}" required maxlength="68"></div>
      ${profileFields(profile)}
      <div class="dialog-actions"><button class="button quiet" type="button" data-action="reset-persona">Use default profile</button><button class="button dark" type="submit">Save profile</button></div>
    </form>
  </div>`;
  dialog.showModal();
}
function profileFields(profile) {
  return Object.entries({goal:'Buying goal',first:'What they check first',doubt:'What makes them skeptical'}).map(([key,label]) => `<div class="field"><label for="profile-${key}">${label}</label><textarea id="profile-${key}" name="${key}" required maxlength="350" rows="2">${escape(profile[key])}</textarea></div>`).join('');
}
function openResponse(study, index, trigger) {
  const result = study.report?.persona_results[index];
  if (result?.status !== 'completed') return;
  const profile = study.profiles.find(p => p.id === result.persona_id);
  if (!profile) return;
  const answers = [result.caught_eye, result.perceived_product_and_promise,
    result.supports_or_weakens_promise, result.consider_or_reject_reason];
  dialogTrigger = trigger;
  dialog.innerHTML = `<div class="dialog-content">${dialogHead(profile,result.persona_name,profile.role)}
    <dl class="answer-list">${questions.map((q,i) => `<div><dt>${q}</dt><dd>${escape(answers[i])}</dd></div>`).join('')}
    ${ratings.map(r => {
      const field = r.toLowerCase();
      return `<div><dt>${r} · ${escape(result[field + '_score'])}/5</dt><dd>${escape(result[field + '_cue'])}</dd></div>`;
    }).join('')}</dl></div>`;
  dialog.showModal();
}
document.addEventListener('click',event => {
  const trigger = event.target.closest('[data-action]');
  if (!trigger) return;
  const action = trigger.dataset.action;
  if (action === 'new-study') { newStudy(); return; }
  if (action === 'reload-library' || action === 'reload-study') {
    runError = undefined;
    void refreshRoute();
    return;
  }
  if (action === 'close-dialog') { dialog.close(); return; }
  const {study} = route();
  if (!study) return;
  if (action === 'choose-image') { imageTarget = study; imageInput.value = ''; imageInput.click(); }
  else if (action === 'remove-image') { study.image = null; render(); main.querySelector('.drop-zone')?.focus(); }
  else if (action === 'edit-persona') openEditor(study,trigger.dataset.id,trigger);
  else if (action === 'reset-persona') {
    const baseline = personas.find(p => p.id === dialog.dataset.persona);
    const form = dialog.querySelector('form');
    if (baseline && form) for (const field of ['name','role','goal','first','doubt']) form.elements[field].value = baseline[field];
  }
  else if (action === 'run-panel') startRun(study);
  else if (action === 'retry-run') startRun(study, true);
  else if (action === 'open-response') openResponse(study,Number(trigger.dataset.index),trigger);
});
document.addEventListener('input',event => {
  if (event.target.form?.id !== 'brief-form') return;
  const study = route().study;
  const {name,value} = event.target;
  if (!study || !['title','category','intent'].includes(name)) return;
  study[name] = value;
  if (name === 'title') main.querySelector('#study-title').textContent = titleOf(study);
  if (name === 'intent' && value.trim()) formError('intent','');
});
document.addEventListener('submit',event => {
  if (!['brief-form','persona-form'].includes(event.target.id)) return;
  event.preventDefault();
  const {study} = route();
  if (!study) return;
  if (event.target.id === 'brief-form') { goToPanel(study); return; }
  const fields = ['name','role','goal','first','doubt'];
  for (const name of fields) {
    const field = event.target.elements[name];
    if (!field.value.trim()) {
      field.setCustomValidity('Enter a value before saving this profile.');
      field.reportValidity();
      field.addEventListener('input',() => field.setCustomValidity(''),{once:true});
      return;
    }
  }
  const profile = study.profiles.find(p => p.id === dialog.dataset.persona);
  if (!profile) return;
  for (const name of fields) profile[name] = event.target.elements[name].value.trim();
  dialog.close();
  render();
  main.querySelector('[data-action="edit-persona"][data-id="' + profile.id + '"]')?.focus();
  toast('Profile saved.');
});
imageInput.addEventListener('change',() => { if (imageTarget) attachImage(imageTarget,imageInput.files[0]); });
main.addEventListener('dragover',event => {
  const zone = event.target.closest('.drop-zone');
  if (zone) { event.preventDefault(); zone.classList.add('dragging'); }
});
main.addEventListener('dragleave',event => {
  const zone = event.target.closest('.drop-zone');
  if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove('dragging');
});
main.addEventListener('drop',event => {
  const zone = event.target.closest('.drop-zone');
  if (!zone) return;
  event.preventDefault();
  zone.classList.remove('dragging');
  const {study} = route();
  if (study) attachImage(study,event.dataTransfer.files[0]);
});
dialog.addEventListener('close',() => {
  if (dialogTrigger?.isConnected) dialogTrigger.focus();
  dialogTrigger = null;
});
window.addEventListener('hashchange',() => {
  if (location.hash === '#main') return;
  if (dialog.open) dialog.close();
  render();
  void refreshRoute();
  window.scrollTo({top:0,behavior:'instant'});
  main.focus({preventScroll:true});
});
render();
void refreshRoute();
