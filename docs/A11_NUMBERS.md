# ShelfNotes in numbers

Every figure below is labelled. **Measured** means it came from a real run, with the cost the model provider reported for each call. **Estimate** means it is worked out from measured figures or from a published list price, and the working is shown.

All model calls use `openai/gpt-5-nano` through OpenRouter, plus `openai/text-embedding-3-small` for embeddings. Rupee figures use **Rs 280 per US dollar (estimate)**, the same rate the owner admin page uses.

## What one action costs

| Action | Model calls | Tokens | Cost | Time | Source |
| --- | ---: | --- | ---: | ---: | --- |
| A study of 40 synthetic consumers (2 designs × 20) | 93 | 111,682 prompt, 21,106 completion, 15,533 embedding | $0.014339 (about Rs 4.0) | not timed | Measured, production run |
| One synthetic consumer, within that study | about 2.3 | | $0.00036 (about Rs 0.10) | | Estimate: the study above divided by 40 |
| One follow-up question to 12 consumers | 13 | 7,753 prompt, 1,069 completion | $0.000815 (about Rs 0.23) | 7.5 s | Measured, local run on 17 Dec 2026 |
| Scoring one real shopper's survey | 0 chat calls, embeddings only | 635 embedding | $0.000013 (about Rs 0.004) | 9.1 s | Measured, local run on 17 Dec 2026 |
| Daily health check digest | 1 | under 600 completion | under $0.001 | | Estimate: one gpt-5-nano call capped at 600 output tokens |

Studies of other sizes, using the per-consumer figure (all estimates):

| Consumers in the study | Cost |
| ---: | ---: |
| 60 | about Rs 6 |
| 120 | about Rs 12 |
| 300 | about Rs 30 |
| 600, the Pro maximum (3 designs × 200) | about Rs 60 |

The per-consumer figure includes the analysis step, which has some fixed calls per study, so very small studies cost slightly more per consumer than this and very large ones slightly less.

## What one customer costs per month

These are estimates built from the measured figures above.

| Customer | Usage assumed | Model cost per month | Revenue | Margin |
| --- | --- | ---: | ---: | ---: |
| Free, at every limit | 5 studies × 150 consumers, 10 questions per study, 30 real shoppers | about Rs 86 | Rs 0 | loss of Rs 86 |
| Pro, typical | 10 studies × 200 consumers, 10 questions per study | about Rs 225 | Rs 4,999 | about 95% |
| Pro, at every limit | 50 studies × 600 consumers, 50 questions per study, 300 shoppers | about Rs 3,600 | Rs 4,999 | about 28% |

Working, for the Pro limit: 30,000 consumers × Rs 0.10 = Rs 3,010; 2,500 questions × Rs 0.23 = Rs 570; shoppers cost under Rs 5 even at thousands. No real customer is likely to use every Pro limit every month, so the typical row is the planning figure. The worst case still does not lose money.

## Fixed costs for a real launch

These are estimates from public list prices. The course version runs on free tiers and the course's own n8n server, so its fixed cost today is Rs 0.

| Item | Per month |
| --- | ---: |
| Vercel Pro, one seat | about $20 |
| n8n Cloud, starter plan | about $26 |
| Firebase Auth and Firestore at this scale (free tier) | $0 |
| Domain name | about $1 |
| **Total** | **about $47, or Rs 13,000** |

## Break-even

Estimate: each typical Pro customer leaves about Rs 4,774 after model costs (Rs 4,999 minus Rs 225). Rs 13,000 ÷ Rs 4,774 ≈ 2.7, so **3 Pro customers cover the fixed costs**. Free users at their full limit cost about Rs 86 each, so every Pro customer also carries about 55 maxed-out free users.

## Where these numbers live in the product

- Every workflow call writes a row to the run log (`v2_runs`): which step, how long it took, whether it worked, its model calls, tokens and cost.
- The owner admin page (`#/admin`) adds these up per customer and lists failed runs first.
- The scheduled n8n workflow "G09 Daily health check" reads the last 24 hours from the run log every morning at 7:00 Pakistan time and writes a short digest that the admin page shows.
- Customers see their own studies, consumers, questions and real shoppers per week on the Studies page.
