# ShelfNotes: the consumer behaviour behind every part of the tool

A study guide for the presentation. For each part of the tool: what it does, the theory or paper it comes from, why we chose it, and how to answer if asked. Plain language first, the reference after.

A rule for answering: say what the theory says, how we used it, and where we simplified. Being honest about the simplification is a strong answer, not a weak one.

---

## 1. The big idea: pack testing with synthetic consumers

**What it is.** A pack test is a standard piece of market research: show packaging to a sample of target shoppers and measure what they notice, understand, believe and would buy. Agencies (Nielsen, Ipsos, Kantar) run them with real panels; it costs a lot and takes weeks. ShelfNotes runs the same protocol on synthetic consumers: AI personas grounded in real survey respondents.

**Where the synthetic-consumer idea comes from.**
- Argyle et al. (2023), *Out of One, Many: Using Language Models to Simulate Human Samples*, Political Analysis. Coined "algorithmic fidelity": a language model conditioned on real people's backgrounds can reproduce how groups of people answer. They called these "silicon samples".
- Brand, Israeli and Ngwe (2023), *Using GPT for Market Research* (Harvard Business School working paper). Showed GPT answers to consumer survey questions follow sensible patterns (willingness to pay, downward-sloping demand).
- Horton (2023), *Large Language Models as Simulated Economic Agents* ("Homo silicus").

**The known weakness, which we measured ourselves.** Synthetic answers are too similar to each other: they get the average roughly right but not how widely real people disagree. Bisbee et al. (2024, Political Analysis) found the same. Our validation on 9 markets found it too: random answers were closer to real answer *spreads* than either AI method, while grounding in survey answers made AI answers 20% closer than a plain chat persona. This is why the tool has the real-shopper link and calibration (section 12).

**If asked "is this replacing Nielsen?"** No: it screens many ideas cheaply and early, so only the best go to paid fieldwork with real people. That is the honest positioning.

---

## 2. Psychographics instead of demographics

**What it is.** Psychographics describe how people think and live (values, attitudes, worries, habits); demographics describe who they are on paper (age, income, region).

**Backing.**
- Wells (1975), *Psychographics: A Critical Review*, Journal of Marketing Research. The classic definition and case for psychographics in marketing.
- VALS (SRI International, Mitchell 1983, *The Nine American Lifestyles*): the best-known psychographic segmentation, built from values and resources.
- Yankelovich and Meer (2006), *Rediscovering Market Segmentation*, Harvard Business Review: demographic segments often fail to predict behaviour; segment on what drives the decision.

**How we used it.** We built psychographic indices from the World Values Survey (section 3). Demographics are kept for sampling, weighting and filtering the audience, but not for forming segments.

**If asked "why not demographics?"** Two people with the same age and income can shop very differently because one is anxious about money and the other is not. Demographics still matter: they decide who is sampled and the audience filters, and they are attached to every consumer. They just do not define the segments.

---

## 3. Where the people come from: the World Values Survey

**What it is.** The World Values Survey wave 7 (Haerpfer et al., 2022; 2017 to 2022 fieldwork) is a face-to-face, nationally representative survey run to one design in over 60 countries. It asks about wellbeing, finances, worries, trust, religion, felt control, media use and values. Its founder is Ronald Inglehart.

**Related theory you can mention.**
- Inglehart (1977, 1997), materialist versus postmaterialist values; Inglehart and Welzel (2005), the cultural map (traditional versus secular-rational values; survival versus self-expression values). Our "postmaterialism" trait and the religiosity and wellbeing indices sit on these dimensions.

**Our indices (what each is built from, and the CB reason).**

| Index | Built from | Consumer behaviour link |
|---|---|---|
| Financial security | income step, savings, satisfaction with finances, social class | price sensitivity, value cues |
| Economic anxiety | worry about losing a job, about children's education | risk aversion, preference for known brands |
| Institutional scepticism | trust in people, press, TV, big companies | how readily claims are believed (Obermiller and Spangenberg 1998 measured scepticism towards advertising; ours is a proxy) |
| Religiosity | importance of religion and God, attendance | halal and purity cues, tradition |
| Felt control | how much control over one's life | Rotter (1966) locus of control; confidence in own choices |
| Wellbeing, science optimism, digital media reliance, leisure | happiness and health, views on science, internet and social media use, friends and leisure | health claims, novelty, where people get information |

