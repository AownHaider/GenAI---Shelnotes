import { esc } from './core.js';

export async function methodView(main) {
  const v = await (await fetch('/api/v2/method', { cache: 'no-store' })).json().catch(() => ({}));
  const val = v.validation, markets = v.markets || [];
  main.innerHTML = `<section class="st-page method">
  <h1 class="st-h1">How ShelfNotes works</h1>
  <p class="lede">Each step is a standard technique from survey research, consumer behaviour or statistics. Every market uses the same method.</p>
  <div class="method-grid"><nav class="method-toc" aria-label="On this page"></nav><article>

  <h2 class="st-h2">Start from real people in each market</h2>
  <p>Each market is built from the World Values Survey (wave 7), a face-to-face or online survey run to the same design in over 60 countries. It asks a representative sample of adults about their lives, not just their age and income: how happy and healthy they are, how secure their finances feel, what worries them, how much they trust companies and the media, how religious they are, how much control they feel over their lives, where they get information, and what they value. Those answers are what makes psychographics possible without collecting new data.</p>
  <p><b>Weighting.</b> Some groups answer surveys more than others, so respondents are weighted to match the country's adults. Every survey team supplies its own weights. For Pakistan and the United States we could also get census tables, so we adjust those two further until age, sex, urban or rural, and region match the census exactly. That is why the market pages say "weighted to the census" for two countries and "the survey's own weights" for the rest.</p>
  <p><b>Synthetic consumers.</b> Each one takes the profile of a real weighted respondent, and each answer is borrowed from a similar respondent in the same segment. No real person's record is copied, and the raw survey data never leaves our build pipeline, as the survey's licence requires.</p>

  <h2 class="st-h2">Psychographics: from survey answers to indices</h2>
  <p>Psychographics describe how people think and live: their values, attitudes, worries and habits, as opposed to demographics, which describe who they are on paper. We measure them by grouping related survey questions into indices. For example:</p>
  <table class="tbl"><tr><th>Index</th><th>Built from questions about</th><th>Why it matters for packaging</th></tr>
    <tr><td>Financial security</td><td>Income step, savings, satisfaction with household finances, social class</td><td>Price sensitivity, value-for-money cues</td></tr>
    <tr><td>Economic anxiety</td><td>Worry about losing a job, worry about paying for children's education</td><td>Risk aversion, preference for trusted brands</td></tr>
    <tr><td>Institutional scepticism</td><td>Trust in people, confidence in the press, television and large companies</td><td>How readily claims are believed</td></tr>
    <tr><td>Religiosity</td><td>Importance of religion and God, attendance at services</td><td>Halal and purity cues, traditional values</td></tr>
    <tr><td>Wellbeing, felt control, science optimism, digital media reliance, leisure</td><td>Happiness and health, freedom of choice, views on science, internet and social media use, importance of friends and leisure</td><td>Health claims, novelty, where people get information</td></tr></table>
  <p>We report each index's reliability (Cronbach's alpha) on the market pages, including the weak ones. These are built from general values questions, not from validated consumer scales such as brand consciousness, so we call them proxy indices.</p>

  <h2 class="st-h2">Two kinds of segments</h2>
  <p><b>Value segments</b> describe who people are. They are found once per market from the indices above, using weighted principal component analysis and a Gaussian mixture model. The number of segments is chosen by stability: the largest number between 3 and 6 that comes out the same when the data are resampled, with every segment at least 8% of the market. We name segments after reading their data profiles, never the other way round, and every consumer keeps a probability of belonging to each segment, because real people sit between groups.</p>
  <p><b>Need-states</b> describe what people want from a particular category. They are found fresh in every study from how important each consumer rates the category's benefits (taste, price, health, trust and so on), following Haley's benefit segmentation. Ratings are centred within each person so the groups reflect what matters more to them, not how generously they use the scale. Need-states are cross-tabulated with value segments, so you can see who each need-state is made of.</p>

  <h2 class="st-h2">Consumers grounded in their own answers</h2>
  <p>Each synthetic consumer is described to the language model only through first-person statements of their own survey answers, plus short shopping context for the category and market. Segment names are never shown to the model: research on AI personas shows that identity labels flatten answers into stereotypes.</p>

  <h2 class="st-h2">Glance or look closely (Elaboration Likelihood Model)</h2>
  <p>How carefully someone looks at a package depends on motivation (how much the category matters to them, how much the price matters to their budget) and ability (education and the time the shopping channel allows). Low-elaboration consumers get a two-to-three-second glance at a small image in which fine print cannot be read; high-elaboration consumers look closely. So "nobody noticed the claim" can be a genuine finding.</p>

  <h2 class="st-h2">A standard packaging test protocol</h2>
  <ol><li><b>Unprompted</b>, before any claims are shown: what caught their eye, what they remember, what the product is, the main message, and their reactions on appeal, clarity, distinctiveness, value and purchase intent, all in their own words.</li>
  <li><b>Prompted</b>, once the claims are shown: whether each claim was noticed, understood and believed; a means-end ladder from product feature to personal value (Reynolds and Gutman); benefit importance; and, with several designs, a forced choice.</li></ol>
  <p>Free-text answers are turned into 1 to 5 ratings with semantic similarity rating (Maier et al., 2025): each answer is compared in meaning with reference statements for every point on the scale. This matches real people's rating distributions much better than asking an AI for a number.</p>

  <h2 class="st-h2">Statistics, not anecdotes</h2>
  <p>Every score comes with a 95% interval. Differences between designs are tested for significance, and open answers are grouped by meaning, with every quote linked to the consumer who gave it.</p>

  <h2 class="st-h2">Checked against real shoppers</h2>
  <p>Real shoppers can take the same test through a link. They first answer 12 of the survey questions, which places each one in a segment and pairs them with the most similar synthetic consumer.</p>
  <p>Then we compare. If real shoppers in a segment score a design lower than the synthetic ones did, that segment's synthetic scores are moved down by the gap. With only a few real shoppers in a segment, the correction is kept small and leans on the overall gap, so one unusual person cannot swing the result. (Statisticians call this empirical Bayes shrinkage.)</p>

  <h2 class="st-h2">Validation</h2>
  ${val ? `${valSummary(val)}${valTable(val)}<p class="note">${esc(val.note || '')}</p>`
    : `<p>Synthetic consumers answer survey questions they were not given, and their answers are compared with what the real respondents in the same segment said. The comparison includes a plain "chat persona" that only gets a demographic description, random answers, and resampled real answers as the best possible. Results will appear here after the validation run.</p>`}

  <h2 class="st-h2">Where the pipeline runs</h2>
  <p>The research pipeline runs as n8n workflows. The website samples the consumers, stores results and shows them; n8n does the work in between.</p>
  <table class="tbl"><tr><th style="width:150px">Workflow</th><th>What it does</th></tr>
    <tr><td>Fieldwork batch</td><td>Builds each consumer's first-look interview, calls the model, builds the follow-up on claims and needs, calls the model again, then scores every answer with semantic similarity rating</td></tr>
    <tr><td>Analyse study</td><td>Scores with confidence intervals, the claim funnel, need-states, segment results, themes and the verdict</td></tr>
    <tr><td>Ask your market</td><td>Chooses who answers, reminds each consumer of their own interview, collects answers and writes a faithful summary</td></tr>
    <tr><td>Score real shopper</td><td>Places a real shopper in a value segment, scores their open answers and finds their synthetic twin</td></tr>
    <tr><td>Synthetic vs real</td><td>Coverage by segment, correction of synthetic scores using real shoppers, and how closely synthetic answers match real ones</td></tr>
    <tr><td>Check packaging</td><td>Checks that each uploaded image is product packaging before a study can start</td></tr>
    <tr><td>Find competitor packaging</td><td>For a competitor study: searches the open product databases for the competitor's pack and checks each photo with the vision model, so the customer can confirm the right one</td></tr>
    <tr><td>Suggest redesign</td><td>Redraws the leading design with only the study's fixes, using an image model, so the brand can see them and test the new version</td></tr>
    <tr><td>Daily health check</td><td>Every morning, summarises the last day's runs, failures and cost for the owner</td></tr></table>
  <p>The Code nodes in these workflows run the same code that was tested in the app, so results do not depend on where a step ran.</p>

  <h2 class="st-h2">Markets available</h2>
  <table class="tbl"><tr><th>Market</th><th class="num">Survey respondents</th><th class="num">Value segments</th><th class="num">Segment stability</th><th>Weighting</th></tr>
    ${markets.map(m => `<tr><td>${esc(m.name)}</td><td class="num">${m.n.toLocaleString()}</td><td class="num">${m.k}</td><td class="num">${m.ari}${m.ari < 0.7 ? ' (soft)' : ''}</td><td>${m.census ? 'Census' : 'Survey\'s own'}</td></tr>`).join('')}</table>
  <p class="note">Stability: how often the same segments come back when the data are resampled (1 = every time). Below 0.70, read segment boundaries as soft.</p>
  <h3 class="st-h3" style="margin-top:20px">How markets are chosen</h3>
  <p>Any of the 66 countries in the survey could be added, so we screen them with fixed rules before building one. A country needs a recent wave (2017 or later), at least 1,000 respondents, nearly all the questions the indices and the real-shopper screener use (the UK survey did not ask about social class), usable age, sex and education data, and value segments that come out about the same when the data are resampled (adjusted Rand index of about 0.55 or more). We then picked countries that matter as packaged-goods markets and cover different regions. Nigeria and Brazil were screened and left out because their segments were not stable enough; Germany passed but was not added yet. India is a borderline case (0.54 in the final build), so its segment boundaries should be read as soft.</p>

  <h2 class="st-h2">Where a human analyst still matters</h2>
  <p>ShelfNotes automates the parts of a packaging test that agencies take weeks over: sampling and weighting, fielding, coding open answers, tabulation, significance testing and driver analysis. It does not replace judgement about strategy, or a final check with real shoppers before launch. It is built to screen many ideas cheaply and send only the best to real fieldwork.</p>

  <h2 class="st-h2">Limitations</h2>
  <ul><li>The indices come from general values questions, not validated consumer scales.</li>
  <li>The survey was fielded in 2017 to 2022 depending on the country, so attitudes may have shifted since.</li>
  <li>AI models are less faithful for non-Western and lower-literacy populations. Real-shopper calibration matters most there.</li>
  <li>Small vision models can miss fine print even when looking closely.</li></ul>
  </article></div></section>`;
  const toc = main.querySelector('.method-toc');
  main.querySelectorAll('.method article h2').forEach((h, i) => {
    h.id = 'm' + i;
    const a = document.createElement('a'); a.href = 'javascript:void 0'; a.textContent = h.textContent;
    a.onclick = () => h.scrollIntoView({ behavior: 'smooth', block: 'start' });
    toc.appendChild(a);
  });
  const links = [...toc.querySelectorAll('a')], heads = [...main.querySelectorAll('.method article h2')];
  const mark = () => {
    let k = 0; heads.forEach((h, i) => { if (h.getBoundingClientRect().top < 140) k = i; });
    links.forEach((a, i) => a.classList.toggle('on', i === k));
  };
  mark(); window.addEventListener('scroll', mark, { passive: true });
}

