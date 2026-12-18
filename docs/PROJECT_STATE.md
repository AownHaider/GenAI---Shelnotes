# ShelfNotes rebuild — living project state

**Read this first after any context reset.** Update it at every milestone. Never put secrets here.

## 1. Situation
- **Course:** DISC 472 (Generative AI and Business), Group 9: Murtaza Ihsan, Aown Haider, Mujtaba Ihsan.
- **Presentation (16 Dec 2026) went badly:**
  - The feedback called the project trivial, with hard-coded personas.
  - The technical feedback "expected more; you stayed at the base idea".
- **Final submission:** 18 Dec 2026, 11:55 pm. Target: tool done by early Friday 18 Dec.
- **Base idea can't change:** packaging perception, i.e. the gap between the message a brand intends and the one shoppers take away.
- **The fix:** turn it into a synthetic consumer research engine. Data-grounded population → theory-based segments → standard pack-test protocol on hundreds of agents → weighted, uncertainty-aware KPIs → human respondents mapped into segments for calibration.
- **What the feedback asked for:**
  - grounding in consumer-behaviour theory
  - demographics and psychographics, region-specific
  - a proper onboarding wizard
  - well-thought-out branches
  - real-world usefulness
  - a "how could this replace Nielsen analysts" framing
  - human data used to map people to personas rather than only to compare averages
- **No primary data collection** beyond the tool's own human test link.

## 2. Product flow (agreed)
1. **Landing:** sample study, method page, pricing.
2. **Sign in:** Firebase, Google or email.
3. **Workspace home:** studies, audience library, usage meter.
4. **Wizard:**
   1. Product: category, price, channel.
   2. Market: country, region, city, with a census snapshot and data tier.
   3. Objective, which sets the method: communication test / which design (sequential monadic + forced choice) / redesign vs current / shelf vs competitors / claim test.
   4. Designs (1–3) + intended claims ranked + competitors (Open Food Facts).
   5. Target audience: plain words → filters → % of market.
   6. Study plan review → Launch.
5. **Build market:** about 300 consumers sampled from WVS respondents raked to census, with a representativeness check and consumer cards.
6. **Segments:** 4–6 data-derived segments (PCA + GMM), each with size, trait bars, evidence, and a review quote. The founder can include or exclude segments and define custom segments by filters only.
7. **Fieldwork (live):** glance vs full processing depth (ELM) → unaided recall → hierarchy-of-effects measures via SSR → means-end ladder → forced choice.
8. **Results tabs:**
   - Summary: verdict, top 3 actions
   - Funnel with confidence intervals
   - Claims scorecard: noticed / understood / believed, plus misreadings
   - Segment heatmap
   - Pack analysis: computed saliency, legibility, contrast
   - Shelf
   - Why: drivers + ladders
   - Verbatims
   - Method and confidence
9. **Ask your market (core):** ask a segment or one consumer. A multi-agent moderated focus group is a stretch goal.
10. **Recruit real shoppers:** link and QR → screener (short-form real scales) → 5-second test → mapped to segment → twin vs human → shrinkage calibration and fidelity per segment → coverage warnings.
11. **Iterate:** v2 on the same seeded population, with a change report.
12. **Export** an agency-style report.

**Supporting screens:** study library, audience library, method & validation page (includes the chat-personas baseline), plans with enforced usage limits (required by the brief), and a protected owner dashboard.

## 3. Key decisions
- **Keep the current visual theme:** warm off-white, near-black, pill buttons, colour blobs. Blobs now represent segments. Add only new components: stepper, population dot view, charts.
- **Markets:** Pakistan (national, provinces, major cities) and US (national + census regions), both fully data-backed. Other WVS countries are optional "summary-table" markets. Everything else is "coming soon". Data tiers A/B/C are shown in the UI.
- **Categories:** 2–3 category packs (protein bars, packaged beverages, skincare or personal care) defined as config + benefit items.
- **Data is built in.** It is processed offline into market packs, not fetched live. Exception: Open Food Facts is fetched live for competitors.
- **WVS licence:** non-commercial, no redistribution. **The repo is public, so never commit WVS microdata.** It stays server-side only (Firestore or private storage).
- **Models:**
  - GPT-5 Nano via OpenRouter for agents (existing key).
  - Embeddings: `openai/text-embedding-3-small` via OpenRouter, same key, $0.02/M tokens. Same model as the SSR paper.
  - The old Gemini path is a legacy fallback.
- **PCA is kept** and also drives the 2D "market map".
- **Interpretability:** every stat gets a plain-language line. Method detail sits behind "How we know".

