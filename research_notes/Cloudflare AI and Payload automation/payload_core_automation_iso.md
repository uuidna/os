# Payload CMS 4 core automation features, and which user inputs must stay human under ISO standards

Scope note: this covers Payload `4.0.0-beta.12` as installed at `/Users/ceci/github/uuidna/os/node_modules/payload` (version confirmed in its package.json; `@payloadcms/richtext-lexical` is also `4.0.0-beta.12`). Statements marked **[types]** come from reading the installed `.d.ts`/`.js` files, which were not modified. The relative paths below start at `node_modules/payload/dist/`. Statements marked **[os]** come from the os project's own config and its frozen migration `src/migrations/20261202_112902_schema.ts`/`.json`. These are local evidence, not web sources. Their file paths are given in place of URLs.

Schema verdict legend: **config-only (allowed)** means no new table, column or index is needed against the frozen migration. **schema change (forbidden now)** means it would need a new migration.

## (A1) Jobs Queue: tasks, workflows, autoRun, schedule/cron, queues, and Cloudflare Workers

### Takeaway
The Jobs Queue tables already exist in the frozen schema, because `schedulePublish` on Pages and Posts needs them: `payload_jobs`, `payload_jobs_log` and `payload_jobs_stats`. `task_slug` is a plain `text` column, so adding **tasks**, **schedules** and **queues** is config-only. `autoRun` is unsuitable on Workers. Jobs must be driven externally by calling `/api/payload-jobs/run` or `/handle-schedules`, for example from a Workers Cron Trigger. Adding **workflows** probably adds a `workflow_slug` column, which would be a schema change.

