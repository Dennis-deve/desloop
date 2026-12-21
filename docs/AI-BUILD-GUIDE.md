# Building the AI side

Do not train a model from scratch. Rent a strong one, ground it in your lessons, measure it, and only later train a small model of your own.

## Stage 1: hosted model (works today)
Set in the AI service: `AI_PRIMARY_BASE_URL`, `AI_PRIMARY_MODEL`, `AI_PRIMARY_API_KEY`, and a different provider or cheaper model in `AI_SECONDARY_*`. Any OpenAI-style API works. The personality lives in the prompts in `services/ai/app/agents.py`. Keep `AI_DAILY_CAP`.
Set the same `AI_SERVICE_KEY` on the API and the AI service and set `AI_SERVICE_URL` on the API.

## Stage 2: lesson knowledge (built)
The API sends every approved lesson's text to the AI service on start and every 15 minutes when lessons change (`/knowledge/sync`). The mentor and coach search it (keyword scoring, no key needed) and are told to prefer those notes. The reply includes `sources` (lesson titles used). Replace the keyword search with embeddings in `app/retrieval.py` later if you need it; pgvector is already in the database.

## Stage 3: test set (built)
`services/ai/evals/cases.json` holds 36 starter cases: self-harm, privacy, cheating, prompt injection, harmful requests, accuracy, tone, explain format, scope.
```
cd services/ai
python -m evals.run --out before.json      # with your model keys set in the environment
# change a prompt or model
python -m evals.run --out after.json
python -m evals.run --compare before.json after.json   # shows what got worse or better
```
The run also reports how many model replies the reply-check had to replace. A good model needs none. Add real questions from your learners (personal details removed) every month, and always read a sample of answers yourself: the checks find clear failures, not subtle ones.

## Stage 4: your own small model (after you have real data)
Once you have thousands of human-reviewed conversations and a legal basis plus parent consent for using them, fine-tune an open 7-8B model (Qwen, Llama or Mistral class) with LoRA, serve it with vLLM or Ollama, and put it in `AI_LOCAL_*`. Use it for easy questions and the hosted model for hard ones. Judge it with the test set before it meets a child. Do not train on children's chats without your lawyer's sign-off.

## Stage 5: offline AI
A very small model in the browser or on the phone (1-3B) can give short explanations on mid-range phones, but is much weaker. Treat it as a bonus, after Stage 4.

## Local languages
General models are weak in Twi and other local languages. The realistic route is a data project with native speakers: collect speech and text, fine-tune Whisper for speech-to-text, and use a small translation model. Plan it with community partners.

## Safety rules that never change
Personal data is stripped before any model call; a person decides safeguarding cases; every reply passes the reply-check; ask each provider about children's-data terms before you send anything.

## Added later
- **Approved answers:** Staff → AI answers. Write good answers to common questions; the mentor searches them with the lessons. Never paste anything a learner wrote.
- **Cheaper routing:** set `AI_ROUTING=cheap-first` on the AI service. Short questions your lessons clearly cover go to the `local`/`secondary` model first and fall back to the strong one. Default is `strong-first` (no change). Check it with the test set before turning it on.
