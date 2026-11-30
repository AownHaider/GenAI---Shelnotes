# Packaging Perception Platform Product Requirements

Status: Draft for team review  
Updated: 25 November 2026  
Working product name: Packaging Perception Platform

## 1 Product purpose

The platform helps founders and small brands understand how people might interpret their packaging before committing to production. A founder uploads a design, specifies the intended message, and runs a simulated panel of shoppers. Each shopper responds independently according to an editable persona profile. The founder receives individual reactions and a report showing whether the design appears to communicate the intended message.

The full product also supports a shareable test for real respondents. AI asks a short follow-up based on each person's answer and synthesizes the responses. The founder can compare simulated and human reactions to the same design and questions.

The first prototype focuses on a complete simulation workflow with one packaging image, five editable personas, and a saved report. Protein snack packaging is the proposed starting category. The product name, exact category boundaries, model, and commercial pricing remain open.

## 2 Problem and intended users

Early-stage brands need feedback on whether a design communicates attributes such as high protein content, good taste, value, natural ingredients, or environmental responsibility. An attractive design may still obscure the main claim or create an unintended impression. Recruiting people and interpreting open-ended feedback takes time, while informal comments often lack a consistent structure.

The primary user is a founder, student entrepreneur, or small brand team reviewing a packaging mockup. Designers supporting these brands are a secondary audience. Initial pilot recruitment can use university entrepreneurship groups, student ventures, and friends or family with relevant businesses. Recruitment access is an assumption to validate.

Users need to identify unclear messages, compare different shopping perspectives, and decide which design details to revise. Simulated reactions provide hypotheses for design review. Human responses provide observed reactions from the recruited sample. Neither source should be presented as a representative market forecast without suitable evidence.

## 3 Decisions and proposed defaults

| Area | Current position |
| --- | --- |
| Product format | Website accessible from desktop and mobile browsers |
| First prototype | One front-of-pack image, five editable personas, independent responses, saved report |
| Full product | Simulation plus optional human flash tests and comparison |
| Accounts and data | Firebase Authentication and Cloud Firestore |
| Hosting and source control | Vercel, GitHub, and a local project folder |
| AI access | Start by checking the team's Gemini API key and available vision model. OpenRouter remains an option for model access |
| Persona source | Proposed team-authored starting profiles based on explicit shopping behaviors, editable by the study owner |
| Questions | Proposed fixed core questionnaire for the prototype, specified below |
| Evaluation | Method and sample size to be decided. No commitment to a 20-example comparison |
| Implementation | Code-based application is acceptable under the professor's clarification. n8n is optional |
| Later interaction | Voice interviews and moderated group discussion are candidates for later phases |

The detailed defaults below are implementation proposals for review. In particular, persona contents, rating scales, upload limits, and account flow can be adjusted before coding.

## 4 Goals and success criteria

The prototype should let a new user complete a study without help, understand how the five personas differ, and trace feedback to visible packaging details. The team should be able to explain the code, prompts, data flow, and reasons behind the output.

Prototype completion requires a working journey from account creation to a saved report. All five responses must be associated with the exact persona profiles and questions used. An interrupted run must preserve completed work and expose a recovery action. Reopening a report must reproduce the saved result rather than generating a new result silently.

Product usefulness will be assessed by whether pilot users can name a concrete design insight or revision after reviewing a report. Model quality will be assessed through image-reading accuracy, response consistency with persona priorities, evidence grounding, and agreement between the summary and underlying responses. Numeric targets and the evaluation set will be agreed after an initial working baseline.

## 5 Scope and delivery phases

### First prototype

- Sign up, sign in, sign out, and private study history.
- Upload and preview one packaging image.
- Enter a study title, product category, and intended message.
- Review and edit five starting persona descriptions.
- Run a fixed questionnaire independently for each persona.
- Extract visible packaging information with a vision model.
- Generate individual responses, ratings, and a consolidated report.
- Save inputs, persona snapshots, outputs, and run status.
- Handle invalid images, quota errors, interrupted requests, and partial results.

### Full product after the prototype

- Multiple design variants with independent first impressions and a subsequent comparison or vote.
- Shareable human flash tests with one AI-generated follow-up per respondent.
- Shared questions and compatible ratings for comparing human and simulated responses.
- A dashboard showing agreement, disagreement, counts, and supporting comments.
- Usage limits, plan management, and an owner dashboard for costs and failures.
- Report export and study duplication if pilot users need them.

### Later candidates

Voice interviews let the founder ask a persona about its recorded reaction. Moderated group discussion lets personas respond to selected disagreements after their independent answers are saved. Research-grounded persona libraries, customer research uploads, and collaboration roles require separate scoping.

