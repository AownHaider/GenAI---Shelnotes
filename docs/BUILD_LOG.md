# ShelfNotes build log

## Step 1 Backend foundation

Date: 26 November 2026

### What we did

Extracted only the `dist/` payload of `GenAI_Project/shelfnotes-frontend.zip` into the root `public/` directory. It contains `index.html`, `styles.css`, `minimal.css`, `app.js`, and `assets/after-hours.png`. The ZIP's handoff and hosting metadata are not public assets. All five files retain their original bytes. The original `GenAI_Project/shelfnotes-prototype/` and the archive remain untouched.

The archive is the minimal theme referenced by `TEAM_HANDOFF.md`. Compared with the extracted backup, it includes `minimal.css`, updated landing/library views, richer character animations, a different localStorage namespace, and longer scripted progress. We preserve that version exactly, including its existing demo disclosures, upload behavior, editable profiles, scripted answers, and browser persistence.

Scaffolded a minimal Next.js TypeScript project in the workspace root. A rewrite serves `/index.html` at `/`, retaining the original document and browser script without React hydration. Next serves the remaining `public/` assets at their original paths. App Router route handlers live under `src/app/api/`; `GET /api/health` provides liveness and Firebase initialization status without secrets, database access, or model calls.

Installed Next.js, React, Firebase Admin, the Google GenAI SDK, and TypeScript dependencies. The lockfile records the resolved versions. Added development, production build, start, and typecheck scripts.

Added server-only `src/lib/env.ts` with lazy configuration validation for `GEMINI_API_KEY`, `GEMINI_MODEL`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`. The model defaults to `gemini-3.8-flash` as requested and can be overridden in `.env.local`. Model-name syntax is checked; actual provider availability and API-key validity require a later live integration. No model request is made in Step 1.

Added server-only `src/lib/firebase-admin.ts` with a named Firebase Admin singleton and Firestore accessor. Escaped `\n` sequences in service-account keys are normalized to actual newlines; existing multiline keys also work. Missing, partial, invalid, or uninitializable credentials return an explicit unavailable state instead of crashing startup. There is no mock database and no implicit Application Default Credentials lookup. A configured state means the SDK initialized, not that remote authorization or connectivity has been tested.

Added `.env.example` and ignored local environment files, dependencies, build outputs, and TypeScript caches. Credential values are never returned by the health endpoint. No study mutation endpoints are exposed yet; later endpoints must verify authentication and study ownership before using Firebase Admin, which bypasses client Firestore rules.

### Why we did it

The static frontend remains the teammate's exact demo while server routes create a place for future AI and persistence work. Keeping credentials and SDK initialization in server-only modules avoids exposing API keys in browser `app.js`.

The existing frontend already resizes uploads to a maximum dimension of 1,250 pixels and converts them to JPEG. We retain this behavior and avoid adding Firebase Storage setup in Step 1. Resizing reduces image payloads; it does not itself persist images or guarantee a safe request size. Images still live in browser localStorage. Later backend work must validate decoded images and request sizes and decide whether to process images temporarily or add object storage for persistent reports. Image bytes should not be stored as ordinary Firestore study fields.

Keeping the model configurable allows course evaluation across models without editing frontend code. The requested default is configuration only, not a claim that it is available for the team's key.

### Running locally

1. Run `npm install` (or `npm ci` for the committed lockfile).
2. Optionally copy `.env.example` to `.env.local` and fill in server credentials. Leave credentials blank to use the unchanged local demo.
3. Run `npm run dev` and open `http://localhost:3000`.
4. Visit `/api/health` for liveness. Without Firebase credentials it returns HTTP 200 with `firebase: "unavailable"`; the demo remains usable.
5. Run `npm run typecheck` and `npm run build` for verification. Use `npm start` to serve a production build on port 3000.

### Verification

- `npm run dev`: ready on port 3000 without any credential file; server left running for review.
- Direct local HTTP checks: `/`, `/styles.css`, `/minimal.css`, `/app.js`, and `/assets/after-hours.png` all return HTTP 200 and match their ZIP entries byte-for-byte.
- `GET /api/health`: HTTP 200 with `{"status":"ok","firebase":"unavailable"}` when credentials are absent.
- `npm run typecheck`: passed.
- `npm run build`: passed; production output includes the dynamic `/api/health` route and the static frontend rewrite.
- Configuration checks: missing credentials, model default/override, escaped-newline RSA private keys, and invalid-key fallback checked locally without provider calls.
- Dependency install reported zero known vulnerabilities at installation time.