**Honest limit.** These are proxy indices from general values questions, not validated consumer scales (like brand consciousness). We report each index's reliability (Cronbach's alpha) on the market pages, including the weak ones.

**Weighting.** Each survey team supplies a calibration weight. For Pakistan and the US we also rake to census tables (age, sex, urban/rural, region). Raking is iterative proportional fitting (Deming and Stephan, 1940). The design effect (Kish, 1965) shows the cost of weighting in effective sample size.

---

## 4. Value segments: who people are

**What it is.** Market segmentation (Smith, 1956) splits a market into groups that respond differently. We use post hoc segmentation (Wind, 1978): groups are found in the data, not decided in advance.

**How.**
1. Weighted principal component analysis (PCA) on the indices keeps the main dimensions of difference (80% of variance).
2. A Gaussian mixture model (GMM) finds the groups. GMM is latent class or mixture segmentation (Wedel and Kamakura, 2000, *Market Segmentation: Conceptual and Methodological Foundations*). Unlike k-means, every person keeps a probability of belonging to each segment, because real people sit between groups.
3. The number of segments is chosen by stability: re-fit on resampled data and check the groups come back the same (adjusted Rand index, Hubert and Arabie 1985; target about 0.7). Unstable segments are flagged as soft.
4. Names come after reading each segment's profile, never before.

**If asked "how many segments and why?"** Between 3 and 6, whichever number is stable when resampled. Pakistan has 4.

---

## 5. Need-states: what people want from this category

**What it is.** Benefit segmentation: grouping shoppers by the benefits they seek from a product category, not by who they are.

**Backing.** Haley (1968), *Benefit Segmentation: A Decision-Oriented Research Tool*, Journal of Marketing (the toothpaste example: "worriers" seek decay prevention, "sociables" seek bright teeth). "Need-states" is the industry term for the same idea.

**How we used it.**
- Every consumer rates each category benefit 1 to 5 (taste, price, health, halal, natural and so on).
- Ratings are centred within each person (ipsatized) so we group by what matters more to them, not by how generously they use the scale. Scale-use differences are called response styles (Baumgartner and Steenkamp, 2001).
- k-means on the centred ratings, 2 to 4 groups, chosen by bootstrap stability, as with value segments.
- Each group is named by what it rates higher than the average shopper in the study, because almost everyone rates taste and value high.
- Need-states are cross-tabulated with value segments: you can see who each need-state is made of. Real shoppers are placed in a need-state from their own ratings.

**If asked "why both kinds of segments?"** Value segments are stable across categories (like VALS); need-states are specific to the category and change per study. Brand teams use both: who to target, and which benefit to lead with.

---

## 6. How closely people look: the Elaboration Likelihood Model

**What it is.** Petty and Cacioppo (1986): people process a message through a central route (careful, when motivated and able) or a peripheral route (quick cues like colour and logos, when not).

**How we used it.**
- Motivation: category involvement (snacks and drinks low; personal care higher), and how much the price matters to their budget. Involvement as a concept: Zaichkowsky (1985), Laurent and Kapferer (1985).
- Ability: education, and the time the shopping channel allows (a corner shop gives seconds; online gives more).
- Low-elaboration consumers get a two-to-three-second glance at a small, blurred image in which fine print cannot be read. High-elaboration consumers look closely.
- Supporting evidence that shelf decisions are fast: Dickson and Sawyer (1990), *The Price Knowledge and Search of Supermarket Shoppers*, Journal of Marketing, found many shoppers spend only seconds at the shelf.

**Why it matters.** "Nobody noticed the claim" can be a real finding, because most shoppers only glance.

---

## 7. The pack-test protocol: unprompted first, then prompted

