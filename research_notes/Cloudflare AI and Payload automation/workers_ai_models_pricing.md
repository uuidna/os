# Cloudflare Workers AI: models and pricing for translation, verification and content research (state as of 2 December 2026)

Method note: these figures were read from the raw Markdown of the Cloudflare docs on 2026-12-02. Sources were the pricing page (dateModified 2026-11-18), the model catalogue (76 models), individual model pages, the feature docs and the Workers AI changelog. On the pricing page, "Price in Tokens" and "Price in Neurons" are two views of one rate: USD = neurons × $0.011 / 1,000. Model pages sometimes show more decimals than the pricing table, for example bge-m3 at $0.0118 on its page against $0.012 in the table.

## Pricing: neurons, free allocation, USD per 1,000 neurons, per-model rates

### Takeaway
Everything bills in Neurons at **$0.011 per 1,000 Neurons**. Each account gets **10,000 free Neurons per day**, worth $0.11. Using more than that needs Workers Paid, which starts at $5/month. The cheapest current models in each class are:
- generation: granite-4.0-h-micro ($0.017 in / $0.112 out per M tokens) and gemma-4-26b-a4b-it ($0.10 / $0.30)
- embeddings: embeddinggemma-2 ($0.0017/M)
- reranking: bge-reranker-base ($0.003/M)
- translation: m2m100-1.2b and indictrans2 ($0.342/M in and out)