Windows sandbox restrictions prevented Turbopack from creating a Firebase Admin junction. Development and build scripts use the supported `--webpack` option. The sandbox also blocked a generated production output directory; the same build passed outside the sandbox. Local HTTP verification and the running dev server likewise required access outside the network sandbox.

Next.js generated a root `AGENTS.md` containing its installed-version guidance. This file is tooling guidance, separate from the original prototype backup.

### Scope boundary

`public/app.js` has no backend integration changes. Responses remain scripted; persona edits do not affect them. Authentication, Gemini calls, cloud persistence, study APIs, and production recovery are later steps.

## Step 2 Server-side Gemini evaluation

Date: 28 November 2026

### What we built

- Added the five TypeScript interfaces in `src/types/study.ts` for persona inputs, image extraction, individual results, comparison, and the full report.
- Stage 1 sends Gemini the original image and category. It asks for legible claims and text, visible design cues, and a separate list of unreadable details.
- Stage 2 sends five separate requests, each with the same image and extraction plus one shopper profile. Calls are sequential with 1.1 seconds of spacing. Each result needs four written answers and three integer scores from 1 to 5, each with a specific packaging cue. A failed request or invalid result marks only that persona as failed.
- Stage 3 receives the founder's intended message and only completed responses. It returns an alignment summary, agreements, disagreements, and actionable revisions. If synthesis fails, the report retains the individual results and explains why comparison is unavailable. With zero completed personas, the pipeline skips synthesis.
- Each stage uses the configured model through the server-side Google GenAI SDK with JSON MIME type and a response schema. The server validates required fields before using them. It provides safe error messages and includes the configured model, counts, and UTC generation timestamp in the report.
- Added `POST /api/test-pipeline` for local development. It accepts JSON with five distinct personas, the category and intended message, and optionally raw base64 JPEG, PNG, or WebP up to 5 MiB with matching MIME type. Omitting `imageBase64` uses the bundled After Hours PNG. The route is disabled in production.

### Why we built it this way

The founder's intended message is withheld until synthesis to reduce confirmation bias in first impressions. Supplying the original image alongside the extracted text gives each shopper a chance to notice cues that matter to their priorities and to check the extraction against the artwork. Isolating persona errors preserves successful results when a call hits a rate limit or returns invalid output. The frontend remains the byte-identical scripted demo during backend verification.

### Try the endpoint locally

Set `GEMINI_API_KEY` in `.env.local` and start or restart `npm run dev`. The model defaults to `gemini-3.8-flash`. This PowerShell example uses the included image.

```powershell
$priorities = @('Protein', 'Flavour', 'Value', 'Ingredients', 'Claim credibility')
$checks = @('Protein grams', 'Flavour name', 'Pack size', 'Ingredient cues', 'Claim wording')
$doubts = @('Unclear serving basis', 'Unclear flavour', 'Missing net weight', 'Vague ingredients', 'Unsupported badge')
$names = @('Sam', 'Jules', 'Noor', 'Mina', 'Rafa')
$personas = for ($i = 0; $i -lt 5; $i++) {
    @{
        id = $names[$i].ToLowerInvariant()
        name = $names[$i]
        focus_area = $priorities[$i]
        buying_goal = 'Find a snack that meets my priority: ' + $priorities[$i]
        checks_first = $checks[$i]
        reason_for_doubt = $doubts[$i]
    }
}
$body = @{
    productCategory = 'Protein snacks'
    intendedMessage = 'A high-protein bar that still feels like a treat.'
    personas = @($personas)
} | ConvertTo-Json -Depth 5
Invoke-RestMethod -Uri 'http://localhost:3000/api/test-pipeline' -Method Post -ContentType 'application/json' -Body $body
```

For a custom image, include `imageBase64` and `mimeType` in the request. This endpoint returns the report directly to the caller and uses no Firebase persistence. Without a Gemini key, a valid request returns HTTP 503 with a setup message.

### Verification

TypeScript and the production build passed. A localhost check returned 200 for the existing demo, 400 for an invalid panel, and 503 for a valid sample request without a Gemini key. With Gemini responses mocked at the SDK's HTTP boundary, we inspected the payloads and verified the blind stages, five independent calls, four preserved results after a malformed score, synthesis failure, and the all-failed case. The SHA-256 of `public/app.js` matched before and after. Live Gemini output remains unverified because this workspace has no configured key.

## Step 3 Firestore persistence and live findings