## 6 Full customer workflow

1. The founder creates an account and starts a study.
2. They upload a design, describe the product and target audience, and state what the design should communicate.
3. They review the proposed panel and edit the persona descriptions. They see the questions before starting.
4. The platform records the inputs and runs each persona independently. The intended message is excluded from the first-impression prompts to reduce leading responses.
5. The report shows perceived messages, reasons, ratings, disagreements, and alignment with the founder's intent. The founder revises the design or shortlists variants.
6. When human testing is available, the founder generates a link and recruits respondents. Each respondent sees a design briefly, answers core questions, and receives one tailored follow-up.
7. The platform summarizes human answers and compares compatible measures with the simulated answers. It preserves the source and sample size of each result.
8. The founder can return to study history, reopen reports, and run a revised design as a new study or version.

Human testing is optional and can be launched without waiting for a simulation. The product does not assume access to a recruitment panel.

## 7 First prototype workflow

### Create and configure the study

The user enters a title, selects the initial product category, and writes one intended message. An example is that a protein bar should feel credible and high in protein. They upload a JPG, PNG, or WebP image and inspect its preview. Proposed limits are one image up to 5 MB, subject to adjustment after checking the selected model and hosting request limits.

The app should resize and compress large images before transmission while preserving legible package text. It must validate the decoded image on the server. Images that are clearly unsuitable, such as a blank image or unrelated photograph, should prompt the user to choose a packaging mockup. Unclear details should be marked as unreadable rather than invented.

### Review the persona panel

The app preloads five profiles authored by the team. The founder can edit each profile's description before running the study and reset it to the default. The prototype keeps the panel at five profiles so every study uses a predictable flow. Changes apply to the current study and are stored with that run.

### Run the simulation

The server authenticates the user, validates inputs, and creates a run record. It extracts visible package information, then sends separate requests for the five personas. Each request contains the image, its persona profile, and the same questionnaire. Independent responses cannot see other personas' answers. The initial image extraction acts as supporting context and must preserve uncertainty.

The founder's intended message is used only during the later comparison and synthesis. The interface shows progress such as image review complete and three of five responses received. The server validates the structured responses before marking each persona complete.

### Review and save results

The report opens when the available responses are ready. A complete report requires five successful responses. A partial report identifies missing responses and offers retry. Completed answers remain intact during recovery.

The report is saved under the owner's account. Editing a persona or input after a run creates a new run with its own snapshots. Existing results retain the configuration that produced them.

## 8 Persona definition and behavior

Each starting profile should describe a plausible shopper with several priorities and tradeoffs. A persona must have enough context to explain why it notices a claim or doubts it. Assigning a single preference to a named character is insufficient.

| Profile field | Purpose |
| --- | --- |
| Display name and short description | Make the profile recognizable in the panel and report |
| Shopping context | Explain when and why the person buys this category |
| Main goal | State the outcome they seek from the product |
| Priorities and tradeoffs | Explain how taste, price, nutrition, or convenience compete |
| Habits and familiarity | Indicate what they usually inspect and how familiar they are with packaging claims |
| Skepticism triggers | Identify what requires evidence or feels unconvincing |
| Relevant constraints | Capture budget or dietary preferences when supplied |

Proposed default perspectives are a frequent gym user focused on protein, a casual snack buyer focused on taste, a student balancing price and convenience, an ingredient-conscious shopper, and a shopper skeptical of health claims. The final descriptions should contain overlapping priorities so the model can produce nuanced reactions.

These profiles begin as authored assumptions. If the team later uses interviews or consumer research, the profile should record the source and date. Demographic details alone should not determine preferences. The interface should let the founder inspect the full description rather than relying on a name or avatar.

Profiles are fixed for the duration of a run. Persona instructions and model prompts should require judgments to reflect both the profile and the visible design. A report should identify when several personas give essentially the same response so the team can review whether the profiles or questions need improvement.

## 9 Prototype questions and response structure

The proposed core questions appear in the study setup and remain fixed across all five personas in the prototype.

1. What catches your attention first on this packaging?
2. What do you think the product is, and what is its main promise?
3. Which visible details make that promise feel believable or doubtful?
4. What feels appealing or unappealing to you, given how you shop?
5. What would make you consider or pass over this product based on the packaging? What information is missing?

Each persona also gives three ratings on a 1 to 5 scale. Clarity measures how easy it is to understand the product and its promise. Appeal measures whether the design attracts that persona. Credibility measures whether the visible presentation makes its claims feel believable. Use consistent anchors of very low, low, moderate, high, and very high. Permit an unable-to-assess response when evidence is insufficient and exclude it from numeric averages.

