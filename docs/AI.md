# AI behavior and assessment

## Task boundaries

The gateway supports OpenAI, Gemini, Anthropic, Groq, OpenRouter, DeepSeek and authorized Ollama servers. Settings queries provider model catalogs, tests the chosen models with an actual structured generation request, then commits the connection. Distinct task preferences are supported for evaluation, lessons and mentoring. Interviews stay pinned to their original provider and default model.

| Component | Input | Persisted result |
| --- | --- | --- |
| Interview planner | Role, current evidence, job skills, focus, turn count and last answer score | A question allocation plan feeds generation |
| Interviewer | Plan, recent questions, bounded conversation and relevant approved context | One question with an ID and concept |
| Evaluator | Current question, submitted answer and versioned rubric | Validated score, exact evidence excerpt, concise rationale, omissions and example |
| Report builder | Committed turns and evidence | Deterministic counts, concept scores and assessment score |
| Document analyzer | Explicitly approved document excerpt | Editable proposals saved only after candidate approval |
| Tutor | Assessed concept and a bounded sample of linked evidence | Explanation, worked example, exercise, choices and feedback |
| Mentor | Current question, recent conversation and a limited skill history | Candidate-owned question and response |

Prompts are centralized in packages/ai/prompts.ts. Structured output is parsed and validated on the server. Network errors, authorization failures, rate limits, malformed JSON and unsupported responses surface to the candidate. AI dispatch receipts guard against blindly reissuing a potentially billed call. Each model call has an input bound and output budget. Cached dispatches and reservations expire. Provider errors can leave an uncertain receipt that requires explicit recovery.

## Scoring and evidence

Authored workshop questions use knowledge-check-v1 with a deterministic answer key. Conversational interviews use applied-answer-v1 with anchors at 0, 25, 50, 75 and 100. The evaluator must cite an exact substring of the submitted answer. Skipped questions contribute no score. Empty assessments have a null score. Program and SQL execution result records are displayed separately in the report.

A report creates lessons and revision dates. An authored lesson is immediately available for workshop concepts. An AI lesson generates when opened. Candidates can opt into background generation for topics scoring below 70. The worker checks the original provider and model, applies the same budget, and claims a single durable generation lease. An uncertain result enters an attention state before any further paid attempt. Passing a quiz records learning completion. A new assessed interview supplies the evidence for an updated mastery comparison.

Role readiness needs at least three signals, two sessions and two applicable categories. Its denominator is the total weight of assessed categories. The dashboard displays missing categories and coverage. Practical coding correctness uses recorded code submissions. Historical comparisons are grouped by candidate, role, skill and rubric. A category label supplies a coarse competency mapping; these scores are preparation estimates, with limited evidence at small sample sizes.

## Adapter references

[OpenAI Chat API](https://platform.openai.com/docs/api-reference/chat/create) · [Gemini generation](https://ai.google.dev/api/generate-content) · [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create) · [Groq compatibility](https://console.groq.com/docs/openai) · [DeepSeek API](https://api-docs.deepseek.com/) · [OpenRouter](https://openrouter.ai/docs) · [Ollama Chat](https://docs.ollama.com/api/chat)
