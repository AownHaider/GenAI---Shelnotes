# ShelfNotes

A packaging test for small and mid-sized consumer brands, run on synthetic shoppers built from real survey answers. DISC 472 Generative AI and Business, Group G09.

Live site: https://gen-ai-shelnotes.vercel.app

Demo recording: https://youtu.be/m61rSTrSLcQ (also on [Google Drive](https://drive.google.com/drive/folders/11m-IkWRsFpw--fC7fugEHYEQImgqDDiy?usp=sharing))

A brand manager uploads up to three package designs (or their pack against a competitor's), lists the claims and the intended message, and picks a market. ShelfNotes interviews hundreds of synthetic shoppers drawn from the World Values Survey, scores what they noticed, took away, believed and would buy, and reports it by group of shoppers. Customers can ask the same shoppers follow-up questions, see suggested fixes drawn onto their pack, and send a short survey link to real shoppers to check the result.

## How it is built

- **Website:** Next.js on Vercel. Pages and API routes are in `src/app`; the studio front end is plain JavaScript in `public/studio`.
- **Database and sign-in:** Firebase Auth and Firestore (`firestore.rules`).
- **Research engine:** nine n8n workflows on the course n8n server, called by webhook with a secret header. Their exported JSON is in `n8n/shelfnotes-v2-*.json`. The workflow code nodes are built from the same TypeScript engine as the website (`src/lib/engine`) by `scripts/n8n/build.mjs`.
- **Models:** through OpenRouter: GPT-5 Nano (interviews, image checks), text-embedding-3-small (scoring answers), Gemini 3.1 Flash Image (suggested redesigns).
- **Market data:** `src/data/markets` holds one pack per market: segment profiles, model parameters and synthetic shoppers only. They are built offline by `scripts/market_pipeline` (see its README).

| Folder | What is in it |
|---|---|
| `src/lib/engine` | Sampling, interview protocol, scoring (semantic similarity rating), analysis, plans and limits, guardrails, n8n calls, run log |
| `src/app/api/v2` | The website's API: studies, designs, competitors, redesigns, real shoppers, usage, owner page |
| `public/studio` | Sign-in, wizard, results tabs, history, admin page |
| `n8n` | Exported workflows (`shelfnotes-v2-*` are the current ones) |
| `scripts/n8n` | Build and deploy the workflows; an end-to-end simulation check |
| `scripts/market_pipeline` | World Values Survey and census pipeline that builds the market packs |
| `scripts/dev` | Validation against held-out survey answers, and the A10 test set harness |
| `docs` | Method notes, consumer behaviour theory guide, build log |

## Running it locally

```bash
npm install
cp .env.example .env.local   # then fill in the values below
npm run dev
```

Settings (server-only unless marked public):

- `OPENROUTER_API_KEY`: model calls.
- `N8N_BASE_URL` and `SHELFNOTES_N8N_SECRET`: the n8n server and the shared webhook secret. Without them the same pipeline runs inside the website instead of n8n.
- `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`: Firebase Admin.
- `NEXT_PUBLIC_FIREBASE_*` (public): the Firebase web app config.
- `SHELFNOTES_OWNER_EMAILS`: accounts that can open the admin page.

For a quick look without any keys: `SHELFNOTES_DEV_STORE=1 SHELFNOTES_DEV_AUTH=1 SHELFNOTES_MOCK_LLM=1 npm run dev` uses a local store and canned model answers.

No keys are committed to this repository.

## The survey data

The market packs come from World Values Survey Wave 7 (Haerpfer et al. 2022), weighted to the Pakistan 2023 and US 2020 censuses. The WVS licence does not allow the raw data to be shared, so it is not in this repository. It can be downloaded free from worldvaluessurvey.org; `scripts/market_pipeline/README.md` explains how to rebuild the packs from it.