Date: 28 November 2026

### What we built

- Added a strict Firebase Admin store for `studies` and `run_logs`. Firestore is the only persistence layer. The store requires a valid service account and returns a setup or access error if Firestore is unavailable. It rejects emulator configuration for these routes.
- Studies save the brief, compressed image data URL, five persona snapshots, creation time, run status, and report. The image data URL limit is 750 KiB to leave space for the report and progress records under Firestore's 1 MiB document limit. The browser keeps the existing 1,250 px resize and reduces JPEG quality if necessary. The server checks the encoded size, format, and matching image signature independently.
- `GET /api/studies` lists studies newest first. `POST /api/studies` creates a pending study. `GET /api/studies/[id]` returns the study, progress, and report. Repeating a create with the same ID and unchanged brief returns the existing study so a lost response does not create a duplicate.
- `POST /api/runs` runs Gemini for a saved study. A Firestore transaction claims the run to prevent overlapping submissions. The server saves extraction and persona results as they arrive and records extraction, persona, and synthesis failures in `run_logs`. A study is completed when all five personas succeed, partial when one to four succeed, and failed after extraction failure or zero successful personas. A failed comparison has its own error field and does not change the persona-based status.
- `POST /api/runs/[id]/retry` reuses the saved extraction, original model, and completed responses. It evaluates only failed or unfinished personas and then synthesizes the combined results. A synthesis-only failure requires no additional persona calls. If extraction failed before any evaluation, retry starts at extraction. A stale run becomes retryable after its five-minute claim expires.
- Removed the seeded study, scripted outputs, and browser persistence from the app. Unsaved form fields live only in the open page until the first run creates the Firestore study. Saved briefs and panels display the snapshots used for the report. The library and findings prompt users to upload an image when empty.
- Wired upload, run, and retry to the new APIs. The progress display reads the actual Firestore stage and count. Findings show **What the AI Saw on Pack**, intent comparison, and five persona cards with answer and score details. Failed cards show the reason and a Retry action. Both existing stylesheets are unchanged.

### Why we built it this way

Firestore keeps a study and its results available when the page reloads. Saving the brief before calling Gemini also lets the user resume a pending study if the first run cannot start. Saving each shopper's response independently means a provider or synthesis failure does not discard completed work. Reusing the original inputs and model keeps retried responses comparable. Showing extraction separately lets users distinguish visible package evidence from simulated reactions.

### Run locally with real credentials

Copy `.env.example` to `.env.local` and set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, and `GEMINI_API_KEY`. Enable the default Firestore database and grant the service account permission to read and write its documents. Run `npm run dev` and open `http://localhost:3000`. Start a study, upload packaging, edit the panel, run it, and reload Findings to check that the report reopens. Check `studies` and, after a failed step, `run_logs` in the Firebase console.

The study APIs are limited to the loopback development workspace because this step has no account authentication or per-user ownership. Production builds compile the routes but reject their requests. The Step 2 sample endpoint remains available for isolated pipeline checks in development.

### Verification

JavaScript syntax checking, TypeScript checking, and the production build passed. Next.js served the updated app and returned explicit HTTP 503 errors from Firestore-backed routes without credentials. It also rejected invalid input and a cross-origin call.

With controlled responses at the provider boundaries, we verified that a four-of-five report is saved, retry requests only the failed persona and synthesis, the four previous responses stay identical, and a synthesis-only retry makes one comparison request. We also checked extraction failure and run logs. Frontend rendering checks covered the empty state, extraction, failed cards, score cues, and the Retry request. Both stylesheet hashes matched their originals. The workspace has no configured Firebase or Gemini credentials, so live cloud persistence and live model output remain unverified.

## Step 4 Gemini model and error diagnostics

Date: 28 November 2026

Changed the default and example model ID to `gemini-3.5-flash`. The workspace's explicit override still selected the old default, so updated that single setting in `.env.local` as well. A valid override still takes precedence, and retries that reuse a saved extraction continue to use the study's recorded model. Google documents that requests to the requested ID currently route to Gemini 3.6 Flash.

Gemini errors now show the stage, configured model, HTTP status and provider code when available, and Google's error message. An empty response records any block or finish reason. An invalid response includes a bounded text excerpt and identifies the malformed field when applicable. Diagnostics redact API keys and common credential formats before reaching Findings or Firestore. Each attempted stage failure writes structured diagnostic fields into `run_logs`, while failed persona cards, extraction errors, and the comparison summary show the corresponding message in Findings.

