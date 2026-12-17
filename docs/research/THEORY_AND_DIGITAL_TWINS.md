# Consumer-behaviour theory and digital twins (research brief, 16 Dec 2026)

Items marked [verify] were not confirmed against the full paper. Check them before citing in the final report.

## 1. Digital twins and silicon sampling
- **Argyle et al. 2023, "Out of One, Many", *Political Analysis* 31(3), doi:10.1017/pan.2023.2.**
  - Conditioned GPT-3 on backstories from real ANES respondents ("silicon sampling").
  - Model bias is fine-grained and demographically correlated, so subgroup distributions can be recovered.
  - Proposes four "algorithmic fidelity" tests.
- **Park et al. 2024, "Generative Agent Simulations of 1,000 People", arXiv 2411.10109.**
  - Agents built from 2-hour interviews of 1,052 people.
  - They reproduce GSS answers 85% as accurately as people reproduce their own answers two weeks later (normalised accuracy).
  - Interview agents beat demographic-only and persona-paragraph agents, and reduce accuracy gaps across groups.
  - The agent bank is restricted.
- **Toubia et al. 2025, Twin-2K-500, *Marketing Science* data report, arXiv 2505.17479.**
  - 2,058 representative US participants answered 500+ questions over 4 waves, with test-retest.
  - Twin accuracy was 71.7%, which is 87.7% of test-retest.
  - Follow-up work: twins capture relative heterogeneity but not exact individuals, and richer persona text shifts answers progressive ("blue shift").
  - CC-BY-4.0 on Hugging Face (`LLM-Digital-Twin/Twin-2K-500`).
- **Horton 2023, "Homo Silicus", NBER WP 31122.** Reproduces classic behavioural-economics experiments qualitatively. Framed as cheap piloting.
- **Brand, Israeli & Ngwe, "Using LLMs for Market Research", HBS WP 23-062.** Plausible demand curves and willingness-to-pay. Fine-tuning on prior human survey data improves results. Use as a supplement, not a replacement.
- **Santurkar et al. 2023, "Whose Opinions Do Language Models Reflect?", ICML.** Models are misaligned with the US population; demographic steering helps only partly.

### Critiques that shape the design
- **Wang, Morgenstern & Dickerson 2025, *Nature Machine Intelligence* 7:400–411.** LLMs misportray and flatten identity groups (low within-group variance). Explicit identity labels make it worse.
- **Bisbee et al. 2024, *Political Analysis* 32:401–416.** Means look right but variance is too low, results are sensitive to wording, and outputs drift over time.
- **Durmus et al. 2023 (GlobalOpinionQA, built from WVS + Pew)** and **Atari et al. 2023 "Which Humans?".** LLM answers most resemble WEIRD/US populations; similarity falls with cultural distance (r = −.70). Pakistan is a low-fidelity market by default.