### Cited Findings
- `jobs.autoRun` sets up cron runners inside the server process and only executes jobs already in the queue. The docs say "autoRun does NOT queue new jobs—it only runs jobs that are already in the queue." It "should not be used on serverless platforms like Vercel." — [Payload docs: Queues](https://payloadcms.com/docs/jobs-queue/queues). The installed type comment says the same: "@remark this property should not be used on serverless platforms like Vercel". **[types]** `queues/config/types/index.d.ts`
- `GET /api/payload-jobs/run` is mounted automatically and takes `limit` (default 10), `queue` (default `default`) and `allQueues`. The docs secure it with a `CRON_SECRET` Bearer token checked in `jobs.access.run`, and give a Vercel Cron example (`*/5 * * * *`). — [Payload docs: Queues](https://payloadcms.com/docs/jobs-queue/queues)
- Each task or workflow can set `schedule: ScheduleConfig[]` with `{ cron, queue, hooks?: { beforeSchedule, afterSchedule } }`. Cron supports seconds precision. Scheduling only enqueues jobs; running them is separate. On serverless, "scheduling must be triggered externally", for example by calling `GET /api/payload-jobs/handle-schedules`. `/api/payload-jobs/run` also handles scheduling by default. — [Payload v4 docs: Job Schedules](https://payloadcms.com/docs/v4/jobs-queue/schedules.md)
- The default `beforeSchedule` skips enqueueing when an active or runnable job of the same type exists, which prevents overlapping duplicates. The scheduler reads the `payload-jobs-stats` global (`lastScheduled`) to decide which schedules are due. — [Payload v4 docs: Job Schedules](https://payloadcms.com/docs/v4/jobs-queue/schedules.md); **[types]** `queues/config/global.js` defines slug `payload-jobs-stats` with a single `stats: json` field, `versions: false`, `authorship: false`
- The v4 overview warns against running both the `handle-schedules` bin script and `autoRun` for the same queue, because doing so queues duplicate jobs. — summary from search of [Payload v4 docs: Jobs Queue overview](https://payloadcms.com/docs/v4/jobs-queue/overview.md). The page itself was not fetched.
- Other config knobs are `jobs.access.{run,queue,cancel}` (by default any logged-in user may run, queue or cancel jobs), `shouldAutoRun`, `processingOrder` (FIFO `createdAt` by default, settable per queue), `deleteJobOnComplete`, `processingLease` (default 20 min with a 30 s safety buffer), `jobsCollectionOverrides` (experimental), and `AutorunCronConfig.disableScheduling`. **[types]** `queues/config/types/index.d.ts`
- **[os]** `src/payload.config.ts` already sets `jobs: { access: { run: user OR Bearer CRON_SECRET }, tasks: [] }`. The frozen migration contains `payload_jobs` with `task_slug text NOT NULL` and no CHECK constraint, `payload_jobs_log` with `task_slug`/`parent_task_slug`, a `payload_jobs_stats` table, and indexes on queue, wait_until, processing_until, has_error and concurrency_key. It has no `workflow_slug` column. `wrangler.jsonc` defines no `crons` or `triggers`.
- I found no Payload documentation page for running jobs from a Cloudflare Workers Cron Trigger. Cloudflare has blogged about running Payload on Workers ([Cloudflare blog author page](https://blog.cloudflare.com/author/ricardo-tavares/)), but I did not read its job handling.

### Inferences
- **Config-only (allowed):** adding `tasks[]` (new `slug`s are strings in a text column), `schedule[]` on tasks, new queue names (`queue` is already an indexed text column), `access` changes, `processingOrder`, `shouldAutoRun` and `deleteJobOnComplete`. Confirm with `payload migrate:create`: an empty diff confirms it. The drizzle JSON snapshot may record enum metadata for `task_slug`, so the diff is the arbiter.
- **Schema change (forbidden now):** adding `workflows[]`. The frozen schema has no `workflow_slug` column, and the jobs collection adds one when workflows exist; this is inferred from the column's absence, not checked in source. Also forbidden: enabling task `concurrency` if it needs columns beyond the existing `concurrency_key` index (unverified), using `jobsCollectionOverrides` to add fields, and setting a task `inputSchema`/`outputSchema` if it creates columns (in drizzle adapters they are usually stored as JSON; unverified).
- On Workers: do not use `autoRun`. A wrangler `triggers.crons` entry whose `scheduled()` handler calls `/api/payload-jobs/run?allQueues=true` with the CRON_SECRET bearer fits the documented serverless pattern, but it is not documented by Payload. The `schedulePublish` feature only fires if something calls the run or handle-schedules endpoint. With no cron trigger in `wrangler.jsonc`, scheduled publishes in os probably never execute today (inference).

### Gaps
- No primary source for Payload jobs plus Cloudflare Cron Triggers. Also not checked: CPU and wall-time limits for long tasks on Workers, and whether the D1 adapter honours `processingLease.safetyBuffer: 0` (atomic update).
- I did not verify in source that workflows add a `workflow_slug` column. Grep `@payloadcms/db-d1-sqlite` or run `migrate:create` to settle it.

## (A2) Hooks, req.context, defaultValue, admin.readOnly, admin.condition, validate

### Takeaway
All of these are code in the config and add no columns, so all are **config-only (allowed)**. One caution: `admin.readOnly` locks only the admin UI. API writes stay possible, so enforcement must come from `access.update` at field or collection level, or from a `beforeChange` hook.

### Cited Findings
- Collection hooks include `afterChange`, `afterDelete`, `afterError`, `afterOperation`, `afterRead` and the auth hooks. Field hook args include `operation` ("Useful within beforeValidate, beforeChange, and afterChange hooks to differentiate between create and update operations"), `originalDoc` and `previousDoc` (afterChange only). **[types]** `collections/config/types.d.ts`, `fields/config/types.d.ts`
- `PayloadRequest` carries `context: RequestContext`, which is how hooks pass flags such as "skip re-trigger" between each other. **[types]** `types/index.d.ts` (`CustomPayloadRequestProperties`)
- `defaultValue` functions receive `user`, `locale` and `req`, and may be async. Static defaults are applied by the database adapters to the schema. — [Payload v4 docs: Fields overview](https://payloadcms.com/docs/v4/fields/overview.md)
- `admin.condition(data, siblingData, ctx)` returns a boolean to show or hide a field. `ctx` holds `blockData`, `operation`, `path` and `user`. — [Payload v4 docs: Fields overview](https://payloadcms.com/docs/v4/fields/overview.md)
- `admin.readOnly` "has no effect on the API whatsoever but disables the admin component's editability." — [Payload v4 docs: Fields overview](https://payloadcms.com/docs/v4/fields/overview.md)
- `validate(value, ctx)` returns `true` or an error string. `ctx` includes `data`, `siblingData`, `operation`, `path`, `id`, `req` and `event`, and expensive checks can be gated on `event` so they run only on submit. — [Payload v4 docs: Fields overview](https://payloadcms.com/docs/v4/fields/overview.md)
- v4 adds a collection-level `access.validate` for on-demand validation. It falls back to `update` access and sees `req.operation === 'validate'`. **[types]** `collections/config/types.d.ts`

### Inferences
- **Config-only (allowed):** `beforeValidate` normalisation (trim, case, ISO 8601 dates, slugify), `beforeChange` derivation, `afterChange` to enqueue jobs (with a `req.context` guard against loops), `afterRead` computation, `defaultValue` functions, `validate` and `admin.condition`.
- Exception: changing a **static** `defaultValue` on an existing column may alter the DDL default, because static defaults are "applied … to the schema". Treat that as a schema change unless `migrate:create` shows no diff. Function defaults are runtime-only.

### Gaps
- Not fetched: the dedicated hooks or context documentation pages. The hook list above comes from the installed types.

## (A3) select, radio, relationship, hasMany, filterOptions, join

### Takeaway
These constrain input to known values, which is the strongest kind of input standardisation. Changing `options`, `filterOptions` or validation on an **existing** field is usually config-only. Adding a new select/relationship field, or switching `hasMany`, adds columns or tables and is a **schema change (forbidden now)**. `join` is virtual and config-only.

### Cited Findings
- `select` has `hasMany` and its own `filterOptions` with a different return type. `relationship` and `upload` have `filterOptions: FilterOptions` (a Where query or function) and `hasMany`. **[types]** `fields/config/types.d.ts` (lines ~734–908)
- `join` is "A virtual field that loads in related collections by querying a relationship or upload field". It requires `collection` and `on`, and offers `defaultLimit`, `defaultSort`, `maxDepth` (default 1) and optional drag-and-drop ordering via a fractional-index field. It forbids `defaultValue`, `index` and `admin.readOnly`. **[types]** `fields/config/types.d.ts` ~L1287–1345; corroborated by "The join field is a virtual field" — [Payload v4 docs: Fields overview](https://payloadcms.com/docs/v4/fields/overview.md)

### Inferences
- **Config-only (allowed):** `filterOptions` changes (query-time only), relabelling options, and adding a `join`, unless its ordering option is turned on.
- **Schema change (forbidden now):** a new select/radio/relationship field. Also: select `hasMany` (in SQL adapters this is a child table), switching relationship `hasMany` or polymorphism (rels table paths), the join ordering option (it adds a fractional-index field on the related collection), and adding or removing options on a select that the D1 adapter stores with an enum CHECK. The os migration shows no CHECK on `task_slug`. Whether user-defined selects get CHECKs in D1 is unverified, so check with `migrate:create`.

### Gaps
- Not confirmed: whether the D1/SQLite adapter emits enum CHECK constraints for select options in v4.

## (A4) Virtual fields: computing values without columns

### Takeaway
v4 offers four column-free ways to compute values: `virtual: true` with an `afterRead` hook, `virtual: 'relationship.path'` (resolved at query time), `join` fields, and `ui` fields (presentational only). All are **config-only (allowed)**.

### Cited Findings
- `virtual?: boolean | string`. "Pass `true` to disable field in the DB." A virtual field can be used in `admin.useAsTitle` only when it is linked to a relationship. **[types]** `fields/config/types.d.ts` L350–354
- Virtual values are "not persisted to the database". `virtual: true` needs a field `afterRead` hook to supply a value. A string path such as `'author.name'` resolves through a relationship at query time. — [Payload v4 docs: Fields overview](https://payloadcms.com/docs/v4/fields/overview.md)
- `ui` fields are presentational and "do not store data in the database". `join` is virtual. — [Payload v4 docs: Fields overview](https://payloadcms.com/docs/v4/fields/overview.md)
- Group, tab and row types omit `virtual` in their types, so it applies to data fields only. **[types]** `fields/config/types.d.ts` L595–681

### Inferences
- Display-only derived values (word count, read-time, canonical URL, "published by" label) should be virtual fields. Converting an existing stored field to virtual drops its column, which is a schema change.

### Gaps
- Not checked: filtering and sorting on virtual fields, which works only for relationship-path virtuals.

## (A5) Versions, drafts, scheduled publish, autosave, and authorship

### Takeaway
os already has `versions.drafts.autosave`, `schedulePublish: true` and `maxPerDoc: 50` on Pages and Posts, with `_status` and version tables in the frozen schema. Tuning the intervals, time format, `drafts.validate` and `maxPerDoc` is config-only. Turning drafts or versions on for a new collection is a schema change. v4 adds default-on `authorship` (createdBy/updatedBy), which os already carries.

### Cited Findings
- `Autosave = { interval? (default 800 ms), showSaveDraftButton? }`. `SchedulePublish = { timeFormat?, timeIntervals? (default 5) }`. `IncomingDrafts = { autosave?, schedulePublish?, validate? (default false) }`. `SanitizedDrafts.localizeStatus` is set automatically when localized fields exist and stores `_status` per locale. **[types]** `versions/types.d.ts`
- `authorship?: Authorship | boolean`. It "Automatically track[s] the user that created and last updated each document via polymorphic `createdBy` / `updatedBy` relationship fields". `@default true`. **[types]** `collections/config/types.d.ts` ~L483–491; `fields/baseFields/authorship/types.d.ts`
- Collection access includes `readVersions`. **[types]** `collections/config/types.d.ts` L419
- **[os]** `src/collections/Pages/index.ts` L137–143 and `src/collections/Posts/index.ts` L231–237 set `drafts.autosave`, `schedulePublish: true` and `maxPerDoc: 50`. The frozen migration has 12 `_status` occurrences. `src/payload-types.ts` exposes `createdBy`.

### Inferences
- **Config-only (allowed):** autosave interval, `showSaveDraftButton`, `schedulePublish.timeFormat/timeIntervals`, `drafts.validate: true` (stricter drafts), `maxPerDoc`, and `readVersions` access.
- **Schema change (forbidden now):** enabling versions or drafts on Categories, Media or other collections (new `_v` tables), and disabling `authorship` (drops relationship paths and rows; whether that changes DDL depends on the rels storage). Also adding a second locale with localized `_status`. A comment in os config says "a locale added here later changes no schema"; not verified.
- Scheduled publish is human intent (an editor picks a time) executed by a machine. It relies on the jobs runner, so see A1.

### Gaps
- Not covered: any v4 core "workflow/approval state" (beyond draft/published) usable for four-eyes review. I found none in the types. Approval would need a custom field, which is a schema change, or a hook plus access rule on `_status`, which is config-only.

## (A6) Localization fallback, slug field, folders/hierarchy, custom admin components, Lexical input restrictions

### Takeaway
Localization fallback, the slug field's `useAsSlug`/`slugify`, custom admin components and Lexical feature restrictions are all config-only, provided the field already exists. Folders, tags and hierarchy add fields and relations, so they are **schema changes (forbidden now)**. v4 replaces the v3 `slugField()` helper with a first-class `type: 'slug'` field.

### Cited Findings
- Localization config has `fallback?: boolean` ("If false, then no requests will fallback unless a fallbackLocale is specified in the request") and per-locale `fallbackLocale?: string | string[]`. **[types]** `config/types.d.ts` L481–505. **[os]** config: `localization: { locales: [en], defaultLocale: 'en', fallback: true }`.
- v4 `SlugField` is `type: 'slug'`, with `useAsSlug?: string` (the sibling field to derive from; if omitted, it falls back to an explicit value or a unique `<singular>-<N>`) and `slugify?: Slugify` (server-side function `{ data, req, valueToSlugify }`). Helpers include `generateSlugBeforeDuplicate` and `fillEmptyLocalizedSlugs`. **[types]** `index.bundled.d.ts` ~L3272–3295; `fields/baseFields/slug/`
- Collections accept `folders?: boolean | FoldersConfig`, `tags?: boolean | TagsConfig` and `hierarchy?: boolean | HierarchyConfig`, which are mutually exclusive. Folders add a parent-folder relation (`buildParentField`, `createFolderField`) and a header button. **[types]** `collections/config/types.d.ts` L237–614; `hierarchy/`
- Lexical `LinkFeature` takes either `enabledCollections` or `disabledCollections` (mutually exclusive), plus `disableAutoLinks?: 'creationOnly' | true` and `maxDepth`. `BlocksFeature` takes `{ blocks?, inlineBlocks? }`. **[types]** `@payloadcms/richtext-lexical/dist/features/link/server/index.d.ts`, `features/blocks/server/index.d.ts`
- v4 also adds `llmInstructions` on the config, collections, globals and fields (`addLLMInstructions` builds a collection). **[types]** `index.bundled.d.ts` L580, 2601, 5371; `llm-instructions/`

### Inferences
- **Config-only (allowed):** `fallback`/`fallbackLocale`, the `slugify` function and `useAsSlug` on an existing slug field, custom `admin.components` (Field, Cell, beforeInput/afterInput, Description), and restricting the Lexical features list. Examples: links to internal docs only via `enabledCollections` with custom URLs blocked by a `validate`, `disableAutoLinks: true`, and allow-listed blocks. Lexical content is stored as JSON in one column, so feature changes do not alter DDL, though they may orphan existing nodes.
- **Schema change (forbidden now):** `folders`, `tags` or `hierarchy` on any collection; a new slug field, or converting a text slug to `type: 'slug'` if column or index attributes differ; and `llmInstructions` if it registers a new collection (inferred from `addLLMInstructions` returning a `CollectionConfig`).
- Note: a Lexical link restricted to internal docs is not a rule from these standards. It reflects ISO 25012-style data-quality goals of consistency and validity. The source for that is not fetched; see B5.

### Gaps
- Not fetched: the v4 docs pages for slug, folders and Lexical link. The claims above come from the types only.

## (B1) ISO 9241-110:2020 interaction principles

### Takeaway
The public metadata confirms that the standard gives general interaction principles and design recommendations, independent of technology, and that it was confirmed in 2025. Its normative text (principle names and clauses) could not be fetched, because iso.org and ANSI preview returned 403. The commonly cited principle names below are therefore unverified.

### Cited Findings
- The principles are "formulated in general terms (i.e. independent of situations of use, application, environment or technology)". The standard provides a framework and general design recommendations. Last reviewed and confirmed in 2025. — search summary of [ISO 9241-110:2020 page](https://www.iso.org/standard/75258.html). Direct fetch returned 403.
- A secondary summary says there are seven principal themes, including "suitability for the user's tasks" and "self-descriptiveness". — [iTeh: EN ISO 9241-110:2020](https://standards.iteh.ai/catalog/standards/cen/7cfeb7e3-9a82-44af-871c-116631d1d051/en-iso-9241-110-2020)

### Inferences
- Even without clause text, the documented intent (user control and error tolerance, as the task brief names them) maps to: automation proposes, the user can see, override and undo. In Payload terms that means:
  - **Automate fully:** slug generation (editable), default values, normalisation, autosave, and version history.
  - **Keep human:** final publish and unpublish (scheduled publish keeps human intent), destructive actions (delete, empty trash), and overriding any auto-generated value. Never silently overwrite a value the user typed; guard `beforeChange` derivations with "only if empty or unchanged by the user".
- `admin.readOnly` on machine-owned fields plus visible `admin.description` supports transparency. Hiding automation entirely conflicts with user control (inference).

### Gaps
- Exact principle names and clause numbers of ISO 9241-110:2020 are not sourced. Do not cite "controllability" or "use error robustness" as clause names until they are checked against a licensed copy.

## (B2) ISO/IEC 27001:2022 Annex A: A.5.15, A.5.3, A.8.32

### Takeaway
Access control and change management may be **enforced** automatically, through Payload access functions, hooks and versions. The **authorisation** of a change, especially publishing to production or role changes, should stay a human decision. Segregation of duties (A.5.3) implies the author should not be the sole approver.

### Cited Findings
- A.5.3 Segregation of duties: "Conflicting duties and conflicting areas of responsibility" should be separated to reduce fraud, error and bypassing of controls. It updates 2013 control 6.1.2. — [ISMS.online: 5.3](https://www.isms.online/iso-27001/annex-a-2022/5-3-segregation-of-duties-2022/) (vendor summary)
- A.8.32 Change management: changes to information processing facilities and systems should follow change management procedures (impact assessed, authorised, communicated, tested, rolled out with fallback, recorded). It replaces 2013 controls 12.1.2, 14.2.2, 14.2.3 and 14.2.4. — [ISMS.online: 8.32](https://www.isms.online/iso-27001/annex-a-2022/8-32-change-management-2022/); [UpGuard: 8.32](https://www.upguard.com/compliance/iso-27001/8-32.md) (vendor summaries)
- One vendor guide frames change approval as the point where segregation applies: who approves production changes, and is there segregation of duties? — summary from the same search; see [ISMS.online: 8.32](https://www.isms.online/iso-27001/annex-a/8-32-change-management-2022)
- A.5.15 Access control: I did not fetch a source in this pass. Only the clause number given in the task is known here.

### Inferences
- **May be automated:** enforcing roles (`access.*` functions), the audit trail (versions, `authorship.createdBy/updatedBy`, `payload_jobs_log`), validation, and running already-approved scheduled jobs. Also the `CRON_SECRET` gate on `jobs.access.run`, which os already has.
- **Needs a human decision:** granting or elevating roles, publishing to production (`_status: 'published'`), approving a schedulePublish set by someone else, and deleting content. A config-only four-eyes pattern is to deny `update` of `_status → published` when `req.user.id === doc.createdBy` (via access or `beforeChange`). Note: jobs `access` defaults let any logged-in user queue, run or cancel jobs. **[types]** Restricting that is config-only.

### Gaps
- No primary text for A.5.15, A.5.3 or A.8.32; all sources are vendor summaries. The ISO 27002:2022 guidance for 8.32 reportedly lists nine components, which I could not enumerate.

## (B3) ISO/IEC 40500 / WCAG 2.2: machine-generated alt text

### Takeaway
WCAG 1.1.1 requires a text alternative "that serves the equivalent purpose", and the right text depends on context. A machine-generated description may be *drafted* automatically, but conformance depends on whether it serves the image's purpose in that context. That judgement needs human review or confirmation. The Understanding document does not mention automatic generation.

### Cited Findings
- SC 1.1.1 (Level A): all non-text content has "a text alternative that serves the equivalent purpose". Controls and inputs need a name describing their purpose. Decorative content must be ignorable by assistive technology. — [W3C Understanding SC 1.1.1](https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html)
- The same image needs different alt text in different contexts. Examples include a photo of two leaders in a news story versus a diplomacy page, and a globe linking to "International Travel" versus "International Campuses". — [W3C Understanding SC 1.1.1](https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html)
- The Understanding page does not address automatically generated alt text. — [W3C Understanding SC 1.1.1](https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html)

### Inferences
- **Automate:** drafting an alt suggestion (for example with Workers AI) into the existing `alt` field via a job, and flagging empty alt fields. Purely decorative marking should not be automated, because whether an image is decorative is a contextual call.
- **Human confirmation:** accepting the alt text before publish. Context lives at the *usage* site, such as a Lexical upload node or block, not only on the media document. A config-only gate is a `validate` or `beforeChange` that blocks `published` when alt is empty. Tracking "AI-suggested vs. human-confirmed" status would need a new field, which is a schema change, unless it is encoded in an existing JSON or text field.

### Gaps
- No W3C statement found that explicitly permits or forbids auto-generated alt text. I did not confirm the ISO/IEC 40500:2025 publication details; the edition identifier comes from the task brief.

## (B4) GDPR consent and ISO/IEC 29184

### Takeaway
Consent itself must be a human act. It must be freely given, specific, informed and unambiguous, and the controller must be able to demonstrate it. Withdrawal must be as easy as giving consent. Solely automated decisions with legal or similarly significant effects carry a right to human intervention. Systems may automate recording, proving, expiring and honouring consent, but never grant it.

### Cited Findings
- Art. 7(1): "the controller shall be able to demonstrate" consent. Art. 7(2): the consent request must be "clearly distinguishable from the other matters" in "clear and plain language". Art. 7(3): it must be "as easy to withdraw as to give consent". — [GDPR Art. 7 (gdpr-info.eu)](https://gdpr-info.eu/art-7-gdpr/)
- Art. 22(1): "the right not to be subject to a decision based solely on automated processing" with legal or similarly significant effects. Art. 22(3): at least "the right to obtain human intervention on the part of the controller", to express a view and to contest. — [GDPR Art. 22 (gdpr-info.eu)](https://gdpr-info.eu/art-22-gdpr/)
- ISO/IEC 29184:2020 specifies controls for the content and structure of online privacy notices and for requesting consent. Its clause 5 covers notice (timing, location, form, accessibility, contents) and consent: whether it is appropriate, informed and freely given, independent of other consent, separate for necessary and optional elements, frequency, and renewal. It uses the ISO/IEC 29100 consent definition. Last confirmed in 2026. EN adoption: DIN EN ISO/IEC 29184:2023-11. — search summaries of [ISO/IEC 29184 page](https://www.iso.org/standard/70331.html) (direct fetch 403) and [DIN table of contents](https://www.din.de/de/mitwirken/normenausschuesse/nia/veroeffentlichungen/wdc-beuth:din21:325778673/toc-3177900/download); comparison with GDPR in [Pandit & Krog preprint](https://zenodo.org/records/4444926/files/preprint.pdf)
- eur-lex returned empty content for the GDPR official text. The quotes above come from gdpr-info.eu, a widely used but unofficial mirror.

### Inferences
- **Never automate:** ticking consent boxes, pre-checking optional purposes, or bundling optional and necessary consent (ISO 29184 lists "separate consent for necessary and optional elements"). Also never automate decisions with significant effect on a person (account bans, rejections) without a human review path.
- **May automate:** timestamping and versioning the notice text a person agreed to, renewal reminders through scheduled jobs, propagating withdrawal, and deleting data after withdrawal via jobs. Note: storing consent records needs a collection or fields; if none exist, that is a schema change (forbidden now).

### Gaps
- The detailed ISO/IEC 29184 requirement wording is not sourced (paywalled). Art. 4(11) and Art. 25(2) quotes were not retrieved.

## (B5) ISO 9001:2015 8.5/8.6 release, and ISO/IEC 25010 / 25012 data quality

### Takeaway
ISO 9001 8.6 requires retained documented information on release: evidence of conformity with acceptance criteria and traceability to the person or persons who authorised the release. Acceptance checks can be automated. The release authorisation must be traceable to a person, so publishing should record a human authoriser. Payload's versions plus `updatedBy` give this as config-only.

### Cited Findings
- 8.6: "The organization shall retain documented information on the release of products and services", including evidence of conformity with the acceptance criteria and "traceability to the person(s) authorizing the release". — quoted in search results from [ISMS.online: ISO 9001 clause 8.6](https://isms.online/iso-9001/clause-8-6-release-of-products-and-services) and an [ASA handout](https://www.aviationsuppliers.org/ASA/files/ccLibraryFiles/Filename/000000001626/ASA-ISO-AS-Changes-For-Distributors-Handouts-part-2.pdf) (secondary)
- The clause has no "as applicable" qualifier. — [Advisera (search result)](https://advisera.com/9001academy/wp-json/wp/v2/posts/10160)
- Clause 8.5 (production and service provision) and ISO/IEC 25010 / 25012 were not sourced in this pass.

### Inferences
- **Automate:** acceptance criteria as `validate` functions and `drafts.validate: true`, along with pre-publish link checks, alt presence and schema.org validity. This all runs in jobs or hooks (config-only).
- **Human:** the publish act, or the approval of a scheduled publish, recorded via `updatedBy` on the published version. A scheduled publish executed by the jobs runner should remain traceable to the editor who scheduled it. That editor is the authoriser; the cron is not.
- Data quality (validity, consistency, completeness, the ISO 25012 vocabulary; unsourced here) is the domain where select, relationship, `filterOptions`, slug and `beforeValidate` normalisation fully automate input standardisation without human judgement.

### Gaps
- ISO 9001 8.5 text, ISO/IEC 25010:2023 and ISO/IEC 25012 characteristics are not sourced. The task names 25010, but data quality proper is in 25012; this needs confirming.

## Summary matrix (inference; built from the cited findings above)

| Input | Payload mechanism | Schema verdict | May be fully automated? |
|---|---|---|---|
| Slug | `type:'slug'` `useAsSlug`/`slugify` on an existing field | config-only (allowed) | Yes, if still editable (9241-110 user control) |
| Normalised text/dates/locales | `beforeValidate`, `validate` | config-only | Yes (data quality) |
| Constrained choices | select/relationship `filterOptions`, existing fields | config-only (new field or `hasMany` = forbidden) | Yes |
| Derived display values | `virtual`, `join`, `ui`, `afterRead` | config-only | Yes |
| Autosave and versions | `drafts.autosave`, `maxPerDoc` | config-only (already in schema) | Yes |
| Background tasks | `jobs.tasks`, `schedule`, queues | config-only; workflows likely forbidden | Yes, running approved work |
| Publish / unpublish | `_status`, `schedulePublish` | config-only | No: human authoriser (ISO 9001 8.6, 27001 A.8.32/A.5.3) |
| Role / access grants | `access.*`, users | config-only | No: human (27001 A.5.15/A.5.3) |
| Alt text | existing `alt` + job suggestion | config-only (status flag field = forbidden) | Draft yes; acceptance human (WCAG 1.1.1 context) |
| Consent | consent records | forbidden if a new collection is needed | No: human act (GDPR Art. 7; ISO 29184) |
| Significant decisions about people | hooks / jobs | — | No: human intervention path (GDPR Art. 22) |
| Folders / tags / hierarchy | `folders`, `tags`, `hierarchy` | schema change (forbidden now) | n/a |
