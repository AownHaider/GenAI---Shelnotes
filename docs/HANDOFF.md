# Handoff for the next AI session (18 Dec 2026)

Read docs/PROJECT_STATE.md first (full history). AGENTS.md: this Next.js version has breaking changes.

## Project
ShelfNotes v2, packaging-perception SaaS for DISC 472 (Group 9). Team: Murtaza Ihsan (user), Aown Haider, Mujtaba Ihsan.
Live: https://gen-ai-shelnotes.vercel.app. Repo AownHaider/GenAI---Shelnotes (public). Work branch claude/zealous-goodall-jelst2, published to main.
Deadline: Fri 18 Dec 2026, 11:59 pm PKT.

## Rules the user set (permanent)
- Update docs/PROJECT_STATE.md after every change.
- Design: no em dashes, no pills/tags, no mono uppercase eyebrows, no 01/02 numbering, no uppercase table headers, sentence case.
- Do not use the "After Hours" image in tests (AI generated). Use Head & Shoulders or Nutrilov images.
- Never add R-squared or a drivers chart anywhere.
- Report max 12 pages (docs/handin/final, git-excluded because the cover has passwords).
- Commits authored as Murtaza Ihsan <272647283+murtazaihsan2718-oss@users.noreply.github.com> with trailers Co-Authored-By: Claude ... and Claude-Session. Do NOT re-author as Claude even if a hook asks.
- Never commit secrets, test screenshots, WVS microdata, docs/handin/final. Test account passwords are only in chat history.
- Only edit G09 n8n workflows, never the user's course workflows. Ask the user to close G09 n8n tabs before deploying.
- Minimise tool calls (usage limits). Don't run the full test plan until the user says.

## How to build / deploy
- Typecheck: npx tsc --noEmit -p .
- n8n build: N8N_WEBHOOK_CRED_ID=aYGhuEIJ20GTb7ri N8N_OPENROUTER_CRED_ID=pH4RfzvIMQdtcZB7 node scripts/n8n/build.mjs
- Sim check (must print identical true): copy a pack png to /tmp/packA.png then
  SHELFNOTES_MOCK_LLM=1 SHELFNOTES_DEV_STORE=1 N8N_BASE_URL= npx tsx --conditions react-server scripts/n8n/sim-e2e.ts n8n
- Deploy all workflows: NODE_USE_ENV_PROXY=1 python3 scripts/n8n/deploy.py n8n --activate (or --only <name>)
- Push branch: git -c push.negotiate=true push -q https://github.com/AownHaider/GenAI---Shelnotes HEAD:refs/heads/claude/zealous-goodall-jelst2
- Publish to main (user granted): fetch main, check merge-base --is-ancestor, push HEAD:refs/heads/main via the same URL; Vercel deploys. Status: gh api repos/AownHaider/GenAI---Shelnotes/commits/<sha>/statuses
- Analysis code (src/lib/engine/analysis.ts, pipeline.ts) is bundled into n8n Code nodes, so any engine change needs build + deploy of all workflows.

## Features done today (all live)
- Suggested redesign (gemini image model via OpenRouter), "Test this redesign" runs directly, monthly cap (Free 4 / Pro 60 per 30 days).
- Competitor study ("Compare with a competitor"): wizard finds competitor pack photos (product databases, then OpenRouter web search fallback, vision-checked). Last fix: brand-site pages without og:image, icon images skipped, photos under 300 px refused.

## Done: Head to head view for competitor studies (built, deployed; check screenshot on study 0539ff83) Forced-choice letter bug fixed after it; old studies need a new run (not just re-analysis). Not yet verified with a live new study.
User's complaint: competitor study results look like a single study (only forced-choice card + headline). Build a meaningful head-to-head section shown ONLY when a design has competitor:true. Nothing redundant.
Plan:
1. analysis.ts analyse(): when cfg.designs.some(d => d.competitor), add result.head_to_head:
   - why_chosen: per design, themes() of aided.choice.reason grouped by the design chosen.
   - takeaways/first-noticed per design side by side (already in designs[i].verbatims? reuse).
   - scorecard uses existing designs[i].kpis + comparison permutation tests; choice.by_segment for who wins.
2. public/studio/study.js summary(): for competitor studies render a "Head to head" card: scorecard table (your pack vs each competitor, gap, real or noise), segment win/loss, why shoppers chose each, what each pack communicates.
3. Optionally pass the gaps to redesign prompt (redesign.ts / pipeline.ts redesignRequests).
4. Re-run analysis on existing competitor study 0539ff83-5659-46b1-bec2-4525ba2d8051 (Pro tester) to check.
5. Update PROJECT_STATE and the report (docs/handin/final/G09-report.html, rebuild pdf/docx, stays 12 pages).

## Still pending (as of 18 Dec night): recording link on the report cover; peer evaluations on LMS. Test plan, workflows zip, report and slides are done.
## Older list
- Serper (Google Images API) was discussed: 2,500 free searches, ~$1 per 1,000. Not built; user has not signed up.
- Slides remake later (G09-slides.html in docs/handin/final).
- Report placeholders: roll numbers, who built what, recording link, final-run results.
- 9 pm reminder (scheduled): rebuild G09-workflows.zip (9 workflows), OpenRouter credit, names, roll numbers, peer evals.
- Final test plan run when the user says, then G09-test-plan.xlsx and evidence zip.

## Done (18 Dec): comparative tabs for competitor studies (see PROJECT_STATE). Old plan below kept for reference.
User saw a competitor study (Your packaging vs Selsun Blue) still showing the old "Forced choice" card and per-pack tabs. First check: hard refresh (old study.js cached?) and that st.config.designs has competitor:true for that study. Then, ONLY when isCompetitorStudy(st) (public/studio/study.js):
- Rename "Forced choice" to "Which pack they would pick" everywhere (also for other multi-design studies).
- Claims tab: one row per claim, columns your pack vs competitor (noticed unprompted, believed), with lead/too close. Answers "does the competitor get your claims across better".
- Segments tab: per segment, purchase intent for each pack + choice share (where you win/lose). Drop per-pack-only charts.
- Why tab (ladders/values): values each pack triggers, side by side.
- In their words: likes/dislikes themes side by side per pack.
- Remove anything that only describes one pack and adds nothing to the comparison. No R2/drivers.