The missing-key check returns a specific setup error before any Gemini call. The run still keeps completed persona results if another persona or synthesis fails. These changes make a model mismatch, permission error, quota error, and malformed response distinguishable without reproducing the run or inspecting credentials.

Controlled SDK and Firestore tests checked HTTP 400, 403, 404, and 429, an empty HTTP 200 response with a block reason, malformed JSON with a redacted excerpt, and diagnostics in all three stage logs. They also checked the default, a custom override, the missing-key preflight, and preservation of successful responses.

TypeScript and the production build passed. A live extraction request for the bundled sample used `gemini-3.5-flash` and was aborted after its 20-second verification timeout. Gemini returned no HTTP status or report during that check. The live check made no Firestore writes.

## Step 5 Public Vercel APIs and Gemini retries

Date: 30 November 2026

Removed the development and localhost restriction from the study collection, study detail, run, and retry routes. They now accept requests on the deployed domain with the same Firestore persistence and input validation as local development. The isolated `/api/test-pipeline` route still returns 404 in production. This is a shared public demo. Anyone with access to the link can view saved studies and initiate runs, so the deployment's Firestore project should contain only material intended for public viewing.

Each extraction, shopper evaluation, and comparison now retries HTTP 429 or 503 twice on the primary model, after 2 and 4 seconds. If the third primary attempt still returns either status, the request uses the configured fallback once. The SDK's internal retries are disabled to keep the attempt count predictable. The primary and fallback share a 30-second deadline per call, including backoff, so the seven-call study can fit the 240-second Vercel function budget. A slow response can consume that deadline before all retries fit. Other errors and invalid output retain their diagnostic details and do not trigger automatic retries. A terminal fallback error records the fallback model and its response. Reports record the primary model and which models were attempted in that invocation.

`GEMINI_FALLBACK_MODEL` defaults to `gemini-3.5-flash-lite` and accepts a different model ID in `.env.local` or Vercel's environment settings. Backoff gives transient quota or overload responses time to clear. Fallback gives a separate model a chance to answer while retaining partial results if neither model succeeds.

Added ignore patterns for Finder files, AppleDouble metadata, the macOS archive folder, and the frontend ZIP. Environment files, dependencies, and Next.js output remain ignored, with `.env.example` available as the setup reference.

### Vercel setup

Import the workspace repository root as a Next.js project. Enable Fluid Compute for the run routes' 240-second maximum duration. Set the following server-side variables for Production and deploy after changing them.

- Required values are `GEMINI_API_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`.
- Optionally set `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL` to model IDs available to the Gemini project.

The current library endpoint returns full study documents in one response. It is suitable for a small demo collection. A growing collection needs pagination to stay under Vercel's response payload limit. After deployment, open the public link, run a study, and reload its Findings to verify the production credentials and Firestore persistence.

### Verification

`npm run build` and `npx tsc --noEmit` both passed. A local production server accepted the study and run routes with a non-local HTTPS host and returned 404 from the test endpoint. Controlled Gemini responses verified the exact attempt counts and backoff delays, fallback after exhaustion, same-model suppression, and preservation of the fallback error. Git's ignore checks confirmed the new patterns and the `.env.example` exception. This step did not deploy to Vercel.

## Step 6 Five-second human packaging test

Date: 30 November 2026

- Added a shareable `/test/[id]` participant page. It introduces the category and anonymous test, starts the five-second countdown after the image loads, and removes the image for the first-impression question. Switching away during exposure requires a restart. The image reappears for ratings and stays visible while the participant answers one follow-up and submits. Both existing stylesheets keep their original bytes.
- The dedicated participant GET returns exactly `id`, `study_name`, `product_category`, and `image_data_url`. The follow-up route uses only the participant's input, with the existing Gemini retry and fallback. If Gemini cannot provide a short, valid question, the route supplies a neutral preset so the participant can finish.
- The response route validates text and integer ratings from 1 to 5. It stores the anonymous response under `studies/{id}/human_responses/{submissionId}` and updates rating totals in one transaction. Resending an accepted submission ID does not count it twice. The acknowledgement exposes no participant data or study results.
- Submission attempts to refresh the cached human comparison. A synthesis failure leaves the response and exact rating averages saved. The cache tracks the response count and simulated report version so an older refresh cannot overwrite newer results. Gemini groups themes from the latest 100 responses, with quotes checked against the supplied answers and counts deduplicated by response. Averages use all saved responses. Only completed AI persona evaluations count toward the simulated averages.
- Findings has a **Copy 5-Second Test Link** button, an empty-state sharing prompt, and a **Simulated vs. Human Comparison** section. It shows side-by-side averages, sample sizes, human themes with quotes, and agreements and differences. A refresh control updates a stale or failed summary and can compare existing human responses against a newly completed AI run.