## 2. Semantic similarity rating (SSR)
Maier et al. 2025, arXiv 2510.08338 ([code](https://github.com/pymc-labs/semantic-similarity-rating)).

- **Method**
  1. The persona gives a free-text purchase-intent answer.
  2. The answer is embedded with OpenAI `text-embedding-3-small`.
  3. It is compared by cosine similarity to 5 anchor statements, one per Likert point.
  4. The similarities become a probability distribution over 1–5.
  5. Results are averaged over 6 anchor sets.
- **Results** (57 concept surveys, 9,300 US respondents)
  - Ranking reached 90–92% of human test-retest reliability.
  - Distribution similarity (1−KS) was 0.88 for GPT-4o, versus 0.26 for direct numeric ratings, which collapse onto 3.
- **Limits:** tested on concept purchase intent, English, US panels and frontier models only.

## 3. Theory and how each concept becomes a measure

| Construct | Citation | How it is used |
|---|---|---|
| Benefit segmentation | Haley 1968, *J. Marketing* 32(3) | Segment on benefits sought in the category, not values alone |
| Psychographics / AIO, VALS | Wells & Tigert 1971, *JAR* 11(4); SRI VALS | Lifestyle descriptors of segments |
| Consumer Styles Inventory | Sproles & Kendall 1986, *J. Consumer Affairs* 20(2); 8 styles | Screener items; weight given to brand, price and novelty cues |
| Health consciousness | Gould 1988, *J. Consumer Affairs* 22(1) | Weight given to health claims |
| Price / value consciousness | Lichtenstein, Ridgway & Netemeyer 1993, *JMR* 30(2) | Value KPI; sensitivity to price cues |
| Ad scepticism (SKEP) | Obermiller & Spangenberg 1998, *JCP* 7(2) | Claim-discounting parameter |
| Need for cognition | Cacioppo & Petty 1982; short form Cacioppo, Petty & Kao 1984 | Central vs peripheral processing |
| ELM | Petty & Cacioppo 1986; Petty, Cacioppo & Schumann 1983, *JCR* 10(2) | Exposure depth: low elaboration means only salient cues are seen |
| Persuasion Knowledge Model | Friestad & Wright 1994, *JCR* 21(1) | Persuasion-aware agents discount recognised tactics |
| Means-end chain / laddering | Gutman 1982, *J. Marketing* 46(2); Reynolds & Gutman 1988, *JAR* 28(1) | Attribute → consequence → value ladder per segment |
| Hierarchy of effects | Lavidge & Steiner 1961, *J. Marketing* 25(6) | KPI order: noticed → understood → liked → preferred → intent |
| Product involvement | Zaichkowsky 1985, *JCR* 12(3); RPII 1994 | Category-specific; must come from the screener |

## 4. Packaging research
- **Dickson & Sawyer 1990, *J. Marketing* 54(3).** Many shoppers spend only seconds at the shelf. This is the source of the "few seconds" claim.
- **Milosavljevic et al. 2012, *JCP* 22(1).** Visual salience biases fast choice independently of preference.
- **Chandon et al. 2009, *J. Marketing* 73(6).** Shelf position and facings drive attention, which drives consideration.
- **Pieters & Wedel 2004, *J. Marketing* 68(2):** brand, pictorial and text elements capture attention.
- **Orquin & Mueller Loose 2013, *Acta Psychologica* 144(1):** attention and decision-making.
- **Health halo:** Roe, Levy & Derby 1999, *JPP&M* 18(1); Chandon & Wansink 2007, *JCR* 34(3).

## 5. World Values Survey wave 7
- **Samples:** Pakistan N = 1,995 (2018, face-to-face, adults 18+). USA N ≈ 2,596 (2017) [verify].
- **Demographic variables:**
  - Q260 sex, Q262 age
  - Q275 education (ISCED)
  - Q288 income: a 10-step relative self-placement
  - Q287 social class, Q286 savings, Q279 employment
  - N_REGION_ISO region, H_URBRURAL urban/rural
  - W_WEIGHT design weight
- **Psychographic proxies (all weak; none is the validated scale):**
  - Q47 subjective health (Q48 is freedom of choice and control, used as "felt control")
  - Q50 financial satisfaction, thrift
  - Q57 generalised trust, confidence in companies, press and TV
  - Y001/Y002 post-materialism
  - Q6/Q164/Q171 religiosity
  - Q158–Q163 science and technology
- **Licence:** free registration; non-commercial use; no redistribution of files; cite Haerpfer et al. 2022. Keep the data out of the public repo.

## 6. What contradicts or weakens the original plan, and the changes made
1. **The validated scales are not in the WVS.** Label WVS-derived traits as "WVS proxy indices". Real short-form scales are collected only in the human screener; optionally impute them for agents.
2. **Values segments are not benefit segments.** Add category benefit-importance items, following Haley.
3. **Pakistan is the weakest market for LLM fidelity.** Report validation per country, and treat small city or province cells carefully.
4. **Validating against WVS is circular unless test items are held out.** Use k-fold item hold-out.
5. **SSR is unproven for packs and small models.** Pin model, temperature and seed; average over several anchor sets; confirm an embedding endpoint is available.
6. **Explicit identity labels flatten groups.** Condition agents on first-person survey answers, not "You are a 35-year-old Pakistani woman".
7. **An LLM "glance" is not attention.** Use a computed saliency score as the attention KPI, and describe the glance as an ELM processing-depth manipulation.
8. **Small human samples need partial pooling.** Use empirical-Bayes shrinkage with intervals, not point corrections.
