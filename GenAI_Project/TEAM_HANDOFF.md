# Shelfnotes — teammate handoff

## Project in one paragraph

Shelfnotes is a packaging-perception research prototype for founders. A founder uploads a front-of-pack image, states the product category and intended message, reviews a panel of five editable synthetic shopper profiles, runs a simulated focus group, and explores the panel’s reactions and summary findings. The product is intended to help surface questions and perception gaps before launch; synthetic reactions should be presented as exploratory feedback, not validated consumer research.

## Current front-end flow

1. **Overview:** introduce the tool, show the five shopper blobs, offer a sample study and start-study action.
2. **Brief:** choose or drop a JPG, PNG, or WebP image (up to 10 MB); set the study name, category, and intended message. The image is resized and saved in browser local storage.
3. **Panel:** review and edit five profiles (Sam: protein; Jules: flavour; Noor: value; Mina: ingredients; Rafa: claim skepticism). The study lists the shared first-impression questions.
4. **Simulation:** run the panel and watch each blob transition through waiting, thinking, and finished states as responses arrive.
5. **Findings:** inspect synthesized themes, click evidence/persona notes for the full response, and view example ratings in the sample study.
6. **Library:** reopen saved studies, see draft/running/ready status, and start another study.

## Front-end implementation

This is a static HTML/CSS/JavaScript prototype with no framework or install step. `dist/index.html` loads `dist/styles.css`, `dist/minimal.css`, and `dist/app.js`. The sample image is at `dist/assets/after-hours.png`. State is stored in browser `localStorage`; there is no account system or server persistence in this prototype. Uploaded images stay in the current browser. No model/API calls are made.

**Important demo behavior:** response text and findings are scripted. The sample study has tailored example responses for the After Hours packaging. For a new upload, the UI shows generic illustrative responses; it does not inspect that uploaded image, and changes to persona profiles do not change the script. The animated run is a front-end demonstration, not a real AI job.

## Backend integration seam

The current `startRun(study)` function in `dist/app.js` is the simulation entry point. Replace its timer-driven demo with a backend request, then update `runs`/rendering from real job progress and save the returned report. The front end already captures:

- `study.image`: `{ kind, name, src }`; for an API, upload the image to object storage and send a URL or storage key rather than the large data URL.
- `study.category` and `study.intent`.
- `study.profiles`: five editable profile objects with `id`, `name`, `role`, `goal`, `first`, and `doubt` fields.
- The five shared questions in the `questions` constant.

A useful backend contract would be `POST /api/studies` to persist the brief and image reference, `POST /api/studies/:id/runs` to start a run, `GET /api/runs/:id` (or a streaming endpoint) for progress, and `GET /api/studies/:id/report` for the completed findings. Return structured persona responses, per-question answers, ratings, evidence references, and aggregated themes. Keep the persona instructions and analysis on the server so provider keys are never exposed in browser JavaScript.

For integration, agree together on authentication, storage, endpoint paths, request/response JSON, progress mechanism, and whether the backend owns persistence. Then replace `localStorage` persistence and the scripted `sampleAnswers`/`uploadedAnswers` path incrementally. Preserve the clear demo disclosure until real model responses are connected.

## Run locally

Open `dist/index.html` directly for basic review, or serve the `dist` folder with any static server, for example:

```sh
python3 -m http.server 4173 --directory dist
```

Then visit `http://localhost:4173`.

## Files

- `dist/index.html` — page shell
- `dist/styles.css` — shared base styles
- `dist/minimal.css` — minimal visual theme and animations
- `dist/app.js` — navigation, local study state, upload handling, panel UI and scripted demo
- `dist/assets/after-hours.png` — sample packaging artwork
