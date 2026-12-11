# ShelfNotes OpenRouter API Cost Estimate

## Upfront cost

A $5 OpenRouter top-up costs about **$5.80 by card** before taxes or currency conversion. The $5 becomes prepaid API credit and $0.80 is the purchase fee. Each run draws from the credit balance. There is no monthly subscription on the standard pay-as-you-go plan. [OpenRouter pricing](https://openrouter.ai/pricing) · [Credit purchase fee](https://openrouter.ai/blog/simplifying-our-platform-fee/)

## Cost per ShelfNotes run

| Full evaluation | GPT-5 Nano | GPT-5.4 Nano |
| --- | ---: | ---: |
| One packaging design with all five personas | **$0.003** (about ⅓ of a cent) | $0.01025 (about 1 cent) |
| Three packaging designs with all five personas and a comparison vote | **$0.0125** (1.25 cents) | $0.043 (4.3 cents) |

The estimates assume 20,000 input and 5,000 output tokens for one design, and 90,000 input and 20,000 output tokens for three designs. Input includes image processing. Actual charges depend on billed tokens. Extra focus-group questions, participant follow-ups, and reruns use additional credit. [GPT-5 Nano rates](https://openrouter.ai/openai/gpt-5-nano) · [GPT-5.4 Nano rates](https://openrouter.ai/openai/gpt-5.4-nano)

At the estimated GPT-5 Nano rates, 100 one-design runs would use **$0.30** of the balance, and 100 three-design runs would use **$1.25**.

## Reliability and spending

Start with `openai/gpt-5-nano` and one $5 top-up with auto-recharge off. The same OpenRouter key can also use `openai/gpt-5.4-nano`. Check actual charges and report quality on real packaging, including at least one three-design study, before relying on the setup for a demo. [OpenRouter key setup](https://learn.openrouter.ai/courses/first-request/create-an-api-key)

Using a paid non-Google model avoids the Google free-tier quota that ShelfNotes has been hitting. OpenRouter can try another provider when one fails, and the app can use a configured fallback model for transient failures. Provider outages, rate limits, or depleted credits can still interrupt a run. [OpenRouter rate limits](https://openrouter.ai/pricing) · [Model fallbacks](https://learn.openrouter.ai/courses/control-routing/model-fallbacks)