Every rating must include a short explanation tied to a visible cue. The model should distinguish a package's health or environmental claims from verified product properties. Purchase consideration must be conditional where price, ingredients, or other relevant information is absent.

The server expects structured fields for the five answers, three ratings and reasons, perceived main message, evidence cues, and uncertainty. It validates types, required fields, and rating ranges. Persona responses are saved before synthesis. Custom questions and live follow-ups require later scope decisions.

## 10 Report requirements

The report starts with the design thumbnail, study title, intended message, and a concise synthesis. It then shows the five persona responses, their profile descriptions, rating explanations, and areas of uncertainty.

The comparison with intent should distinguish clearly communicated, partly communicated, unclear, and conflicting impressions using an explanation grounded in the answers. These categories are proposed report labels. They must not imply a calibrated probability of market success.

The summary should identify recurring observations and disagreements, cite the personas supporting each observation, and propose a small number of design changes to investigate. Suggestions are generated by the synthesis step and must be distinguishable from the shoppers' own statements. Contradictory reactions should remain visible.

The report may display average ratings alongside the five individual ratings and response counts. Any average describes the simulated panel used in that run. The UI must label simulated feedback and avoid presenting five generated responses as a population sample or confidence interval.

## 11 Human testing requirements for a later phase

The study owner creates a link associated with a specific design version and questionnaire. They can close the test. Respondents can participate without creating an account. The test explains how responses will be used before collecting them.

The proposed exposure lasts five seconds after the image finishes loading and becomes visible. The image then disappears before the first-impression answer. A hidden tab or failed image load invalidates the exposure and offers a restart. The human first-impression experience is distinct from the model's image inspection, and the comparison view should preserve that methodological difference.

After the initial answer, AI asks one neutral question that probes a specific detail or ambiguity without revealing the intended message. A fixed neutral follow-up is available if the model fails. Human ratings use the same definitions as the simulation where appropriate. Exposure rules for later rating questions must be agreed before implementing this phase.

The dashboard shows human response counts, incomplete sessions, themes, and supporting quotes. It compares matched questions and design versions. It should describe recruitment and audience differences where supplied. Duplicate protection can reduce repeated submissions, but anonymous links cannot establish unique real people with certainty.

## 12 Screens and navigation

| Screen | Required behavior |
| --- | --- |
| Landing and sign-in | Explain the packaging use case and provide account access |
| Study history | List owned studies and run states, with access to saved reports |
| New study | Collect image, category, intended message, and editable personas |
| Run progress | Show stage, completed personas, errors, and recovery actions |
| Report | Present synthesis, five individual responses, ratings, evidence, and uncertainty |
| Human test and comparison | Later phase for link creation, respondent flow, and source comparison |
| Usage and owner dashboard | Later phase for account limits, costs, and failed runs |

The visual design remains open. The first implementation should prioritize readable feedback, clear editing controls, keyboard access, labelled form fields, and useful mobile layouts. Loading, empty, partial, and failed states are part of each screen's requirements.

## 13 Proposed implementation and data model

Use a Next.js application hosted on Vercel, Firebase Authentication for identity, and Firestore for study and run records. Server routes verify the caller and invoke the configured AI provider. GitHub stores the source. The exact model is selected after confirming access, vision support, output quality, quota, and cost. API keys stay in server environment variables.

Image persistence needs a separate decision. Firestore stores metadata and results, while image files require object storage. Confirm the Firebase Storage billing setup before relying on it. If the team chooses temporary image processing for the first demo, saved reports must clearly indicate whether their original image remains available. Do not store image bytes as ordinary study fields.

| Record | Main fields |
| --- | --- |
| User | User ID, creation time, account preferences, later plan and usage fields |
| Study | Owner ID, title, category, intended message, image reference, created and updated times |
| Persona template | Template ID, version, profile fields, editable defaults |
| Run | Owner and study IDs, input snapshot, five profile snapshots, questionnaire version, prompt version, model ID, status, timestamps |
| Persona response | Run and persona IDs, answers, ratings, evidence, uncertainty, attempt status |
| Report | Run ID, synthesis, intent comparison, supporting response references, generation status |
| Run event | Stage, error code, retryability, timestamp, provider usage and cost when available |
| Human test and response | Later records for design version, link status, consent, exposure, answers, follow-up, and ratings |

Saved snapshots keep reports interpretable when defaults or prompts change. All records must carry enough ownership information for access checks. The client cannot write generated ratings or final report content directly as trusted results.

## 14 Run reliability and access