## 4. Research-driven corrections (from docs/research/)
1. WVS has **no validated consumer scales**. Agent traits are labelled "**WVS proxy indices**". Real short-form scales (SKEP, NFC, price/value consciousness, health consciousness, RPII) are used **only in the human screener**.
2. Add **category benefit-importance items** (Haley's benefit segmentation). Agents answer them conditioned on their real WVS profile. Cluster on values + benefits.
3. **Pakistan is the weakest market for LLM fidelity** (WEIRD bias). Report validation per country and lean on calibration.
4. **Validate on held-out WVS items** (k-fold item hold-out) to avoid circularity.
5. Condition agents on **first-person survey answers, not identity labels** (to avoid flattening).
6. Attention = **computed saliency** (spectral residual + clutter + % attention per area of interest). The "glance" is described as ELM processing depth, not attention.
7. **SSR:** pin model, temperature and seed; average over several anchor sets.
8. **Calibration** = empirical-Bayes shrinkage with intervals, not point corrections.
9. "Dexter" = probably Andy Dexter (Signoi / C+R Research), who builds persona simulations from segmentation data.

## 5. Techniques (lean core)
- **Population:** raking (IPF) of WVS respondents to census marginals; WVS proxy indices with Cronbach's alpha.
- **Segmentation:** PCA + GMM, with the number of segments chosen by BIC and silhouette.
- **Agents:** RAG-grounded (review snippets + category knowledge), seeded.
- **Scoring:** SSR via embeddings.
- **Statistics:** bootstrap CIs, two-proportion and permutation tests, regression-based driver analysis.
- **Verbatims:** embedding clustering + LLM labels.
- **Humans:** classified into segments by GMM posterior on the screener; shrinkage calibration.
- **Validation:** JS or Wasserstein distance vs held-out WVS answers, test-retest, segment separation, and a chat-persona baseline comparison.
- **Pack analysis:** saliency map, legibility (downscale + read), CIEDE2000 contrast.
- **n8n:** sub-workflows, batched agent runs, retries, scheduled validation.
- **Dropped:** SHAP, BERTopic.

## 6. Infrastructure and access
- **Live site:** https://gen-ai-shelnotes.vercel.app. It deploys from `main` of AownHaider/GenAI---Shelnotes, which is **public**.
- **Code home: private repo `murtazaihsan2718-oss/shelfnotes-v2`, branch `main`.** The working copy /home/user/GenAI---Shelnotes has a remote `v2`, and the local branch tracks v2/main. Push with `git -c push.negotiate=true push origin HEAD:main`. Aown's public repo (origin) is not writable from here; Murtaza can push the final code there later as a collaborator.
- **Cloud environment** "GenAI---Shelnotes" (personal). Allowed hosts: gen-ai-shelnotes.vercel.app, www.gstatic.com, openrouter.ai, api.census.gov, www.pbs.gov.pk, world.openfoodfacts.org.
- **n8n:** user's instance https://n8n.devplusops.com (course instance; it holds their other labs, which must not be touched). API key saved as an environment network secret (header X-N8N-API-KEY, injected by the proxy); verified 17 Dec 00:35 with a list of workflows. Create new ShelfNotes workflows alongside, never edit others.
- **OpenRouter:** the old key is on Aown's account and isn't retrievable. The user will create their own key + credits in the morning of 17 Dec. Do not ask for the credential again unless the user asks.
- **US Census API** needs a key (redirects to missing_key.html), so it isn't used. The US uses the WVS W_WEIGHT + raking to 2020 Census regions. **The user declined storing the OpenRouter key in this environment: do not ask again.** Live LLM tests run on the Vercel preview using Vercel's env vars.
- **Test account on the live site:** shelfnotes.review.1797465191402@example.com (throwaway; password is in the scratchpad scripts only).
- **Existing stack:**
  - Next.js 16 (webpack), Firebase Admin + Auth, Firestore.
  - Frontend is static `public/app.js` + `findings.js`.
  - `src/lib/ai-pipeline.ts`, `study-store.ts`, `n8n-client.ts`.
  - Three n8n workflows in `n8n/`.
- **Known bugs:**
  - Some persona notes are saved truncated ("The bold").
  - The participant page heading uses a serif font that doesn't match the brand.
  - `/api/owner/metrics` is public and exposes creator emails.
  - No usage limits or plans exist.
  - `analysis/vehicle-year-medians.R` is a stray file.

- Git remotes (17 Dec): `origin` = murtazaihsan2718-oss/shelfnotes-v2 (push with `git -c push.negotiate=true push origin HEAD:main`), `aown` = AownHaider/GenAI---Shelnotes (read-only). Remotes swapped so the session stop hook checks the right repo.

## 7. Status log
- 16 Dec: context reviewed; live site reviewed (screenshots in the scratchpad); research briefs written (`docs/research/`); commit made locally (push blocked).
- 17 Dec (early):
  - User downloaded WVS wave 7 (standard CSV v6.0 + codebook + questionnaire) and created an n8n API key (Custom scopes: workflows/executions, optionally credentials, 7-day expiry).
  - Waiting on: file upload, n8n URL.
- 17 Dec: private repo shelfnotes-v2 created by user; full history pushed to its main. Hosts for OpenRouter/census/OFF allowed.

- 17 Dec ~00:50: **Market pack pipeline done** (`scripts/market_pipeline/`). Outputs `src/data/markets/{pak,usa}.json` (meta, segments, classifier) + `{pak,usa}.agents.json` (1,500 synthetic agents each).
  - Pakistan: n=1,986, raked to Census 2023 age×sex×urban + province (deff 1.18), k=3, ARI 0.72.
  - US: n=2,589, W_WEIGHT + raked to regions (deff 1.56), k=5, ARI 0.75.
  - Silhouettes are low (0.08 / 0.01), which is normal for continuous attitudes, so agents carry soft posteriors.
  - Synthetic agents: k-NN item-wise donor mixing within segment × age × sex × urban. Checked: 0 exact copies of any WVS respondent; median best overlap ~70%.
  - The Q47/Q48 error in the theory brief is fixed.

- 17 Dec ~02:30: **Engine built** (`src/lib/engine/`, all typechecked):
  - `markets.ts`: packs, audience filters, stratified sampling, GMM classifier. Matches sklearn on 300/300 agents.
  - `categories.ts`: benefits, involvement, market shopping context.
  - `persona.ts`: first-person grounding from answers; ELM depth.
  - `llm.ts`: OpenRouter chat/embeddings, mock mode, `chatBatch` via n8n if `N8N_LLM_BATCH_WEBHOOK_URL`.
  - `ssr.ts`: 6 constructs × 3 anchor sets.
  - `protocol.ts`: stage 1 unaided + stage 2 aided/ladder/benefits/choice.
  - `stats.ts`: bootstrap, permutation, Wilson, OLS drivers + Pratt, EB shrinkage, JSD.
  - `analysis.ts`, `service.ts` (lifecycle, batches of 6), `ask.ts`, `human.ts`, `store.ts` (Firestore or `.data/` dev file store), `api.ts` (auth, plans/limits).
  - Routes under `src/app/api/v2/`.
  - Mock end-to-end test: `SHELFNOTES_MOCK_LLM=1 SHELFNOTES_DEV_STORE=1 npx tsx scripts/dev/e2e-mock.ts`.
  - Postmaterialism switched to Y002 (askable Q154/Q155) and kept as a trait. Pakistan is now k=4 with ARI 0.63: no k reached 0.70, so the fallback picked the most stable. Report this.
- 17 Dec (morning): **Studio UI built and pushed** (commit a727697 on shelfnotes-v2 main).
  - `/studio` (public/studio.html + public/studio/*.js): landing with auth, workspace, market explorer, 6-step wizard, fieldwork view, results tabs (summary, claims, segments, why, verbatims, pack analysis, ask your market, real shoppers, method), respondent drawer, markdown export, iterate (v2).
  - `/s/:id` (public/shopper.html): real-shopper flow (demographics, 24-item WVS screener, 5-second exposure, unaided, stated, claims), then segment assignment.
  - Fixes:
    - Batch race: each batch writes only its own `responses/{n}` doc.
    - Atomic writes in the dev store.
    - Deep links now wait for auth.
    - Headline numbers rounded.
    - Chart and pack sizing.
  - Checked: Playwright walkthrough in mock mode (full flow + 4 shopper submissions + all tabs), no console errors.
  - Run locally: `SHELFNOTES_MOCK_LLM=1 SHELFNOTES_DEV_STORE=1 SHELFNOTES_DEV_AUTH=1 npx next dev -H 127.0.0.1`, then open /studio.
  - Known issues and notes:
    - Message match shows ~0% in mock mode (an artifact of the hashed mock embeddings); recheck live.
    - Studies finalized before the rounding fix keep the unrounded headline.
    - Humans don't rate believability directly, so that calibration table has no human column.
- 17 Dec (morning, cont.):
  - **n8n batch executor** created on n8n.devplusops.com as "ShelfNotes v2 - LLM batch executor" (id hjT1Jez8HzneGqiQ). It is **inactive**, and the user's other workflows are untouched.
    - Source: `n8n/shelfnotes-v2-llm-batch.json`, generated by `scripts/dev/make_n8n_batch.py`.
    - Webhook path: `shelfnotes-v2-llm-batch`.
    - The API key cannot manage credentials (403), so the user must, in the n8n UI:
      (a) attach a Header Auth credential `X-ShelfNotes-Key` = N8N_WEBHOOK_SECRET to the Webhook node;
      (b) attach a Header Auth credential `Authorization: Bearer <OpenRouter key>` to the OpenRouter node;
      (c) activate the workflow.
    - Then set N8N_LLM_BATCH_WEBHOOK_URL=https://n8n.devplusops.com/webhook/shelfnotes-v2-llm-batch in Vercel.
    - Without it, the app calls OpenRouter directly (concurrency 8), so n8n is optional for a working demo.
  - **Owner gate:** `src/proxy.ts` puts HTTP Basic auth (user `owner`, password SHELFNOTES_OWNER_PASSWORD) on /owner and /api/owner/*. Both return 404 while the password is unset.
  - `analysis/vehicle-year-medians.R` + `.png` are unrelated to ShelfNotes (vehicle listings) and left in place; ask the user before removing them.
  - **Validation harness** `scripts/dev/validate.ts`.
    - Measures 7 held-out WVS items (Q27, Q71, Q131, Q199, Q106, Q108, Q110), none of them used for grounding or segmentation.
    - Real respondents are classified into segments with the app's classifier; the target is the per-segment WVS-weighted distribution.
    - Methods compared on the same 30 agents per segment:
      - grounded agent;
      - chat persona (demographics only);
      - random (worst case);
      - real respondents resampled (best possible at this n).
    - Metric: JSD.
    - Mock check passed. The live run needs OPENROUTER_API_KEY: `OPENROUTER_API_KEY=... npx tsx scripts/dev/validate.ts 30` (~480 calls, a few cents). It writes `src/data/validation.json`, which the Method page shows.

- **17 Dec 2026, brief gaps (run log, failures, admin, schedule, usage, numbers).**
  - Run log: every n8n step writes to `v2_runs` (`src/lib/engine/runlog.ts`) with step, time, result, calls, tokens and cost. Failures are recorded too.
  - Polite failures: runner.ts turns timeouts, unreachable or switched-off workflows into plain messages ("Nothing you entered was lost"). Fieldwork, analysis, ask and the shopper survey show a Try again button and keep what was typed.
  - Owner admin page `#/admin` (`public/studio/admin.js`, `/api/v2/owner/overview`): customers, usage, cost per customer, runs with failed first, latest daily digest. Non-owners get 403. Owners come from SHELFNOTES_OWNER_EMAILS.
  - Workflows renamed with the G09 prefix in build.mjs. deploy.py renames in place (matches old names and webhook paths) and has `--dry-run` and `--only`.
  - New scheduled workflow "G09 Daily health check" (id 2xfNICQKFteL0sZF, active, 7:00 Asia/Karachi): reads `/api/v2/n8n/health`, writes a digest with gpt-5-nano, posts it to `/api/v2/n8n/digest`. Both endpoints need the X-ShelfNotes-Key header.
  - Usage dashboard on the Studies page (`public/studio/usage.js`, `/api/v2/usage`): studies, consumers, questions and real shoppers per week.
  - Measured costs and the break-even working are in `docs/A11_NUMBERS.md`.

## 7b. Morning checklist (needs the user)
1. OpenRouter key with credits → run validation (above), commit validation.json.
2. Vercel:
   - Import murtazaihsan2718-oss/shelfnotes-v2.
   - Env: OPENROUTER_API_KEY, the Firebase vars (same as the old project), SHELFNOTES_OWNER_EMAILS, SHELFNOTES_OWNER_PASSWORD, optionally N8N_LLM_BATCH_WEBHOOK_URL + N8N_WEBHOOK_SECRET.
   - Add the new domain to Firebase Auth authorized domains.
3. Optional: in n8n, attach the 2 credentials to "ShelfNotes v2 - LLM batch executor" and activate it.
4. ~~Homepage~~ DONE: "/" opens the studio (also at /studio); the old v1 landing is at /index.html.
5. Live smoke test: one small study (2 designs × 30), one ask, 2-3 real-shopper submissions.
- 17 Dec (afternoon), user feedback round 1 (user ran it locally):
  - **Need-states per study:** k-means on within-person-centred benefit ratings, k = 2..4 chosen by silhouette, each state at least 10%; named from each state's top 2 benefits, cross-tabbed with value segments. Shown in the Segments tab.
  - **Message takeaway is now a relative test:** the takeaway must be closer to the intended message than to any category benefit message (floor 0.3). The summary card shows "what they took away" shares. This replaced the fixed 0.45 cosine cut-off, which gave 0% in mock mode.
  - **Respondent map:** the Segments tab plots respondents on the market PCA map, coloured by purchase intent. Segment cards show trait bars.
  - **Saliency:** spectral residual on the 3 CIELAB channels, border fade and centre bias. The Pack tab shows it next to the "first noticed" themes from consumers, with the model's limits stated.
  - **Wizard:** the audience step shows value segments as cards with their descriptions.
- 17 Dec (afternoon), feedback round 2:
  - "/" is now a real landing page; the workspace moved to #/studies (nav "Studies"); sign-in goes to #/studies.
  - Wording is now consistently "value segments" vs "need-states".
  - **Design rules (user preference, keep):** no em dashes, no pills or tags, no mono uppercase eyebrows, no 01/02 numbering, no uppercase table headers, plain sentence-case text.
  - Method page rewritten to be market-neutral, with a plain-language psychographics table (index, items, why it matters). The markets table comes from data.
- **Markets:** the full WVS-7 file (66 countries) is at /home/user/wvs_data/wvs7.csv (symlink to the upload). No new download is needed to add countries.
- **How the user runs it locally:** `SHELFNOTES_MOCK_LLM=1 SHELFNOTES_DEV_STORE=1 SHELFNOTES_DEV_AUTH=1 npx next dev`, then `git pull` and a browser refresh.
- 17 Dec (evening), **market screen** (`scripts/market_pipeline/screen_markets.py`; results in `scripts/market_pipeline/screen/screen_results.json`, aggregates only). Same PCA + GMM as the build, WVS weight only:
  | Market | n | Year | k | Stability (ARI) | Notes |
  |---|---|---|---|---|---|
  | PAK | 1995 | 2018 | 4 | 0.58 (0.63 with census raking) | usable, soft |
  | USA | 2596 | 2017 | 4 | 0.85 | strong |
  | IND | 1692 | 2023 | 3 | 0.55 | usable, soft; most recent survey |
  | BGD | 1200 | 2018 | 4 | 0.62 | usable, soft |
  | IDN | 3200 | 2018 | 6 | 0.76 | strong |
  | EGY | 1200 | 2018 | 3 | 0.80 | strong; 21 governorates |
  | TUR | 2415 | 2018 | 3 | 0.87 | strong; no region codes |
  | GBR | 2609 | 2022 | 3 | 0.56 | usable, soft; Q287 (class) missing; 135 local regions |
  | NGA | 1237 | 2018 | 3 | 0.53 | below 0.55: excluded for now |
  | BRA | 1762 | 2018 | 3 | 0.48 | excluded |
  | DEU | 1528 | 2018 | 4 | 0.58 | usable, not chosen |
  | MYS | 1313 | 2018 | 3 | 0.86 | strong |
  - Rule used: strong at ARI >= 0.70; usable with soft boundaries at 0.55-0.70; excluded below 0.55. All have n >= 1,200 and full item coverage (except GBR Q287).
  - Chosen to add: IND, BGD, IDN, EGY, TUR, MYS, GBR (9 markets in total). New markets use the WVS calibration weight W_WEIGHT; census raking stays PAK + USA only until census tables are added.
- 17 Dec (night), **9 markets built and the app made market-generic:**
  - Pipeline: `build_market_pack.py --only IND,...` reads wvs7.csv by B_COUNTRY_ALPHA (cached), weights = W_WEIGHT trimmed to [0.2, 5]. Regions come from `scripts/market_pipeline/regions.json`, made by `make_regions.py <codebook.txt>` from the codebook annex and grouped: EGY 4 CAPMAS groups, MYS 5 regional groups, TUR 12 NUTS-1 (from N_REGION_WVS), GBR London / rest of England / Scotland / Wales, IND, BGD and IDN as listed. A full 7-market build takes about 7 minutes.
  - Final builds: IND k=3 ARI 0.535 (borderline, flagged on the Method page), BGD k=4 0.62, IDN k=6 0.75, EGY k=3 0.80, TUR k=3 0.87, MYS k=3 0.86, GBR k=3 0.57. Low religiosity alphas in very religious countries are reported (ceiling effect).
  - Segment names (segment_labels.json), e.g. IND Young, online and optimistic / Struggling and doubtful / Older, rural and religious; EGY Young, urban and online / Offline homemakers / Older, religious and distrustful men; GBR Online, busy and worried / Older, secular and settled / Older, religious and offline. Names were patched into the packs directly; a rebuild re-applies them.
  - Classifier parity: 300/300 in every market (BGD 299/300, one tie).
  - App: `src/lib/engine/locale.ts` holds per-market name, currency, price_ref (scale only), region label, education wording and general shopping context. MarketCode is now a string. categories.ts context is optional per market and falls back to the locale context. The wizard asks for the market first (so the price shows the right currency). The market page has a dropdown; the landing and studies pages show a markets table. A 6th segment colour #008a17 (validated) was added; blobs take their colour from SEG_COLORS.
  - validate.ts runs every market (or VALIDATE_MARKETS=GBR,IDN). Raw per-country CSVs with only the needed columns are in /home/user/wvs_data (never commit). A live run is about 240 calls per market.
  - Browser check (demo mode): landing, studies, IDN and GBR market pages, method, a full GBR study, and the shopper form (GBR education and region labels). No errors.
- 17 Dec (night), **backend moved into n8n** (user: "we need all our logic/backend stuff on n8n like we even had it before"):
  - `src/lib/engine/pipeline.ts` holds every study step as pure functions (no DB, env or network). `runner.ts` calls the n8n workflow for each step when N8N_BASE_URL + N8N_WEBHOOK_SECRET are set, else runs the same functions locally (dev and demo). The app only samples consumers, stores results and serves pages.
  - Five workflows on n8n.devplusops.com, generated by `node scripts/n8n/build.mjs` into `n8n/`. Each Code node carries a 63 KB esbuild bundle of the pipeline (a plain-object export; n8n's sandbox drops esbuild's getter exports). OpenRouter chat and embeddings calls are HTTP Request nodes; each has a "Demo mode?" IF that skips it when the app is in demo mode.
    | Workflow | id | webhook path |
    |---|---|---|
    | Fieldwork batch | QocVY1xi3kNJ7jbX | shelfnotes-v2-fieldwork |
    | Analyse study | Hhz7MOreM1EhmJDX | shelfnotes-v2-analyse |
    | Ask your market | 1EwH66BDZlx2xupi | shelfnotes-v2-ask |
    | Score real shopper | SZieb9EnFHXzn3NY | shelfnotes-v2-shopper |
    | Synthetic vs real | fOPoKLKGEZVUf49s | shelfnotes-v2-compare |
  - 17 Dec: credentials created (OpenRouter pH4RfzvIMQdtcZB7, webhook key aYGhuEIJ20GTb7ri), linked and all five workflows ACTIVE; unauthenticated calls return 403. Originally inactive until two Header Auth credentials existed: "ShelfNotes webhook key" (X-ShelfNotes-Key = N8N_WEBHOOK_SECRET) and "ShelfNotes OpenRouter" (Authorization: Bearer key). With the two credential ids: `N8N_WEBHOOK_CRED_ID=.. N8N_OPENROUTER_CRED_ID=.. node scripts/n8n/build.mjs && python3 scripts/n8n/deploy.py n8n/ --activate`. The credentials API is forbidden for our key, so the user creates them.
  - Scoring moved into the fieldwork step (each batch is stored with `scored`); finalize only analyses. Embeddings need two passes in n8n: the Code node runs the step in "record" mode to list the texts, an HTTP node fetches vectors, then the step runs again in "strict" mode (scripts/n8n/llm-shim.ts).
  - Tests: `scripts/n8n/sim-e2e.ts` runs a full study (fieldwork, analyse, ask, shopper, compare) through the generated workflows with a local executor (sim.mjs) and checks that fieldwork and analysis match the local runner byte for byte (passes). Test copies were also run on the real n8n in demo mode (all five steps succeeded), and the live path was checked up to the OpenRouter credential (401 handled). Test copies were then deleted. The old "LLM batch executor" workflow was deleted.
  - Study docs record `backend` (n8n or local); the study Method tab and the Method page say where the pipeline runs.
- 17 Dec, **main updated again** (user approved): all fixes up to the Home link. Production check: full study 80 of 80 calls through n8n, need-states "High protein & tastes good focused" and "Halal & low sugar focused", ask to 24 consumers returned all 24.
- 17 Dec, **Home link:** the header menu now starts with Home (the landing page), highlighted only on that page (`data-nav="=/"` means an exact match). Signed-in users could only reach it through the logo before.
- 18 Dec, **pricing (A7):** plans live in `src/lib/engine/plans.ts` (not server-only, so engine code can read them). Free Rs 0: 5 studies per 30 days, 50 consumers per design, 3 designs, 10 follow-up questions and 30 real shoppers per study. Pro Rs 4,999 a month: 50 studies, 200 per design, 3 designs, 50 questions, 300 real shoppers. Owner unchanged. Each refusal is a 402 that names the limit and says Pro raises it; the real-shopper limit follows the study owner's plan. Test-mode upgrade and downgrade: `POST /api/v2/me/plan {plan}` writes `plan` to `v2_users/<uid>`, no payment. Public `#/pricing` page (nav link), pricing section and "who it is for" line on the landing page, Upgrade link and limits on the Studies plan card, a Pricing link under the wizard's launch error and slider, plan limit note in Real shoppers. The wizard now loads the plan before drawing the slider (default 60 would exceed Free's 50).
- 18 Dec, **sign-in page:** the block at the bottom of the landing page is gone. `#/signin` (and `#/signin?create`) is a compact centred card with email and password, Google, a toggle between signing in and creating an account, and messages for empty fields, a bad email, a short password, a wrong password and an email already in use. Header shows Sign in and Start free when signed out; landing CTAs are Start free, Sign in, How it works; old `#auth` links go to the new page. Landing markets table is fixed-layout so the segment bars never pass the page edge; on phones it drops the respondents and weighting columns.
- 18 Dec, **packaging check when the AI does not answer:** the wizard no longer lets the design through silently. It says "We couldn't check your images just now. The AI service is busy." with **Check again** and **Continue without checking**. The endpoint now returns `checked` per design. The server check at launch still lets designs through if it gets no answer. Tested on the preview by faking a no-answer response: message shown; Check again then ran the real check and refused the person photo. Published to main (user approved).
- 18 Dec, **claim funnel wording:** one pair everywhere: "Noticed, unprompted" (named before the claims were shown) and "Noticed, prompted" (yes once shown). Same words in the wizard review, Method, the consumer drawer, the export and the theory guide. Published to main with deleting studies (user approved), then the full test plan rerun.
- 18 Dec, **Ask your market bug found by the test plan:** the Ask form was only wired up after the list of past questions loaded, so pressing Ask in the first seconds reloaded the page and lost the question. The form is now bound first and the history loads after.
- 18 Dec, **drivers chart removed:** the "What drives purchase intent" regression card on the Why tab is gone. Live studies gave R² of about 0.06 to 0.4 (mostly 0.1 to 0.2), and a 200-consumer check study on the Pro test account gave R² 0.064 with signs that flipped against the 60 and 90-consumer runs of the same pack (believability -0.24 to +0.09). No note on the Method page (user's choice). `drivers()` is still computed in analysis.ts (no n8n change) but not shown. Published to main (user approved). Full test plan rerun postponed at the user's request.
- 18 Dec, **wizard price field:** the "Judge the packaging without a price" tick box stretched to the full field width and pushed its label off to the right. It is now a normal-sized box beside its label (`.check-row` in studio.css). Published to main.
- 18 Dec, **takeaway "part of your message":** the takeaway is the single nearest of the intended message and the category benefits, so a consumer who took away only "high protein" from "a high protein snack that keeps you full" landed on the benefit "High protein or filling", which looked like a miss (2%). `partOfMessage()` in analysis.ts marks benefits whose content words match the intended message (same 4-letter stem, generic words ignored); `message_match.partial` is the share who took away one such point, and each `took_away` entry has `part_of_message`. The Summary card lists them as "Part of your message: …" right after the full message and adds "Another X% took away one point of your message, not the whole of it". Studies analysed earlier use the same rule in study.js (`partOfMsg`). The headline match % is unchanged (whole message only).
- 18 Dec, **input sweep (after the huge price bug):** price is now checked against a range per market, from a hundredth of `price_ref` to 200 times it (`priceBounds` in locale.ts: PKR 5 to 100,000, USD 0.05 to 1,000, INR 2.5 to 50,000, BDT 3 to 60,000, IDR 500 to 10 million, EGP 1.5 to 30,000), on the server (`parseCreate`, rounded to 2 decimals, strings like "1,200" or `true` refused) and in the wizard (text field that accepts "PKR 1,200", "Rs 99.5", "$4.99" and lakh commas; refuses scientific notation, minus signs, letters and more than two decimals; checked again at launch for iterated studies, with a Change the price button). `meta` sends `price_min`/`price_max`. Consumers per design: a non-number used to become NaN and slip past the plan limit check; now refused unless 20 to 200. Duplicate claims (case and spaces ignored) are refused on both sides. Text fields have the server's limits as `maxlength`, and the server says "is missing" or "is too long: keep it to N characters". Image upload: type, 25 MB file, 120 px minimum side, and quality steps down until the image fits the server limit instead of failing at launch. Real shoppers: age must be a whole number 16 to 100 in the form, and the server keeps age only in 16 to 100 and exposure time only up to 10 minutes (pipeline.ts, so the n8n library was rebuilt; sim check identical). Ask your market: under 5 characters is caught in the page. Study ids that are not plain ids get a 404 before reaching the store. Charts (`ciRows`, `funnel`, `shareBar`, `pmfBar`, `heatmap`, `traitBars`, `intentMap`) and `pct`/`num` now treat NaN, Infinity and out-of-range values as missing or clamp them, and two divisions by n on the Why tab are guarded for n = 0. Needs n8n redeploy (all workflows that carry the library; shopper is the one whose behaviour changed).
- 18 Dec, **claim funnel order:** "Noticed, prompted" could sit below "Noticed, unprompted" (100% vs 95%) because a glancer who wrote "protein" unprompted could still answer "unsure" to "10g protein" when shown. Standard awareness-funnel rule now: anyone who named the claim unprompted counts as noticed (prompted = unprompted or yes when shown), and understood is judged within that group. Done in analysis.ts (Analyse workflow); older studies show max(prompted, unprompted) on the Claims tab and in the export. Lede now says the prompted figure adds those who said yes when shown, so it is never lower.
- 18 Dec, **workflows zip:** `docs/handin/G09-workflows.zip` holds the 7 live G09 workflows exported from n8n (credentials and webhook ids removed, checked for keys) plus a README on importing and the two Header Auth credentials to create.
- 18 Dec, **delete past studies:** `DELETE /api/v2/studies/<id>` (owner only; anyone else gets the same 404 as a missing study) removes the study and everything under it (designs, responses, results, follow-up questions, real-shopper answers) with the new `removeTree` in `store.ts` (Firestore `recursiveDelete`; dev store removes the folder). Kept: the plan's 30-day study count in `v2_users` (deleting does not give a study back), run logs (`v2_runs`) and flags (`v2_flags`). Quiet Delete on each card in Your studies and on the study page, with a confirm that names the study; clears the `sn-studies-<uid>` cache, shows a toast, goes back to `#/studies`. The real-shopper link `/s/<id>` then says "This study is no longer available." Not deployed.
- 18 Dec, **feedback round (wizard, packaging check, copy, pricing and admin visuals):**
  - Wizard: value segments can no longer be picked before a study (the study finds who responds; picking one segment gave odd results). Server ignores `audience.segments`. Back/Continue bar is sticky, so no scrolling on the market step.
  - Where shoppers meet the packaging is now multi-select (`config.channels`). Consumers are spread evenly over the chosen places within each design; each consumer's place is stored in `depth.channel` and sets their shopping scene and time. `config.channel` keeps the first place for older code.
  - Packaging check: new n8n workflow "G09 Check packaging" (eHSeqim5FexYopZG, path shelfnotes-v2-check), one low-detail image call per design (gpt-5-nano, about $0.00002 each). The wizard checks on leaving the designs step (`POST /api/v2/designs/check`) and the server checks again at launch, before a study is charged. Uses the small preview copy of each image. If the check itself fails, the design is let through. Tested: pack passed, a photo of a person and a photo of a screen were refused.
  - Copy: home lede shortened, "Two kinds of segments" removed from home, weighting column removed from home (explained on Method: Pakistan and US are adjusted to census tables, the rest use the survey's own weights). Market page: segment size chart, WVS indices and technical details moved into collapsed sections. Method: weighting and real-shopper correction rewritten in plain words; workflow table lists all 7.
  - Pricing page: plan numbers in large type, Free vs Pro bars, margin-of-error chart, "in both plans" list. Admin: runs per day (14 days), AI cost by customer, runs by step.
  - Results pages: the long explanatory notes on the study tabs and design analysis are shortened and stripped of jargon.
  - Packaging check: packs with a photo of a person printed on them pass (tested with a mock shampoo label); the prompt says so explicitly.
  - n8n: check, fieldwork and analyse deployed (user closed tabs first); all three active and their live code matches the repo. Check tested through n8n on the preview: person photo refused, snack wrapper passed, shampoo pack with a person on the label passed.
  - Published to main (user approved).
- 18 Dec, **consumer behaviour theory guide:** `docs/CB_THEORY_GUIDE.md` maps every part of the tool to its theory and paper (psychographics, WVS, benefit segmentation, ELM, McGuire's information processing, means-end chains, monadic and forced choice, price as a quality cue, semantic similarity rating, visual saliency, silicon samples and their limits), with likely questions and answers for the presentation.
- 18 Dec, **Ask workflow reverted and fixed:** the user saved "G09 Ask your market" from an n8n tab opened before the last deploy, which put back the old name and the old code without guardrails. Fixed with `python3 scripts/n8n/deploy.py n8n --activate --only ask`; checked that it is named G09, active, and that its code matches the repo. Lesson: reload n8n after any deploy before editing, and warn the user to close workflow tabs before deploying.
- 18 Dec, **main updated (b245c76, user approved)** with pricing, sign-in page, admin, guardrails, run log, usage dashboard and the two study types. Free and Pro test accounts created for the cover page (credentials in chat only, never committed; Pro upgraded). B10 timing on production through the real wizard: signup to result 110 s (launch to result 94 s), no page errors.
- 18 Dec, **two study types instead of four:** "Test one design" and "Compare designs". The old four ran identical interviews and analysis; "Redesign vs current" was "Which design wins" capped at 2 designs, and "Claim test" was the communication check (every study measures claims). Old ids still show labels for older studies (`objective_labels` in meta); old drafts map to the new two.
- 18 Dec, **guardrails (B14):** `src/lib/engine/guard.ts` (pure, bundled into the n8n ask Code node too). Ask your market refuses, before any model call, questions that try to change the consumers' role or read their instructions, ask for code or essays, ask for personal data, are abusive or hateful, or ask for help to mislead (422 with a plain message; not counted as a question used). Consumers get harder instructions (question is data, stay in character, no personal data, decline deception) and report `relevant`; when most say a question is not about the product, the answer is shown with a "Flagged" note. An ask where no consumer could answer now returns a clear 422 instead of an empty result. Study set-up text with HTML tags or instructions to the AI is refused. Shopper text has tags removed; keyboard-mash answers are kept but marked `quality: "junk"`; a design id not in the study is refused. Every refusal or flag is written to Firestore `v2_flags` (kind, verdict, reason, text, study_id, uid, created_at) for the admin page. A word list for "off-topic" was tried and dropped: it marked 5 of 15 ordinary questions.
- 18 Dec, **claim mention, figures:** a claim with a number no longer counts when the consumer gives a different number ("15g protein" for "20g protein"), in both the word and meaning checks (`numbersClash`).
- 18 Dec, **A10 test set:** `docs/handin/G09-testset.xlsx` (and `.md`). 28 claim-mention cases, run 1 = old rule (similarity >= 0.5 incl. main message) 18/28, run 2 = current rule 21/28, failures kept; second sheet = 33 guardrail stress cases, 17/33 handled before, 33/33 after. Regenerate with `scripts/dev/a10-claims.ts` then `python3 scripts/dev/a10-sheet.py`.
- 18 Dec, **"pack" renamed** to "packaging" (or "package" after a, one, each) in all website text: landing, wizard, study tabs, shopper survey, Method page and the verdict actions. The instructions sent to the AI consumers keep their wording, so fieldwork is unchanged.
- 18 Dec, **shared team test account** created on the production Firebase project (email/password, free plan). Credentials were given to the user in chat only, never committed. For unlimited studies, add its email to SHELFNOTES_OWNER_EMAILS in Vercel.
- 18 Dec, **main updated** (user approved): all items from 17 to 18 Dec below, plus the rename.
- 18 Dec, **price optional:** wizard tick "Judge the pack without a price" (`price_shown: false`). Consumers are not told a price; value_text asks whether it looks like good value and what they would expect to pay, purchase_text drops "at that price", the forced choice says "all at the same price", and the verdict action becomes "Make it look worth buying". A typical everyday price (half the market's price_ref) still sets how closely they look. Shopper survey follows the same wording.
- 18 Dec, **wizard drafts:** "New study" always starts empty. Anything typed is kept as a draft in this browser's localStorage (`shelfnotes.drafts.v1`, images not kept) and listed on Your studies with Continue and Discard; the URL becomes `#/new?draft=<id>` so a reload resumes it. Fixes an old bug where an abandoned "Iterate" kept its parent link, so the next "new" study became a v2.
- 18 Dec, **category examples:** placeholder product, message, claims and competitors follow the chosen category (snacks, beverages, personal care, household, other).
- 18 Dec, **dashes:** no em or en dashes in the UI (ranges say "to", empty values "n/a"); `esc()` turns model em dashes into commas.
- 18 Dec, **map labels:** white rounded label with a border and soft shadow, drawn over the dots.
- 18 Dec, **segments left out of the audience** are hidden in the Segments tab (map labels, intent rows, heatmaps, cards) with one line naming them. "How to read it" uses larger text.
- 18 Dec, **claim mention rule (fixes funnel 99% vs table 0%):** the funnel's unaided step used embedding similarity >= 0.5 against what they noticed, remembered and their main message; "Head & Shoulders logo" vs "Anti dandruff" scores 0.53, so naming the brand counted as recalling the claim. Now one rule for both views (`claimInWords` or similarity >= 0.65), on first noticed + remembered only (the main message is the takeaway measure). Funnel steps renamed "Mentioned unprompted" and "Noticed when shown". `unaided_first` is stored per claim so the table reuses the same result.
- 18 Dec, **design metric titles:** Clear focal point, Where the eye lands first, Visual clutter, Number of main colours, Stand-out from the background, Shelf visibility from a distance.
- 18 Dec, **need-state ratings line:** replaces "care most/least" (ranked on centred scores, which contradicted the name) with their own 1 to 5 ratings, highest and lowest, and a note when a benefit that names the group is still low on its own list.
- 18 Dec, **Real shoppers tab:** the comparison is saved in `results/compare` keyed by shopper count, last shopper time and analysis time; reopening reads it instead of calling n8n again. The ownership check and the freshness reads run in parallel, and the study page fetches the comparison in the background so the tab opens at once.
- 18 Dec, **suggested redesign (added 18 Dec):** the Summary's "what to fix first" can now be drawn onto the leading design. New n8n workflow "G09 Suggest redesign" (path shelfnotes-v2-redesign): one image-editing call to `google/gemini-3.1-flash-image` through OpenRouter (about US$0.07 and 7 to 10 s each), prompt keeps brand, logo, colours, layout and every existing text element, applies only the fixes, and marks any proof line as an example. `redesignRequests`/`redesignRead` in pipeline.ts; site side `src/lib/engine/redesign.ts` + `/api/v2/studies/[id]/redesign` (GET list, POST draw), image stored as a JPEG of at most 1024 px (sharp) in `v2_studies/{id}/redesigns`, limit `redesigns_per_study` (Free 2, Pro 10), run log kind "redesign". "Test this redesign" opens the wizard as the next version with Current design vs Suggested redesign (Compare designs), same consumers. Tested live on a Head & Shoulders bottle and a Nutrilov bar (not the AI-made After Hours image).
- 18 Dec, **Test this redesign runs directly:** no wizard; one confirmation on the Summary (consumer count, counts as a study), then `POST /api/v2/studies/[id]/redesign/[rid]` builds the next version with the parent's market, audience, n per design, places, price, message and claims (Current design vs Suggested redesign, Compare designs, same seed) through `parseCreate` + `chargeStudy` + `createStudy`, and opens fieldwork. Plan limits refuse with the usual message.
- 18 Dec, **competitor study (added 18 Dec):** new objective "Compare with a competitor". In the designs step the customer uploads their pack, then for one or two competitors types brand and product and clicks "Find their packaging": new n8n workflow "G09 Find competitor packaging" (path shelfnotes-v2-competitors) searches Open Food Facts / Open Beauty Facts / Open Products Facts (by category; three tries each, then a brand-tag search, because the full-text search often answers 503), ranks by name match and the study's country, then the vision model checks each photo (front of pack? same brand and product?) and returns up to three. The customer confirms one (downloaded server-side by `/api/v2/competitors/image`, only from those image hosts, re-encoded with sharp) or uploads their own. Designs carry `competitor: true` and the photo's source page. In interviews the competitor pack is judged on the same claims ("claims that products like this make", not "the brand says"), and the choice question uses neutral letters only in competitor studies, so consumers are not told which pack is the customer's. Google or Instagram image search is not used: Google's image API needs a paid key and Instagram's terms forbid scraping.
- 18 Dec, **competitor study tested live:** searches for Olper's, Nestle Fitness and Lay's Masala returned checked front-of-pack photos in 7 to 17 s. A 40-consumer study (Nutrilov bar vs a Nestle Fitness photo) ran end to end on n8n. Found and fixed: "what to fix first" was written for the winner (the competitor); in competitor studies the verdict's lead design is now the customer's own pack, and the headline reads "<winner> wins: X% would choose it. Your pack, <label>: purchase intent Y/5." (the competitor flag was also being dropped from the analysis input in `finalize`). Known limit: brand names shared across categories (Nestle Fitness cereal vs bar) can return the other product among the three photos; the customer confirms the photo.
- 18 Dec, **redesign test flow:** "Test this redesign" launches on the click (no confirmation step; the note under the images says it counts as a study). A redesign-test study is marked `redesign_test: true` and does not offer another redesign (older ones are recognised by the "Suggested redesign" design label); the server refuses it too.
- 18 Dec, **redesign monthly cap:** `redesigns_per_30d` (Free 4, Pro 60, owner 1000) on top of the per-study limit, counted from `v2_users.redesigns` (ISO times, last 30 days). At about Rs 20 per image a Pro customer adds at most about Rs 1,200 a month, so Pro cannot run at a loss on redesigns. Shown on the Pricing page and the account card.
- 18 Dec, **competitor finder web fallback + competitors field:** when the open databases return fewer than 3 candidates, "G09 Find competitor packaging" asks OpenRouter's web search (gpt-5-nano with the web plugin, about US$0.008, 6 results) for product pages, skips Amazon/eBay/AliExpress (they block bots), reads each page's og:image / twitter:image / JSON-LD image and title (brand must match), and sends those photos through the same vision check; unchecked web photos are dropped. The download route now accepts any public https image, but only addresses signed (HMAC) by the search route, and `safe-fetch.ts` refuses private, loopback, link-local and metadata addresses on every redirect, non-images and anything over 10 MB. Wizard: "Bullseye competitor" / "Another competitor"; the "Main competitors" field is hidden in competitor studies (the bullseye brands are used) and now does something: the uniqueness question says "how different it seems from other products you know, such as <competitors>" (it was stored but unused before).
- 18 Dec, **web fallback fixed after live tests:** (1) the n8n Code sandbox has no `URL` class, so address parsing silently failed; replaced with plain text parsing (`hostOf`, `absUrl`). (2) Shopify shops list `http://` og:image addresses; they are upgraded to https. Live result: Selsun Blue (not in Open Beauty Facts) now returns 3 checked photos from Pakistani shops in about 33 s; Sunsilk and Olper's still come from the open databases in 6 to 8 s. The Read-pages node keeps a `web_debug` list (page, length, error, photo found) in the n8n execution log.
- 17 Dec, **main updated again** (user approved): studies page speed, Method layout, noticed-by-element and plain design metrics (092d850). n8n analyse workflow already redeployed.
- 17 Dec, **studies page speed:** the list query now reads only the fields the page shows (Firestore `select`), not each study's full sampling plan; new studies store `n_planned`. The page draws the last list from sessionStorage at once and refreshes it in the background; the menu highlight changes before the page loads.
- 17 Dec, **Method page layout:** a contents column on the left that follows the scroll, text in one 760px column, no numbered headings, validation as one row per market (ShelfNotes, chat persona, random, real resampled).
- 17 Dec, **what consumers noticed (Design analysis tab, was Pack analysis):** the near-duplicate "caught their eye first" bars are replaced by `pack_elements` (analysis.ts `packElements`): each first-noticed answer and each remembered item is coded with a fixed word list into colour, brand or product name, picture, headline or label text, shape or size, price or offer, and each claim (60% of its content words). Shows noticed first vs remembered at all, plus the most common first answer in one line. Older studies show only that line. n8n redeployed (analyse workflow carries it).
- 17 Dec, **design metrics wording:** "Pack metrics" is now "What the design itself does" in plain words (how focused the eye is, the three strongest spots, how busy it looks, main colours, how much the eye-catching parts stand out, detail left from a few metres away). Detail at distance = image shrunk to 12% (about 2 to 3 m), enlarged again, and the ratio of neighbouring-pixel luminance differences after vs before.
- 17 Dec, **provider overload and smaller fixes:**
  - An ask returned 6 of 12 answers: OpenRouter routes gpt-5-nano only to Azure, which returned 502 "high demand" for half the calls, and n8n's node retry never fires when the node is set to continue on error. Every model-call node now gets up to three more attempts built by build.mjs (`addRetries`): find failed calls, wait 4, 8 then 12 s, resend only those, put answers back in order. A direct test showed the failures are random (a quarter to a third of calls at peak, whatever max_tokens is), so retries rather than smaller requests are the fix. Simulated with half of first attempts failing: all 12 answers returned (sim.mjs `SIM_FAIL_RATE`). Ask route maxDuration 300 s, shopper 120 s.
  - Ask your market: the user chooses 6, 12, 18 or 24 consumers.
  - Open interview reads only the batch that holds that consumer and is cached in the browser.
  - "Top-2-box" replaced by plain words ("would probably or definitely buy", "like it or love it", and so on); the means-end chains say "41 consumers" and explain how to read a line.
- 17 Dec, **number of need-states by stability:** silhouette almost always picked 2. Now each 2 to 4 group solution (all groups at least 10%) gets a 10-resample bootstrap adjusted Rand index; the most stable solution with ARI >= 0.7 wins ("largest stable" over-split a known 3-group test into 4), and with none stable, 2 groups flagged as rough. Results carry `stability`, `stable` and `tried`. Live check, 120 consumers: k=2 stability 0.93, k=3 0.51, k=4 failed the 10% size rule, so 2 groups is what the data supports.
- 17 Dec, **need-state names:** two need-states could get the same name because names used each group's top two benefits, and nearly everyone ranks taste and value on top. Names now use the two benefits a group rates higher than the study's average consumer ("X & y focused", field `stands_out`), which differ between groups; the card adds "Compared with other shoppers in this study, they care more about…".
- 17 Dec, **map labels and summary layout:** segment labels on the market maps are now plain labels (coloured dot and name, no outlined pill), centred on each segment, kept inside the chart and moved apart when they overlap. Summary tab: the two top cards no longer stretch to equal height, and "How closely they looked" sits under whichever card is shorter. The Segments tab no longer says "like a VALS or Nielsen segmentation".
- 17 Dec, **main updated** (user approved) to include the validation results and need-state matching for real shoppers; the branch and main are the same commit. Production checked: new survey card served, Method page reads the 30-per-segment validation, AI live.
- 17 Dec, **real shoppers matched to need-states:** the shopper survey has a "What matters to you" card (the category's benefit list, 1 to 5, the same list synthetic consumers rate; about 30 s). Analysis saves each need-state's centre (ipsatized units) and the benefit order; a shopper's ratings get the same rescaling and are matched to the nearest centre (no match if every benefit is rated the same, or for studies analysed before this). The thank-you page names their need-state; the Real shoppers tab has a "Real shoppers by need-state" table (share and purchase intent, synthetic against real).
- 17 Dec, **live validation run done** (OpenRouter key via the environment's secure credential; TUR and USA WVS subsets made locally from the full WVS file in /mnt/user-data, never committed). 9 markets, 30 per segment, 1,980 calls, $0.128. Mean JSD: resampled real 0.033, random 0.132, grounded 0.197, chat persona 0.246. Grounded beats chat by 20% (7 of 9 markets; TUR and MYS tie) but random beats both AI methods because AI answers are too uniform within a segment. The Method page now states this in plain words; the "Random answers (worst case)" label is now "Random answers (no AI)". src/data/validation.json committed.
- 17 Dec, **v2 is now the main site** (user approved). Aown's main fast-forwarded to a merge commit (`-s ours` over the v1-restore commit e42a0ce, so v1 stays in history; tree = v2). The 4 v2 Vercel variables were ticked for Production first. Checked on https://gen-ai-shelnotes.vercel.app: title, llm_mode live, and a full fresh-account study, need-state ask and analysis through n8n (backend "n8n", about $0.013). To roll back: push a commit whose tree is 36566eb (v1) to main, as done earlier.
  - Fix from that run: the model sometimes quoted pack text with double quotes, which under strict JSON output ended the answer early ("The big "). The interview and ask prompts now ask for single quotes.
- 17 Dec, **feedback round from the user's own test of the preview:**
  - Results tabs: a finished study is kept in the browser, so switching tabs no longer refetches it (that cost 1 to 2 s per click live). Real-shopper data refreshes at most every 20 s.
  - Ask your market: need-states can be asked as well as value segments. Analysis now saves each need-state's member ids (`agent_ids`); studies finished before this show value segments only. The menu notes that each question goes to 12 consumers.
  - Real-shopper survey shortened: background questions 24 to 12 (greedy forward selection over all 9 markets; the 12 give the same segment as all 24 for 93% of consumers), every question has a Not applicable choice (sent as null; at least half must be real answers), open questions 10 to 6 (dropped recall, distinctiveness, likes, dislikes, none of which feed the comparison), claims ask only noticed and believed.
  - Value segment names rewritten in plain words in all 9 markets (segment_labels.json and the pack files), e.g. PAK: Comfortable, low-pressure shoppers; Families counting every rupee; Young, online and religious; Hopeful but offline and hard-up.
  - Theme grouping: join threshold 0.82 to 0.72 plus a merge pass for groups whose centres are 0.8 alike, because rewordings of one idea were shown as separate themes.
  - Wording: Verbatims tab is now "In their words"; means-end ladders are explained in plain words ("The deeper reasons they care"); Fidelity is now "How close synthetic answers are to real ones", shown as a match percentage (1 minus JSD) with a plain explanation of the scoring check.
- 17 Dec, **first live run on the preview (passed):** preview address `gen-ai-shelnotes-git-claude-zealous-goodall-jelst2-gen-ai-b326.vercel.app` (Vercel Authentication turned off for previews; address added to Firebase authorized domains). A fresh Free account ran a PAK study, 2 designs x 20 consumers, through n8n with the real key: 7 batches, finalize, ask and a real-shopper response all succeeded; backend reported "n8n"; 80 model calls, about $0.014; about 90 s for the study. Fixes from that run:
  - Forced choice is now counterbalanced: each consumer sees the designs in their own order (hash of agent, design and seed), because the first run gave the first design 100% and models lean towards the first image.
  - The root address served v1 on Vercel because public/index.html beat the afterFiles rewrite; "/" is now a beforeFiles rewrite to /studio.html (v1 landing still at /index.html).
  - A step's input error (n8n 422, for example a shopper skipping the background questions) now reaches the user as that message with status 422 instead of a generic 500.
- 17 Dec, **v2 preview deploy:** v2 is pushed to branch `claude/zealous-goodall-jelst2` of AownHaider/GenAI---Shelnotes (Claude GitHub App now installed there; Aown's main is still v1). Aown's Vercel project (gen-ai-b326/gen-ai-shelnotes) builds previews of that branch with its existing Firebase and OpenRouter env vars. Vercel only builds commits whose author it recognises, so the HEAD commit pushed there must be authored by Murtaza (272647283+murtazaihsan2718-oss@users.noreply.github.com). Remote `origin` is shelfnotes-v2; remote `aown` is Aown's repo.
- **REMIND THE USER when the work is mostly done (they asked): durability checklist so nothing breaks after submission / during grading:**
  1. OpenRouter key "ShelfNotes v2" (Aown's account): 90-day expiry (Mar 17 2027), $5 credit limit. Used in the n8n credential "ShelfNotes OpenRouter".
  2. Vercel `OPENROUTER_API_KEY` is Aown's older key with unknown expiry: replace it with the same new 90-day key.
  3. The OpenRouter account itself must hold at least $5 of credit (the key limit is only a cap).
  4. n8n.devplusops.com is the course server and the biggest risk. Fallback: delete `N8N_BASE_URL` in Vercel and redeploy, and the app runs the same pipeline itself (needs a valid `OPENROUTER_API_KEY` in Vercel).
  5. Firebase service account and web config, and Vercel deployments, do not expire.
  6. Before grading, run one complete study so a finished example exists even if something fails later.
  7. Also: make the submitted repo reachable by the markers (Aown's repo is public; v2 is on branch claude/zealous-goodall-jelst2 until the main site is switched).
  8. Pushing: the `origin`/`aown` push URLs are disabled on purpose (origin was silently reset to Aown's repo and a push hit his main on 17 Dec; v1 was restored in commit e42a0ce). Always push with an explicit URL and branch, and author pushes to Aown's repo as Murtaza so Vercel builds them.
- **Env vars for v2:**
  - OPENROUTER_API_KEY
  - SHELFNOTES_AGENT_MODEL (default = OPENROUTER_MODEL or gpt-5-nano)
  - SHELFNOTES_EMBED_MODEL
  - SHELFNOTES_MOCK_LLM
  - SHELFNOTES_OWNER_EMAILS
  - SHELFNOTES_OWNER_PASSWORD (owner dashboard Basic auth)
  - N8N_BASE_URL (https://n8n.devplusops.com/webhook) + SHELFNOTES_N8N_SECRET (same value as the n8n credential "ShelfNotes webhook key"). N8N_WEBHOOK_SECRET in Aown's Vercel is v1's secret: leave it alone. v2 variables are set for Preview only until the main site switches.
  - Dev only: SHELFNOTES_DEV_STORE=1, SHELFNOTES_DEV_AUTH=1

## 8a. Market pack facts (for UI and report)
- **Indices (0–1):**
  - wellbeing (Q46, Q47, Q49)
  - financial_security (Q50, Q286, Q287, Q288)
  - economic_anxiety (Q142, Q143)
  - scepticism (Q57, Q66, Q67, Q77, reversed)
  - religiosity (Q6, Q164, Q171)
  - postmaterialism (Y001)
  - agency (Q48)
  - science_optimism (Q158, Q159, Q163)
  - digital (Q206, Q207)
  - leisure (Q3, Q2)
  - Traits only, not in the GMM: eco_priority (Q111), thrift (Q13), independence (Q8, Q11).
  - Alphas are stored in the pack. Pakistan's religiosity alpha is 0.10 because of a ceiling effect (almost everyone answers 10); say so honestly.
- **Why binary items aren't GMM features:** the first run made degenerate clusters (thrift yes/no, posterior 1.0).
- **Choosing k:** BIC keeps decreasing on ordinal data, so k = the largest value in 3..6 with bootstrap ARI ≥ 0.70 and every segment ≥ 8%.
- **Pakistan segments (current, k=4):**
  - S1 Comfortable, low-pressure shoppers, 30.0%
  - S2 Families counting every rupee, 29.1%
  - S3 Young, online and religious, 20.6%
  - S4 Hopeful but offline and hard-up, 20.3%
- **US segments (k=4, ARI 0.82):**
  - S1 Online average Americans, 47.2%
  - S2 Stressed and distrustful, 24.8%
  - S3 Older, religious and content, 15.8%
  - S4 Wealthy, educated and secular, 12.2%
- **GMM features (9):** wellbeing, financial_security, economic_anxiety, scepticism, religiosity, agency, science_optimism, digital, leisure. Traits: postmaterialism, eco_priority, thrift, independence.
- **Segment names** live in `scripts/market_pipeline/segment_labels.json`.
- **Human classification** must use the same items (screener = the WVS items in the pack's `items` + `indices`). Steps: compute indices → z using `standardisation` → subtract `pca.mean`, multiply by components → GMM posterior using `segmentation.gmm`.
- **Rebuild:** `python3 scripts/market_pipeline/build_market_pack.py` (needs /home/user/wvs_data/{pak,usa}.csv, which are extracted from the WVS CSV and are never in git).

## 8. Next build steps (in order)
1. Repo copy + push; Vercel project for preview.
2. Hosts + credentials: OpenRouter, n8n, census.
3. ~~Market pack pipeline~~ DONE (synthetic agents, so committing derived JSON is fine).
4. ~~Engine~~ DONE.
5. ~~UI~~ DONE (polish continues).
6. n8n workflows updated.
7. Validation runs + chat baseline.
8. Usage limits, owner dashboard auth.
9. Deploy.
10. Docs for the report.
- 18 Dec: competitor web fallback now also reads product photos from pages with no preview-image tag (brand sites such as selsunblue.com): it takes the first non-logo <img> whose address or alt text names the brand. Web search asks for 8 results and reads up to 8 pages. All 9 workflows redeployed; sim check identical. It skips benefit, award and thumbnail images, prefers images naming the product, and the photo download refuses images under 300 px.
- 18 Dec: Head to head view for competitor studies (results summary, only when a design is a competitor). Scorecard of your pack vs each competitor on choice share, all six scores and intended-message match, with "You lead / They lead / Too close to call" from non-overlapping 95% ranges; choice split by segment (n >= 5); why consumers chose each pack (analysis now themes the forced-choice reasons, choice.reasons, competitor studies only); what each pack says (first noticed, main message, dislikes). Replaces the forced-choice card in competitor studies. Existing studies need only a re-run of the analysis (finalize). All workflows redeployed, sim identical.
- 18 Dec: Forced-choice bug fixed. Consumers saw the packs in a shuffled order and answered with the design letter, which the model often mixed up (reasons describing Nutrilov's red pack were counted as choosing Nestle). Now the packs are numbered options in the order shown, the model answers an option number and the code maps it back (choiceOrder / choiceDesign in protocol.ts, applied in assembleInterviews). Reasons must describe the pack, not its number. Studies run before this have unreliable choice shares; competitor studies need a new run. All workflows redeployed, sim identical.
- 18 Dec: Competitor studies get their own tab set, every tab comparing your pack with the competitor's: Head to head (headline, fixes, redesign, which pack shoppers would pick, scorecard), Your claims vs theirs (each claim's funnel on both packs), Who prefers which (pick share and would-buy by value segment and by need-state), Why they pick one (grouped pick reasons per pack, deeper motive per pack), What shoppers say about each (first noticed, main message, likes, put-offs, confusions side by side), How the study ran. Per-pack tabs (design analysis, ask your market, real shoppers) and the design switch buttons are hidden there. "Forced choice" renamed "Which design shoppers would pick" in other studies, with design names instead of letters.
- 18 Dec: Report rewritten from the team's own text (their GenAI_Report.docx), with the redesign, competitor study (comparative tabs), choice-order fix and nine workflows added in the same style; Times New Roman 12 pt, intro as a plain section, roll numbers on the cover; 12 pages. PDF only (no Word, at the user's request). docs/handin/final is git-excluded.
- 18 Dec (evening, found by the final test plan): the numbered-option choice was still unreliable. With two similar packs (Head & Shoulders vs Selsun Blue), 9 of 30 shoppers (then 16 of 31 after a second variant) gave a reason naming one pack but an option number for the other. Final design: each shopper answers "earlier" (the pack they rated) or "other k" (the other packs, shown with a text label right before each image, in their own counterbalanced order); the code maps that back (choiceOthers / choiceDesign in protocol.ts). Images can now carry a text label (llm-pure.ts). Live check on a new H&S vs Selsun study: every reason that names a pack matches the pack counted. Competitor and multi-design studies run before this have unreliable pick shares. All workflows redeployed, sim identical.
- 18 Dec: verdict headline says "No clear winner: X% chose A, Y% chose B" when the top two pick shares' 95% ranges overlap (was naming a winner on a 50/50 tie). Analyse redeployed.
- 18 Dec (night): final manual test plan run on the live site: 45 of 45 cases pass (T01-T48 incl. new T42-T48: competitor finder, competitor study tabs, why they pick one, redesign, test this redesign, phone width, forged photo address). Deliberate break T32 (Ask your market switched off on n8n, then back on). docs/handin/final: G09-test-plan.xlsx, G09-test-evidence.zip (44 screenshots), G09-workflows.zip (fresh export of the nine live workflows with a README import note). Report and slides updated with the pass rate and the clean H&S vs Selsun Blue competitor study (ec96e881…, 50/50, no clear winner).
