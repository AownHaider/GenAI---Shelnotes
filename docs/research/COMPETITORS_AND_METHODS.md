# Competitors and methods (research brief, 16 Dec 2026)

Sourced from vendor pages, press and papers via search summaries; full texts of several sources were not reachable. Almost all accuracy figures are vendor-reported and unaudited. Verify before citing in the final report.

## 1. Synthetic respondents and digital twins

| Product | Method | Validation claim |
|---|---|---|
| **Simile** (Park, Bernstein, Liang, Stanford) | Twins of 1,052 real people from 2-hour AI interviews ([arXiv 2411.10109](https://arxiv.org/abs/2411.10109)) | GSS answers 85% as accurate as people's own two-week test-retest (normalised accuracy). Interview agents show less demographic bias than demographic-only agents |
| **Aaru** | Learns a population network from data and samples consistent profiles; predicts population-level shifts ([aaru.com/simulation](https://aaru.com/simulation)) | ~90% correlation on EY Global Wealth Research (vendor) |
| **Electric Twin** | Audiences benchmarked against real surveys before release | Up to 96% (1−MAE) vs real answers (vendor) |
| **Evidenza** (B2B) | Synthetic buyers, method undisclosed | 88% avg across 100+ head-to-heads (vendor) |
| **Expected Parrot (EDSL)** | Open source: agent trait dicts × scenarios × surveys × models, cached ([GitHub](https://github.com/expectedparrot/edsl)) | n/a; good architecture reference |
| **Qualtrics Edge Audiences** | LLM fine-tuned on Qualtrics survey data | Mean deviation 0.07 SD from human means vs ~0.87 for general LLMs. Launched US genpop, English only |
| **Toluna HarmonAIze Personas** | Each persona mirrors one real panelist (19.4M US panel: demographics, psychographics, consumption); used for claims testing; 15 markets | Parallel tests (vendor) |
| **Synthetic Users** | Multi-LLM + RAG over client data | From ~$12.5k/yr |
| **Ask Rally** | Personas calibrated on real interviews; per-persona reactions + group summary | — |
| **NielsenIQ BASES AI Screener** (Apr 2025) | Synthetic respondents from NIQ panel demographics + purchase behaviour; ratings, open ends, recommendations in minutes | Positioned as a precursor to human testing; concepts, not packs |

Lesson from GoNoGo (synthetic focus groups): panels initially agreed on everything, and option labels carried a 14-point bias. Fix: shuffle order and labels.

### Key method: Semantic Similarity Rating (SSR)
Maier et al. 2025, PyMC Labs + Colgate-Palmolive ([arXiv 2510.08338](https://arxiv.org/abs/2510.08338), [code](https://github.com/pymc-labs/semantic-similarity-rating)). The LLM writes a free-text purchase-intent statement, which is embedded and compared by cosine similarity to 5 Likert anchor statements. The result is a probability distribution over 1–5. On 57 concept surveys (9,300 US respondents) it reached 90–92% of human test-retest reliability, with realistic distributions. Direct numeric ratings collapse onto 3.

### Caution: non-Western markets
LLM answers skew toward Western/English-speaking values on WVS items, and persona prompting only partly fixes this ([arXiv 2311.14096](https://arxiv.org/pdf/2311.14096)). This supports human calibration and per-market confidence reporting.

## 2. Data-driven persona builders
- **Delve AI**: personas from first-party data (CRM, analytics) + competitor/social/public data, segmented by behaviour and demographics.
- **"Dexter"**: no product found. Closest: Andy Dexter (Signoi) working with C+R Research on persona simulations built from segmentation study data ([C+R](https://crresearch.com/blog/8-things-brands-need-to-know-about-ai-persona-simulations)).
- **Ipsos PersonaBot** and **Stravito AI Personas** turn segmentation survey data into chat personas. Ipsos calls it "directional input".
- **Industry pattern:** segmentation data first, chat persona on top. This matches ShelfNotes' plan of survey data → segments → agents.

## 3. Predicted attention (saliency)
| Product | Outputs | Claim |
|---|---|---|
| Neurons Predict | Heatmap, AOI attention, Focus, Cognitive Demand, Clarity, Engagement | >95% vs eye tracking (vendor) |
| Dragonfly AI | Heatmaps, AOI attention share, shelf pack testing | 89% vs lab eye tracking (vendor) |
| 3M VAS | First-glance (pre-attentive) prediction | 92% (vendor). An independent pack test found it couldn't distinguish control vs test packs ([Quirks](https://www.quirks.com/articles/comparing-eye-tracking-to-2-cheaper-challengers)) |
| EyeQuant | AOI saliency, Clarity 0–100, Excitingness | — |

Industry-standard output is a heatmap, % attention per area of interest (logo, claim, product shot, price), and a clarity/clutter score, covering the first 3–5 seconds.

## 4. Pack- and concept-testing incumbents
- **Zappi Optimize Pack**: monadic design. "Lite shelf" exposure + forced exposure + emoji System-1 reactions. KPIs: spontaneous/prompted recall, brand recall, purchase choice + reasons, Stand Out, Findability, Distinctiveness, Appeal, Purchase Likelihood. Zappi recommends benchmarking against the current/similar pack rather than generic norms.
- **NielsenIQ BASES Pack & Design**: shelf engagement → active shopping → reassurance at point of sale → brand equity at home. Also Pack Survey+ (web eye tracking + preference share), Pack360 (neuro + sales modelling), Design Audit (vs competitors before redesign).
- **Kantar PackEvaluate**: screening up to 24 packs, testing 3–6. Measures recall, recognition, purchase intent and "meaningful difference", in about 24h. ConceptEvaluate AI reportedly from $5.5k.
- **Ipsos**: standout, persuasion and likeability are the pack elements that correlate with purchase.

**Standard pack-test KPIs:**
- standout / findability
- shelf impact
- communication (claim recall and comprehension vs intended message)
- appeal
- purchase intent (top-2-box)
- uniqueness
- value for money
- believability
- brand fit
- forced choice / share of preference vs competitors

**Test designs:** monadic, sequential monadic (rotate order), shelf/planogram.

## 5. NielsenIQ and what an automated tool replaces
NIQ is a consumer-intelligence company covering ~90 countries, with ~$4B revenue and an IPO in July 2025. It sells retail scanner measurement and household purchase panels to consumer-goods brands and retailers. BASES is its innovation and forecasting arm (concepts, products, packs, volume).

What analysts do in a pack test, all automatable:
1. design the questionnaire and cells
2. define the sample, quotas and weighting
3. apply norms or benchmarks
4. code the open ends into themes
5. run significance tests between designs
6. run driver analysis
7. diagnose results by segment
8. write the "winner + what to fix" deck

Hard to replace: real human panels and sales-linked proprietary norms.

## 6. Ideas for ShelfNotes (value / effort)
1. SSR for every Likert KPI (high / low).
2. Industry KPI scorecard, benchmarked against the current or competitor pack (high / low).
3. Fidelity reported like the industry: 1−MAE, a distribution distance, and the gap in SD units, as a % of a human test-retest ceiling, per segment (high / low–medium).
4. Cheap saliency module: spectral residual map + clutter score + % attention per area of interest (high / medium).
5. Significance tests and driver analysis (high / low).
6. Theme-coding of open ends by segment (medium-high / low).
7. Randomised order and labels (medium / low).
8. Segment interview / focus-group mode after the test (medium / medium).
9. Explicit market coverage with data provenance and a Western-bias caveat (medium / low).
10. Public methodology and validation page; position the tool as screening before human testing (medium / low).
11. Stretch: shelf-grid findability test.
12. Post-stratify results to census shares.
