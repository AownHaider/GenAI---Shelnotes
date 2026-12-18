# ShelfNotes v2: team briefing

This file explains the whole project in one place: what the tool does, why it was rebuilt, how the survey data is turned into consumer segments, how a study runs, and where everything lives. It is written so you can paste it into an AI assistant and ask questions about it. Last updated 17 December 2026.

Course: DISC 472 Generative AI and Business, Group 9 (Murtaza Ihsan, Aown Haider, Mujtaba Ihsan). Final submission: 18 December 2026, 11:55 pm.

Code: https://github.com/AownHaider/GenAI---Shelnotes, branch `claude/zealous-goodall-jelst2` (v2). The `main` branch and https://gen-ai-shelnotes.vercel.app are still v1 until we switch.

---

## 1. What ShelfNotes is

ShelfNotes is a packaging-perception tool for brands. A brand uploads one or more pack designs, lists the claims on the pack and the message it wants shoppers to take away, and picks a country. The tool fields the designs to hundreds of synthetic shoppers and reports what they noticed, what they took away, which claims they believed, whether they would buy, and how this differs between consumer segments, all with confidence intervals. Brands can then ask follow-up questions to the same synthetic shoppers and send a link to real shoppers to check the synthetic results.

The pitch: a standard agency pack test (the kind Nielsen or Kantar run) takes weeks and costs thousands; ShelfNotes runs the same protocol in minutes, grounded in real survey data rather than invented personas. It is a screening and iteration tool; real shoppers are still used to confirm.

## 2. Why v2 exists

At the 16 December presentation:

- The feedback was that the personas were hard-coded, had no real demographics or psychographics, and the metrics were rudimentary. It asked for personas rooted in consumer behaviour theory, region-specific demographics, an onboarding flow, more dynamic real-world use, a "this could replace Nielsen field staff" framing, and a way to map real human data onto the personas.
- It also expected more from the build and the n8n use.

Constraints we kept: the base idea (AI-simulated shopper feedback on packaging) stays the same, and there is no primary data collection; everything comes from existing public data.

v2 is a rebuild around those points: real survey respondents, theory-based segments, a proper research protocol, real statistics, an onboarding wizard, real-shopper calibration, and the research pipeline running in n8n.

## 3. The data: World Values Survey wave 7

- **What it is:** a face-to-face (sometimes online) survey of nationally representative adult samples in 66 countries, run 2017 to 2022 to a common questionnaire. It asks about wellbeing, money worries, trust in institutions, religion, media use, values and more, plus demographics.
- **Why it suits us:** it is the closest free, public source to psychographic data that exists for countries like Pakistan. It lets us build consumers from real people's answers instead of making personas up.
- **Licence:** non-commercial use, and the raw microdata may not be redistributed. So the raw files are never in the repo. The repo holds only derived aggregates and synthetic consumers.
- **Weights:** every country team supplies a calibration weight (`W_WEIGHT`) that makes the sample match its population.

## 4. From survey answers to consumer segments (the market pipeline)

Script: `scripts/market_pipeline/build_market_pack.py`. It runs once per country, offline, and writes a "market pack" to `src/data/markets/<country>.json` plus 1,500 synthetic consumers to `<country>.agents.json`.

### 4.1 Items and indices (psychographics)

About 30 WVS questions are rescaled to 0 to 1 and averaged into proxy indices. They are called proxy indices because they are general values questions, not validated consumer scales.

