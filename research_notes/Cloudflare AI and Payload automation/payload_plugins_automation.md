# Official Payload CMS plugins: automation and input standardisation (Payload 4.0.0-beta.12)

Method: I read the installed v4.0.0-beta.12 packages under `/Users/ceci/github/uuidna/os/node_modules/@payloadcms/*/dist`. All 14 in-scope packages are at `4.0.0-beta.12`. I also read the official v3 plugin docs and the v4 migration guide (https://payloadcms.com/docs/v4/migration-guide/v4.md). To judge "schema change" against the frozen schema, I compared each option with the current snapshot `/Users/ceci/github/uuidna/os/src/migrations/20261202_113808_schema.json` (D1/SQLite, 202 tables) and with the live plugin config `/Users/ceci/github/uuidna/os/src/plugins/index.ts`. Every in-scope plugin is already registered there, and storage-r2 and Resend are set in `src/payload.config.ts`. Below, "NM" means `/Users/ceci/github/uuidna/os/node_modules/@payloadcms`.

## Key question 1: per plugin, what can be standardised or filled automatically, through which option, and does it add schema?

### Takeaway
Every official plugin creates its collections and fields when it is registered, so the schema impact is already baked into the frozen snapshot. Most automation that remains is config-only: field and collection hooks, `defaultValue`, `validate`, `filterOptions`, plugin callbacks (`beforeSync`, `beforeEmail`, `generate*`, `skipSync`, export/import `hooks`), and Payload jobs/`schedule`. The options that would add schema now are:
- redirects `redirectTypes`
- extra ecommerce currencies (they add `priceIn<CODE>` columns)
- turning on ecommerce variants or inventory where they are off
- form-builder `uploadCollections`
- any new field added through `fields`/`overrides`
- converting text into a relationship or upload reference.

On D1/SQLite, a single-value `select` is stored as a plain `text` column, and the snapshot has no enums or CHECK constraints. So changing options, or turning a single-value text input into a select, is very likely DDL-neutral. A `hasMany` select or a relationship is not.

### Cited Findings

**Cross-cutting: how D1/SQLite stores enums (this decides "config-only" for select conversions)**
- The Payload drizzle SQLite builder maps an `enum` column to `text(column.name, { enum: column.options })`. `text`, `email`, `textarea` and `slug` fields become `varchar`, which SQLite also stores as text. — `NM/../.pnpm/@payloadcms+drizzle@4.0.0-beta.12_*/node_modules/@payloadcms/drizzle/dist/sqlite/schema/buildDrizzleTable.js` lines 20-28; `.../drizzle/dist/schema/traverseFields.js` lines 501-509
- A `select` with `hasMany: true` creates a separate `<table>_<field>` table with `order`/`parent` columns, which is a schema change. — `.../drizzle/dist/schema/traverseFields.js` lines 612-680
- The frozen snapshot has `"enums": {}`. `addresses.country` is `{type: 'text', notNull: true}`, and `addresses` has no `checkConstraints`, even though the plugin renders `country` as a `select`. — `/Users/ceci/github/uuidna/os/src/migrations/20261202_113808_schema.json`
- The v4 migration guide says SQL projects (Postgres, SQLite, D1) must run `payload migrate:create` and review the output after any config change that touches the schema. — https://payloadcms.com/docs/v4/migration-guide/v4.md

**plugin-seo**
- Options: `collections`, `globals`, `uploadsCollection`, `fields` (FieldsOverride receiving `defaultFields`), `generateTitle`, `generateDescription`, `generateImage`, `generateURL`, `interfaceName`, `tabbedUI`. — `NM/plugin-seo/dist/types.d.ts`
- The plugin adds a `meta` group with `title` (text, localized), `description` (textarea), `image` (upload to `uploadsCollection`, only when `uploadsCollection` is set), and `overview`/`preview`, which are `type: 'ui'` and store nothing. — `NM/plugin-seo/dist/index.js` lines 1-50; `NM/plugin-seo/dist/fields/*/index.js`
- The `generate*` functions run only behind REST endpoints (`/plugin-seo/generate-title`, `-description`, `-url`, `-image`). These are called from the admin field component when the editor clicks "auto-generate" (`regenerateTitle` → `fetch(endpoint)` → `setValue`). They do not run on save. — `NM/plugin-seo/dist/index.js` (endpoints block); `NM/plugin-seo/dist/fields/MetaTitle/MetaTitleComponent.js` lines 23-52; docs: "When clicked, this plugin will execute your own custom functions" — https://payloadcms.com/docs/plugins/seo
- The docs say nothing about auto-filling on save. — https://payloadcms.com/docs/plugins/seo
- Default length rules: title 50-60 characters, description 100-150 characters. These are UI indicators, overridable through `minLength`/`maxLength` on the direct-use fields. — `NM/plugin-seo/dist/defaults.js`; https://payloadcms.com/docs/plugins/seo
- In v4 the generate endpoints check document or global access before calling your function (`authorizeGenerateTarget` using `findByID` with `overrideAccess: false`, or `executeAccess` for create). — `NM/plugin-seo/dist/index.js` lines 60-140
- Current project: `generateTitle` and `generateURL` are configured. `generateDescription` and `generateImage` are not. — `/Users/ceci/github/uuidna/os/src/plugins/index.ts` lines 40-81

**plugin-nested-docs**
- Options: `collections`, `generateLabel(docs, currentDoc, collection, req)`, `generateURL(...)`, `breadcrumbsFieldSlug`, `parentFieldSlug`. — `NM/plugin-nested-docs/dist/types.d.ts`
- Adds `parent` (relationship to the same collection, `maxDepth: 1`, sidebar, `filterOptions` set by the plugin) and `breadcrumbs` (localized array of `doc` relationship, `url` text and `label` text, `admin.readOnly`). — `NM/plugin-nested-docs/dist/fields/parent.js`, `breadcrumbs.js`; `NM/plugin-nested-docs/dist/index.js` lines 20-48
- Breadcrumbs are filled with no user input by hooks: `populateBreadcrumbsBeforeChange` (beforeChange), `resaveChildren` (afterChange, which cascades to descendants) and `resaveSelfAfterCreate`. — `NM/plugin-nested-docs/dist/hooks/`; `NM/plugin-nested-docs/dist/index.js` lines 38-48
- The only user input is `parent`, which is already a reference. The default `filterOptions` keep a document from choosing itself or a descendant. — `NM/plugin-nested-docs/dist/index.js` lines 23-29; `fields/parentFilterOptions.js`

**plugin-redirects**
- Options: `collections`, `overrides` (`fields` FieldsOverride plus any collection config), `redirectTypeFieldOverride` (Partial SelectField), `redirectTypes` (subset of `'301'|'302'|'303'|'307'|'308'`). — `NM/plugin-redirects/dist/types.d.ts`; `NM/plugin-redirects/dist/redirectTypes.js`
- Default fields:
  - `from`: text, required, unique, indexed.
  - `to.type`: radio, `reference` or `custom`, default `reference`.
  - `to.reference`: relationship to `collections`.
  - `to.url`: text, shown when `custom`.
  - The `type` select is added only when `redirectTypes` is set.
  — `NM/plugin-redirects/dist/index.js`
- The plugin has no automatic redirect creation. No hook creates a redirect when a slug changes. — `NM/plugin-redirects/dist/index.js` (the plugin only appends a collection)
- In v4, authorship is on by default for this plugin's collection, so it gains `createdBy`/`updatedBy`. Opt out with `overrides: { authorship: false }`. — https://payloadcms.com/docs/v4/migration-guide/v4.md
- Frozen schema: the `redirects` columns are `from, to_type, to_url, tenant_id, created_at, updated_at, id`. There is no `type` column. — `/Users/ceci/github/uuidna/os/src/migrations/20261202_113808_schema.json`

**plugin-search**
- Options:
  - `beforeSync({collectionSlug, originalDoc, payload, req, searchDoc})`
  - `collections`
  - `defaultPriorities` (number or `(doc) => number` per collection)
  - `deleteDrafts` (default true)
  - `syncDrafts` (default false)
  - `localize`
  - `reindexBatchSize` (default 50)
  - `searchOverrides`
  - `skipSync({collectionSlug, doc, locale, req})`
  — `NM/plugin-search/dist/types.d.ts`
- The search collection has `title` (readOnly), `priority` (number), `doc` (polymorphic relationship, readOnly, required, indexed) and `docUrl` (ui). Create access is `false`. A `POST /reindex` endpoint and a ReindexButton list action are added. Authorship and versions are off by default. — `NM/plugin-search/dist/Search/index.js`
- Indexing is fully automatic through the `syncWithSearch` (afterChange) and `deleteFromSearch` (beforeDelete) hooks. — `NM/plugin-search/dist/Search/hooks/`
- v4 changes:
  - The `<ConfigType>` type parameter is removed.
  - `skipSync` receives `TypedLocale | undefined`.
  - With localization on, the plugin refetches the doc without explicit depth before `beforeSync`.
  - `apiBasePath` is removed.
  — https://payloadcms.com/docs/v4/migration-guide/v4.md
- Frozen schema: `search` has `priority` and `tenant_id`. The project adds `searchFields` through `searchOverrides`. — schema snapshot; `/Users/ceci/github/uuidna/os/src/plugins/index.ts` lines 93-96

**plugin-form-builder**
- Options: `beforeEmail(emails, beforeChangeParams)`, `defaultToEmail`, `fields` (enable or override each block: checkbox, country, date, email, message, number, payment, select, state, text, textarea, upload), `formOverrides`, `formSubmissionOverrides`, `handlePayment`, `redirectRelationships`, `uploadCollections`. — `NM/plugin-form-builder/dist/types.d.ts`
- The `select` and `radio` blocks carry an author-defined `options` array of `{label, value}`. The `email`, `state` and `country` blocks store only name, label, width, required and defaultValue. They have no option list and no format rule. — `NM/plugin-form-builder/dist/types.d.ts`; `NM/plugin-form-builder/dist/collections/Forms/fields.js` lines 371-460
- The docs say country and state "map to a select input on your front-end", rendered by your own UI, and that email maps to a text input with type email. No server validation is documented. — https://payloadcms.com/docs/plugins/form-builder
- The forms collection's email settings `emailTo`, `cc`, `bcc`, `replyTo` and `emailFrom` are free `text` fields with placeholders only. `subject` is text, default "You've received a new message.". — `NM/plugin-form-builder/dist/collections/Forms/index.js` lines 185-262
- The `sendEmail` hook resolves the recipient as `emailTo || defaultToEmail || payload.email.defaultFromAddress` and substitutes `{{field}}` variables with `replaceDoubleCurlys`. — `NM/plugin-form-builder/dist/collections/FormSubmissions/hooks/sendEmail.js` lines 26-28
- `submissionData[].value` is a `textarea`. Its `validate` only checks that the value is defined. The source has a TODO saying per-type validation "might need to do all validation in a `beforeValidate` collection hook". — `NM/plugin-form-builder/dist/collections/FormSubmissions/index.js` lines 36-66
- The redirect after submit is `redirect.type` (`custom` or `reference`), with a relationship to the collections in `redirectRelationships`. — `NM/plugin-form-builder/dist/types.d.ts` (`Redirect`); https://payloadcms.com/docs/plugins/form-builder
- Upload blocks validate MIME types and file size on the server. This needs `uploadCollections` and adds a `submissionUploads` array. — `NM/plugin-form-builder/dist/collections/FormSubmissions/index.js` lines 66+; https://payloadcms.com/docs/plugins/form-builder
- In v4, forms and form-submissions gain `createdBy`/`updatedBy` unless authorship is set to `false`. — https://payloadcms.com/docs/v4/migration-guide/v4.md

**plugin-ecommerce**
- Top-level options: `access`, `addresses` (`addressesCollectionOverride`, `addressFields`, `supportedCountries: {label, value /* ISO 3166-1 alpha-2 */}[]`), `carts` (`allowGuestCarts`, `cartItemMatcher`, `cartsCollectionOverride`), `currencies` (`defaultCurrency`, `supportedCurrencies: Currency[]`), `customers.slug`, `inventory` (`fieldName`), `orders`, `payments` (`paymentMethods`, `productsQuery`, `variantsQuery`), `products` (`productsCollectionOverride`, `validation`, `variants`: `variantsCollectionOverride`, `variantTypesCollectionOverride`, `variantOptionsCollectionOverride`), `slugMap`, `transactions`. — `NM/plugin-ecommerce/dist/types/index.d.ts`
- `Currency` = `{ code /* ISO 4217 */, decimals, label, symbol, symbolDisplay?: 'code'|'symbol' }`. The package ships only `USD`, `EUR` and `GBP` constants. — `NM/plugin-ecommerce/dist/types/index.d.ts`; `NM/plugin-ecommerce/dist/currencies/index.js`
- The `currency` field is a `select` whose options come from `supportedCurrencies`. Its `defaultValue` is `defaultCurrency`, or the single currency when only one is supported. — `NM/plugin-ecommerce/dist/fields/currencyField.js`
- Prices: each supported currency generates `priceIn<CODE>Enabled` (checkbox) and `priceIn<CODE>` (number). — `NM/plugin-ecommerce/dist/fields/pricesField.js`
- Frozen schema: `products` has only `price_in_u_s_d` and `price_in_u_s_d_enabled`. — schema snapshot
- The status field is a `select`: pending, processing, succeeded, failed, cancelled, expired, refunded. Default is `pending`. — `NM/plugin-ecommerce/dist/fields/statusField.js`
- `inventory` is a number, default 0, `min: 0`. — `NM/plugin-ecommerce/dist/fields/inventoryField.js`
- Address fields: `title`, `firstName`, `lastName`, `company`, `addressLine1`, `addressLine2`, `city`, `state`, `postalCode` and `phone` are all `text`. `country` is defined as text, then replaced by a `select` of `supportedCountries` (default `defaultCountries`, 40 entries), with `defaultValue` when only one country is supported. — `NM/plugin-ecommerce/dist/collections/addresses/defaultAddressFields.js`; `createAddressesCollection.js` lines 5-30; `defaultCountries.js`
- Automatic fill: the addresses `beforeChange` hook sets `data.customer = req.user.id` when `access.isCustomer` (or the deprecated `customerOnlyFieldAccess`) is true. — `NM/plugin-ecommerce/dist/collections/addresses/hooks/beforeChange.js`
- `access.customerOnlyFieldAccess` is marked "@deprecated Will be removed in v4. Use `isCustomer` instead". The project still passes it. — `NM/plugin-ecommerce/dist/types/index.d.ts`; `/Users/ceci/github/uuidna/os/src/plugins/index.ts` line 99
- Payment adapters implement `initiatePayment` and `confirmOrder`. In v4, `confirmOrder` receives `finalizeOrder`, which "atomically claims the transaction, creates or finds its canonical order, and applies cart and inventory side effects". Adapters must call it exactly once. — `NM/plugin-ecommerce/dist/types/index.d.ts`; https://payloadcms.com/docs/v4/migration-guide/v4.md
- In v4, all ecommerce collections opt out of authorship. `ClientUserWithCart` becomes `UserWithCart`. PostgreSQL needs `processing` added to the transaction status enum; SQLite stores enums as text, see above. — https://payloadcms.com/docs/v4/migration-guide/v4.md

**plugin-stripe**
- Options: `stripeSecretKey`, `stripeWebhooksEndpointSecret`, `isTestKey`, `logs`, `rest` (`{allowedMethods, access}`), `sync: {collection, stripeResourceType: 'customers'|'products', stripeResourceTypeSingular, fields: {fieldPath, stripeProperty}[]}[]`, and `webhooks` (one handler or a map keyed by event name). — `NM/plugin-stripe/dist/types.d.ts`
- On synced collections it adds `stripeID` and `skipSync` fields. It mirrors writes automatically through the `createNewInStripe`, `syncExistingWithStripe` and `deleteFromStripe` hooks, and handles inbound created, updated and deleted events at `POST /api/stripe/webhooks`. — `NM/plugin-stripe/dist/fields/getFields.js`; `NM/plugin-stripe/dist/hooks/`; `NM/plugin-stripe/dist/webhooks/`; `NM/plugin-stripe/dist/index.js` lines 36-50
- In v4, `rest: true` is rejected. `rest` must list exact `allowedMethods` (no wildcards), and omitting `rest` disables the proxy. — https://payloadcms.com/docs/v4/migration-guide/v4.md
- Frozen schema: `products` already has `stripe_i_d` and `skip_sync`. — schema snapshot

**plugin-multi-tenant**
- Options:
  - `collections[slug]`: `accessResultOverride`, `customTenantField`, `isGlobal`, `tenantFieldOverrides`, `useBaseFilter`, `useTenantAccess`
  - `cleanupAfterTenantDelete` (default true)
  - `debug`, `enabled`, `i18n`
  - `tenantField`, `tenantsArrayField` (`arrayFieldName`, `arrayTenantFieldName`, `includeDefaultField`, `rowFields`, access)
  - `tenantsSlug`, `userHasAccessToAllTenants`, `usersAccessResultOverride`
  - `useTenantsCollectionAccess`, `useTenantsListFilter`, `useUsersTenantFilter`
  — `NM/plugin-multi-tenant/dist/types.d.ts`
- Automatic tenant assignment: the tenant field's `defaultValue` is async. It reads the selected tenant from the cookie (`getTenantFromCookie`), falls back to the user's tenants, and is `index: true`. A custom `validate` stands in for `required`; the source notes "TODO: V4 - replace validation with required: true". The tenant selector in the nav sets that cookie. — `NM/plugin-multi-tenant/dist/fields/tenantField/index.js` lines 3, 13-19, 70-152
- In v4 the `<ConfigType>` parameter is removed, and `userHasAccessToAllTenants` receives the generated `User` type. — https://payloadcms.com/docs/v4/migration-guide/v4.md

**plugin-import-export**
- Per-collection `export`: `batchSize`, `disableDownload`, `disableJobsQueue`, `disableSave`, `format: 'csv'|'json'` (forces the format and hides the dropdown), `hooks.before`/`hooks.after` (per batch), `limit`, `overrideCollection`. — `NM/plugin-import-export/dist/types.d.ts`
- Per-collection `import`: `batchSize`, `defaultVersionStatus`, `disableJobsQueue`, `hooks.before`/`after`, `limit`, `overrideCollection`. — `NM/plugin-import-export/dist/types.d.ts`
- Global options: `batchSize`, `debug`, `defaultVersionStatus`, `exportLimit`, `importLimit`, `overrideExportCollection`, `overrideImportCollection`. — `NM/plugin-import-export/dist/types.d.ts`
- Field-level hooks: `FieldBeforeExportHook` and `FieldBeforeImportHook` (`type: 'beforeExport'|'beforeImport'`) can normalise values in both directions. — `NM/plugin-import-export/dist/types.d.ts`
- The plugin has no built-in schedule. It creates `exports` and `imports` upload collections, and on create queues the job tasks `createCollectionExport` and `createCollectionImport` through `req.payload.jobs.queue`. — `NM/plugin-import-export/dist/export/getExportCollection.js` line 140; `NM/plugin-import-export/dist/import/getImportCollection.js` line 290; `NM/plugin-import-export/dist/export/getCreateExportCollectionTask.js`
- Payload's own jobs layer schedules work: `jobs.autoRun[].cron` and the task or workflow `schedule.cron`. In v4, cron strict mode is the default and only `*/N` and `start-end/N` stepping is valid. — https://payloadcms.com/docs/v4/migration-guide/v4.md
- v4 changes: `toCSV`/`fromCSV` in `custom['plugin-import-export']` are replaced by `hooks.beforeExport`/`beforeImport`. `row` becomes `siblingData`, `doc` becomes `data`, a `format` argument is added, and the codemod is `migrate-import-export-hooks`. — https://payloadcms.com/docs/v4/migration-guide/v4.md

**plugin-mcp**
- v4 options: `access`, `collections[slug]` (`description`, `overrideResponse`, `tools` map), `globals`, `disabled`, `hooks.afterToolCall[]`, `mcp` (`maxRequestBodySize` default 4 MiB, `serverOptions`, `verboseLogs`), `oauth` (`{type:'builtin'}` by default, `'external'` with `authorizationServers`, or `false`), `overrideGetAuthorizedMCP`, `prompts`, `resources`, `tools`. Tool `input` is JSON Schema 2020-12 or a Standard Schema (Zod, Valibot). — `NM/plugin-mcp/dist/types.d.ts`
- v4 removes the `payload-mcp-api-keys` collection, `userCollection` and `overrideApiKeyCollection`; use `auth.useAPIKey` on an auth collection instead. Also removed or changed:
  - `collections[].enabled` is gone. Everything is exposed by default, so turn operations off with `tools` keys.
  - Custom tools use `defineTool`.
  - `parameters` becomes `input`.
  - `overrideAuth` becomes `overrideGetAuthorizedMCP`.
  - Requests over 4 MiB return 413.
  — https://payloadcms.com/docs/v4/migration-guide/v4.md; the v3 docs still describe the API Keys collection and `overrideApiKeyCollection` — https://payloadcms.com/docs/plugins/mcp
- MCP "now uses the `jsonSchema` definitions for runtime validation". In other words, select options and required rules are enforced on agent writes. — https://payloadcms.com/docs/v4/migration-guide/v4.md
- Current project: collections are exposed with `tools: READ_ONLY`. — `/Users/ceci/github/uuidna/os/src/plugins/index.ts` lines 138-141

**plugin-sentry**
- Options: `enabled`, `options.captureErrors` (default 500 only), `options.context(args)`, `options.debug`, and the Sentry instance. It hooks `afterError`, adds no fields and standardises no inputs. — `NM/plugin-sentry/dist/types.d.ts`

**storage-r2 (with plugin-cloud-storage)**
- Options: `bucket`, `clientUploads`, `collections` (per-collection options or `true`), `copyCredentials`, `enabled`, `useCompositePrefixes`. — `NM/storage-r2/dist/index.d.ts`
- It adds hidden, read-only `url`, `prefix` and `_objectKey` fields, plus URL `afterRead` and `beforeChange` hooks. — `NM/plugin-cloud-storage/dist/fields/getFields.js` lines 1-50
- v4 changes:
  - Adapters move to the top-level `storage` key.
  - `alwaysInsertFields` is removed; `prefix` is always added.
  - Upload tables gain `prefix`, `original`, `_objectKey`, `_transforms` and `_stored`.
  - `initClientUploads` is replaced by `uploadInstructions`.
  — https://payloadcms.com/docs/v4/migration-guide/v4.md
- The project already uses `storage: [r2Storage(...)]`, and these columns exist in the snapshot (for example `exports.original__objectkey`). — `/Users/ceci/github/uuidna/os/src/payload.config.ts` line 93; schema snapshot

**email-resend**
- Options: `apiKey`, `defaultFromAddress`, `defaultFromName`, `overrideRecipientAddress` (redirects all mail, for testing). Exports a `Tag` type: ASCII letters, digits, `_` and `-`, up to 256 characters. It adds no schema. — `NM/email-resend/dist/index.d.ts`

### Inferences
- Config-only (allowed): the recommendations below.
  - SEO: use field-level `beforeChange` hooks through `seoPlugin({ fields: ({defaultFields}) => defaultFields.map(f => ...hooks...) })` to fill `meta.title`, `meta.description`, `meta.image` and the canonical URL on save when they are empty, reusing the same `generateTitle`/`generateURL` functions. Also add `generateDescription` and `generateImage` for the button. Overriding fields with only `hooks`, `validate` or `admin` keeps the same columns.
  - Redirects: no official automatic redirect exists. A collection `afterChange` hook on pages, posts and products that writes a `redirects` doc (`to.type: 'reference'`) when `slug` changes is config-only, because it writes to existing columns. This is the gap a small custom plugin or project hook would fill.
  - Search: `beforeSync` (derive title and extra fields), `defaultPriorities` (per collection, number or function), `skipSync` (per tenant or locale), `syncDrafts`/`deleteDrafts` and `reindexBatchSize` are all config-only. Reindex can run from a scheduled Payload job that POSTs to `/api/search/reindex`, or through the local API, which is also config-only.
  - Form-builder:
    - Add `validate` to `emailTo`, `cc`, `bcc`, `replyTo` and `emailFrom` through `formOverrides.fields`. These remain text columns.
    - Set `defaultToEmail`, and use `beforeEmail` for templating.
    - Add a `beforeValidate` hook on form-submissions through `formSubmissionOverrides.hooks` that checks each `submissionData` value against its block type: email format, country in the ISO 3166-1 list, select value in its options. This closes the TODO in the source.
    - Pass the country and state lists to the frontend renderer. The country list can come from ecommerce's exported `defaultCountries`.
  - Ecommerce:
    - Change `addresses.supportedCountries` options. In SQLite this is a text column, so no DDL is expected.
    - Use `products.validation` for stock and currency checks, and `carts.cartItemMatcher`.
    - Switch `access.customerOnlyFieldAccess` to `isCustomer`, which is what drives automatic customer assignment.
    - Use `currencies.defaultCurrency` with the existing USD.
  - Multi-tenant: automatic assignment already works through the cookie default. `tenantFieldOverrides` with `admin.hidden` and `userHasAccessToAllTenants` are config-only.
  - Import-export: force `format` per collection, use `hooks.before` and field `beforeImport` hooks to normalise imported values (ISO codes, references by slug to ID), and automate with a Payload task scheduled by `schedule.cron` that creates an `exports` doc, which queues `createCollectionExport`. All config-only, because the `exports`/`imports` tables already exist.
  - MCP: tool `access`, `tools` maps, `hooks.afterToolCall` and custom `tools` with JSON Schema `input` enums are config-only.
- Schema changes (forbidden now):
  - Redirects: setting `redirectTypes` would add a `type` column to `redirects`, which the snapshot lacks.
  - Ecommerce: adding EUR, GBP or any currency to `supportedCurrencies` adds `price_in_<code>` and `..._enabled` columns on products and variants. Turning on variants or inventory where they are off, or adding an address `title` select, also changes the schema.
  - Form-builder: setting `uploadCollections` adds the `submissionUploads` array table, and adding a `payment` block (currently `payment: false`) adds tables.
  - Form-builder text to reference: turning `redirect.url`, `emailTo` or similar into relationships, or making any select `hasMany`, changes the schema.
  - Any new named field added through `fields`, `overrides` or `*CollectionOverride` changes the schema.
  - Toggling authorship on collections that currently opt out (or the reverse) changes the schema.
- Turning a single-value text input into a single `select` on D1 is probably DDL-neutral: same `text` column, and the snapshot records no enums. It still changes the generated types and can conflict with legacy values. Treat it as "config-only (allowed) if `payload migrate:create` produces an empty migration". That check is required before landing, because the snapshot does change the field's description.

### Gaps
- I did not run `payload migrate:create` to prove that a text-to-select conversion or a `supportedCountries` change yields an empty migration on D1. The conclusion comes from reading the drizzle SQLite builder and the snapshot, not from a run.
- The v4 per-plugin docs pages for SEO, nested-docs, form-builder and multi-tenant were not fetched separately. The v3 pages were used where the installed v4 source showed no difference.
- I did not confirm whether `/api/search/reindex` needs an authenticated user when called from a job (see the `generateReindexHandler` source).

## Key question 2: which defaults leave free-text inputs that could be enums or references?

### Takeaway
The free-text hot spots are:
- form-builder email recipients (`emailTo`, `cc`, `bcc`, `replyTo`, `emailFrom`) and all submission values, stored as `textarea`
- form-builder email, state and country blocks, which have no options or format
- ecommerce address `state`, `postalCode`, `phone`, `title` and the snapshot's text-typed `country` column
- redirects `from` and `to.url`
- search `title` and SEO `meta.title`/`meta.description`, both derivable
- Stripe IDs, which are server-filled.

Most can be validated or derived through hooks with no schema change. Only conversions to relationships or hasMany need schema.

### Cited Findings
- Form-builder email settings are plain `text` with placeholders and no validate function. — `NM/plugin-form-builder/dist/collections/Forms/index.js` lines 185-262
- Form-builder `submissionData.value` is a `textarea` with only a defined-check, and a TODO about per-type validation. — `NM/plugin-form-builder/dist/collections/FormSubmissions/index.js` lines 36-66
- Form-builder `state` and `country` blocks have no `options`. The docs leave the option list to frontend UI. — `NM/plugin-form-builder/dist/collections/Forms/fields.js` lines 401-460; https://payloadcms.com/docs/plugins/form-builder
- Ecommerce address `state`, `postalCode`, `phone`, `company`, `city` and the address lines are `text`. Only `country` becomes a select. — `NM/plugin-ecommerce/dist/collections/addresses/defaultAddressFields.js`; `createAddressesCollection.js` lines 21-30
- Transactions copy the billing address as text columns (`billing_address_country`, `billing_address_state`, and so on). — schema snapshot (`transactions` columns)
- The ecommerce `currency` is already a select bound to ISO 4217 codes from config. `status` is already a select. — `NM/plugin-ecommerce/dist/fields/currencyField.js`, `statusField.js`
- Redirects `from` is free text (unique). `to.url` is free text when `to.type` is `custom`. The redirect `type` select is absent unless `redirectTypes` is set. — `NM/plugin-redirects/dist/index.js`
- The SEO `meta.title` text and `meta.description` textarea are typed by hand unless the editor clicks generate. — `NM/plugin-seo/dist/fields/*`; https://payloadcms.com/docs/plugins/seo
- Nested-docs breadcrumb `url` and `label` are text but filled by hooks (readOnly). — `NM/plugin-nested-docs/dist/fields/breadcrumbs.js`; `hooks/`
- The Stripe plugin's `stripeID` is text and filled by sync hooks. — `NM/plugin-stripe/dist/fields/getFields.js`

### Inferences
- Config-only (allowed):
  - Add a `validate` function (RFC 5322 or a simple email regex, or the `"Name" <addr>` form the placeholder suggests) to the form email fields. A value may also be a `{{field}}` variable, so the validator must accept that template form.
  - Validate the address `state` against ISO 3166-2 subdivisions of the chosen `country` and `postalCode` per country, using `validate` or `beforeValidate` on `addressFields`. Hooks or validate only; no new fields.
  - Validate redirects `from` (must start with `/`, no host) and `to.url` (absolute URL or path) through `overrides.fields` adding `validate`.
  - Use `beforeChange` hooks to make SEO title and description derived (filled when empty).
  - Add `admin.components` to render country and state pickers for the free-text address `state`. This is UI only.
- Schema change (forbidden now):
  - Turning form `emailTo` into a relationship to users or a recipients collection.
  - Adding a redirect `type` select (needs `redirectTypes`).
  - Making a form select `hasMany`.
  - Adding an ISO 3166-2 `state` select is single-value, so on SQLite it is likely DDL-neutral; it needs the same `migrate:create` check as above.
- No official package validates form-builder submissions per block type. This is the strongest case for a small custom plugin or project-level hook set ("submission-validation").

### Gaps
- I found no official list of ISO 3166-2 subdivisions or postal-code rules in any Payload package. A dataset would need to come from elsewhere, for example the CLDR data the project's qpu standards toolbox mentions. I did not verify that.

## Key question 3: known v4 beta changes to these plugins

### Takeaway
v4 changes are:
- plugin registration (`definePlugin` with a required `slug` and an `options` argument)
- authorship on by default for redirects and form-builder, off for search, ecommerce and payload-cloud
- MCP rebuilt around OAuth and `auth.useAPIKey`, with the API-keys collection removed
- Stripe `rest` allow-listing
- ecommerce `finalizeOrder`
- import-export field hooks renamed
- search `apiBasePath` removed
- storage adapters moved to the top-level `storage` key, with extra upload columns.

The migration guide names no changes for SEO, nested-docs, Sentry or Resend.

### Cited Findings
- `definePlugin`: `slug` is required on every call and options move to a named `options` argument. The installed plugins use `definePlugin({ slug: '@payloadcms/plugin-…', plugin: ({ config, options }) => … })`. — https://payloadcms.com/docs/v4/migration-guide/v4.md; `NM/plugin-redirects/dist/index.js`; `NM/plugin-seo/dist/index.js`
- Authorship: redirects, form-builder and import-export collections gain `createdBy`/`updatedBy` (rows in `_rels`), and SQL needs a migration or an `authorship: false` override. Search, ecommerce and payload-cloud opt out. — https://payloadcms.com/docs/v4/migration-guide/v4.md; `NM/plugin-search/dist/Search/index.js` (`authorship: … ?? false`)
- Versions by default: collections without an explicit `versions` setting get a `_<slug>_versions` table. The search plugin sets `versions: false` by default. — https://payloadcms.com/docs/v4/migration-guide/v4.md; `NM/plugin-search/dist/Search/index.js`
- Search: the `<ConfigType>` parameter and `apiBasePath` are removed, `skipSync` takes `TypedLocale | undefined`, and the `beforeSync` refetch depth changed under localization. — https://payloadcms.com/docs/v4/migration-guide/v4.md
- Ecommerce: no authorship, `ClientUserWithCart` becomes `UserWithCart`, `finalizeOrder` for adapters, and the Postgres enum gains `processing`. — https://payloadcms.com/docs/v4/migration-guide/v4.md; `NM/plugin-ecommerce/dist/types/index.d.ts`
- Stripe: `rest: true` is rejected, and `allowedMethods` requires exact method names. — https://payloadcms.com/docs/v4/migration-guide/v4.md
- Multi-tenant: the type parameter is removed and `userHasAccessToAllTenants(User)`. The source still carries the TODO to switch the tenant field to `required: true` "in V4". — https://payloadcms.com/docs/v4/migration-guide/v4.md; `NM/plugin-multi-tenant/dist/fields/tenantField/index.js` lines 143, 152
- Import-export: `toCSV`/`fromCSV` become `hooks.beforeExport`/`beforeImport`, with the argument renames, and the codemod is `migrate-import-export-hooks`. — https://payloadcms.com/docs/v4/migration-guide/v4.md
- MCP: `payload-mcp-api-keys` is removed (use `auth.useAPIKey`), along with the other changes listed under Key question 1. — https://payloadcms.com/docs/v4/migration-guide/v4.md; `NM/plugin-mcp/dist/types.d.ts`
- Cloud storage and R2: the changes listed under Key question 1. — https://payloadcms.com/docs/v4/migration-guide/v4.md
- Jobs: cron strict mode by default, task handlers cannot return `state`, and `processingUntil` replaces `processing`. This affects any scheduled automation built on import-export or search reindex. — https://payloadcms.com/docs/v4/migration-guide/v4.md
- Payload's versioning policy makes no compatibility promises between beta builds. — https://payloadcms.com/docs/v4/migration-guide/versioning.md (from search results)

### Inferences
- The frozen snapshot already includes the v4 upload columns and the MCP-key removal (no `payload-mcp-api-keys` table appears). The beta.12 migrations therefore look applied, and none of the v4 plugin changes forces further schema work, provided no authorship or versions toggles change.
- The deprecated ecommerce `customerOnlyFieldAccess` is still accepted in beta.12 but flagged for removal. Moving to `isCustomer` is a config-only, forward-compatible fix.

### Gaps
- No beta-by-beta changelog for plugins between 4.0.0-beta.1 and beta.12 was retrieved. The GitHub releases page was not fetched, so changes made after the migration guide was written may be missing.
- The migration guide does not cover SEO, nested-docs, Sentry or Resend. "No change" for those is inferred from the guide's silence plus reading the installed source, not stated explicitly.
