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