The test separates first-glance recall from ratings given on closer inspection. These describe different tasks, even though the rating dimensions match the simulated panel. Withholding the founder's intent from the participant routes and prompts avoids priming their answers. The existing Step 5 founder APIs remain public under the shared-demo deployment model. The participant API is blind in normal use, but the founder API is not an access-control boundary.

Chrome verification with API fixtures covered the timed image, hidden recall, image return, ratings, follow-up, confirmation, clipboard, and both empty and populated Findings. Controlled Firestore and Gemini checks covered the exact public fields, the blind prompt, integer validation, duplicate submission handling, exact averages, grounded sample quotes, and preservation of responses when synthesis failed. The production build, TypeScript check, and JavaScript syntax check passed. Both stylesheet hashes matched. This step did not send test responses to the live Firestore project.

## Step 7 Founder-led focus group Q&A

Date: 30 November 2026

- Added a Q&A section below the completed persona cards. Founders can address the whole completed panel or one shopper, fill the question with a suggested chip, and send a custom follow-up. The form shows when a reply is pending, keeps the question on failure, and displays saved replies with avatars, names, and cited packaging cues when available. Both existing stylesheets retain their original bytes.
- Findings requests three neutral suggested questions from the completed Stage 2 evaluations when it opens without cached suggestions. Gemini uses the existing retry and fallback behavior. The questions probe disagreements, doubts, and specific packaging cues. Suggestions are saved against the current report version and refresh after a new report. A suggestion failure still allows custom questions.
- The focus group endpoint validates that the target has a completed evaluation. Gemini receives the package image, visible extraction, the selected profiles and their locked evaluations, and prior exchanges. The founder's intended message and the intent comparison are excluded from both prompts. The server also withholds verbatim copies of the intent in the question and other text passed to Gemini. The transcript still records what the founder originally asked.
- Replies contain text and an optional visual cue. The server requires exactly one reply per requested shopper, attaches identity from the saved panel, and discards extra fields such as model-generated scores. The Firestore transaction writes only the conversation field. Neither that transaction nor the suggestions transaction writes Stage 2 evaluations, scores, or report fields.
- Firestore saves each turn on the study so it reopens in Findings. Concurrent changes to the transcript or the report cause a conflict instead of overwriting an exchange. The transcript is limited to 40 KiB to leave room in the existing Firestore study document. If it reaches that limit, earlier turns stay available.

The Q&A lets founders probe why a shopper reacted a certain way while keeping the initial evaluation comparable with the human test. It uses the Stage 1 evidence and saved Stage 2 responses as context, with the original scores held fixed.

The production build, TypeScript check, and JavaScript syntax check passed. Chrome checks with API fixtures covered suggested chips, single and whole-panel selection, loading, error recovery, reply cards, and reload. Controlled Gemini and Firestore checks verified exact target membership, removal of the founder's intent from prompt text, preservation of scores, suggestion caching, transcript persistence, and rejection of a stale write. Both stylesheet hashes matched. Verification used test fixtures for Gemini and Firestore.

## Step 8 Owner usage and evaluation dashboard

Date: 5 December 2026

- Added Firestore `telemetry_logs` for study runs, run retries, focus group exchanges and generated suggestions, participant follow-ups, and human comparison refreshes. Each entry records the outcome, study, pipeline stage, configured primary model, models called, latency, and errors. Counts come from actual SDK HTTP attempts. Primary calls include retries, and fallback calls are counted separately. Cache hits do not count as Gemini operations. A failed telemetry write does not undo a completed study or response.
- Added `GET /api/owner/metrics` and `/owner`. The public demo dashboard shows totals, a study evaluation table, and the most recent 25 errors or fallback events from telemetry and run logs. It reads scores and counts from saved studies and human response documents. It does not return image data, raw participant answers, or model response excerpts.
- Visual grounding is the percentage of valid completed persona rating dimensions with a nonempty saved cue. It is a measure of cue coverage. The dashboard also counts visible claims, design cues, and unclear details from Stage 1. Persona differentiation uses population standard deviation across completed personas' three-score means when at least two complete sets exist. Human alignment uses the mean absolute error across the groups' three average ratings when each comparison is available. Global grounding pools rated dimensions; global SD and MAE average the eligible studies equally.
- Older studies still get evaluation metrics. Each terminal study without run telemetry contributes one inferred run outcome, with its latency labeled **Legacy run**. Average latency and model call share use measured telemetry only. Historical reports that identify multiple attempted models can still flag fallback, but their actual request counts cannot be recovered.
- Linked the dashboard from the top navigation and added a one-click CSV export of evaluation and usage by study. CSV fields are escaped for quotes, delimiters, and spreadsheet formulas. Both existing stylesheets are unchanged.