function valTable(val) {
  const methods = [['ShelfNotes', 'ShelfNotes'], ['Chat', 'Chat persona'], ['Random', 'Random answers'], ['Real', 'Real people resampled']];
  const markets = [...new Set(val.rows.map(r => r.market))];
  const get = (m, k) => val.rows.find(r => r.market === m && r.method.startsWith(k))?.jsd;
  return `<p class="note" style="margin-top:14px">Distance from real answers by market (0 = identical, lower is better). Each market uses ${val.rows[0]?.items ?? 7} held-out survey questions.</p>
  <table class="tbl"><tr><th>Market</th>${methods.map(([, l]) => `<th class="num">${l}</th>`).join('')}</tr>
  ${markets.map(m => `<tr><td>${esc(m)}</td>${methods.map(([k]) => { const v = get(m, k); return `<td class="num">${v == null ? '' : k === 'ShelfNotes' ? `<b>${v.toFixed(3)}</b>` : v.toFixed(3)}</td>`; }).join('')}</tr>`).join('')}</table>`;
}

function valSummary(val) {
  const by = {};
  for (const r of val.rows) (by[r.method] ??= []).push(r.jsd);
  const avg = m => { const k = Object.keys(by).find(x => x.startsWith(m)); return k ? by[k].reduce((a, b) => a + b, 0) / by[k].length : null; };
  const g = avg('ShelfNotes'), c = avg('Chat'), u = avg('Random'), f = avg('Real');
  if (g == null || c == null) return '';
  const fmt = v => v.toFixed(3);
  return `<p>Across ${new Set(val.rows.map(r => r.market)).size} markets, the average distance from real answers was <b>${fmt(g)}</b> for ShelfNotes grounded consumers and <b>${fmt(c)}</b> for a chat persona given only demographics, so grounding in survey answers brings synthetic answers ${Math.round((1 - g / c) * 100)}% closer to reality. Two honest caveats: random answers scored ${fmt(u)}, better than either AI approach, because AI consumers in the same segment tend to give the same answer while real people spread out; and real respondents resampled scored ${fmt(f)}, the best possible at this sample size. Synthetic consumers are better at the typical answer of a group than at how widely opinions vary within it, which is why every study should be checked against real shoppers.</p>`;
}
