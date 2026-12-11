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
const refreshingHuman = new Set();
const designSelection = new Map();
const runningDesign = new Map();
const focusGroupForms = new Map();
const deletingStudies = new Set();
const removedStudyIds = new Set();
let pollTimer;
let requestVersion = 0;
let toastTimer;
let dialogTrigger;
let imageTarget;
let authUser = null;
let authReady = false;
let authBusy = false;
let authMode = 'sign-in';
let authEmail = '';
let authError = '';
let authSetupError = '';
let firebaseAuth;
let firebaseSdk;
let authRequests = new AbortController();

function copyPersonas() { return personas.map(persona => ({...persona})); }
function escape(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
}
async function api(path, data, method) {
  const user = authUser;
  const signal = authRequests.signal;
  if (!user) throw new Error('Sign in to access your studies.');
  const token = await user.getIdToken();
  if (signal.aborted) throw new DOMException('The account changed.', 'AbortError');
  const headers = {Authorization:'Bearer ' + token};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, {
    cache:'no-store', signal, headers, method:method || (data === undefined ? 'GET' : 'POST'),
    ...(data === undefined ? {} : {body:JSON.stringify(data)})
  });
  const result = await response.json().catch(() => null);
  if (signal.aborted) throw new DOMException('The account changed.', 'AbortError');
  if (!response.ok || !result) throw new Error(result?.error || 'ShelfNotes could not reach the server.');
  return result;
}

function clearPrivateState() {
  authRequests.abort();
  authRequests = new AbortController();
  ++requestVersion;
  clearTimeout(pollTimer);
  clearTimeout(toastTimer);
  document.querySelector('#toast').hidden = true;
  announce('');
  studies = [];
  draft = undefined;
  imageTarget = undefined;
  imageInput.value = '';
  runError = undefined;
  detailError = '';
  libraryError = '';
  libraryLoading = false;
  for (const collection of [submitting, refreshingHuman, deletingStudies, removedStudyIds,
    designSelection, runningDesign, focusGroupForms]) collection.clear();
  if (dialog.open) dialog.close();
  dialog.innerHTML = '';
  dialogTrigger = undefined;
}

function setAuthUser(user) {
  const changed = authUser?.uid !== user?.uid;
  if (changed) clearPrivateState();
  authUser = user;
  authReady = true;
  if (user) authError = '';
  render();
  if (user && changed) void refreshRoute();
}

async function startAuthentication() {
  try {
    const response = await fetch('/api/public/auth-config', {cache:'no-store'});
    if (!response.ok) throw new Error('The sign-in configuration could not be loaded.');
    const {configured, apiKey, authDomain, projectId, appId} = await response.json();
    if (!configured) {
      authSetupError = 'Firebase sign-in is not configured. Set the four NEXT_PUBLIC_FIREBASE_* values for the same Firebase project as the server.';
      authReady = true;
      render();
      return;
    }
    const [appSdk, authSdk] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js')
    ]);
    firebaseSdk = authSdk;
    firebaseAuth = authSdk.getAuth(appSdk.initializeApp({apiKey, authDomain, projectId, appId}));
    authSdk.onAuthStateChanged(firebaseAuth, setAuthUser, () => {
      authSetupError = 'ShelfNotes could not restore sign-in. Reload the page and try again.';
      setAuthUser(null);
    });
  } catch {
    authSetupError = 'ShelfNotes could not start sign-in. Check the Firebase web configuration and reload.';
    authReady = true;
    render();
  }
}

function authenticationMessage(error) {
  return ({
    'auth/invalid-credential':'The email or password did not match.',
    'auth/user-not-found':'The email or password did not match.',
    'auth/wrong-password':'The email or password did not match.',
    'auth/email-already-in-use':'An account already uses this email. Try signing in.',
    'auth/invalid-email':'Enter a valid email address.',
    'auth/weak-password':'Use a password with at least six characters that meets the project’s password requirements.',
    'auth/password-does-not-meet-requirements':'Use a password that meets the project’s password requirements.',
    'auth/popup-closed-by-user':'The Google sign-in window was closed. Try again.',
    'auth/popup-blocked':'Allow pop-ups for ShelfNotes and try again.',
    'auth/unauthorized-domain':'Google sign-in is unavailable on this domain. Ask the project admin to authorize it in Firebase.',
    'auth/operation-not-allowed':'This sign-in method has not been enabled in Firebase.',
    'auth/account-exists-with-different-credential':'Sign in using the method you originally used for this email.',
    'auth/too-many-requests':'Too many attempts. Wait a moment and try again.',
    'auth/network-request-failed':'The sign-in request could not reach Firebase. Check your connection and try again.'
  })[error.code] || 'Sign-in could not be completed. Try again.';
}

async function runSignIn(action) {
  if (!firebaseAuth || authBusy) return;
  authBusy = true;
  authError = '';
  render();
  try {
    await action();
  } catch (error) {
    authError = authenticationMessage(error);
  } finally {
    authBusy = false;
    render();
  }
}

async function signOutFounder() {
  if (!authUser || !firebaseAuth) return;
  authBusy = true;
  authEmail = '';
  authMode = 'sign-in';
  setAuthUser(null);
  try {
    await firebaseSdk.signOut(firebaseAuth);
  } catch {
    setAuthUser(firebaseAuth.currentUser);
    toast('Sign-out could not be completed. Try again.');
  } finally {
    authBusy = false;
    render();
  }
}

