import { esc, pct } from './core.js';

export async function methodView(main) {
  const v = await (await fetch('/api/v2/method', { cache: 'no-store' })).json().catch(() => ({}));
  const val = v.validation;
  main.innerHTML = `<section class="st-page method">
  <p class="eyebrow"><i></i>Method & validation</p><h1 class="st-h1">How ShelfNotes works</h1>
  <p class="lede">A synthetic consumer research engine for packaging. Every step below is a standard technique from survey research, consumer behaviour or machine learning, and each can be inspected in the product.</p>

  <h2 class="st-h2">1. A real population, calibrated to the census</h2>
  <p>Consumers come from the World Values Survey Wave 7: ${(v.markets || []).map(m => `${esc(m.name)} (n = ${m.n.toLocaleString()})`).join(' and ')}. Respondents are reweighted with raking (iterative proportional fitting) so the sample matches census shares of age, sex, urban/rural and province (Pakistan Census 2023) or census region (US Census 2020, on top of the survey's own calibration weight). From the weighted sample we generate synthetic consumers: each takes the demographics of a real weighted respondent, and each answer comes from one of their five nearest neighbours in the same segment and demographic cell. No real person's record is reproduced (checked: 0 exact copies), and the microdata never leaves the build pipeline, as the WVS licence requires.</p>

  <h2 class="st-h2">2. Psychographics from theory, segments from data</h2>
  <p>Thirty-plus survey items are combined into proxy indices with reported reliability (Cronbach's α): wellbeing, financial security, economic anxiety, institutional scepticism (a proxy for advertising and claim scepticism), religiosity, felt control, science optimism, digital media reliance and leisure orientation. Coarse items such as post-materialism, thrift and environmental priority are kept as descriptive traits. Segments are found by weighted principal component analysis followed by a Gaussian mixture model. The number of segments is the largest of 3–6 that stays stable across bootstrap resamples (adjusted Rand index) with every segment at least 8% of the market. Segment names are written by us after reading the data-driven profiles, never the other way round.</p>
  ${(v.markets || []).map(m => `<p class="note">${esc(m.name)}: k = ${m.k}, stability ARI ${m.ari}, silhouette ${m.sil}, design effect ${m.deff}. ${m.ari < 0.7 ? 'No k reached the 0.70 stability bar, so the most stable candidate was used; treat segment boundaries as soft (every consumer carries membership probabilities).' : ''}</p>`).join('')}

  <h2 class="st-h2">3. Consumers grounded in their own answers</h2>
  <p>Each synthetic consumer is described to the language model only through first-person statements of their own survey answers (income step, savings, worries, trust in companies and media, media habits, religiosity and so on) plus short market-specific shopping context for the category. Segment names and stereotypes are never shown to the model, because research on LLM personas shows identity labels flatten responses into caricature.</p>

  <h2 class="st-h2">4. Exposure follows the Elaboration Likelihood Model</h2>
  <p>Whether a shopper processes the pack centrally or peripherally depends on motivation (category involvement, a need-for-cognition proxy, price stakes for the financially pressed) and ability (reading ease and time available in the channel). Low-elaboration consumers get a two-to-three-second glance at a low-resolution image in which small text cannot be read. High-elaboration consumers look closely. This is why "nobody noticed the claim" can be a genuine finding rather than a model failure.</p>

  <h2 class="st-h2">5. A standard pack-test protocol</h2>
  <ol><li><b>Unaided</b>, before any claims are shown: what caught the eye, what they remember, what the product is, the main message, and free-text reactions on appeal, clarity, distinctiveness, value and purchase intent.</li>
  <li><b>Aided</b>: each intended claim is noticed, understood and believed (or not); a means-end ladder from attribute to consequence to personal value (Reynolds & Gutman); importance of category benefits (Haley's benefit segmentation); and, with several designs, a forced choice after monadic exposure.</li></ol>
  <p>Free text is converted to 1–5 ratings with <b>semantic similarity rating</b> (Maier et al., 2025). Each answer is embedded and compared with five anchor statements per scale point, averaged across three anchor sets. In the original study this reproduced human purchase-intent distributions far better than asking models for a number directly.</p>

  <h2 class="st-h2">6. Statistics, not anecdotes</h2>
  <p>Every KPI has a 95% bootstrap interval. Proportions use Wilson intervals, design differences use permutation tests, and drivers of purchase intent come from standardised regression with Pratt relative importance and bootstrap intervals. Open answers are clustered by meaning, and every quote links back to the consumer who gave it.</p>

  <h2 class="st-h2">7. Checked against real shoppers</h2>
  <p>Real shoppers answer the same survey items the segments are built on, so each one can be placed into a segment by its posterior probability and paired with their nearest synthetic twin. They then take the same timed exposure and questions. For each segment, the synthetic–human gap is estimated with empirical-Bayes shrinkage: segments with few real shoppers borrow strength from the pooled gap. This gives calibrated market estimates with intervals and flags under-covered segments. Stated 1–5 ratings from humans also test whether the semantic-similarity scoring itself agrees with people.</p>

  <h2 class="st-h2">8. Validation</h2>
  ${val ? `<p>${esc(val.summary)}</p><table class="tbl"><tr><th>Market</th><th>Approach</th><th class="num">Mean JSD vs real answers (lower is better)</th><th class="num">Items</th></tr>
    ${val.rows.map(r => `<tr><td>${esc(r.market)}</td><td>${esc(r.method)}</td><td class="num">${r.jsd}</td><td class="num">${r.items}</td></tr>`).join('')}</table><p class="note">${esc(val.note || '')}</p>`
    : `<p>Held-out validation: synthetic consumers answer WVS questions they were <i>not</i> grounded on, and their answer distributions per segment are compared with the real respondents' (Jensen–Shannon divergence), against a "chat persona" baseline that is given only a demographic label. Results will appear here after the validation run.</p>`}

  <h2 class="st-h2">Where a human analyst still matters</h2>
  <p>ShelfNotes automates the parts of a pack test that agencies charge for in weeks: sampling and weighting, fielding, coding open ends, tabulation and significance testing, and driver analysis. It does not replace judgement about strategy, final validation with real shoppers before launch, or categories and markets without survey grounding. It is built to screen many ideas cheaply and send only the best to real fieldwork.</p>

  <h2 class="st-h2">Limitations</h2>
  <ul><li>WVS proxies are not validated consumer scales; reliability is reported per index.</li>
  <li>Language models are less faithful for non-Western and lower-literacy populations. Lean on real-shopper calibration for Pakistan.</li>
  <li>Image understanding by small models can miss fine print even in the "considered" condition.</li>
  <li>Only Pakistan and the United States are fully backed; other markets need their own survey and census data.</li></ul>
  </section>`;
  void pct;
}