| Index | WVS items | What it captures | Why it matters for packaging |
|---|---|---|---|
| Wellbeing and health | Q46, Q47, Q49 | Happiness, health, life satisfaction | Health claims, indulgence |
| Financial security | Q50, Q286, Q287, Q288 | Household finances, saving, class, income step | Price sensitivity, value cues |
| Economic anxiety | Q142, Q143 | Worry about jobs and children's education | Risk aversion, trusted brands |
| Institutional scepticism | Q57, Q66, Q67, Q77 (reversed) | Low trust in people, press, TV, big companies | How readily claims are believed |
| Religiosity | Q6, Q164, Q171 | Importance of religion and God, attendance | Halal, purity, traditional cues |
| Felt control | Q48 | Freedom of choice over one's life | Agency, self-direction |
| Science optimism | Q158, Q159, Q163 | Belief that science improves life | Response to functional or "scientific" claims |
| Digital media reliance | Q206, Q207 | Internet and social media for news | Where people meet brands |
| Leisure orientation | Q3, Q2 | Importance of leisure and friends | Social, enjoyment positioning |
| Post-materialism (trait) | Y002 (from Q154, Q155) | Inglehart materialist vs post-materialist | Ethical and quality cues |
| Environmental priority (trait) | Q111 | Environment over growth | Eco claims |
| Thrift (trait) | Q13 | Values saving | Value cues |
| Values independence (trait) | Q8, Q11 | Independence and imagination | Need for cognition proxy |

The first nine are the segmentation features. The four "traits" are too coarse (2 or 3 levels) to segment on, so they only describe segments. Reliability is reported as Cronbach's alpha on each market page, including weak ones (religiosity has low alpha in very religious countries because almost everyone answers at the top, so the items barely vary).

### 4.2 Weighting

- Pakistan: raked (iterative proportional fitting) to the 2023 Census on age, sex, urban or rural, and province.
- United States: the WVS weight, then raked to 2020 Census regions.
- The other seven countries: the WVS weight as supplied (trimmed to 0.2 to 5 times the mean). Census raking can be added later per country.
- Each market reports its design effect and effective sample size.

### 4.3 Segmentation (value segments)

1. Standardise the nine feature indices (weighted mean 0, sd 1).
2. Weighted principal component analysis, keeping components that explain about 80% of the variance.
3. Gaussian mixture model (full covariance) on the component scores. Every person gets a probability of belonging to each segment (soft clustering), because real people sit between groups.
4. Choosing the number of segments: BIC keeps falling on survey data, so we use stability instead. k is the largest value from 3 to 6 whose segments come out the same when the data are resampled (bootstrap adjusted Rand index at least 0.70) with every segment at least 8% of the market. If no k reaches 0.70, the most stable k is used and the boundaries are reported as soft.
5. Segment profiles: average index z-scores, traits and demographics.
6. Names: written by us after reading each profile (`scripts/market_pipeline/segment_labels.json`), never chosen first.

### 4.4 Synthetic consumers

1,500 per market. Each takes the demographics of a real weighted respondent, but every survey answer is borrowed from one of that person's five nearest neighbours in the same segment and demographic cell. So the population keeps the real joint patterns, but no real person's record is reproduced (which the licence requires). Indices and segment probabilities are recomputed from the mixed answers.

### 4.5 Classifier for real shoppers

The pack stores the standardisation, PCA and mixture parameters, so a real shopper who answers the same 24 screener questions can be placed into a segment with a probability (`src/lib/engine/market-math.ts`, `classifyPack`). Check: 2,699 of 2,700 synthetic consumers are classified back into their own segment.

## 5. Markets

We screened 12 countries (`scripts/market_pipeline/screen_markets.py`): wave year 2017 or later, at least 1,000 respondents, nearly all needed questions asked, usable age, sex and education data, and stable segments (adjusted Rand index about 0.55 or more). Nigeria (0.53) and Brazil (0.48) were excluded as unstable; Germany passed but was not added.

