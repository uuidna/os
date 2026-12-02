# Cloudflare AI platform services and their integration with Payload CMS 4 (OpenNext, D1, R2): architecture fact base

Researched 2026-12-02. All figures come from developers.cloudflare.com pages as served on that date, unless marked otherwise. Several products were renamed or repriced in 2026: Browser Rendering became Browser Run (Apr 2026), AI Search billing started on 2026-12-01, Workflows began billing steps and storage, and Workers AI was merged with AI Gateway (Aug 2026). Older third-party articles are therefore unreliable.

## AI Gateway: caching, rate limiting, retries and fallbacks, cost analytics, pricing. Can it cache and deduplicate Workers AI calls?

### Takeaway
AI Gateway's core features (analytics, caching, rate limiting) are free on every plan. Workers AI calls made through the `env.AI` binding can be cached by adding a `gateway` option. The cache matches requests exactly, by a SHA-256 key, and keeps entries for at most one month. That makes it good for deduplication inside a run, but it is not a permanent "never pay twice" store. That role belongs to KV or R2.

### Cited Findings
- Pricing: AI Gateway is "available to use on all plans". The core features (dashboard analytics, caching, rate limiting) are free. Unified Billing adds a 5% fee on credits ($100 of credit costs $105). Guardrails are billed as Workers AI inference on `@cf/meta/llama-guard-3-8b`. DLP is free. Logpush is billed under Logpush pricing — [AI Gateway pricing](https://developers.cloudflare.com/ai-gateway/reference/pricing/)
- Log storage: accounts that created their first gateway before 2026-09-24 use Legacy Logs, capped at 100,000 logs in total on Workers Free and 10,000,000 logs per gateway on Workers Paid. Accounts whose first gateway is on or after 2026-09-24 use Workers Logs pricing and retention instead — [AI Gateway pricing](https://developers.cloudflare.com/ai-gateway/reference/pricing/)
- Caching: "supported only for text and image responses, and it applies only to identical requests". The default cache key is a SHA-256 of provider, endpoint, model, provider auth header and the full request body — [Caching](https://developers.cloudflare.com/ai-gateway/features/caching/)
- Cache headers: `cf-aig-cache-ttl`, `cf-aig-skip-cache`, `cf-aig-cache-key` (a custom key, which also opts the request into caching) and `cf-aig-cache-status` (HIT or MISS). Without a TTL the default is 5 minutes. "The minimum TTL is 60 seconds and the maximum TTL is one month." Semantic caching is not supported yet ("We plan on adding semantic search for caching in the future") — [Caching](https://developers.cloudflare.com/ai-gateway/features/caching/)
- Streaming responses are not cached by default — [Troubleshooting](https://developers.cloudflare.com/ai-gateway/reference/troubleshooting/)
- Workers AI binding through the gateway: `env.AI.run(model, input, { gateway: { id, skipCache, cacheTtl } })` — [Workers AI provider](https://developers.cloudflare.com/ai-gateway/usage/providers/workersai/). The binding's gateway options are `id` (required, and `"default"` auto-creates a gateway), `skipCache`, `cacheTtl`, `cacheKey`, `collectLog` and `metadata`. `env.AI.aiGatewayLogId` returns the log ID of the last run. `env.AI.gateway(id).patchLog/getLog/getUrl` are also available — [Worker binding methods](https://developers.cloudflare.com/ai-gateway/usage/worker-binding-methods/)
- Since 2026-08-07, "Workers AI and AI Gateway now provide a unified path". The same `env.AI.run()` calls both Workers AI and third-party models (for example `openai/gpt-4.1-mini`). Gateway requests are logged with analytics for "request volume, errors, latency, token usage, and costs", and the gateway can be configured for "caching, rate limiting, and request retries" — [Changelog 2026-08-07](https://developers.cloudflare.com/changelog/post/2026-08-07-workers-ai-unified-billing/)
- Third-party models called through `env.AI.run` require a gateway and use Unified Billing, with no provider API keys needed — [Worker binding methods](https://developers.cloudflare.com/ai-gateway/usage/worker-binding-methods/)
- Rate limiting uses sliding or fixed windows, set per gateway or per request. Spend limits (since 2026-06-05) are dollar budgets scoped by model, provider or custom metadata, with daily, weekly or monthly windows. A gateway holds at most 20 spend-limit rules. They are "eventually consistent", so concurrent bursts can briefly overshoot. A request over the limit gets a 429, or falls back to a cheaper model through a dynamic route — [Features](https://developers.cloudflare.com/ai-gateway/features/); [Spend limits](https://developers.cloudflare.com/ai-gateway/features/spend-limits/)
- Dynamic routing JSON: a `model` node has `timeout` and `retries` and a `fallback` output. A `rate` node takes `limitType: "count"|"cost"`, a `key` such as `metadata.user_id`, `limit` and `window` — [Dynamic routing JSON](https://developers.cloudflare.com/ai-gateway/features/routing/dynamic-routing/json-configuration/)
- The Agents SDK `createAI({ binding: env.AI, id, cacheTtl, cacheKey, metadata, eventId, requestTimeoutMs, retries: {maxAttempts, backoff, retryDelayMs}, fallback: [...] })` covers caching, retries and a fallback chain in one call. "Fallback runs in your Worker". Within one catalog model, AI Gateway already retries across that model's providers — [AI SDK provider](https://developers.cloudflare.com/agents/models/ai-sdk/); [Pi AI](https://developers.cloudflare.com/agents/models/pi-ai/)
- Auto Router picks "the most cost-effective model that can handle the task", with session affinity so caching still works — [Features](https://developers.cloudflare.com/ai-gateway/features/)

### Inferences
- To deduplicate Workers AI calls, set `cacheKey = sha256(model | locale | promptVersion | sourceText)` and `cacheTtl = 2592000` (one month) on every `env.AI.run`. Identical retries inside a Workflow or Job then cost nothing. Store the result durably in KV or R2 as well, because the gateway cache expires after a month and can be evicted.
- Put `metadata` (collection, docId, locale, task) on every call. The gateway's cost analytics and its GraphQL "group by metadata" then attribute spend per Payload document and per locale, with no new Payload fields.
- A spend-limit rule plus a dynamic-route fallback to a cheaper `@cf/` model gives a hard monthly cap with no code.

### Gaps
- The caching page does not say whether cache hits on Workers AI models are billed in neurons. It is implied they are not, since the provider is never called, but no page states it outright.
- I did not fetch the exact rate-limiting page for its per-window maximums.

## Vectorize versus AI Search (formerly AutoRAG) for research and deduplication over existing pages

### Takeaway
At this scale Vectorize, fed with Workers AI embeddings computed in your own code, is close to free: about 11k vectors fit inside the included allowance. AI Search is turnkey managed RAG over R2 or websites, but it has billed since 2026-12-01 and would cost tens of dollars a month for the same corpus. Use Vectorize for deduplication, and AI Search only if you want managed crawling, chunking and hybrid search with no code.

### Cited Findings
- Vectorize pricing (Workers Paid): 50M queried dimensions per month included, then $0.01 per million. 10M stored dimensions included, then $0.05 per 100M. 50,000 indexes included. Free plan: 30M queried, 5M stored, 100 indexes. There is no charge for CPU, memory, active index hours or egress — [Vectorize pricing](https://developers.cloudflare.com/vectorize/platform/pricing/)
- Example costs: 768 dimensions, 50k vectors, 200k queries a month comes to about $1.94. 1,536 dimensions, 500k vectors, 1M queries comes to about $23.42 — [Vectorize pricing](https://developers.cloudflare.com/vectorize/platform/pricing/)
- Vectorize limits: at most 1,536 dimensions (float32). 20,000,000 vectors per index (raised 2026-08-04). 10 KiB metadata per vector. 10 metadata indexes per index, each indexing the first 64 bytes. topK up to 100, or 50 when values or metadata are returned. Upsert batches of 1,000 from Workers or 5,000 over HTTP. 50,000 namespaces per index on Paid — [Vectorize limits](https://developers.cloudflare.com/vectorize/platform/limits/); [Changelog 20M](https://developers.cloudflare.com/changelog/post/2026-08-04-index-capacity-20-million/)
- Write freshness: median time for a change to become queryable is under 30 s, p99 under 2 min (since 2026-07) — [Vectorize changelog](https://developers.cloudflare.com/changelog/product/vectorize/)
- `upsert` overwrites by ID and `insert` keeps the first copy. `queryById` queries with a vector already stored in the index — [Insert vectors](https://developers.cloudflare.com/vectorize/best-practices/insert-vectors/); [Client API](https://developers.cloudflare.com/vectorize/reference/client-api/)
- Embedding prices (Workers AI): `@cf/baai/bge-m3` $0.012 per M tokens, `@cf/google/embeddinggemma-2` $0.0017 per M, `@cf/qwen/qwen3-embedding-0.6b` $0.012 per M, `@cf/baai/bge-base-en-v1.5` $0.067 per M — [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- AI Search: "billing begins on December 1, 2026". Every account gets 5M ingestion tokens, 10 GB-month of storage, 1,000 semantic queries and 1,000 full-text queries a month. Overage is $0.75 per M ingestion tokens (plus $0.50 per M for images), $2.00 per GB-month, $0.75 per 1,000 semantic, vector or hybrid queries, and $0.10 per 1,000 full-text queries. Ingestion tokens are counted on the final chunks with `cl100k_base`, and overlapping text is counted again — [AI Search limits and pricing](https://developers.cloudflare.com/ai-search/platform/limits-pricing/)
- AI Search limits: 1M files per instance on Paid (500k with hybrid search). 100,000 pages per `discover` crawl. Unlimited pages crawled per day on Paid (500 per day on Free). 5 custom metadata fields per instance. PDFs up to 10 MiB with OCR — [AI Search limits and pricing](https://developers.cloudflare.com/ai-search/platform/limits-pricing/)
- AI Search's embedding and reranking are included in its own price. Generation and query rewriting are billed through Workers AI or AI Gateway. R2, Vectorize and Browser Run used internally are not billed separately. Your own R2 bucket is billed as normal R2 — [AI Search limits and pricing](https://developers.cloudflare.com/ai-search/platform/limits-pricing/)

### Inferences
- Deduplication with Vectorize: embed each page-locale with bge-m3 (1,024 dimensions; check the dimension on the model page). Use the Payload document ID plus locale as the vector ID, put `locale` and `collection` in metadata indexes, and `query` with `filter: {locale}`. A cosine score above a threshold flags a near-duplicate. The vector ID is derived from existing Payload IDs, so no new Payload field is needed.
- For about 11k page-locales at 1,024 dimensions: about 11.3M stored dimensions (about 1.3M over the 10M included, costing well under $0.01) and about 11M queried dimensions (inside the 50M included). Vectorize costs effectively $0 beyond the $5 base fee.
- AI Search for the same corpus, at about 2k tokens per page: about 22M ingestion tokens minus 5M included is about $12.75, and about 10k extra semantic queries is about $7.50. That is roughly $20 a month, with the advantage that it crawls and keeps itself in sync.

### Gaps
- I did not verify bge-m3's output dimension or its context limit from its model page in this session.

## Browser Run (formerly Browser Rendering): pricing, and the crawl and markdown endpoints, for researching external sources

### Takeaway
Workers Paid includes 10 browser-hours a month, then $0.09 per hour. The REST Quick Actions (`/markdown`, `/crawl`, `/json`, `/links` and others) are charged for browser time only. `/crawl` with `render: false` runs on Workers and is not billed during the beta. For about 5,000 source fetches a month, research crawling is likely $0.

### Cited Findings
- Pricing: Workers Paid includes 10 browser-hours a month, then $0.09 per hour. 10 concurrent browsers are included (monthly average, Browser Sessions only), then $2.00 per extra browser. Free: 10 minutes a day and 3 browsers. Quick Actions are charged for browser-hours only. A Quick Action that fails with a `waitForTimeout` error is not charged. Daily usage is totalled in seconds and rounded to the nearest whole hour at the end of the cycle — [Browser Run pricing](https://developers.cloudflare.com/browser-rendering/pricing/)
- Renamed to Browser Run on 2026-04-15 — [Changelog](https://developers.cloudflare.com/changelog/post/2026-04-15-br-rename/)
- Workers Paid limits as of 2026-08-20: 200 concurrent browsers, 3 new browsers per second, 30 Quick Actions requests per second — [Browser Run changelog](https://developers.cloudflare.com/changelog/product/browser-run/)
- Quick Action endpoints: `/content`, `/screenshot`, `/pdf`, `/markdown`, `/snapshot`, `/scrape`, `/json` (structured extraction with AI), `/links` — [Changelog 2026-03-04](https://developers.cloudflare.com/changelog/post/2026-03-04-br-rest-api-limit-increase/)
- `/crawl` endpoint: `POST /accounts/{id}/browser-run/crawl` starts an asynchronous job, polled with `GET .../crawl/{job_id}`. Its options are `limit`, `depth`, `formats: ["html","markdown","json"]`, `render`, `maxAge`, `modifiedSince` (incremental), `source`, and include/exclude patterns. It honours robots.txt and crawl-delay, "cannot bypass Cloudflare bot detection or captchas", and self-identifies as a bot — [Crawl endpoint](https://developers.cloudflare.com/browser-run/quick-actions/crawl-endpoint/); [Changelog 2026-03-10](https://developers.cloudflare.com/changelog/post/2026-03-10-br-crawl-endpoint/)
- With `render: true` (the default) a crawl uses a headless browser and is billed as Browser Run. With `render: false` it "run[s] on Workers… During the beta, render: false crawls are not billed. After the beta, they will be billed under Workers pricing" — [Crawl endpoint](https://developers.cloudflare.com/browser-run/quick-actions/crawl-endpoint/)
- `contentUse: "reference"|"full"` follows the Content Signals `use` directive. If robots.txt is more restrictive, the call returns a 400 — [Changelog 2026-08-31](https://developers.cloudflare.com/changelog/post/2026-08-31-crawl-content-use/)
- Free plan `/crawl`: 5 jobs a day, 100 pages per crawl — [Browser Run limits](https://developers.cloudflare.com/browser-run/limits/)
- The 2026-10-30 release upgraded to Chrome 152. `/markdown` keeps code-block languages and `/links` returns absolute URLs — [Browser Run changelog](https://developers.cloudflare.com/browser-run/changelog/)
- Alternative for sources you already hold: Workers AI Markdown Conversion (`env.AI.toMarkdown`) with `conversionOptions` — [Changelog 2026-03-04](https://developers.cloudflare.com/changelog/product-group/ai/6/)

### Inferences
- Default to `/crawl` with `render: false, formats: ["markdown"], contentUse: "reference", maxAge` for static sources, and fall back to `/markdown` with rendering only for pages built by JavaScript. `modifiedSince` and `maxAge` avoid paying twice for sources that have not changed.
- `/crawl` is a REST API, not a binding, so it needs an API token with `Browser Run - Edit` stored as a Worker secret. That is secret handling, not a schema change.

### Gaps
- I found no per-request price for Quick Actions beyond browser time. The real seconds per `/markdown` call were not measured, so the browser-hours estimate is an assumption.

## Workflows, Queues, Cron Triggers and Durable Objects for batching long jobs within Workers CPU limits; Workers Paid plan limits and pricing

### Takeaway
Workers Paid costs $5 a month. It allows up to 5 minutes of CPU per invocation (default 30 s) and 15 minutes for hourly-or-slower Cron Triggers. Wall-clock time is not limited for HTTP, and is 15 minutes for crons, queue consumers and DO alarms. Workflows give durable, retried, per-step execution with unlimited wall time per step, which suits "translate page × locale". Queues give cheap fan-out. At 1,000 pages a month every product stays inside its included allowance.

### Cited Findings
- Workers Paid: a $5 minimum per month. 10M requests included, then $0.30 per M. 30M CPU-ms included, then $0.02 per M CPU-ms. No duration charge. "Max of 5 minutes of CPU time per invocation (default: 30 seconds)". "Max of 15 minutes of CPU time per Cron Trigger invocation for intervals of 1 hour or more". Subrequests are not billed — [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- Workers limits (Paid): 128 MB memory, 10,000 subrequests per request, 6 simultaneous outgoing connections, 64 MiB Worker size, 1 s startup, 1,000 Cron Triggers per account (5 on Free) — [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- Raising CPU: `"limits": { "cpu_ms": 300000 }` in the Wrangler config — [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- Wall time: Cron Triggers 15 min, queue consumers 15 min, DO alarm handlers 15 min, DO RPC/HTTP unlimited while connected, Workflows unlimited per step (subject to the CPU limit) — [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/)
- Workflows pricing (Paid): requests and CPU billed as Workers, storage 1 GB-month included then $0.20 per GB-month, steps 500,000 a month included then $0.80 per 100,000. Free: 3,000 steps a day. Step and storage billing starts on the date announced in a changelog — [Workflows pricing](https://developers.cloudflare.com/workflows/reference/pricing/)
- Workflows limits: 10,000 steps per instance by default, configurable up to 25,000. `step.sleep` does not count as a step. Instance state is kept 7 days by default on Paid, configurable to 30. Up to 100 cron `schedules` per account. A cron-triggered instance gets one hour per firing without using a concurrency slot. `ctx.attempt` exposes the retry number. Steps support `rollback` — [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/); [Changelog](https://developers.cloudflare.com/changelog/24/)
- Queues pricing (Paid): 1M operations a month included, then $0.40 per M. 10,000 queues included. Free: 10,000 operations a day, 24 h retention — [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- Queues limits: 5,000 messages per second per queue, retention configurable up to 14 days, 25 GB backlog, 250 concurrent push consumers, consumer CPU configurable to 5 min, wall time 15 min, `delaySeconds` up to 24 h, maximum batch wait 60 s — [Queues limits](https://developers.cloudflare.com/queues/platform/limits/)
- Durable Objects (Paid): 1M requests included, then $0.15 per M. 400,000 GB-s included, then $12.50 per M GB-s. SQLite storage: 25B rows read, 50M rows written and 5 GB-month included — [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- D1 (Paid): 25B rows read a month included, then $0.001 per M. 50M rows written, then $1.00 per M. First 5 GB included, then $0.75 per GB-month — [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)

### Inferences
- Pattern: Payload `afterChange` (or a Payload job) calls `env.TRANSLATE_WF.create({ id: sha256(docId|locale|sourceHash), params })`. A deterministic instance ID makes the enqueue idempotent. The steps are research, translate, verify, embed and write-back, each `step.do` cached and retried. A page in 10 locales takes about 5 steps × 10 = 50 steps, so 1,000 pages is about 50k steps, well under 500k.
- Durable Objects are not needed unless you need strict per-key serialisation, for example a single writer for one KV key. Workflows and Queues cover batching.

### Gaps
- I did not read the exact Workflows billing start date in the linked changelog (2026-07-07 post).

## KV and the Cache API as a content-addressed cache, so the same source text, model and locale are never paid for twice

### Takeaway
KV is the right durable, global, content-addressed store: values up to 25 MiB, an optional TTL, and reads billed at $0.50 per M. The Cache API is per data centre and evictable, so use it only as a hot layer. R2 suits large outputs. A key of `sha256(sourceText)|model|locale|promptVersion` makes repeat work free.

### Cited Findings
- KV pricing (Paid): 10M reads a month included, then $0.50 per M. 1M writes, deletes and lists each included, then $5.00 per M. 1 GB stored included, then $0.50 per GB-month — [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- KV limits: 25 MiB value size. Minimum `cacheTtl` 30 s (default 60 s). Writes are limited to 1 per second per key, with no limit across keys, and 429s above that. Eventually consistent: up to 60 s or more before other locations see a write. Bulk writes (10,000 pairs per request) only through the REST API or Wrangler, not the binding. A bulk read counts as one operation against the 1,000-operations-per-invocation limit — [KV limits](https://developers.cloudflare.com/kv/platform/limits/); [KV FAQ](https://developers.cloudflare.com/kv/reference/faq/); [Write KV](https://developers.cloudflare.com/kv/api/write-key-value-pairs/); [Read KV](https://developers.cloudflare.com/kv/api/read-key-value-pairs/)
- Cache API: "the contents of the cache do not replicate outside of the originating data center and the cache is ephemeral (can be evicted)". KV is "persisted by default to central stores" and readable from every location — [Cache data with KV](https://developers.cloudflare.com/kv/examples/cache-data-with-workers-kv/)
- KV supports `expiration` and `expirationTtl` on keys, and `metadata` on `put` — [Write KV](https://developers.cloudflare.com/kv/api/write-key-value-pairs/)

### Inferences
- A three-layer cache: (1) the AI Gateway cache (`cacheKey` = the same hash, TTL one month) dedupes concurrent or retried calls at the edge; (2) KV `ai:<sha256>` keeps the result permanently, or in R2 when it exceeds about 1 MB; (3) Payload's localized field is the published state. Before each `env.AI.run`, check KV. Writes are once per unique key, so the 1 write per second per key limit is never hit.
- Because the key is the content hash, an unchanged source paragraph re-saved in Payload never triggers a new paid call. Hashing per block or paragraph rather than per page makes small edits re-translate only what changed.
- The hash cache lives in KV, so no Payload collection or field is needed.

### Gaps
- I did not fetch R2 pricing in this session. From memory, not re-verified: $0.015 per GB-month, Class A $4.50 per M, Class B $0.36 per M, a 10 GB free tier and zero egress. Verify at https://developers.cloudflare.com/r2/pricing/.

## Payload 4 integration: hooks and req.context, the Jobs Queue on Workers, getCloudflareContext, and AI plugins

### Takeaway
Payload's official template already reaches Cloudflare bindings through `getCloudflareContext({ async: true })` in `payload.config.ts`. The same call works inside hooks to obtain `env.AI`, `env.VECTORIZE`, `env.KV` and Workflow bindings. Use `req.context` flags to stop `afterChange` recursion. The Jobs Queue's `autoRun` is documented as unsuitable for serverless, so drive jobs from a Cron Trigger in an OpenNext custom worker. No official Payload AI plugin exists in v4.0.0-beta.12. Community plugins target OpenAI and most add fields, so a small custom plugin that adds config only (hooks and jobs, no fields) is justified.

### Cited Findings
- Template `templates/with-cloudflare-d1` at tag v4.0.0-beta.12: dependencies `@opennextjs/cloudflare ^1.11.0`, `@payloadcms/db-d1-sqlite`, `@payloadcms/storage-r2`, `payload` and `@payloadcms/next` at 4.0.0-beta.11, `next` 16.4.6, `wrangler ~4.116.0`. The config does `const cloudflare = isCLI || !isProduction ? await getCloudflareContextFromWrangler() : await getCloudflareContext({ async: true })`, then `db: sqliteD1Adapter({ binding: cloudflare.env.D1 })` and `r2Storage({ bucket: cloudflare.env.R2, collections: { media: true } })`. The dev and CLI path uses wrangler's `getPlatformProxy({ environment, remoteBindings: isProduction })`. The deploy script runs `payload migrate` then `wrangler d1 execute D1 --command 'PRAGMA optimize'`. `wrangler.jsonc` has `main: .open-next/worker.js`, the flags `nodejs_compat` and `global_fetch_strictly_public`, a D1 binding `D1` and an R2 binding `R2` — [template payload.config.ts](https://github.com/payloadcms/payload/blob/v4.0.0-beta.12/templates/with-cloudflare-d1/src/payload.config.ts); [package.json](https://github.com/payloadcms/payload/blob/v4.0.0-beta.12/templates/with-cloudflare-d1/package.json); [wrangler.jsonc](https://github.com/payloadcms/payload/blob/v4.0.0-beta.12/templates/with-cloudflare-d1/wrangler.jsonc)
- `req.context` is shared by every hook in one request. To prevent an infinite loop, the `afterChange` hook returns early when `context.triggerAfterChange === false`, and its own nested `payload.update({... context: { triggerAfterChange: false }})` passes that flag. `RequestContext` can be typed by augmenting `declare module 'payload'` — [Payload hooks context](https://payloadcms.com/docs/hooks/context)
- Jobs Queue: `jobs.autoRun: [{ cron, queue, limit }]` only runs jobs already queued and "should not be used on serverless platforms like Vercel". Tasks and workflows take `schedule` (cron plus target `queue`) to auto-queue. In serverless, `GET /api/payload-jobs/run?limit&queue&allQueues` is "automatically mounted", protected through `jobs.access.run` (for example a `CRON_SECRET` bearer). The Local API offers `payload.jobs.run({ queue, limit, allQueues, where })` and `payload.jobs.runByID({ id })`. `jobs.shouldAutoRun` is optional. The docs do not mention Cloudflare — [Payload jobs queues](https://payloadcms.com/docs/jobs-queue/queues)
- OpenNext custom worker: import the generated `.open-next/worker.js` handler, re-export it as `fetch`, add `async scheduled(event)`, re-export Durable Object classes, and point Wrangler `main` at the custom file — [OpenNext custom worker](https://opennext.js.org/cloudflare/howtos/custom-worker)
- Packages at v4.0.0-beta.12 include `plugin-mcp`, `plugin-seo`, `plugin-search`, `plugin-redirects`, `plugin-nested-docs`, `plugin-import-export`, `plugin-multi-tenant`, `plugin-ecommerce`, `plugin-stripe`, `plugin-form-builder`, `plugin-sentry`, `plugin-cloud-storage`, `storage-r2`, `db-d1-sqlite`, `kv-redis`, `translations` and `sdk`. There is no `plugin-ai` — [payload/packages @ v4.0.0-beta.12](https://github.com/payloadcms/payload/tree/v4.0.0-beta.12/packages)
- Community AI and translation plugins: `@ai-stack/payloadcms` (ashbuilds/payload-ai, "Translate" on text and rich-text fields, updated Apr 2026), `payload-plugin-ai-localization` (OpenAI, Payload ≥3.37), `@jhb.software/payload-content-translator-plugin` (OpenAI with a resolver pattern for other services), `@payload-enchants/translator`, and Lingo.dev (a hosted service) — [web search results](https://www.npmjs.com/package/@ai-stack/payloadcms); [pkgstats ai-localization](https://www.pkgstats.com/pkg:payload-plugin-ai-localization); [pkgstats content-translator](https://www.pkgstats.com/pkg:@jhb.software/payload-content-translator-plugin); [npm @payload-enchants/translator](https://npmjs.com/package/@payload-enchants/translator); [Lingo.dev changelog](https://lingo.dev/en/changelog/2026-w35)

### Inferences
- Bindings inside hooks: `const { env } = await getCloudflareContext({ async: true })` inside `beforeChange` or `afterChange`, mirroring the template. Add `ai`, `vectorize`, `kv_namespaces` and `workflows` bindings to `wrangler.jsonc` and regenerate `cloudflare-env.d.ts` (`wrangler types --env-interface CloudflareEnv`). Bindings are configuration, not Payload schema.
- Hook roles: `beforeValidate` normalises source text and computes its hash (in memory only); `beforeChange` does cheap synchronous checks (for example a KV cache lookup and a dedup query against Vectorize); `afterChange` enqueues the slow AI work (a Workflow instance or Queue message) and returns at once. Use `ctx.waitUntil` only for trivial work. Write-back from the Workflow uses `payload.update({ locale, context: { skipAI: true } })`, guarded at the top of each hook.
- Jobs Queue on Workers: add `scheduled()` in the custom worker that calls `payload.jobs.run({ allQueues: true, limit })`, or fetches `/api/payload-jobs/run` with a secret, plus a `triggers.crons` entry. Remember the 15-minute cron wall clock (and 15 min CPU for crons hourly or slower). Workflows may be the better long-job engine than Payload jobs on Workers because they survive eviction step by step.
- **Schema flags (frozen DB):**
  - Enabling Payload Jobs (`jobs.tasks` or `jobs.workflows`) normally adds a `payload-jobs` collection, so a new D1 table and migration. That is a schema change unless the table already exists. This is inferred from Payload 3 behaviour; the queues page I read did not state it.
  - `@payloadcms/plugin-seo` adds `meta` fields to the collections it targets. It is config-only only if those fields already exist; otherwise it is a schema change. Its `generateTitle` and `generateDescription` callbacks can call `env.AI`.
  - `@payloadcms/plugin-mcp` likely adds an API-keys collection (inferred, not verified).
  - `@payloadcms/plugin-search` adds a `search` collection (schema change).
  - Community AI plugins generally add instruction or prompt collections or fields (for example ashbuilds' plugin). Check them before adopting.
  - The configuration-only path is therefore: Cloudflare Workflows, Queues, KV and Vectorize for all job state, caching and vectors, plus a custom Payload plugin that only registers hooks (and optionally endpoints and admin components) on existing collections and localized fields.
- The `translations` package is admin-UI i18n, not content translation.

### Gaps
- I could not read Payload v4 source or docs directly in the repo: the repository's PreToolUse hook refused `curl`. As a result, the following are unverified for 4.0.0-beta.12: (a) whether the `payload-jobs` collection is auto-added; (b) the exact hook signatures (Payload 3 signatures assumed: `beforeValidate`, `beforeChange`, `afterChange` with `{ data, doc, req, operation, context, previousDoc }`); (c) what `kv-redis` and the `kv` config option do, and whether a Cloudflare KV adapter for Payload's KV interface exists.
- I did not confirm from the OpenNext docs whether `getCloudflareContext` works inside Payload jobs run from `scheduled()`. Outside the Next request scope you probably pass `env` directly from the custom worker.

## Cloudflare's MCP servers: which are useful here?

### Takeaway
Cloudflare hosts a Code Mode server for the whole API plus focused remote servers. For this pipeline the useful ones are Documentation, Workers Bindings (create KV, D1, R2 and Vectorize resources), Observability (Worker logs), AI Gateway (prompt and response logs), Browser Run (fetch to Markdown), AutoRAG/AI Search, and the GraphQL server (cost analytics).

### Cited Findings
- Code Mode API server `https://mcp.cloudflare.com/mcp`: "2,500+ endpoints in ~1,000 tokens" — [Agent setup (VS Code)](https://developers.cloudflare.com/agent-setup/visual-studio-code/); [Docs for agents](https://developers.cloudflare.com/docs-for-agents/)
- Focused servers: AI Gateway `https://ai-gateway.mcp.cloudflare.com/mcp` ("Search your logs, get details about the prompts and responses"), Browser Run `https://browser.mcp.cloudflare.com/mcp`, Documentation `https://docs.mcp.cloudflare.com/mcp`, Observability `https://observability.mcp.cloudflare.com/mcp`, Workers Bindings `https://bindings.mcp.cloudflare.com/mcp`, Workers Builds `https://builds.mcp.cloudflare.com/mcp`, GraphQL `https://graphql.mcp.cloudflare.com/mcp`, AutoRAG `https://autorag.mcp.cloudflare.com/mcp`, Audit Logs, Logpush, Radar, Containers — [Agent setup (VS Code)](https://developers.cloudflare.com/agent-setup/visual-studio-code/); [Agent setup (Cursor)](https://developers.cloudflare.com/agent-setup/cursor/)
- The Code Mode server now sends Workers Observability "Issues" as MCP Events through webhooks — [Workers changelog](https://developers.cloudflare.com/changelog/product/workers/2/)
- Source repo: github.com/cloudflare/mcp-server-cloudflare — [Docs for agents](https://developers.cloudflare.com/docs-for-agents/)

### Inferences
- These are tools for the operator or agent: provisioning, debugging and cost review. They are not part of the runtime pipeline. The runtime uses bindings.
- A Payload-side MCP (`@payloadcms/plugin-mcp`) would let agents read and write content, but it likely needs a new collection (see the schema flags above).

### Gaps
- The cited agent-setup pages list slightly different server sets, so the catalogue changes over time.

## Recommended cheapest architecture and a monthly cost estimate for about 1,000 new pages in about 10 locales

### Takeaway
Run everything on one Workers Paid account. Payload on OpenNext with D1 and R2 is the system of record. `afterChange` enqueues a Cloudflare Workflow per page × locale. Every AI call goes through `env.AI.run` with an AI Gateway `cacheKey` and a KV content-hash cache. Dedup uses Vectorize with bge-m3 embeddings, and research uses Browser Run `/crawl` with `render: false`. Expect about **$12–25 a month in total**, of which $5 is the base fee, for 1,000 pages × 10 locales, using cheap `@cf/` models. Model choice dominates, not the platform.

### Cited Findings (unit prices used)
- Workers AI: $0.011 per 1,000 neurons, with 10,000 neurons a day free — [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- Translation model `@cf/meta/m2m100-1.2b`: $0.342 per M tokens in and out — [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- LLM prices per M tokens (input/output): `llama-3.1-8b-instruct-fp8-fast` $0.045/$0.384; `qwen3-30b-a3b-fp8` $0.051/$0.335; `gpt-oss-20b` $0.200/$0.300; `gpt-oss-120b` $0.350/$0.750; `granite-4.0-h-micro` $0.017/$0.112; `llama-3.3-70b-instruct-fp8-fast` $0.293/$2.253; `mistral-small-3.1-24b` $0.351/$0.555; `llama-4-scout` $0.270/$0.850 — [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- Platform allowances as cited in the sections above (Workers, Workflows, Queues, KV, D1, Vectorize, Browser Run).

### Inferences: worked estimate (assumptions are explicit; not measured)
Assumptions: 1,000 source pages of about 2,000 tokens each, translated into 9 target locales (9,000 translations) plus the source locale, giving 10,000 page-locales. Prompt overhead is about 500 tokens. Each page uses 5 external sources.

| Item | Calculation | Monthly |
|---|---|---|
| Workers Paid base | — | $5.00 |
| Translation, `llama-3.1-8b-fp8-fast` | 22.5M input × $0.045 + 18M output × $0.384 | ≈ $7.9 |
| (alternative) `gpt-oss-20b` | 22.5M × $0.20 + 18M × $0.30 | ≈ $9.9 |
| (alternative) `m2m100-1.2b` | 36M × $0.342 | ≈ $12.3 |
| (alternative) `granite-4.0-h-micro` | 22.5M × $0.017 + 18M × $0.112 | ≈ $2.4 (quality unproven) |
| Verify and SEO meta (title, description, JSON-LD) per page-locale, `gpt-oss-20b` | 25M input × $0.20 + 3M output × $0.30 | ≈ $5.9 |
| Research summarisation, `gpt-oss-20b` | 5,000 sources × 3k input = 15M × $0.20 + 2.5M output × $0.30 | ≈ $3.8 |
| Embeddings, bge-m3 | about 22M tokens × $0.012 | ≈ $0.26 |
| Workers AI free allowance | 10k neurons a day × 30 × $0.011 per 1k | −$3.3 |
| Browser Run | `/crawl render:false` is free in beta; rendered `/markdown` at about 5 s × 5,000 ≈ 7 h, inside the 10 h included | $0 |
| Vectorize | about 11M stored and 11M queried dimensions, about the included allowance | ≈ $0 |
| Workflows | about 50–60k steps, under the 500k included | $0 |
| Queues, KV, D1, R2, requests, CPU | all inside the included allowances at this volume | ≈ $0 |
| AI Gateway | core features free; logs within plan | $0 |
| **Total (llama-8b-fast translation)** | | **≈ $19** |
| **Total (granite translation, cached re-runs)** | | **≈ $14** |

- AI Search instead of Vectorize would add about $20 a month (see that section). Frontier third-party models through Unified Billing would cost more and add the 5% credit fee.
- The cache makes edits nearly free. Only changed blocks re-hash, so the steady-state monthly cost tracks *new* text, not re-saves.
- Notably, the dedicated translation model m2m100 costs more per token than the cheapest instruction LLMs on Workers AI.
- The architecture, in brief: Payload hook (normalise, hash, check KV) → `afterChange` → `env.WF.create({id: hash})` → Workflow steps: `/crawl` research → `env.AI.run` translate (gateway cacheKey) → verify and SEO → bge-m3 embed → Vectorize upsert or dedup check → `payload.update({locale, context:{skipAI:true}})` → OpenNext ISR or tag revalidation. Cron Trigger in the custom worker: `payload.jobs.run` for anything kept in Payload jobs, plus scheduled re-research with `modifiedSince`.

### Gaps
- Real token counts per page, real browser seconds per source, and translation quality per model are unmeasured. The estimate is ±50%.
- Neuron-to-token conversion for the free allowance is approximated by its dollar value.
- R2 and Workers Logs costs for AI Gateway logs on gateways created after 2026-09-24 were not fetched.