**What it is.** Standard practice in advertising and pack research: ask open questions before showing anything (unprompted, also called unaided), then show the claims and ask about each (prompted, also called aided). Showing the claims first would contaminate the open answers.

**The funnel (noticed unprompted, noticed prompted, understood, believed).** It follows McGuire's (1976) information-processing chain: exposure, attention, comprehension, yielding (acceptance), retention, behaviour. A claim can fail at any step: not seen, seen but misunderstood, understood but not believed.

**Recall versus recognition.** "Noticed, unprompted" is recall (harder); "noticed, prompted" is recognition (easier). Recognition overstates; people and AIs say yes easily (acquiescence or yea-saying; Krosnick, 1991, satisficing). That is why we treat the unprompted figure as the stricter test, and why we tightened how it is coded. As in any awareness funnel, someone who named a claim unprompted has noticed it, so the prompted figure counts them too and can never be lower than the unprompted one.

**Believability.** Claim credibility drives persuasion; sceptical consumers discount claims. Our scepticism index lets you see who doubts which claim.

---

## 8. Message takeaway

**What it is.** Did the consumer take away the message you intended? Communication effectiveness, measured by comparing the consumer's own "main message" with your intended message.

**How.** Not a fixed similarity cut-off: we check whether their takeaway is closer in meaning to your intended message than to the other things a pack in the category usually says (taste, price, health, trust). That mirrors how agencies code open-ended takeaways against a code frame.

---

## 9. Means-end chains: the deeper reasons

**What it is.** Gutman (1982), *A Means-End Chain Model Based on Consumer Categorization Processes*, Journal of Marketing; laddering interviews by Reynolds and Gutman (1988), Journal of Advertising Research. Consumers link a product **attribute** (20g protein) to a **consequence** (keeps me full) to a personal **value** (staying healthy and strong).

**How we used it.** Each consumer gives one ladder. The value list is a short set adapted from Schwartz's basic human values (Schwartz, 1992: security, achievement, hedonism, tradition, conformity, self-direction, benevolence) plus values common in food and personal-care laddering (health, saving money, self-image). The "Why" tab counts the most common chains.

**Why it matters.** It tells the brand which personal value the pack should speak to, not just which feature to show.

---

## 10. Monadic testing and forced choice

**Monadic.** Each consumer sees only one design in full, so designs are judged independently and do not influence each other (the standard design for pack and concept tests, versus sequential monadic, where one person rates several).

**Forced choice.** After the monadic interview, they pick one from all designs. Order effects (people favour the first option) are controlled by counterbalancing: each consumer sees the designs in their own random order. We added this after a live test where the first design always won.

---

## 11. Turning open answers into scores: semantic similarity rating

**What it is.** Instead of asking the AI for a number (AI ratings bunch up unrealistically), we ask for a free-text answer and score it by comparing its meaning with reference statements for each point of a 1 to 5 scale.

**Backing.** Maier et al. (2025), *LLMs Reproduce Human Purchase Intent via Semantic Similarity Elicitation of Likert Ratings* (arXiv). They tested it on many real consumer product surveys and found the score distributions much closer to real people's than direct number ratings.

**Purchase intent.** Purchase intention scales go back to Juster (1966) and Morrison (1979), who showed stated intentions predict purchase imperfectly but usefully. "Would probably or definitely buy" is the industry's top-2-box measure.

**Price.** Price is a quality cue (Rao and Monroe, 1989, meta-analysis in Journal of Marketing Research): the same pack reads premium at a high price and overpriced at a low one. That is why price is shown by default, and why the no-price option says purchase intent tends to come out higher.

---

## 12. Checking against real shoppers

**What it is.** Real shoppers take the same test through a link. They answer the 12 survey questions that best place someone in a segment, then the same pack questions.

**How.** Each is placed in a value segment (same model) and a need-state, and paired with their closest synthetic "twin". The gap between real and synthetic answers in each segment corrects the synthetic results. With few real shoppers in a segment, the correction borrows from the overall gap: empirical Bayes shrinkage (Efron and Morris, 1975).

**Why it matters.** It answers the presentation feedback about mapping human data to personas, and it is how the tool fixes the low-variance weakness from section 1.