| Market | Respondents | Weighting | Segments | Stability (ARI) | Value segments (share of adults) |
|---|---|---|---|---|---|
| Pakistan | 1,986 | census raking | 4 | 0.63 | Comfortable, low-pressure shoppers 30%; Families counting every rupee 29%; Young, online and religious 21%; Hopeful but offline and hard-up 20% |
| United States | 2,591 | census raking | 4 | 0.82 | Online average Americans 47%; Stressed and distrustful 25%; Older, religious and content 16%; Wealthy, educated and secular 12% |
| India | 1,369 | WVS weight | 3 | 0.54 (borderline) | Young, online and optimistic 42%; Struggling and doubtful 32%; Older, rural and religious 26% |
| Bangladesh | 1,200 | WVS weight | 4 | 0.62 | Rural, wary and offline 38%; Confident offline families 33%; Young, online and ambitious 17%; Stretched households 12% |
| Indonesia | 3,200 | WVS weight | 6 | 0.75 | Mainstream but money-worried 35%; Young, online and secure 14%; Religious and carefree 14%; Older, poorer and offline 13%; Less religious and disengaged 13%; Rural, offline and optimistic 10% |
| Egypt | 1,200 | WVS weight | 3 | 0.80 | Young, urban and online 36%; Offline homemakers 36%; Older, religious and distrustful men 28% |
| Turkey | 2,412 | WVS weight | 3 | 0.87 | Young, urban and online 59%; Middle-aged TV watchers 28%; Older, religious and offline 13% |
| Malaysia | 1,313 | WVS weight | 3 | 0.86 | Relaxed city dwellers 46%; Young, religious and money-worried 28%; Older, rural and trusting 26% |
| United Kingdom | 2,449 | WVS weight | 3 | 0.57 | Online, busy and worried 39%; Older, secular and settled 32%; Older, religious and offline 30% |

Regions are grouped into larger standard regions where countries have many small ones (Egypt: 4 governorate groups; Turkey: 12 statistical regions; Malaysia: 5; UK: London, rest of England, Scotland, Wales).

## 6. Two kinds of segments

- **Value segments** (section 4): who people are. Found once per country, the same for every study, like a classic market segmentation, so studies can be compared.
- **Need-states:** what people want from this category. Found fresh in every study from how important each consumer rates the category's benefits (taste, price, health, trust and so on), following Haley's benefit segmentation (1968). Ratings are centred within each person so groups reflect relative priorities, not scale use. k-means with k from 2 to 4 chosen by silhouette, every state at least 10%. Need-states are cross-tabulated with value segments. This is why a protein-bar study and a detergent study show different need-states.

## 7. How a study runs

### 7.1 Setup (the wizard)

Market, then product (name, category, price in local currency, channel), objective (communication check, pick a winner, redesign vs current, claim test), designs and claims plus the intended message (hidden from shoppers), audience filters (segment, age, sex, area, region, education, income), then review and launch.

### 7.2 Sampling and exposure

- Consumers are sampled from the synthetic population, stratified by value segment, and each sees one design (monadic test).
- **Elaboration Likelihood Model (Petty and Cacioppo):** each consumer either glances (2 to 3 seconds, low-resolution image) or looks closely (10 to 15 seconds). The probability depends on motivation (category involvement, a need-for-cognition proxy from education and values, and price stakes for the financially pressed) and ability (education and the time the channel allows: corner store, convenience, supermarket, online).

### 7.3 The interview (two stages, like an agency pack test)

- The AI model gets the consumer described only through first-person statements of their own survey answers, plus short shopping context for the category and country. Segment names are never shown to the model, because research on AI personas shows identity labels flatten answers into stereotypes.
- **Stage 1, unaided:** what they noticed first, what they recall, what the product is, the main message in their own words, and open answers on appeal, clarity, uniqueness, value at the price, and purchase intent.
- **Stage 2, aided:** for each claim, whether they noticed it, what it means to them and whether they believe it; a means-end ladder (attribute, consequence, value); importance of each category benefit; and, when there are several designs, a forced choice.

### 7.4 Scoring

- **Semantic similarity rating (SSR, Maier et al. 2025):** instead of asking the model for a 1-to-5 number (which models do badly), each open answer is embedded and compared with five anchor statements per scale point, averaged over three anchor sets, giving a probability distribution over 1 to 5. Used for purchase intent, appeal, clarity, uniqueness, value and believability.
- **Message takeaway:** the consumer's own main message counts as a hit if it is closer to the intended message than to the generic category benefits (a relative test, so it does not depend on an arbitrary similarity cut-off).
- **Claim funnel:** noticed unaided, noticed when prompted, understood, believed.