Use explicit run states such as queued, analysing image, collecting responses, synthesizing, completed, partially completed, and failed. Each persona also has its own state. A repeated submission should reuse the active run through an idempotency identifier so accidental double clicks do not start duplicate billable work.

Persist completed responses as they arrive. Retry only eligible missing or failed steps using the saved input snapshot. Once a response has been retained, do not silently replace it during a retry of another persona. If the server cannot finish within a hosting request's execution window, use resumable steps or a suitable background execution mechanism. The choice is a build-time decision after measuring the baseline flow.

Bound concurrency, retry count, and output length to the available model quota. Retry temporary provider failures with a delay. For exhausted quota, show that the service is temporarily unavailable and retain progress. Malformed structured output can receive a bounded repair attempt before being recorded as failed.

Every server operation must verify authentication and ownership. Firestore rules must restrict direct client access to the user's permitted records. Server credentials and AI keys must be excluded from source control and logs. Uploaded images and persona text are data inputs and cannot override system instructions. User-facing errors should offer a concrete action while technical details remain in restricted logs.

## 15 Evaluation and release acceptance

Evaluation will use packaging examples chosen by the team. The set size, scoring rubric, model comparisons, and any human baseline remain open. Useful dimensions include correct reading of visible claims, admission of unreadable text, consistency with persona priorities, reasons supported by visible evidence, valid structured responses, and faithful synthesis.

Release acceptance for the first prototype requires the following observable behaviors.

- A new user can sign in, upload an image, edit five personas, and reach a saved report.
- The setup shows the core questions and explains that responses are simulated.
- Each response uses its saved persona profile and receives no other persona's answers.
- First-impression prompts omit the founder's intended message.
- Five completed responses appear individually and feed the summary.
- Ratings follow the agreed scale, and unsupported numeric values are rejected.
- Unreadable text and missing information can remain uncertain throughout the report.
- The saved report can be reopened after signing out and back in.
- A second account cannot access the first account's studies or images.
- A failed persona request preserves completed responses and can be retried.
- A failed synthesis can be retried without rerunning completed persona requests.
- Repeated submission does not create duplicate active runs for the same request.
- The primary flow works on a phone and supports keyboard navigation.

## 16 Measurement and commercial scope

Record successful and failed runs, time to first response, total completion time, retry count, and provider usage when returned. Track whether users complete the setup, open their report, and return for another study. Measure model and hosting cost per run before setting commercial limits.

The full product can offer two plans with different allowances, but prices and quotas are undecided. Limits must eventually be enforced on the server and applied consistently to retries and failed runs. Real payment collection is a later product decision. The initial prototype should avoid hard-coded commercial assumptions in its data structure.

Course deliverables and grading requirements should be checked against the current brief and the professor's later clarifications before submission. This PRD does not commit the team to an evaluation count, additional workflow engine, or final set of optional course features.

## 17 Risks and decisions before implementation

| Issue | Effect and next decision |
| --- | --- |
| Persona grounding | Authored profiles may produce plausible but inaccurate preferences. Inspect profile consistency and later compare against recruited people where feasible |
| Similar persona answers | Weak profiles or prompts can flatten differences. Review whether each profile contains meaningful tradeoffs |
| Image legibility | Small claims may be misread. Preserve uncertainty and choose suitable upload preprocessing |
| Intended message leakage | Leading prompts can inflate apparent alignment. Keep intent out of independent response calls |
| API quota and latency | Five responses plus image reading and synthesis may exceed free quotas or execution limits. Measure calls and choose execution strategy accordingly |
| Image storage | Billing and retention affect whether original images can appear in history. Choose the storage approach before implementing persistent uploads |
| Editable persona scope | The proposed prototype allows profile edits while retaining exactly five personas. Confirm whether creation and deletion are needed later |
| Questionnaire | Confirm the five questions, scale anchors, and whether the founder needs an extra custom question |
| Design and category | Confirm the starting category, working name, and UI references |

## 18 Implementation order

1. Confirm the category and persona defaults, inspect sample packaging images, and configure the local project and GitHub repository.
2. Build the study form, persona editing, and report layout using clearly labelled sample data.
3. Configure Firebase identity and private study persistence, including the chosen image storage approach.
4. Connect image inspection and one persona response to the available vision model, validating the response structure.
5. Expand to five independent personas, add synthesis, and save versioned results.
6. Implement progress, partial completion, retry behavior, and usage logging.
7. Walk through acceptance scenarios, gather pilot feedback, and deploy the prototype on Vercel.
8. Scope the human testing phase after the simulation workflow is usable. Assess voice and group discussion after reviewing prototype feedback.