This gives DISC 472 reproducible measures for cue coverage, shopper score variation, and agreement with human ratings, while separating model reliability from evaluation quality. The dashboard reads the demo collections on request and is intended for the current course project dataset.

The production build and TypeScript check passed. A production smoke test verified the home-page link, dashboard route, and the Firestore-unavailable response from both API formats. Controlled Firestore and Gemini fixtures verified legacy calculations, retry and fallback accounting, failure logging, filtering of raw excerpts, and CSV escaping. Both stylesheet hashes matched. Verification made no writes to the live Firestore project.

## Step 9 Editable shoppers and target audience

Date: 5 December 2026

- Added an optional **Target shopper** field to the Brief. Drafts keep the current value when navigating between the Brief and Panel. The create API accepts `target_shopper`, trims it, enforces a 300-character limit, and omits blank values. It accepts the new snake-case brief payload and still supports the earlier camel-case callers. Saved studies return the field to the founder and display it when reopened.
- The Panel modal edits name, priority, buying goal, what the shopper checks first, and reason for doubt. **Save Profile** updates the draft card immediately. **Reset to Default** restores that shopper's original fields. Running the panel saves all five profiles and the optional audience as a Firestore snapshot. Saved profiles stay read-only so the displayed brief and panel continue to match the original evaluation and linked human test.
- Stage 2 uses the saved profile and audience as context for each independent evaluation. Stage 3 receives the completed profiles, their evaluations, the audience, and the intended message. Focus Group Q&A uses the stored audience and selected profiles. Stage 1 uses only the image and category. Stage 2 and Q&A withhold the intent and redact verbatim copies found in the new free text. The anonymous test still uses a dedicated projection of ID, study name, category, and image.

Audience context helps Gemini make recommendations relevant to the intended shopping situation while retaining the differences among the five shopper profiles. A saved snapshot makes the evaluation and Q&A traceable to the brief that produced them. Both stylesheet files retain their original bytes.

The production build, TypeScript, and JavaScript syntax checks passed. Chrome with fixture APIs verified image upload, all five edits, reset, the creation payload, and reopening a saved brief and panel. Controlled Firestore and Gemini checks verified validation, round-trip persistence, legacy studies without an audience, exact customized profiles across the three relevant operations, and strict participant projection. No fixture studies were written to live Firestore.

## Step 10 Multi-design comparison and variant-specific human tests

Date: 5 December 2026

- The Brief accepts up to three labeled packaging designs, with optional titles, individual previews, and replace/remove controls. The browser compresses each image to JPEG at 0.82 quality, starting at a maximum of 1,200 pixels and scaling down further when necessary to stay within a 240 KiB data URL. The server validates each image and caps the encoded size for multi-design uploads. Design A uses the original study document and report fields. Designs B and C use separate Firestore documents to avoid combining the images and reports under the 1 MiB document limit.
- The browser runs each design in its own request to stay within the existing Vercel function duration. Each image goes through blind extraction and independent persona evaluation with no rival design in the prompt. A pending or failed design can continue without rerunning successful personas. Once all designs have five completed evaluations, five separate forced-choice requests send the labeled images and only that voter's locked evaluations. The founder's intent appears only in comparison synthesis, which also receives the target shopper. The server tallies votes, resolves a tied vote with the locked rating totals and then design order, and caches the verdict against the independent report versions. Telemetry records each design run and comparative voting.
- Findings keeps the original single-design report path. For multiple designs it adds a scoreboard with vote counts, score averages, the winner, trade-offs, and individual votes. The design switcher shows that design's extraction, persona cards, and human comparison. Focus Group Q&A opens after voting for a multi-design study. It receives all images and each selected shopper's own locked assessments and vote.
- The copy buttons share `/test/[id]?variant=A|B|C`. The test defaults to A for a missing or invalid query. A valid but unuploaded design returns an error. The participant route projects only the selected design's ID, title, image, and the study name and product category. Anonymous responses and human summaries are stored per design. Existing responses without a variant ID remain assigned to A.
- Owner metrics count one row per study, sum ratings and responses across its designs, and compute SD and human alignment within each design before averaging them. CSV includes the total persona slots so completed evaluations have the correct denominator. Both existing stylesheets remain byte-for-byte unchanged.

