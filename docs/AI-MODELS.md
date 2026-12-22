# Adding AI models (free first, paid later)

The AI service talks to any **OpenAI-compatible** API. Up to three models are set by environment variables on the `desloop-ai` service. The strong one is asked first; if it fails or is rate-limited the next answers.

| Slot | Variables | Use |
|---|---|---|
| primary | `AI_PRIMARY_BASE_URL`, `AI_PRIMARY_MODEL`, `AI_PRIMARY_API_KEY` | first choice |
| secondary | `AI_SECONDARY_*` | fallback, or cheap-first for easy questions |
| local | `AI_LOCAL_*` | your own model later (Ollama/vLLM) |

## Free options that fit (check each site's current limits; they change often)
- **Groq** `https://api.groq.com/openai/v1`, model such as `openai/gpt-oss-120b` or `llama-3.3-70b-versatile`. Fast, no card.
- **OpenRouter** `https://openrouter.ai/api/v1`, any model ending `:free`. Only about 50 requests a day unless you ever top up $10.
- **Cerebras** `https://api.cerebras.ai/v1`. Large daily token allowance; check whether the free tier is still offered.
- **GitHub Models** (uses a GitHub token). Good for trying, meant for prototyping.
- **Ollama** on your own machine, `http://localhost:11434/v1`, for development.

## Children's data
Some free tiers (Google Gemini free, Mistral Experiment) may use prompts to train their models. Do not use those for learner chats. They are fine for the Course builder, where only course text is sent. Prefer providers that say they do not train on your data.

## Steps on Render
1. Deploy from `render.yaml` (it now includes `desloop-ai`).
2. On `desloop-ai` set `AI_SERVICE_KEY` (a long random value), and the `AI_PRIMARY_*` variables.
3. On `desloop-api` set the same `AI_SERVICE_KEY` and `AI_SERVICE_URL` to the `desloop-ai` address.
4. Check `<ai-url>/health`, then ask the mentor a question in a lesson.
5. Run the evals against it: `cd services/ai && python -m evals.run`.