### 7.5 Statistics in the results

Bootstrap 95% confidence intervals (1,000 resamples), Wilson intervals for proportions, permutation tests for differences between designs, standardised regression drivers of purchase intent with Pratt importance, results by value segment and by glance vs close look, need-states, recurring themes, means-end ladders, a respondent map, and a plain-language verdict with recommended actions.

### 7.6 After the study

- **Ask your market:** follow-up questions to the same consumers, who remember their own interview; answers come with stances and a summary.
- **Real shoppers:** a public link where real people answer 12 background survey questions (the ones that best place someone in a segment; each has a Not applicable choice), then a shorter set of the same questions after a timed 5-second look at the pack. They also rate what matters to them in the category (the same benefit list the synthetic consumers rate), which places them in the study's need-states as well. They are placed into value segments, paired with their nearest synthetic twin, and per-segment gaps are calibrated with empirical-Bayes shrinkage. The report shows coverage by segment, calibrated market estimates and how closely synthetic answers match real ones.

## 8. Validation

`scripts/dev/validate.ts` asks synthetic consumers survey questions they were never given (7 held-out WVS items: making parents proud, confidence in government, neighbourhood safety, interest in politics, and three 1 to 10 economic attitude scales) and compares their answer distributions with what real respondents in the same segment said (Jensen-Shannon divergence, 0 = identical, lower is better). It compares four methods on the same consumers: our grounded consumers, a plain "chat persona" that only gets a demographic description (the common approach), random answers with no AI, and resampled real answers (the best possible at this sample size).

Live run, 17 Dec: all 9 markets, 30 consumers per segment, 1,980 model calls, about $0.13. Average distance across markets:

| Method | Average JSD |
|---|---|
| Real respondents resampled (best possible) | 0.033 |
| Random answers (no AI) | 0.132 |
| ShelfNotes grounded consumers | 0.197 |
| Chat persona (demographics only) | 0.246 |

What it shows, honestly:
- Grounding works relative to the usual approach: grounded consumers are 20% closer to real answers than chat personas, better in 7 of 9 markets (Turkey and Malaysia are a tie).
- But random answers beat both AI methods. AI consumers in the same segment tend to give the same answer, while real people spread their answers out; JSD punishes that narrowness. This is a known weakness of AI survey respondents (Bisbee et al., 2024, "Synthetic replacements for human survey data?").
- So synthetic consumers are better at the typical answer of a group than at how much opinions vary within it. That is the reason for the real-shopper link and the calibration against real people.
- Per question, grounded consumers do best on neighbourhood safety and the economic attitude scales, and worst on "make my parents proud" and confidence in government, where chat personas or random answers do better.

## 9. Architecture

| Part | Technology | What it does |
|---|---|---|
| Website | Next.js 16 on Vercel; static studio pages in `public/studio/` | Wizard, results, market pages, method page, real-shopper link |
| Accounts and storage | Firebase Auth and Firestore | Sign-in; studies, responses, results |
| AI | OpenRouter: GPT-5 Nano (vision) for interviews, text-embedding-3-small for SSR | All model calls |
| Pipeline | n8n (five workflows on n8n.devplusops.com) | Every research step |
| Data packs | `src/data/markets/` | Market packs and synthetic consumers |

**The n8n workflows** (generated by `scripts/n8n/build.mjs`, files in `n8n/`):

1. **Fieldwork batch:** first-look interviews, then OpenRouter, then the follow-up interview, then OpenRouter, then the texts to score, then OpenRouter embeddings, then SSR scoring.
2. **Analyse study:** KPIs with intervals, claim funnel, drivers, need-states, segments, themes, verdict.
3. **Ask your market:** chooses consumers, asks them, summarises.
4. **Score real shopper:** classifies into a segment, scores the answers, finds the synthetic twin.
5. **Synthetic vs real:** coverage, calibration, fidelity.