Independent first impressions keep a competing design from anchoring the initial ratings. The later votes record direct trade-offs, and the separate human links preserve a one-to-one match between each package and its participant ratings.

The app advances through `POST /api/runs` with `{ studyId, variant }` and then `{ studyId, compare: true }`. A design retry uses the existing retry route with its variant query. If the browser closes, completed design reports stay saved and Findings can continue the remaining work.

Controlled Firestore and Gemini checks verified split storage, three isolated image evaluations, five blind votes, deterministic tallying, cached verdicts, isolated public payloads and human summaries, Q&A vote context, variant-matched owner metrics, and the single-design run. Chrome fixtures verified compressed uploads, request order, the scoreboard, design switching, and opening the copied Design B test link. No fixture data went to live Firestore.

The final production build, TypeScript check, and JavaScript syntax check passed. Both stylesheet hashes matched.

## Step 11 Study deletion and Findings exports

Date: 5 December 2026

- Added a **Delete** control to each saved Library card. The confirmation names the study and explains that its evaluations, designs, and human responses are permanently removed. When the API confirms deletion, the card disappears immediately, any open view of that study returns to the Library, and a toast confirms the result.
- Added `DELETE /api/studies/[id]`. Firestore batches delete variant documents, nested or linked human responses, run logs, and study-specific telemetry. Cleanup removes the root last so an interrupted deletion can be retried. A short transaction lease excludes duplicate deletions, rejects deletion during active design runs, and prevents new linked writes during cleanup. The route returns 404 for a missing study. It follows the existing public demo access model, with confirmation in the Library UI.
- Added **Export Markdown (.md)** and **Print / Save PDF** to Findings when at least one shopper evaluation is complete. Both use the same saved snapshot, with the brief and profiles, multi-design vote results if available, design-by-design evidence and ratings, human comparison where available, and the Q&A transcript. The Markdown downloads as `<study-slug>-findings.md`.
- The PDF control opens a self-contained print view with editorial typography, inline page rules, and embedded packaging images. It waits for the thumbnails before opening the browser's print dialog, where the founder can choose Save as PDF. Neither shared stylesheet changed.

The shared export content keeps the downloadable brief and printable report aligned with Findings. Cascading deletion keeps the participant records and owner telemetry tied to the lifetime of their study.

`npm run build`, `npx tsc --noEmit`, and JavaScript syntax checks passed. Both stylesheet hashes matched. A controlled Firestore test covered missing IDs, active runs, multiple deletion batches, an interrupted cleanup followed by a retry, and unrelated records. Chrome verified the Markdown download, both embedded images in the print view, PDF rendering, and that canceling deletion sends no request. No live Firestore records were deleted during verification.

## Step 12 Founder sign-in and private study history

Date: 6 December 2026

- The founder workspace signs in through Firebase Google popup or email and password, with an account creation option. The browser loads the official Firebase web modules and uses the public configuration endpoint at runtime. It sends a current Firebase ID token with each founder API request. Sign-out clears the draft and cached history, closes private dialogs, and aborts outstanding browser requests.
- The server verifies the token with Firebase Admin and uses the verified UID to scope study lists and authorize detail, runs, retries, focus group prompts and replies, human comparison refresh, and deletion. New studies and variant documents store the creator UID and, when present, email from the verified token. A missing or invalid token returns 401. A signed-in user without ownership receives 403. Existing unowned studies are excluded from founder libraries.
- The five-second test and participant APIs remain anonymous, including variant links, follow-up, and response submission. The public data route still returns only the chosen design and its display metadata. The Owner Dashboard and metrics endpoint stay open by design. They expose study creator emails where present and identify unowned studies as **Legacy (unassigned)**.
- For deployment, register a Firebase web app in the same project as the Admin service account. Set the four `NEXT_PUBLIC_FIREBASE_*` values from `.env.example`, enable Google and Email/Password in Firebase Authentication, and add the deployment hostname and any local test hostname to Authorized domains. Publish the included `firestore.rules` in the target project to block direct browser reads and writes. ShelfNotes accesses Firestore through the server's Admin SDK. Both stylesheet files remain unchanged.