---

## 13. Visual attention: the design analysis tab

**Bottom-up versus top-down attention.** Some things grab the eye automatically (contrast, colour: bottom-up); others are noticed because people look for them (brand, words: top-down). Itti, Koch and Niebur (1998) built the classic saliency model.

**What we compute (no AI, from the image).**
- Saliency map: spectral residual method (Hou and Zhang, 2007), on CIELAB colour channels, with a centre bias from eye-tracking research (Tatler, 2007: people look at the centre of images first).
- Visual clutter: edge density, a simple stand-in for Rosenholtz et al. (2007), *Measuring Visual Clutter*.
- Stand-out from the background: colour difference (Delta E in CIELAB); Gestalt figure-ground idea.
- Shelf visibility from a distance: how much fine detail survives when the image is shrunk to how it looks from 2 to 3 metres.

**Why packaging attention matters.** Pieters and Wedel (2004, Journal of Marketing) showed brand, picture and text elements capture attention differently; Milosavljevic et al. (2012) showed visual saliency sways choice under time pressure; Clement (2007) on visual influence in store. If the eye lands on decoration, claims lose the short glance.

**Honest limit.** Saliency models predict early, contrast-driven fixations but not top-down attention to words, faces and brands. It is a check on visual contrast, not eye tracking.

---

## 14. Grounding personas without stereotypes

**What it is.** Each synthetic consumer is described to the model only through first-person statements of their own survey answers, plus local shopping context. Segment names are never shown to the model.

**Backing.** Wang et al. (2025), Nature Machine Intelligence, found that prompting language models with identity labels flattens and misportrays groups. Grounding in individual answers avoids putting a stereotype in the prompt.

**Privacy.** Each consumer takes a real weighted respondent's profile, and each answer is borrowed from one of their nearest neighbours in the same segment and demographic cell (k-nearest-neighbour donor imputation). No real person's record is copied; the raw survey data stays out of the product, as the WVS licence requires.

---

## 15. Statistics you may be asked about

- **95% intervals:** bootstrap (resampling the consumers 1,000 times).
- **Why there is no "drivers of purchase" chart:** key driver analysis (regressing purchase intent on appeal, clarity, believability, distinctiveness and value) is standard in pack testing, and we built it. With synthetic consumers it explained under 10% of purchase intent (R² 0.06 to 0.09, even with 200 consumers) and its signs flipped between runs of the same pack, so we removed it. Reason: AI consumers vary too little and show a weaker halo effect than real shoppers, so individual-level relationships are unreliable while group averages hold. Same limitation as Bisbee et al. (2024).
- **Design differences:** significance via permutation tests.
- **Margin of error:** about plus or minus 14 points at 50 consumers per design, 7 points at 200.

---

## Likely questions, short answers

- **Which CB theories did you use?** Psychographic segmentation (Wells; VALS), benefit segmentation (Haley), the Elaboration Likelihood Model (Petty and Cacioppo), information processing and the claim funnel (McGuire), means-end chains (Gutman; Reynolds and Gutman), price as a quality cue (Rao and Monroe), monadic testing with forced choice, and bottom-up visual attention (Itti and Koch; Pieters and Wedel).
- **Why WVS?** It is the only free, nationally representative values survey run to one design across many countries, including Pakistan.
- **Are the personas real people?** No. They are synthetic, built from real weighted respondents, with answers borrowed from similar respondents.
- **How do you know it works?** Validation on 9 markets (grounded beats a chat persona by 20%), the A10 test set, and the real-shopper calibration. We also report where it does not work: too little spread in answers.
- **Why does "noticed, prompted" say 99% but "noticed, unprompted" 0%?** Recognition versus recall; AIs and people say yes when shown. Recall is the stricter test.
- **Why are need-states sometimes named after a benefit that is low on their own list?** They are named by what sets them apart from other shoppers, as in Haley's method.
- **What would you not trust it with yet?** Final launch decisions without real shoppers; small differences between close designs; markets where segments are unstable (India, UK, Bangladesh are flagged).