The Code nodes run the same TypeScript the app was tested with (`src/lib/engine/pipeline.ts`, bundled), and model calls are visible HTTP Request nodes. A test (`scripts/n8n/sim-e2e.ts`) confirmed that a study run through the workflows gives byte-identical results to the app's own engine. The website itself only samples consumers, stores results and shows them. Webhooks are protected by a secret header. In local development without n8n, the app runs the same pipeline itself.

**Plans and limits** (the brief asked for usage limits): Free gives 20 studies per 30 days, up to 100 consumers per design, 3 designs, 50 follow-up questions per study. Owner accounts (set in Vercel) are effectively unlimited.

## 10. Honest limitations

- Synthetic consumers are not real people; use them to screen and iterate, then confirm with real shoppers.
- Language models are known to be less faithful for non-Western populations, so those markets should lean more on real-shopper calibration.
- Psychographics are WVS proxy indices, not validated consumer scales.
- India's and the UK's segments are only moderately stable; Pakistan's did not reach the 0.70 target either (0.63), so its boundaries are soft.
- Only Pakistan and the US are matched to census figures; the rest use survey weights.
- Small segment cells have wide intervals.

## 11. Where things are in the repo

| Path | What |
|---|---|
| `scripts/market_pipeline/build_market_pack.py` | The market pipeline (section 4) |
| `scripts/market_pipeline/screen_markets.py` | The country screen (section 5) |
| `scripts/market_pipeline/segment_labels.json`, `regions.json` | Segment names, region groupings |
| `src/data/markets/*.json` | Market packs and synthetic consumers |
| `src/lib/engine/persona.ts` | Turning survey answers into the consumer description; ELM depth |
| `src/lib/engine/protocol.ts` | The two-stage interview prompts and schemas |
| `src/lib/engine/ssr.ts` | Semantic similarity rating |
| `src/lib/engine/analysis.ts`, `stats.ts` | Results and statistics, including need-states |
| `src/lib/engine/pipeline.ts`, `runner.ts` | The pipeline steps and how the app calls n8n |
| `src/lib/engine/locale.ts` | Per-country wording, currency, shopping context |
| `scripts/n8n/` | Workflow generator, deploy script, tests |
| `public/studio/` | The website's pages |
| `docs/PROJECT_STATE.md` | Detailed running log of decisions and status |

## 12. Glossary

- **Raking (IPF):** adjusting weights until the sample matches known population totals on several variables at once.
- **Design effect:** how much weighting reduces the effective sample size.
- **Cronbach's alpha:** whether the questions in an index measure the same thing (0.7 or more is good).
- **PCA:** compressing correlated measures into a few uncorrelated components.
- **Gaussian mixture model:** clustering that gives each person a probability for each segment.
- **Adjusted Rand index (ARI):** agreement between two clusterings, 1 meaning identical; we use it across resamples to measure stability.
- **Silhouette:** how well separated clusters are.
- **ELM:** people process messages deeply only when motivated and able; otherwise they rely on surface cues.
- **SSR:** turning free-text answers into rating distributions via embedding similarity to anchor statements.
- **Monadic test:** each respondent sees only one design.
- **Means-end chain / laddering:** linking a product attribute to a consequence and a personal value.
- **Empirical-Bayes shrinkage:** pulling noisy small-segment estimates toward the overall estimate, in proportion to how little data the segment has.
- **Jensen-Shannon divergence:** distance between two answer distributions (0 means identical).

## 13. Suggested questions to ask an AI with this file

- Explain the segmentation pipeline as if presenting it to a consumer behaviour expert.
- Why use stability rather than BIC to choose the number of segments?
- How does the ELM decide who glances and who looks closely?
- What is SSR and why is it better than asking the model for a 1-to-5 score?
- How do value segments differ from need-states, and why do we need both?
- What are the weakest parts of the method and how would we defend them?