### Cited Findings
- Workers AI costs **$0.011 per 1,000 Neurons**. The free allocation is **10,000 Neurons per day** on both the Free and Paid Workers plans, and it resets at 00:00 UTC. Using more than 10k/day requires Workers Paid. On Workers Free, requests fail once a limit is exceeded. — [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- "Neurons are our way of measuring AI outputs across different models, representing the GPU compute needed." Pricing is now shown per model in unit terms, but "still billing in neurons in the back end". — [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- Workers Paid "starts at $5 per month and still includes the 10,000 free Neurons per day". — [Changelog 2026-07-28](https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/)
- Some models need Workers Paid or prepaid AI Gateway credits (Unified Billing): kimi-k2.6, kimi-k2.7-code, glm-5.2, glm-5.3, glm-5.3-flash, deepseek-v4-flash-0731, deepseek-v4.1-flash-1017, deepseek-v4-pro-0813 and inkling-2-small. These models are limited to 20 requests per minute on standard billing and 50 per minute on prepaid credits. — [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/); [Limits](https://developers.cloudflare.com/workers-ai/platform/limits/)

#### Per-model rates for current text-generation models (deprecations from 20 Nov 2026 marked)

| Model | USD per M tokens (in / cached in / out) | Neurons per M tokens (in / out) | Status |
|---|---|---|---|
| @cf/ibm-granite/granite-4.0-h-micro | 0.017 / – / 0.112 | 1,542 / 10,158 | current |
| @cf/zai-org/glm-4.7-flash | 0.060 (page: 0.0605) / – / 0.400 | 5,500 / 36,400 | current |
| @cf/google/gemma-4-26b-a4b-it | 0.100 / – / 0.300 | 9,091 / 27,273 | current |
| @cf/daily-co/phonellm-mini-alpha-2 | 0.060 / – / 0.240 | 5,455 / 21,818 | current (tuned for voice agents) |
| @cf/openai/gpt-oss-20b | 0.200 / – / 0.300 | 18,182 / 27,273 | current |
| @cf/openai/gpt-oss-120b | 0.350 / – / 0.750 | 31,818 / 68,182 | current |
| @cf/meta/llama-4-scout-17b-16e-instruct | 0.270 / – / 0.850 | 24,545 / 77,273 | current |
| @cf/mistralai/mistral-small-3.1-24b-instruct | 0.351 / – / 0.555 | 31,876 / 50,488 | current |
| @cf/aisingapore/gemma-sea-lion-v4-27b-it | 0.351 / – / 0.555 | 31,876 / 50,488 | current (SEA languages) |
| @cf/meta/llama-3.3-70b-instruct-fp8-fast | 0.293 / – / 2.253 | 26,668 / 204,805 | current |
| @cf/qwen/qwen3.8-27b | 0.450 / 0.05 (model page) / 3.200 | 40,909 / 290,909 | current |
| @cf/deepseek-ai/deepseek-v4.1-flash-1017 | 0.300 / 0.006 / 1.200 | 27,273 / 109,091 | current, paid only |
| @cf/thinkingmachines/inkling-2-small | 0.300 / 0.100 / 1.000 | 27,273 / 90,909 | current, paid only |
| @cf/zai-org/glm-5.3 | 1.400 / 0.260 / 4.400 | 127,273 / 400,000 | current, paid only |
| @cf/meta/llama-guard-3-8b | 0.484 / – / 0.030 | 44,003 / 2,730 | current (safety classifier) |
| @cf/meta/llama-3.2-11b-vision-instruct | 0.049 / – / 0.676 | 4,410 / 61,493 | still in the pricing table; not seen in the catalogue list |
| @cf/meta/llama-3.1-8b-instruct-fp8-fast | 0.045 / – / 0.384 | 4,119 / 34,868 | **in the pricing table, but its model page returns 404 and it is absent from the catalogue**; treat it as unavailable |
| @cf/qwen/qwen3-30b-a3b-fp8 | 0.051 / – / 0.335 | 4,625 / 30,475 | **deprecated 20 Nov 2026** |
| @cf/meta/llama-3.2-1b-instruct | 0.027 / – / 0.201 | 2,457 / 18,252 | **deprecated 20 Nov 2026** |
| @cf/meta/llama-3.2-3b-instruct | 0.051 / – / 0.335 | 4,625 / 30,475 | **deprecated 20 Nov 2026** |
| @cf/meta/llama-3.1-8b-instruct-fp8 | 0.152 / – / 0.287 | 13,778 / 26,128 | **deprecated 20 Nov 2026** |
| @cf/zai-org/glm-5.3-flash | 0.150 / 0.030 / 0.500 | 13,636 / 45,455 | **deprecated 20 Nov 2026** |
| @cf/nvidia/nemotron-3-120b-a12b | 0.500 / – / 1.500 | 45,455 / 136,364 | **deprecated 20 Nov 2026** |
| kimi-k2.6, kimi-k2.7-code, glm-5.2, deepseek-v4-flash-0731, deepseek-v4-pro-0813, qwq-32b, deepseek-r1-distill-qwen-32b | (see the pricing page) | | **deprecated 20 Nov 2026** |
| llama-3-8b(-awq), llama-3.1-8b(-awq), llama-3.1-70b-instruct, llama-2-7b-chat, mistral-7b-instruct-v0.1, gemma-3-12b-it, hermes-2-pro-mistral-7b, kimi-k2.5 | | | **deprecated 30 May 2026** (still listed on the pricing page) |

Sources: [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/); model pages such as [gemma-4-26b-a4b-it](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/), [granite-4.0-h-micro](https://developers.cloudflare.com/workers-ai/models/granite-4.0-h-micro/), [glm-4.7-flash](https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/), [qwen3.8-27b](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/) and [qwen3-30b-a3b-fp8 (Deprecated 11/20/2026)](https://developers.cloudflare.com/workers-ai/models/qwen3-30b-a3b-fp8/); deprecation lists in [Changelog 2026-11-05](https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/) and [Changelog 2026-05-08](https://developers.cloudflare.com/changelog/post/2026-05-08-planned-model-deprecations/).

- After 20 Nov 2026, requests to deprecated models "fail with an HTTP `410 Gone` error and error code `5028`". For smaller models, Cloudflare recommends **gemma-4-26b-a4b-it** and **qwen3.8-27b** as replacements. For frontier needs it recommends deepseek-v4.1-flash-1017 and glm-5.3. — [Changelog 2026-11-05](https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/)

#### Embeddings, reranker, classification and translation rates

| Model | USD per M input tokens | Neurons per M | Notes |
|---|---|---|---|
| @cf/google/embeddinggemma-2 | 0.0017 | 154 | 768 dimensions (can be truncated to 128/256/512), 8,192-token context, multimodal, "more than 100 languages". Launched 12 Nov 2026 |
| @cf/baai/bge-m3 | 0.012 (page: 0.0118) | 1,075 | multilingual, 60,000-token context. Dimensions not stated on the page |
| @cf/qwen/qwen3-embedding-0.6b | 0.012 (page: 0.0118) | 1,075 | 8,192-token context |
| @cf/pfnet/plamo-embedding-1b | 0.019 | 1,689 | Japanese |
| @cf/baai/bge-small-en-v1.5 | 0.020 | 1,841 | 384 dimensions, 512 maximum input tokens, Batch |
| @cf/baai/bge-base-en-v1.5 | 0.067 | 6,058 | 768 dimensions |
| @cf/baai/bge-large-en-v1.5 | 0.204 | 18,582 | 1,024 dimensions, 1,500 requests per minute |
| @cf/google/embeddinggemma-300m | – | – | **deprecated 20 Nov 2026**, replaced by embeddinggemma-2 |
| @cf/baai/bge-reranker-base | 0.003 (page: 0.00311) | 283 | query and passage in, relevance score out (map to [0,1] with a sigmoid) |
| @cf/huggingface/distilbert-sst-2-int8 | 0.026 | 2,394 | English sentiment classification |
| @cf/cloudflare/clef-flash | 0.038 | 3,455 | 9B "decision model" that returns probabilities for typed questions. 24,576-token context on its model page (64K in the launch post) |
| @cf/cloudflare/clef-omni | 0.150 | 13,636 | 30B mixture of experts (3B active), adds audio and video input |
| @cf/cloudflare/clef | 0.240 | 21,818 | 27B decision model |
| @cf/cloudflare/clairic | 0.100 until 1 Dec 2026, **0.240 from 1 Dec 2026** | 9,091 → 21,818 | typed-value extraction, preview |
| @cf/cloudflare/clairic-flash | 0.100 | 9,091 | early research preview |
| @cf/meta/m2m100-1.2b | 0.342 in + 0.342 out | 31,050 + 31,050 | translation, Batch |
| @cf/ai4bharat/indictrans2-en-indic-1B | 0.342 in + 0.342 out | 31,050 + 31,050 | English to the 22 scheduled Indic languages |

Sources: [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/); [embeddinggemma-2](https://developers.cloudflare.com/workers-ai/models/embeddinggemma-2/); [Changelog 2026-11-12 EmbeddingGemma 2](https://developers.cloudflare.com/changelog/post/2026-11-12-embeddinggemma-2-workers-ai/); [bge-m3](https://developers.cloudflare.com/workers-ai/models/bge-m3/); [bge-small-en-v1.5](https://developers.cloudflare.com/workers-ai/models/bge-small-en-v1.5/); dimensions from the [models catalog](https://developers.cloudflare.com/workers-ai/models/) descriptions; [bge-reranker-base](https://developers.cloudflare.com/workers-ai/models/bge-reranker-base/); [clef-flash](https://developers.cloudflare.com/workers-ai/models/clef-flash/); [Clef launch](https://developers.cloudflare.com/changelog/post/2026-10-01-clef-workers-ai/); [Clairic launch](https://developers.cloudflare.com/changelog/post/2026-10-19-clairic-workers-ai/)

- Default rate limits by task type: text generation 300 requests per minute (except paid-only models), text embeddings 3,000, text classification 2,000, translation 720 and summarization 1,500. Inference run in Wrangler local mode also counts toward these limits. — [Limits](https://developers.cloudflare.com/workers-ai/platform/limits/)

### Inferences
- Today (2026-12-02) Clairic's promotional price has ended, so it costs $0.240/M.
- The pricing table is not a reliable list of what is live: it still carries models deprecated in May and November 2026, and at least one model (llama-3.1-8b-instruct-fp8-fast) whose page returns 404. Check each model's page for "Deprecated" before relying on a price.
- The 10k free Neurons per day ($0.11) are worth roughly 18 M input tokens on embeddinggemma-2, or about 0.37 M output tokens on gemma-4-26b.

### Gaps
- The docs give no Neuron rate for the gated EuroLLM-9B and Apertus-v1.5-8b models (access is by form), so their cost is unknown.
- No enterprise or volume discount schedule is published.

## Translation: m2m100-1.2b, newer translation models, and LLM translation

### Takeaway
The only dedicated translation models are **m2m100-1.2b** (many-to-many) and **indictrans2-en-indic-1B** (English to Indic). Both cost $0.342/M input plus $0.342/M output, which is about **$0.0011 per 1,000 English words** translated. On list price, **gemma-4-26b-a4b-it** is cheaper per 1,000 words (≈$0.0007) and gives LLM-quality translation with context control. Granite-4.0-h-micro is cheaper still, but its translation quality is unverified.

### Cited Findings
- m2m100-1.2b is a "Multilingual encoder-decoder (seq-to-seq) model trained for Many-to-Many multilingual translation". Its inputs are `text`, `source_lang` (defaults to `en`) and `target_lang` (required), passed as language codes or names such as "french". It supports Batch, and its price is $0.342 per M input and per M output tokens. — [m2m100-1.2b](https://developers.cloudflare.com/workers-ai/models/m2m100-1.2b/)
- IndicTrans2 "supports high-quality translations across all the 22 scheduled Indic languages", for example Bengali, Gujarati, Hindi, Tamil, Sanskrit, Kashmiri, Manipuri and Sindhi. It costs the same as m2m100. — [indictrans2-en-indic-1B](https://developers.cloudflare.com/workers-ai/models/indictrans2-en-indic-1B/); [Workers AI changelog 2025-09-24](https://developers.cloudflare.com/workers-ai/changelog/)
- Multilingual LLMs in the catalogue:
  - GLM-4.7-Flash: "multi-turn tool calling across 100+ languages", 131,072-token context — [glm-4.7-flash](https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/)
  - Gemma-SEA-LION-v4-27B: Burmese, Indonesian, Khmer, Lao, Malay, Mandarin, Tagalog, Tamil, Thai and Vietnamese — [changelog 2025-09-24](https://developers.cloudflare.com/workers-ai/changelog/)
  - EuroLLM-9B: trained on parallel en-xx and xx-en data, gated by form, 32k context — [eurollm-9b-it](https://developers.cloudflare.com/workers-ai/models/eurollm-9b-it/)
  - Apertus 1.5 8B: "a wide range of languages", 262,144-token context, gated — [models catalog](https://developers.cloudflare.com/workers-ai/models/)
- Translation requests are rate-limited at 720 per minute. — [Limits](https://developers.cloudflare.com/workers-ai/platform/limits/)

### Inferences
- Cost per 1,000 English words assumes about 1.33 tokens per word in (≈1,333 tokens) and about 1.5× token inflation in the target language (≈2,000 tokens out):
  - m2m100: 3,333 × $0.342/M ≈ **$0.00114** (≈104 Neurons)
  - gemma-4-26b: 1,333 × $0.10/M + 2,000 × $0.30/M ≈ **$0.00073** (≈67 Neurons), with thinking switched off
  - glm-4.7-flash: ≈ **$0.00088**
  - gpt-oss-20b: ≈ **$0.00087** (before reasoning tokens)
  - granite-4.0-h-micro: ≈ **$0.00025**
  - qwen3.8-27b: ≈ **$0.0070**
  - deepseek-v4.1-flash: ≈ **$0.0028**

  The real ratio depends on each model's tokenizer and on the language: CJK, Thai and Indic scripts inflate more.
- m2m100 is a 2020-era 1.2B NMT model. It cannot keep HTML or markup reliably, cannot take a glossary or brand terms, and needs text segmented into sentences or paragraphs. For SEO web content, an LLM such as Gemma 4 with a system prompt (preserve tags, keep a glossary, target locale such as pt-BR rather than pt) is likely to give better quality at a lower list price. Keep m2m100 for plain-text, high-volume or low-resource pairs. Use IndicTrans2 for Indic targets.
- Reasoning models (gpt-oss, qwen3.8, deepseek, and gemma-4 with thinking on) add billed output tokens. Switch thinking off or set it to low effort for translation.

### Gaps
- The Cloudflare page does not list m2m100's supported languages. The upstream fairseq M2M-100 page, linked from the model page, describes 100 languages, but I did not fetch it here: [fairseq m2m_100](https://github.com/facebookresearch/fairseq/tree/main/examples/m2m_100).
- I found no Cloudflare-published quality benchmarks (BLEU/COMET) for m2m100 against LLM translation on Workers AI.
- m2m100's maximum input length per request is not documented on the model page.
- Granite 4.0 H Micro's supported languages are not stated on its Cloudflare page.

## Cheap LLMs for drafting with structured JSON output

### Takeaway
For cheap, structured SEO drafting, use **gemma-4-26b-a4b-it**: $0.10/$0.30, 256K context, function calling, Batch, available on the Free plan, and named by Cloudflare as the recommended small model. **glm-4.7-flash** ($0.06/$0.40, 131K, 100+ languages, tool calling) and **gpt-oss-20b** ($0.20/$0.30, 128K, Batch) are close alternatives. Granite-4.0-h-micro is the floor on price. JSON Mode uses the OpenAI-compatible `response_format`, but its official list of supported models is stale.

### Cited Findings
- JSON Mode is "compatible with OpenAI's implementation": pass `response_format: { type: "json_object" | "json_schema", json_schema: {...} }`. The model is not guaranteed to comply. If it cannot, the request returns the error "JSON Mode couldn't be met". JSON Mode does not support streaming. — [JSON Mode](https://developers.cloudflare.com/workers-ai/features/json-mode/)
- The JSON Mode page lists these supported models: llama-3.3-70b-instruct-fp8-fast, llama-3-8b-instruct, llama-3.1-8b-instruct, hermes-2-pro-mistral-7b, deepseek-coder-6.7b-instruct-awq and deepseek-r1-distill-qwen-32b. Most of these are now deprecated. — [JSON Mode](https://developers.cloudflare.com/workers-ai/features/json-mode/); [Changelog 2026-05-08](https://developers.cloudflare.com/changelog/post/2026-05-08-planned-model-deprecations/)
- Function calling comes in two forms: "traditional" (OpenAI-style `tools`) and "embedded", through `@cloudflare/ai-utils` `runWithTools`. Models that support it carry a "Function calling" property in the catalogue. — [Function calling](https://developers.cloudflare.com/workers-ai/features/function-calling/)
- Capabilities of the current candidates, from their model pages:
  - **gemma-4-26b-a4b-it**: 256,000-token context, function calling, reasoning, vision, Batch. Mixture of experts with 26B total and 4B active parameters. — [model page](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/); [changelog 2026-04-04](https://developers.cloudflare.com/workers-ai/changelog/)
  - **glm-4.7-flash**: 131,072 context, function calling (parallel by default), reasoning. — [model page](https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/)
  - **gpt-oss-20b / gpt-oss-120b**: 128,000 context, function calling, reasoning effort low/medium (default)/high, Batch. Both support Chat Completions, legacy Completions and the Responses API format. — [gpt-oss-20b](https://developers.cloudflare.com/workers-ai/models/gpt-oss-20b/); [gpt-oss-120b](https://developers.cloudflare.com/workers-ai/models/gpt-oss-120b/); [changelog 2026-02-17](https://developers.cloudflare.com/workers-ai/changelog/)
  - **granite-4.0-h-micro**: 131,000 context, function calling. — [model page](https://developers.cloudflare.com/workers-ai/models/granite-4.0-h-micro/)
  - **llama-4-scout-17b-16e-instruct**: 131,000 context, function calling, vision, Batch. — [model page](https://developers.cloudflare.com/workers-ai/models/llama-4-scout-17b-16e-instruct/)
  - **mistral-small-3.1-24b-instruct**: 128,000 context, function calling. — [model page](https://developers.cloudflare.com/workers-ai/models/mistral-small-3.1-24b-instruct/)
  - **llama-3.3-70b-instruct-fp8-fast**: 24,000 context, function calling, Batch, on the JSON Mode list. — [model page](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/)
  - **qwen3.8-27b**: 262,144 context, function calling, reasoning (default `xhigh`), vision, Batch. — [model page](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/)
  - **deepseek-v4.1-flash-1017**: 1,048,576 context, reasoning on by default (`high`; set `reasoning_effort: none` to turn it off), paid only. — [model page](https://developers.cloudflare.com/workers-ai/models/deepseek-v4.1-flash-1017/); [changelog 2026-10-19](https://developers.cloudflare.com/changelog/post/2026-10-19-deepseek-v4.1-flash-workers-ai/)
- GLM-4.7-flash, Gemma 4 26B and Nemotron 3 were named as "remain available on the Workers Free plan" in July 2026. Nemotron was later deprecated on 20 Nov 2026. — [Changelog 2026-07-28](https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/)
- `max_tokens` defaults to 256 unless set. The context window counts prompt plus response tokens. — [Workers AI changelog 2025-02-21](https://developers.cloudflare.com/workers-ai/changelog/)
- `rejectIfBusy: true` makes synchronous requests fail fast instead of waiting in a capacity queue. — [Changelog 2026-09-17](https://developers.cloudflare.com/changelog/post/2026-09-17-reject-if-busy/)
- Clairic and Clef are non-generative "System One" models that return typed values or option probabilities with confidence scores:
  - Clef asks up to 64 questions per request, typed as `noul` (yes/no), `choice` or `score`. Its median latency is 38.8 ms for clef-flash and 209.3 ms for clef, per Cloudflare's own benchmark. Weights are released under Apache 2.0.
  - Clairic returns `text` spans, `number`, `date`, `list`, `estimate` and `forecast`, each with `p_null` and `confidence`.
  - Sources: [Clef launch](https://developers.cloudflare.com/changelog/post/2026-10-01-clef-workers-ai/); [Clairic launch](https://developers.cloudflare.com/changelog/post/2026-10-19-clairic-workers-ai/)
- In October 2026 the Agents SDK's `createAI` replaced `workers-ai-provider` and `ai-gateway-provider`, which are now "feature frozen and marked as deprecated". The new SDK supports fallbacks, for example to `@cf/zai-org/glm-4.7-flash`. — [Changelog 2026-10-21](https://developers.cloudflare.com/changelog/post/2026-10-21-createai/)

### Inferences
- Output cost dominates drafting. On output price, gemma-4-26b ($0.30) and gpt-oss-20b ($0.30) are 2–10× cheaper than mistral-small ($0.555), llama-4-scout ($0.85), qwen3.8 ($3.20) or llama-3.3-70b ($2.253).
- A plausible pipeline:
  - Research and outline: gemma-4 or gpt-oss-120b.
  - Draft: gemma-4.
  - Checks: Clef-flash for pass/fail rubric checks such as "does the meta description contain the keyword?" and "is the tone on-brand?", at $0.038/M input with no output charge.
- Because the JSON Mode list is stale, validate structured output on Gemma 4, GLM-4.7-flash and gpt-oss in practice. Function calling with a single "emit" tool is a common way to get schema-shaped output where `response_format` is not honoured.

### Gaps
- No current documentation confirms which 2026 models honour `response_format` json_schema. The docs list only older models, and the raw API schemas on the model pages render client-side, so I could not extract them.
- Cloudflare publishes no tokens-per-second or latency figures for the LLMs, so I could not compare speed against cost. The only latency data is for Clef.

## Embedding models (bge family, multilingual) and rerankers: cost and dimensions

### Takeaway
**embeddinggemma-2** costs $0.0017/M (154 Neurons per M), is multilingual (100+ languages), returns 768 dimensions (or 128, 256 or 512 via Matryoshka truncation) and has an 8,192-token context. It is about 7× cheaper than bge-m3 or qwen3-embedding-0.6b ($0.012/M) and the best default for cross-lingual similarity checks. Use bge-m3 when inputs exceed 8k tokens (it allows 60k). The reranker, bge-reranker-base, costs $0.003/M.

### Cited Findings
- embeddinggemma-2 maps "text (incl. code), images, video, and audio inputs ... into a single, unified 768-dimensional vector space". `dimensions` accepts 128, 256, 512 or 768. Queries and documents must use the same size. All content in one input shares an 8,192-token context. Task prefixes such as `task: search result | query: ...` are supported. — [embeddinggemma-2](https://developers.cloudflare.com/workers-ai/models/embeddinggemma-2/); [Changelog 2026-11-12](https://developers.cloudflare.com/changelog/post/2026-11-12-embeddinggemma-2-workers-ai/)
- bge-m3 is a "Multi-Functionality, Multi-Linguality, and Multi-Granularity embeddings model" with a 60,000-token context, priced at $0.0118/M. It also takes query and contexts input for scoring (see the Batch example). — [bge-m3](https://developers.cloudflare.com/workers-ai/models/bge-m3/); [Batch binding](https://developers.cloudflare.com/workers-ai/features/batch-api/workers-binding/)
- Dimensions of the English bge-*-en-v1.5 models: small 384 (512 maximum input tokens), base 768, large 1024. — [models catalog](https://developers.cloudflare.com/workers-ai/models/); [bge-small-en-v1.5](https://developers.cloudflare.com/workers-ai/models/bge-small-en-v1.5/)
- qwen3-embedding-0.6b has an 8,192-token context and costs $0.0118/M. — [qwen3-embedding-0.6b](https://developers.cloudflare.com/workers-ai/models/qwen3-embedding-0.6b/)
- embeddinggemma-300m was deprecated on 20 Nov 2026, with embeddinggemma-2 as its replacement. — [Changelog 2026-11-05](https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/)
- bge-reranker-base "uses question and document as input and directly output similarity". Its score maps to [0,1] with a sigmoid. It costs $0.00311/M. — [bge-reranker-base](https://developers.cloudflare.com/workers-ai/models/bge-reranker-base/)

### Inferences
- To verify a translation, embed the source and the translation with one multilingual model (embeddinggemma-2 or bge-m3), compute cosine similarity, and flag pages below a threshold calibrated on known-good pairs. English-only bge-*-en models do not fit cross-lingual checks.
- Storing 256-dimension embeddinggemma-2 vectors in Vectorize would cut storage to a third of 768-dimension vectors, at a small cost to quality, according to the doc.

### Gaps
- The Cloudflare pages do not state bge-m3's or qwen3-embedding-0.6b's output dimensions.
- No multilingual reranker is listed. The Cloudflare page does not say which languages bge-reranker-base covers.

## Batch API / async inference (queueRequest), discounts, LoRA, prompt caching

### Takeaway
The async Batch API (`queueRequest: true`) guarantees completion instead of returning capacity errors, but **no batch discount is documented**: it bills at standard rates. Prefix caching gives discounted cached-input rates only on certain large models, and none of the cheap ones in this note have a cached rate. LoRA inference is in open beta and free, but the LoRA base models are old or being deprecated.

### Cited Findings
- Batch API: "send a collection (batch) of inference requests in a single call". You get back `status: queued` and a `request_id`, then poll with `{ request_id }`. It "will guarantee that your requests are fulfilled eventually, rather than erroring out" when capacity is short. Total payload must be under 10 MB. It is available through the binding (`{ queueRequest: true }`) or REST. — [Batch API](https://developers.cloudflare.com/workers-ai/features/batch-api/); [Workers binding](https://developers.cloudflare.com/workers-ai/features/batch-api/workers-binding/)
- In March 2026 the Batch API was redesigned into a pull-based system. "async requests usually execute within 5 minutes, but this depends on live traffic". — [Workers AI changelog 2026-03-19](https://developers.cloudflare.com/changelog/product/workers-ai/)
- Models tagged Batch among those checked: m2m100-1.2b, bge-small-en-v1.5, gemma-4-26b-a4b-it, gpt-oss-20b, gpt-oss-120b, llama-3.3-70b-instruct-fp8-fast, llama-4-scout and qwen3.8-27b. qwen3-30b also had it, but is deprecated. bge-m3 is not tagged Batch on its page, yet appears in the Batch binding example. — model pages linked above; [Batch binding](https://developers.cloudflare.com/workers-ai/features/batch-api/workers-binding/)
- The pricing page has no batch tier, and the Batch API docs mention no discount. — [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/); [Batch API](https://developers.cloudflare.com/workers-ai/features/batch-api/)
- Prompt caching: "Cached input tokens are billed at a discounted rate ... Workers AI enables prefix caching by default for select models." Send `x-session-affinity` to route a session to the same instance. Put static content first and keep timestamps out of system prompts. Cached tokens appear in `usage`. — [Prompt caching](https://developers.cloudflare.com/workers-ai/features/prompt-caching/)
- Cached input rates are listed for deepseek-v4.1-flash ($0.006), inkling-2-small ($0.100), glm-5.3 ($0.260) and qwen3.8-27b ($0.05, on its model page). — [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/); [qwen3.8-27b](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/)
- LoRA adapters: "open beta and free during this period". Base models must not be quantized. Rank up to 32, adapter under 300 MB, up to 100 adapters per account. `model_type` must be mistral, gemma or llama. — [LoRA](https://developers.cloudflare.com/workers-ai/features/fine-tunes/loras/)
- On 20 Nov 2026, gemma-2b-it-lora, gemma-7b-it-lora, llama-2-7b-chat-hf-lora and llama-3.2-3b-instruct (LoRA-capable) were deprecated. "LoRA models may be deprecated in the future." mistral-7b-instruct-v0.2-lora remains in the catalogue. — [Changelog 2026-11-05](https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/); [Changelog 2026-05-08](https://developers.cloudflare.com/changelog/post/2026-05-08-planned-model-deprecations/); [models catalog](https://developers.cloudflare.com/workers-ai/models/)
- AI Gateway (Unified Billing) adds response caching, rate limiting, retries, logging and cost analytics. Prepaid credits raise limits on paid-only models from 20 to 50 requests per minute. — [Changelog 2026-08-07](https://developers.cloudflare.com/changelog/post/2026-08-07-workers-ai-unified-billing/)

### Inferences
- For a nightly bulk job, use Batch for reliability, not cost. Exact-match response caching in AI Gateway can stop re-translating identical strings (repeated nav or footer blocks) and saves their full cost.
- Fine-tuning a small model for brand-voice translation is effectively blocked on Workers AI today: the LoRA bases are old or being retired. Prompting plus a glossary on Gemma 4 is the practical route.

### Gaps
- No documented batch discount, and no maximum number of requests per batch beyond the 10 MB payload limit.
- No list of which cheap models have prefix caching switched on without a separate cached rate.

## Worked estimate: 1,000 pages × 800 words into 10 locales, verified by embeddings

### Takeaway
On the cheapest viable models, the total is about **$6**: gemma-4-26b translation (≈$5.87) plus embeddinggemma-2 verification (≈$0.03), about 537k Neurons. Pure m2m100 would cost about **$9.15** (≈832k Neurons). Granite-4.0-h-micro could be about $2, but its quality is unverified. Workers Paid ($5/month) is required, because the job far exceeds the 10k-Neuron daily free allocation.

### Cited Findings (rates used)
- gemma-4-26b-a4b-it: $0.10/M in (9,091 Neurons), $0.30/M out (27,273 Neurons). m2m100-1.2b: $0.342/M in and out (31,050 Neurons). embeddinggemma-2: $0.0017/M (154 Neurons). bge-m3: $0.012/M (1,075 Neurons). glm-4.7-flash: $0.060/$0.400. gpt-oss-20b: $0.20/$0.30. granite-4.0-h-micro: $0.017/$0.112. Rate: $0.011 per 1k Neurons, 10k free per day. — [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- Workers Paid starts at $5/month. — [Changelog 2026-07-28](https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/)

### Inferences (calculation; the assumptions are mine, not Cloudflare's)
- **Assumptions:**
  - 1,000 × 800 = 800k English words, at about 1.33 tokens per word, gives ≈ **1.07 M source tokens**.
  - Each target locale averages ≈1.5× tokens, giving ≈ **1.6 M output tokens per locale**.
  - Across 10 locales: 10.7 M input tokens and 16 M output tokens.
  - System-prompt overhead is ignored. Adding about 200 tokens per page per locale adds 2 M input tokens, which is +$0.20 on Gemma.
- **Translation with gemma-4-26b (thinking off):** 10.7 M × $0.10 + 16 M × $0.30 = $1.07 + $4.80 = **$5.87**. In Neurons: 97.3k + 436.4k ≈ **533.7k**.
- **Translation with m2m100-1.2b:** (10.7 M + 16 M) × $0.342 = **$9.13** (≈829k Neurons).
- **Other LLM options:**
  - glm-4.7-flash ≈ $0.65 + $6.40 = **$7.05**
  - gpt-oss-20b ≈ $2.14 + $4.80 = **$6.94**, plus any reasoning tokens
  - granite-4.0-h-micro ≈ $0.18 + $1.79 = **$1.97**
  - deepseek-v4.1-flash (reasoning off) ≈ **$22.4**
  - qwen3.8-27b ≈ **$56**
- **Verification with embeddings:** embed the source once and each translation (1.07 M + 16 M ≈ 17.1 M tokens).
  - embeddinggemma-2: 17.1 × $0.0017 = **$0.029** (≈2.6k Neurons, covered by the daily free allocation)
  - bge-m3: 17.1 × $0.012 = **$0.21** (≈18.4k Neurons)
- **Optional checks:**
  - Clef-flash rubric checks over every translation (≈17 M input tokens): ≈ **$0.65**
  - Back-translation to English with Gemma: about doubles translation cost, +≈$5–6
- **Totals:**
  - Gemma + EmbeddingGemma 2 ≈ **$5.90**, about 537k Neurons. Less the one day's free 10k Neurons ($0.11) ≈ **$5.79**, plus the $5/month Workers Paid plan.
  - m2m100 + EmbeddingGemma 2 ≈ **$9.16**.
- **Throughput:**
  - At 300 requests per minute for text generation, 10,000 page-locale requests take ≈34 minutes if each page goes in one request.
  - m2m100 at 720 requests per minute needs more requests, because it is segmented per paragraph.
  - Embeddings at 3,000 requests per minute are not a bottleneck.
  - Batch removes the risk of capacity errors.
- The cost is dominated by output tokens in the target languages. CJK, Thai and Indic targets will push the 1.5× factor higher, so budget about $8 for Gemma with a mixed set of locales.

### Gaps
- No measured tokens-per-word ratios for each model's tokenizer in each target language. The 1.33 and 1.5× factors are generic estimates.
- No published quality comparison to confirm that Gemma 4 or Granite match m2m100 for each language pair. A pilot on 10–20 pages per locale is needed before committing.