function renderAuthCard() {
  const create = authMode === 'create-account';
  return `<section class="container workspace" style="max-width:520px">
    <div class="inner-paper" style="background:var(--paper);border:1px solid var(--line);border-radius:16px;padding:clamp(18px,5vw,38px)">
      <div class="paper-heading"><div><h2>${create ? 'Create your ShelfNotes account' : 'Sign in to ShelfNotes'}</h2><p>Save studies and return to your private Library.</p></div></div>
      ${!authReady ? '<p role="status">Loading sign-in…</p>' : authSetupError ? `<p class="notice" role="alert">${escape(authSetupError)}</p>` : `
        <button type="button" class="button outline" data-action="sign-in-google" ${authBusy ? 'disabled' : ''}>Continue with Google</button>
        <div class="paper-actions" role="group" aria-label="Email and password" style="justify-content:flex-start">
          <button type="button" class="button ${create ? 'outline' : 'dark'}" data-action="auth-mode" data-mode="sign-in" aria-pressed="${!create}" ${authBusy ? 'disabled' : ''}>Sign In</button>
          <button type="button" class="button ${create ? 'dark' : 'outline'}" data-action="auth-mode" data-mode="create-account" aria-pressed="${create}" ${authBusy ? 'disabled' : ''}>Create Account</button>
        </div>
        <form id="founder-auth-form">
          <div class="field"><label for="auth-email">Email</label><input id="auth-email" name="email" type="email" required autocomplete="email" value="${escape(authEmail)}" ${authBusy ? 'disabled' : ''}></div>
          <div class="field"><label for="auth-password">Password</label><input id="auth-password" name="password" type="password" required autocomplete="${create ? 'new-password' : 'current-password'}" ${create ? 'minlength="6"' : ''} ${authBusy ? 'disabled' : ''}></div>
          ${authError ? `<p class="notice" role="alert">${escape(authError)}</p>` : ''}
          <button type="submit" class="button dark" ${authBusy ? 'disabled' : ''}>${authBusy ? 'Please wait…' : create ? 'Create Account' : 'Sign In'}</button>
        </form>`}
    </div></section>`;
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
  if (removedStudyIds.has(study.id)) return study;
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
  draft = { id, title:'', category:'Protein snacks', intent:'', target_shopper:'', image:null,
    designs:[{label:'',image:null}], profiles:copyPersonas(), report:null };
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
      const card = `<div class="card-topline"><span>${escape(study.category)}</span><span class="study-status ${study.report?'ready':''}">${status}</span></div><div class="folder-thumbnail">${study.image?thumbnail(study.image,''): `<div class="draft-illustration">${blob('mina')}<span>Your next big idea<br>starts here.</span></div>`}</div><h3>${escape(titleOf(study))}</h3><p class="card-intent">${escape(study.intent||'Add your packaging and tell the panel what it should say.')}</p><div class="card-bottom"><span class="mini-panel">${study.profiles.map(p=>blob(p.id)).join('')}</span><span>${study.report?'Explore findings':'Continue study'} ↗</span></div>`;
      const link = studyUrl(study,'findings');
      if (!page) return `<a href="${link}" class="folder-card study-card">${card}</a>`;
      const busy = deletingStudies.has(study.id);
      return `<article class="folder-card study-card"><a href="${link}" style="text-decoration:none">${card}</a>
        <div style="margin-top:auto;padding-top:8px"><button type="button" class="button quiet" data-action="delete-study"
          data-id="${escape(study.id)}" aria-label="Delete ${escape(titleOf(study))}" ${busy ? 'disabled' : ''}>${busy ? 'Deleting…' : 'Delete'}</button></div>
        </article>`;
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
    <div class="study-header"><div><p class="mono">Packaging study</p><h1 id="study-title">${escape(titleOf(study))}</h1></div>
    ${tab === 'findings' && study.createdAt ? `<div style="display:flex;flex-wrap:wrap;gap:8px">
      ${!(study.variants?.length >= 2) ? '<button type="button" class="button outline" data-action="copy-test-link">Copy 5-Second Test Link</button>' : ''}
      ${hasExportableFindings(study) ? '<button type="button" class="button outline" data-action="export-markdown">Export Markdown (.md)</button><button type="button" class="button outline" data-action="print-findings">Print / Save PDF</button>' : ''}
    </div>` : ''}</div>
    <nav class="folder-tabs" aria-label="Study sections">${Object.entries(sections).map(([id,label]) => `<a class="folder-tab" href="${studyUrl(study,id)}" ${tab === id ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
    <div class="folder-shell"><div class="inner-paper">${body}</div></div>
  </section>`;
}

function hasExportableFindings(study) {
  return [study.report, ...(study.variants || []).map(variant => variant.report)].some(report =>
    report?.persona_results?.some(result => result.status === 'completed'));
}

async function removeLibraryStudy(id) {
  const study = studies.find(item => item.id === id);
  if (!study || deletingStudies.has(id)) return;
  if (!window.confirm('Permanently delete “' + titleOf(study) + '”? This will remove its AI evaluations, packaging variants, and human responses.')) return;
  deletingStudies.add(id);
  render();
  try {
    await api('/api/studies/' + encodeURIComponent(id), undefined, 'DELETE');
    removedStudyIds.add(id);
    studies = studies.filter(item => item.id !== id);
    focusGroupForms.delete(id);
    designSelection.delete(id);
    runningDesign.delete(id);
    if (draft?.id === id) draft = undefined;
    if (runError?.id === id) runError = undefined;
    const view = route();
    if (view.id === id || view.page === 'library' || view.page === 'home') {
      ++requestVersion;
      clearTimeout(pollTimer);
      libraryLoading = false;
    }
    if (view.id === id) {
      if (dialog.open) dialog.close();
      navigate('#library');
    } else if (view.page !== 'study') render();
    announce('Study deleted.');
    toast('Study deleted.');
  } catch (error) {
    if (error.name !== 'AbortError') toast(error.message);
  } finally {
    deletingStudies.delete(id);
    if (route().page === 'library') render();
  }
}
function renderBrief(study) {
  if (study.createdAt) {
    return `<div class="paper-heading"><div><h2>Study brief</h2><p>${escape(study.category)}</p></div></div>
      <div class="brief-grid"><div>${study.variants?.length ? study.variants.map(variant =>
        `<h3>Design ${variant.id}${variant.label === 'Design ' + variant.id ? '' : ' · ' + escape(variant.label)}</h3>
        ${packPreview({src:variant.image_data_url},'Saved design ' + variant.id)}`).join('') : packPreview(study.image,'Saved packaging image')}</div><div><h3>Intended message</h3><p>${escape(study.intent)}</p>
        <div class="field"><label for="saved-target-shopper">Target shopper (optional)</label><input id="saved-target-shopper" value="${escape(study.target_shopper || '')}" placeholder="No target shopper specified" readonly></div>
      </div></div>
      <div class="paper-actions"><a class="button dark" href="${studyUrl(study,'findings')}">View findings →</a></div>`;
  }
  return `<div class="paper-heading"><div><h2>Set the brief</h2><p>Upload the front of the pack and capture what it should communicate.</p></div></div>
    <form id="brief-form" novalidate>
      <div class="brief-grid">
        <div>
          ${renderDesignUploader(study)}
          <p class="form-error" data-error="image" role="alert"></p>
        </div>
        <div>
          <div class="field"><label for="title-input">Study name</label><input id="title-input" name="title" maxlength="80" placeholder="e.g. Chocolate bar redesign" value="${escape(study.title)}"></div>
          <div class="field"><label for="category-input">Product category</label><select id="category-input" name="category">${categories.map(category => `<option ${study.category === category ? 'selected' : ''}>${category}</option>`).join('')}</select></div>
          <div class="field"><label for="intent-input">What should the packaging communicate?</label><textarea id="intent-input" name="intent" maxlength="500" placeholder="e.g. A high-protein snack that still feels like a treat." required>${escape(study.intent)}</textarea><small>Shown in the findings after first impressions.</small></div>
          <p class="form-error" data-error="intent" role="alert"></p>
          <div class="field"><label for="target-shopper-input">Target shopper (optional)</label><input id="target-shopper-input" name="target_shopper" maxlength="300"
            placeholder="e.g. Busy commuters grabbing an afternoon snack, or gym-goers comparing protein bars"
            value="${escape(study.target_shopper || '')}"></div>
        </div>
      </div>
      <div class="paper-actions"><p>The brief and panel are saved when you run the study.</p><button type="submit" class="button dark">Continue to panel <span aria-hidden="true">→</span></button></div>
    </form>`;
}
function renderDesignUploader(study) {
  const cards = study.designs.map(({image,label}, index) => {
    const id = 'ABC'[index];
    return `<div style="margin-bottom:12px">
      <h3>Design ${id}</h3>
      ${image ? packPreview(image,'Packaging design ' + id) : `<button type="button" class="drop-zone" data-action="choose-image" data-design="${index}">
        <span class="drop-icon" aria-hidden="true">↑</span><strong>Choose a packaging image</strong><span>or drag a photo here</span><small>JPG, PNG or WebP · Up to 10 MB</small></button>`}
      ${image ? `<div class="field"><label for="design-title-${id}">Design ${id} title (optional)</label><input id="design-title-${id}" data-design-title="${index}" maxlength="80" placeholder="e.g. Minimalist Matte" value="${escape(label)}"></div>` : ''}
      <div class="pack-controls">${image ? `<button type="button" class="button quiet" data-action="choose-image" data-design="${index}">Replace image</button>` : ''}
        ${image || index ? `<button type="button" class="button quiet" data-action="remove-image" data-design="${index}">Remove Design ${id}</button>` : ''}</div></div>`;
  }).join('');
  return cards + (study.designs.length < 3 && study.designs.every(design => design.image)
    ? `<button type="button" class="button outline" data-action="add-design">+ Add Design ${'ABC'[study.designs.length]} (up to 3)</button>` : '');
}
function renderPanel(study) {
  const missing = !study.image || !study.intent.trim();
  const cards = study.profiles.map(profile => {
    const portrait = `<span class="portrait">${blob(profile.id)}</span><h3>${escape(profile.name)}</h3><p class="role">${escape(profile.role)}</p>`;
    return study.createdAt
      ? `<article class="persona" data-persona="${escape(profile.id)}">${portrait}<p>${escape(profile.goal)}</p><p>${escape(profile.first)}</p><p>${escape(profile.doubt)}</p></article>`
      : `<button type="button" class="persona" data-persona="${escape(profile.id)}" data-action="edit-persona" data-id="${escape(profile.id)}">${portrait}<span class="edit-label">Edit profile ↗</span></button>`;
  }).join('');
  return `<div class="paper-heading"><div><h2>Meet your panel</h2><p>${study.createdAt ? 'Saved shopper profiles for this study.' : 'Edit any shopper’s profile before running the panel.'}</p></div></div>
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
function focusState(study) {
  if (!focusGroupForms.has(study.id)) {
    focusGroupForms.set(study.id, {target:'all', question:'', sending:false, error:''});
  }
  return focusGroupForms.get(study.id);
}

function focusShoppers(study) {
  return study.report?.persona_results.filter(result => result.status === 'completed') || [];
}

function focusQuestions(study) {
  const state = focusState(study);
  return study.suggested_followup_questions ||
    (state.suggestionsRequested === study.report?.generated_at ? state.suggestionQuestions : undefined) || [];
}

function renderFocusSuggestions(study) {
  const state = focusState(study);
  const questions = focusQuestions(study);
  if (questions.length) {
    return `<p class="field-note">Suggested questions</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px">${questions.map((question, index) =>
        `<button type="button" class="button outline" data-action="focus-suggestion" data-index="${index}" ${state.sending ? 'disabled' : ''}>${escape(question)}</button>`).join('')}</div>`;
  }
  if (state.suggestionError) {
    return '<p class="field-note">Suggested questions are unavailable. You can still ask your own.</p>' +
      '<button class="button outline" type="button" data-action="retry-focus-suggestions">Retry suggestions</button>';
  }
  return '<p class="field-note" role="status">Preparing suggested questions…</p>';
}

function renderFocusGroup(study) {
  const completed = focusShoppers(study);
  if (!completed.length) return '';
  const state = focusState(study);
  if (state.target !== 'all' && !completed.some(result => result.persona_id === state.target)) state.target = 'all';
  const targets = [{persona_id:'all', persona_name:`All ${completed.length} ${completed.length === 1 ? 'Shopper' : 'Shoppers'}`},
    ...completed.filter(result => result.persona_id !== 'all')];
  const turns = study.focus_group_turns || [];
  return `<section id="focus-group" aria-labelledby="focus-group-title">
    <h3 class="subheading" id="focus-group-title">Focus Group Q&amp;A</h3>
    <div class="findings-list">
      ${turns.map(turn => `<article class="finding">
        <h4 style="margin:0;padding:14px 14px 8px">Founder · ${escape(turn.target_label)}</h4>
        <div><p>${escape(turn.question)}</p><div class="report-notes" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr))">
          ${turn.replies.map(reply => `<article class="sticky tint-${escape(reply.persona_id)}">
            <small>${blob(reply.persona_id)} ${escape(reply.persona_name)}</small>
            <p>${escape(reply.response)}</p>
            ${reply.visual_cue_referenced ? `<p class="field-note">On pack: ${escape(reply.visual_cue_referenced)}</p>` : ''}
          </article>`).join('')}
        </div></div>
      </article>`).join('')}
    </div>
    <div class="report-empty" style="max-width:none">
      <form id="focus-group-form">
        <div role="group" aria-label="Choose shoppers" style="display:flex;flex-wrap:wrap;gap:8px">
          ${targets.map(({persona_id, persona_name}) => `<button type="button" class="button ${persona_id === state.target ? 'dark' : 'outline'}"
            aria-pressed="${persona_id === state.target}" data-action="focus-target" data-target="${escape(persona_id)}"
            ${state.sending ? 'disabled' : ''}>${escape(persona_name)}</button>`).join('')}
        </div>
        <div id="focus-suggestions" style="margin-block:16px">${renderFocusSuggestions(study)}</div>
        <div class="field"><label for="focus-question">Your follow-up question</label>
          <textarea id="focus-question" rows="3" maxlength="500" required ${state.sending ? 'disabled' : ''}
            placeholder="Ask about something a shopper noticed or questioned.">${escape(state.question)}</textarea></div>
        ${state.error ? `<p class="notice" role="alert">${escape(state.error)}</p>` : ''}
        <button class="button dark" type="submit" ${state.sending ? 'disabled' : ''}>${state.sending ? 'Shoppers are responding…' : 'Send question'}</button>
      </form>
    </div>
  </section>`;
}

function visibleFocusStudy(id) {
  const view = route();
  return view.id === id && view.tab === 'findings' ? view.study : undefined;
}

function redrawFocusGroup(id) {
  const study = visibleFocusStudy(id);
  const section = main.querySelector('#focus-group');
  if (study && section) section.outerHTML = renderFocusGroup(study);
}

async function loadFocusSuggestions(study, retry = false) {
  const state = focusState(study);
  const version = study.report?.generated_at;
  if (!version || focusQuestions(study).length ||
      (!retry && state.suggestionsRequested === version)) return;
  state.suggestionsRequested = version;
  state.suggestionQuestions = undefined;
  state.suggestionError = false;
  const update = () => {
    const current = visibleFocusStudy(study.id);
    const suggestions = main.querySelector('#focus-suggestions');
    if (suggestions && current?.report?.generated_at === version) suggestions.innerHTML = renderFocusSuggestions(current);
  };
  update();
  try {
    const questions = await api('/api/studies/' + encodeURIComponent(study.id) + '/focus-group/suggestions', {});
    if (state.suggestionsRequested === version) state.suggestionQuestions = questions;
    const saved = studies.find(item => item.id === study.id && item.report?.generated_at === version);
    if (saved) saved.suggested_followup_questions = questions;
  } catch {
    if (state.suggestionsRequested === version) state.suggestionError = true;
  } finally {
    update();
  }
}

async function sendFocusQuestion(study) {
  const state = focusState(study);
  const question = state.question.trim();
  if (!question || state.sending) return;
  state.error = '';
  state.sending = true;
  redrawFocusGroup(study.id);
  try {
    const turns = await api('/api/studies/' + encodeURIComponent(study.id) + '/focus-group', {question, target:state.target});
    const saved = studies.find(item => item.id === study.id);
    if (saved) saved.focus_group_turns = turns;
    state.question = '';
    announce('Focus group replies are ready.');
  } catch (error) {
    state.error = error.message;
  } finally {
    state.sending = false;
    redrawFocusGroup(study.id);
    if (visibleFocusStudy(study.id)) main.querySelector('#focus-question')?.focus({preventScroll:true});
  }
}

function renderHumanComparison(study) {
  if (!study.createdAt) return '';
  const human = study.humanRatings;
  const count = human?.participant_count || 0;
  const refreshing = refreshingHuman.has(study.id);
  const refresh = `<button class="button outline" data-action="refresh-human" ${refreshing ? 'disabled' : ''}>${refreshing ? 'Refreshing…' : 'Refresh comparison'}</button>`;
  const header = '<h3 class="subheading">Simulated vs. Human Comparison</h3>';
  if (!count) {
    return `<section>${header}<div class="report-empty"><p>Share the 5-second test link to collect your first human response.</p>${refresh}</div></section>`;
  }
  const ai = study.report?.persona_results.filter(result => result.status === 'completed') || [];
  const summary = study.humanComparisonCurrent ? study.humanComparison : null;
  const aiLabel = ai.length === 5 ? '5 AI Personas' : `${ai.length} of 5 AI Personas`;
  const scores = ratings.map(label => {
    const key = label.toLowerCase();
    const values = ai.map(result => result[key + '_score']).filter(Number.isFinite);
    const average = values.length ? (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2) : '—';
    return `<tr><th scope="row">${label}</th><td>${average}</td><td>${human['avg_' + key].toFixed(2)}</td></tr>`;
  }).join('');
  const themes = summary?.themes.map(theme =>
    `${theme.theme} (${theme.count}) · “${theme.sample_quote}”`) || [];
  return `<section>${header}
    <div class="ratings-wrap"><table class="ratings">
      <thead><tr><th scope="col">Average (1–5)</th><th scope="col">${aiLabel}</th><th scope="col">${count} Real Participant${count === 1 ? '' : 's'}</th></tr></thead>
      <tbody>${scores}</tbody>
    </table></div>
    <div class="findings-list">${summary ? `
      ${summary.themed_response_count < count ? `<p class="field-note">Themes reflect the latest ${summary.themed_response_count} responses. Averages use all ${count}.</p>` : ''}
      ${reportList('Human themes and sample quotes', themes)}
      ${ai.length ? reportList('Where AI and humans agree', summary.ai_vs_human_agreements) + reportList('Where AI and humans differ', summary.ai_vs_human_differences) : '<p class="notice">Run the AI panel to compare its reactions with participants.</p>'}
    ` : '<p class="notice">Ratings are saved. Refresh to update the themes and comparison.</p>'}</div>
    <div class="paper-actions">${refresh}</div>
  </section>`;
}
function selectedDesign(study) {
  const id = runningDesign.get(study.id) || designSelection.get(study.id) || 'A';
  return study.variants?.find(variant => variant.id === id);
}
function designView(study, variant = selectedDesign(study)) {
  return variant ? {...study, ...variant, id:study.id, image:{src:variant.image_data_url},
    humanComparison:variant.human_comparison} : study;
}
function renderScoreboard(study) {
  const variants = study.variants;
  const comparison = study.multi_design_comparison;
  const active = selectedDesign(study)?.id;
  const ready = variants.every(variant => variant.status === 'completed');
  const busy = submitting.has(study.id) || study.status === 'running';
  const score = (variant, rating) => {
    const numbers = variant.report?.persona_results.filter(item => item.status === 'completed')
      .map(item => item[rating.toLowerCase() + '_score']).filter(Number.isFinite) || [];
    return numbers.length ? (numbers.reduce((total, value) => total + value, 0) / numbers.length).toFixed(2) : '—';
  };
  return `<section class="report-empty" style="max-width:none">
    <h2>Multi-Design A/B Scoreboard &amp; Persona Vote</h2>
    <div class="ratings-wrap"><table class="ratings"><thead><tr><th scope="col">Results</th>${variants.map(variant =>
      `<th scope="col">Design ${variant.id}${variant.label === 'Design ' + variant.id ? '' : ' · ' + escape(variant.label)}
        ${comparison?.winner_variant_id === variant.id ? '<strong> · Winner</strong>' : ''}</th>`).join('')}</tr></thead>
      <tbody><tr><th scope="row">Votes</th>${variants.map(variant => `<td>${comparison?.vote_counts[variant.id] ?? '—'}</td>`).join('')}</tr>
      <tr><th scope="row">Evaluation status</th>${variants.map(variant => `<td>${escape(variant.status)}</td>`).join('')}</tr>
      ${ratings.map(rating => `<tr><th scope="row">${rating} (1–5)</th>${variants.map(variant => `<td>${score(variant,rating)}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>
    ${comparison ? `<p>${escape(comparison.executive_verdict)}</p>
      ${comparison.tied_variant_ids?.length ? `<p class="field-note">Votes tied for ${escape(comparison.tied_variant_ids.join(', '))}. The winner uses average scores, then design order if needed.</p>` : ''}
      <div class="findings-list">${reportList('When each design wins',comparison.when_each_wins)}</div>
      <div class="report-notes">${comparison.persona_votes.map(vote => `<article class="sticky tint-${escape(vote.persona_id)}">
        <strong>${blob(vote.persona_id)} ${escape(vote.persona_name)} · Design ${escape(vote.winning_variant_id)}</strong>
        <p>${escape(vote.reason)}</p><p class="field-note">Trade-off: ${escape(vote.tradeoff_noted)}</p></article>`).join('')}</div>`
      : busy ? '<p role="status">Evaluating the designs or collecting votes…</p>'
        : `<p>Voting opens after every design has five completed shopper evaluations.</p>
        <button class="button dark" data-action="run-panel">${ready ? 'Run persona vote' : 'Continue design evaluations'}</button>`}
    <div class="paper-actions" style="flex-wrap:wrap">${variants.map(variant =>
      `<button class="button outline" data-action="copy-test-link" data-variant="${variant.id}">Copy 5-Second Test Link (Design ${variant.id})</button>`).join('')}</div>
  </section>
  <div class="paper-actions" role="group" aria-label="Choose a design" style="justify-content:flex-start;flex-wrap:wrap">${variants.map(variant =>
    `<button class="button ${variant.id === active ? 'dark' : 'outline'}" aria-pressed="${variant.id === active}" data-action="switch-design" data-variant="${variant.id}" ${runningDesign.has(study.id) ? 'disabled' : ''}>Design ${variant.id}</button>`).join('')}</div>`;
}
function renderFindings(study) {
  if (!(study.variants?.length >= 2)) return renderDesignFindings(study);
  return renderScoreboard(study) + renderDesignFindings(designView(study), true) +
    (study.multi_design_comparison ? renderFocusGroup(study) : '');
}
function renderDesignFindings(study, multi = false) {
  if ((!multi && submitting.has(study.id)) || study.status === 'running' || (multi && runningDesign.has(study.id))) return renderProgress(study);
  const report = study.report;
  if (!report) {
    const message = study.error || (study.image ? 'Run the panel to see how shoppers read this pack.' : 'Upload an image of packaging to start.');
    const action = multi ? '' : study.status === 'failed' ? retryButton() : study.image && study.intent.trim()
      ? '<button class="button dark" data-action="run-panel">Run panel</button>'
      : `<a class="button dark" href="${studyUrl(study,'brief')}">Set the brief →</a>`;
    return `<div class="paper-heading"><h2>Findings</h2></div><div class="report-empty"><p>${escape(message)}</p>${action}</div>${renderHumanComparison(study)}`;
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
    ${multi ? '' : renderFocusGroup(study)}
    ${renderHumanComparison(study)}
    <div class="paper-actions"><a class="button outline" href="${studyUrl(study,'panel')}">Back to panel</a></div>`;
}

async function copyTestLink(study, variant) {
  const url = window.location.origin + '/test/' + encodeURIComponent(study.id) + (variant ? '?variant=' + variant : '');
  try {
    await navigator.clipboard.writeText(url);
    toast('5-second test link copied.');
  } catch {
    window.prompt('Copy the 5-second test link:', url);
  }
}

async function refreshHuman(study) {
  if (refreshingHuman.has(study.id)) return;
  refreshingHuman.add(study.id);
  render();
  try {
    const variant = selectedDesign(study);
    remember(await api('/api/studies/' + encodeURIComponent(study.id) + '/human-comparison' +
      (variant ? '?variant=' + variant.id : ''), {}));
  } catch (error) {
    if (error.name === 'AbortError') return;
    toast(error.message);
    if (route().id === study.id) await refreshRoute();
  } finally {
    refreshingHuman.delete(study.id);
    if (route().id === study.id && route().tab === 'findings') render();
  }
}
function render() {
  const view = route();
  document.querySelector('#auth-session').hidden = !authUser;
  document.querySelector('.top-new').hidden = !authUser;
  document.querySelector('#auth-identity').textContent = authUser?.email || authUser?.displayName || 'Signed in';
  if (!authUser) {
    main.innerHTML = renderAuthCard();
    return;
  }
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
  if (view.study && view.tab === 'findings' && main.querySelector('#focus-group')) {
    void loadFocusSuggestions(view.study);
  }
}

async function refreshRoute() {
  clearTimeout(pollTimer);
  const version = ++requestVersion;
  if (!authUser) { render(); return; }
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
      studies = saved.filter(item => !removedStudyIds.has(item.id)).map(fromServer);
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
  if (study.designs?.some(design => !design.image)) {
    formError('image','Upload an image for each design or remove the empty design.');
    return;
  }
  if (!study.intent.trim()) { intent?.focus(); return; }
  navigate(studyUrl(study,'panel'));
}

async function startRun(study, retry = false) {
  if (!study.image || !study.intent.trim() || submitting.has(study.id) ||
      study.designs?.some(design => !design.image)) return;
  submitting.add(study.id);
  detailError = '';
  runError = undefined;
  navigate(studyUrl(study,'findings'));
  try {
    let current = study;
    if (!study.createdAt) {
      const saved = await api('/api/studies', {
        id:study.id, study_name:study.title.trim(), product_category:study.category,
        intended_message:study.intent, image_data_url:study.image.src,
        target_shopper:study.target_shopper?.trim() || undefined,
        variants:study.designs.length > 1 || study.designs[0].label.trim()
          ? study.designs.map((design,index) => ({
            id:'ABC'[index], label:design.label.trim(), image_data_url:design.image.src
          })) : undefined,
        personas:study.profiles.map(p => ({
          id:p.id, name:p.name, focus_area:p.role, buying_goal:p.goal,
          checks_first:p.first, reason_for_doubt:p.doubt
        }))
      });
      current = remember(saved);
      if (draft?.id === study.id) draft = undefined;
    }
    if (current.evaluation_backend === 'n8n' && current.variants?.length >= 2) {
      const allRated = current.variants.every(variant => variant.status === 'completed');
      const pending = retry
        ? api('/api/runs/' + encodeURIComponent(study.id) + '/retry', {})
        : api('/api/runs', {studyId:study.id, ...(allRated ? {compare:true} : {})});
      if (route().id === study.id) void refreshRoute();
      const saved = remember(await pending);
      announce(saved.status === 'failed' ? 'The study failed. See findings for details.' : 'Design results updated.');
      return;
    }
    if (current.variants?.length >= 2) {
      const snapshot = current.variants;
      for (const variant of snapshot) {
        if (!['pending','partial','failed'].includes(variant.status)) continue;
        runningDesign.set(study.id, variant.id);
        if (route().id === study.id) render();
        const pending = variant.status === 'pending'
          ? api('/api/runs', {studyId:study.id,variant:variant.id})
          : api('/api/runs/' + encodeURIComponent(study.id) + '/retry?variant=' + variant.id, {});
        if (route().id === study.id) void refreshRoute();
        current = remember(await pending);
      }
      runningDesign.delete(study.id);
      if (current.variants.every(variant => variant.status === 'completed') && !current.multi_design_comparison) {
        if (route().id === study.id) render();
        remember(await api('/api/runs', {studyId:study.id,compare:true}));
      }
      announce('Design results updated.');
      return;
    }
    const path = retry ? '/api/runs/' + encodeURIComponent(study.id) + '/retry' : '/api/runs';
    const pending = api(path, retry ? {} : {studyId:study.id});
    if (route().id === study.id) void refreshRoute();
    const saved = await pending;
    remember(saved);
    announce(saved.status === 'failed' ? 'The study failed. See findings for details.' : 'Findings saved.');
  } catch (error) {
    if (error.name === 'AbortError') return;
    runError = {id:study.id, message:error.message};
    toast(error.message);
  } finally {
    runningDesign.delete(study.id);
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
    const scale = Math.min(1, 1200 / Math.max(picture.naturalWidth,picture.naturalHeight));
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not prepare the image.');
    for (const size of [1,.8,.64,.5,.4]) {
      canvas.width = Math.max(1,Math.round(picture.naturalWidth * scale * size));
      canvas.height = Math.max(1,Math.round(picture.naturalHeight * scale * size));
      context.fillStyle = '#fffdf7';
      context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(picture,0,0,canvas.width,canvas.height);
      const src = canvas.toDataURL('image/jpeg', .82);
      if (src.length <= 240 * 1024) return {name:file.name,src};
    }
    throw new Error('The compressed image is too large. Crop the image or choose a smaller file.');
  } finally { URL.revokeObjectURL(objectUrl); }
}
async function attachImage(study,file,index = 0) {
  if (!file) return;
  const slot = study.designs?.[index];
  if (!slot) return;
  try {
    const image = await prepareImage(file);
    if (draft !== study || submitting.has(study.id) || study.designs[index] !== slot) return;
    slot.image = image;
    study.image = study.designs[0].image;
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
  if (study !== draft || submitting.has(study.id)) return;
  const profile = study.profiles.find(p => p.id === id);
  if (!profile) return;
  dialogTrigger = trigger;
  dialog.dataset.persona = id;
  dialog.innerHTML = `<div class="dialog-content">${dialogHead(profile,profile.name,profile.role)}
    <form id="persona-form">
      <div class="field"><label for="profile-name">Name</label><input id="profile-name" name="name" value="${escape(profile.name)}" required maxlength="28"></div>
      <div class="field"><label for="profile-role">Shopping priority</label><input id="profile-role" name="role" value="${escape(profile.role)}" required maxlength="68"></div>
      ${profileFields(profile)}
      <div class="dialog-actions"><button class="button quiet" type="button" data-action="reset-persona">Reset to Default</button><button class="button dark" type="submit">Save Profile</button></div>
    </form>
  </div>`;
  dialog.showModal();
}
function profileFields(profile) {
  return Object.entries({goal:'Buying goal',first:'What they check first',doubt:'Reason for doubt'}).map(([key,label]) => `<div class="field"><label for="profile-${key}">${label}</label><textarea id="profile-${key}" name="${key}" required maxlength="350" rows="2">${escape(profile[key])}</textarea></div>`).join('');
}
function saveDraftProfile(study, profile, message) {
  if (study !== draft || submitting.has(study.id)) return;
  study.profiles = study.profiles.map(item => item.id === profile.id ? profile : item);
  dialog.close();
  render();
  main.querySelector(`[data-action="edit-persona"][data-id="${CSS.escape(profile.id)}"]`)?.focus();
  toast(message);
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
  if (action === 'sign-in-google') {
    void runSignIn(() => firebaseSdk.signInWithPopup(firebaseAuth, new firebaseSdk.GoogleAuthProvider()));
    return;
  }
  if (action === 'auth-mode') {
    authMode = trigger.dataset.mode;
    authError = '';
    render();
    return;
  }
  if (action === 'sign-out') { void signOutFounder(); return; }
  if (!authUser) return;
  if (action === 'new-study') { newStudy(); return; }
  if (action === 'delete-study') { void removeLibraryStudy(trigger.dataset.id); return; }
  if (action === 'reload-library' || action === 'reload-study') {
    runError = undefined;
    void refreshRoute();
    return;
  }
  if (action === 'close-dialog') { dialog.close(); return; }
  const {study} = route();
  if (!study) return;
  if (action === 'export-markdown') { downloadFindingsMarkdown(study); return; }
  if (action === 'print-findings') { void printFindings(study).catch(error => toast(error.message)); return; }
  if (action === 'copy-test-link') { void copyTestLink(study,trigger.dataset.variant); return; }
  if (action === 'switch-design') { designSelection.set(study.id,trigger.dataset.variant); render(); return; }
  if (action === 'refresh-human') { void refreshHuman(study); return; }
  if (action === 'focus-target') {
    focusState(study).target = trigger.dataset.target;
    redrawFocusGroup(study.id);
    main.querySelector(`[data-action="focus-target"][data-target="${CSS.escape(trigger.dataset.target)}"]`)?.focus();
    return;
  }
  if (action === 'focus-suggestion') {
    const question = focusQuestions(study)[Number(trigger.dataset.index)];
    const field = main.querySelector('#focus-question');
    if (question && field) {
      focusState(study).question = question;
      field.value = question;
      field.focus();
    }
    return;
  }
  if (action === 'retry-focus-suggestions') { void loadFocusSuggestions(study, true); return; }
  if (action === 'choose-image') { imageTarget = {study,index:Number(trigger.dataset.design)}; imageInput.value = ''; imageInput.click(); }
  else if (action === 'add-design' && study.designs.length < 3) { study.designs.push({label:'',image:null}); render(); main.querySelector('.drop-zone')?.focus(); }
  else if (action === 'remove-image') {
    study.designs.splice(Number(trigger.dataset.design),1);
    if (!study.designs.length) study.designs.push({label:'',image:null});
    study.image = study.designs[0].image;
    render(); main.querySelector('.drop-zone')?.focus();
  }
  else if (action === 'edit-persona') openEditor(study,trigger.dataset.id,trigger);
  else if (action === 'reset-persona') {
    const baseline = personas.find(p => p.id === dialog.dataset.persona);
    if (baseline) saveDraftProfile(study, {...baseline}, 'Default profile restored.');
  }
  else if (action === 'run-panel') startRun(study);
  else if (action === 'retry-run') startRun(study, true);
  else if (action === 'open-response') openResponse(designView(study),Number(trigger.dataset.index),trigger);
});
document.addEventListener('input',event => {
  if (event.target.id === 'auth-email') { authEmail = event.target.value; return; }
  if (event.target.id === 'focus-question') {
    const {study} = route();
    if (study) focusState(study).question = event.target.value;
    return;
  }
  if (event.target.form?.id !== 'brief-form') return;
  const study = route().study;
  if (study?.designs && event.target.dataset.designTitle !== undefined) {
    study.designs[Number(event.target.dataset.designTitle)].label = event.target.value;
    return;
  }
  const {name,value} = event.target;
  if (!study || !['title','category','intent','target_shopper'].includes(name)) return;
  study[name] = value;
  if (name === 'title') main.querySelector('#study-title').textContent = titleOf(study);
  if (name === 'intent' && value.trim()) formError('intent','');
});
document.addEventListener('submit',event => {
  if (event.target.id === 'founder-auth-form') {
    event.preventDefault();
    const {email, password} = event.target.elements;
    const address = email.value.trim();
    const secret = password.value;
    const create = authMode === 'create-account';
    void runSignIn(() => create
      ? firebaseSdk.createUserWithEmailAndPassword(firebaseAuth, address, secret)
      : firebaseSdk.signInWithEmailAndPassword(firebaseAuth, address, secret));
    return;
  }
  if (event.target.id === 'focus-group-form') {
    event.preventDefault();
    const {study} = route();
    if (study) void sendFocusQuestion(study);
    return;
  }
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
  const edits = Object.fromEntries(fields.map(name => [name, event.target.elements[name].value.trim()]));
  saveDraftProfile(study, {...profile, ...edits}, 'Profile saved.');
});
imageInput.addEventListener('change',() => {
  if (imageTarget) attachImage(imageTarget.study,imageInput.files[0],imageTarget.index);
});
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
  if (study) attachImage(study,event.dataTransfer.files[0],Number(zone.dataset.design));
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
void startAuthentication();