Founder ownership protects saved briefs, reports, and run controls while leaving the participant experience shareable without an account.

`npm run build`, `npx tsc --noEmit`, and the browser script syntax check passed. Both stylesheet hashes matched. Controlled Firebase fixtures verified 401/403 handling across the founder routes, stable owner attribution on parent and variant documents, exclusion of legacy studies from private lists, and the anonymous public projection. Chrome fixtures verified Google sign-in and account creation controls, inline email/password errors, token attachment, and clearing a prior account's draft and Library. This verification did not create live Firebase accounts or publish rules.

## December 10, 2026 production diagnostics

- Chrome reproduced the signed-in Library failure on `GET /api/studies` with HTTP 500. The live health endpoint returned `ok` and the Owner Dashboard loaded Firestore metrics. Vercel runtime logs identified `ERR_REQUIRE_ESM` while the Firebase Admin Auth dependency `jwks-rsa` loaded `jose` through CommonJS. The scoped npm override selects the CommonJS-compatible `jose@5.10.0` only for this dependency chain, retaining Firebase Admin token verification and study ownership checks.
- The Owner Dashboard recorded Gemini `503 UNAVAILABLE`, `504 DEADLINE_EXCEEDED`, aborted calls, and a transport failure. Gemini retries now cover temporary network failures and upstream 502 and 504 responses alongside 429 and 503. When a distinct backup model is configured, the primary gets at most 20 seconds of the existing 30-second stage budget so a slow primary leaves at least 10 seconds for a fallback. Authentication and request errors still surface directly.
- The production build and standalone TypeScript check passed. With Node's CommonJS-to-ESM interoperability disabled, Firebase Auth loaded, RSA key lookup worked, and the built founder routes returned 401 for missing or invalid tokens. Mocked Gemini calls confirmed retry and fallback on 504, fallback after a slow primary, and immediate reporting of a 401.

## OpenRouter GPT-5 Nano pilot

- New AI operations use `openai/gpt-5-nano` when the server has an `OPENROUTER_API_KEY`. Assigning `OPENROUTER_MODEL` allows a different OpenRouter model. Environments without the OpenRouter key continue to use Gemini, and interrupted studies resume on their original model when a checkpoint is available.
- OpenRouter receives the same blinded prompts and labeled packaging images as Gemini. Strict JSON schemas and the existing runtime validation cover extraction, shopper evaluations, synthesis, design votes, and follow-up workflows. Rate-limit, network, and temporary server failures use the existing bounded retry policy.
- Firestore telemetry records the sum of OpenRouter's reported response charges and the number of responses with billing data. Evaluation runs also emit the study ID and cost to Vercel logs for reconciliation.

## Next.js to n8n webhook integration

- Added three optional server-only webhook URLs and one shared `N8N_WEBHOOK_SECRET`. Next.js sends that secret in `X-ShelfNotes-Key`. Each operation uses the local TypeScript pipeline when its URL is blank. A configured webhook's HTTP, timeout, or response validation failure surfaces as an error so an upstream failure cannot silently trigger a second paid run.
- The run and retry routes allow up to 300 seconds. The evaluation route leases all design documents, submits one study snapshot, and writes the validated design reports, ballot tally, and blind MCQs in one Firestore transaction. Workflow 1 accepts saved extraction, completed ratings, and questions on retries. It regenerates missing work, compares the designs, and keeps the completed ratings locked.
- Focus Group and Human Comparison keep their existing Firebase authorization, Firestore updates, and race checks. The founder UI still receives the updated conversation or saved study. The five-second participant page stays anonymous and shows design-specific MCQs after the packaging is hidden when questions are available. Earlier tests with no questions still use open recall, ratings, and a follow-up.
- Owner telemetry records n8n operation outcomes and latency. OpenRouter per-call billing and retry details are available separately on the n8n/OpenRouter side. Local call metering remains in place.
- Import and publish the three workflows from `n8n/` and bind the webhook and OpenRouter Header Auth credentials. Deploy with the production webhook URLs from n8n and the matching shared secret. Use the updated evaluation workflow so retries can resume from Firestore snapshots.

`npm run build`, `npx tsc --noEmit`, and the browser script syntax check passed. Both shared stylesheet SHA-256 hashes matched their original bytes. Mocked Next.js, Firestore, and n8n calls verified founder authorization, saved A/B outcomes, checkpoint retries, anonymous MCQ validation, conversation persistence, human comparison, webhook error handling, and fallback when a URL is blank.
