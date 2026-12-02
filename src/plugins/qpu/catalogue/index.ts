// qpu-catalogue: qpu's nested catalogue (clause and module pages) and its novelties (blog posts), read from qpu's hosted MCP door and kept
// in Payload by a scheduled job, with no user input; every document it writes carries the receipt of the answer it was built from.
import type { CollectionSlug, Config, Field, Payload, Plugin } from 'payload'

import { richText } from './lexical'
import { callTool } from './mcp'

export const manifest = {
  slug: 'qpu-catalogue',
  version: '0.1.0',
  // ISO/IEC 25010 modularity, a core feature of qpu's MCP (independent toolboxes, sealed content-addressed programs): the plugin imports
  // nothing outside its folder; ISO/IEC/IEEE 15289: README.md is its description record
  standards: ['ISO/IEC 25010:2023 maintainability (modularity)', 'ISO/IEC/IEEE 42010:2022 architecture description', 'ISO/IEC 4879:2024 vocabulary'],
  schema: { fields: ['receipt (group: address, sha256, theorems) on each target collection'], jobs: ['qpuCatalogue task'] },
} as const

export type QpuCatalogueOptions = {
  /** qpu's hosted MCP door */
  url?: string
  /** the tenant's domain the catalogue is written under */
  domain?: string
  /** collections that carry a receipt */
  collections?: { pages: CollectionSlug; posts: CollectionSlug; products: CollectionSlug; tenants: CollectionSlug }
  /** the novelty theorems published as posts */
  novelties?: string[]
  /** cron the task is scheduled on; on Workers a Cron Trigger calls /api/payload-jobs/handle-schedules and /api/payload-jobs/run, since
   *  Payload's autoRun is not for serverless */
  cron?: string
}

const DEFAULTS = {
  url: 'https://qpu.uuidna.com/api/mcp',
  domain: 'qpu.uuidna.com',
  collections: { pages: 'pages', posts: 'posts', products: 'products', tenants: 'tenants' },
  novelties: ['Polynomial.prod_cyclotomic_eq_X_pow_add_one'],
  cron: '0 3 * * *',
} as const

// the receipt the answer was sealed under: read only, written by the plugin, never typed
const receiptField: Field = {
  name: 'receipt',
  type: 'group',
  admin: { position: 'sidebar', readOnly: true, description: 'The quantum receipt this document was built from.' },
  fields: [
    { name: 'address', type: 'text', index: true },
    { name: 'sha256', type: 'text' },
    { name: 'theorems', type: 'json' },
  ],
}

type Nested = { clauses: { title: string; slug: string; pages: number }[]; pages: { title: string; slug: string; parent: string; productCount: number; variantCount: number }[]; says: string }
type Theorem = { key?: string; module?: string; statement?: string; doc?: string; accepted?: boolean; says?: string }

const upsert = async (payload: Payload, collection: CollectionSlug, where: Record<string, unknown>, data: Record<string, unknown>) => {
  const found = await payload.find({ collection, where: where as never, limit: 1, depth: 0, overrideAccess: true })
  const context = { disableRevalidate: true, qpuCatalogue: true }
  if (found.docs[0]) return payload.update({ collection, id: found.docs[0].id, data: data as never, overrideAccess: true, context })
  return payload.create({ collection, data: data as never, overrideAccess: true, context })
}

export const syncCatalogue = async (payload: Payload, options: QpuCatalogueOptions = {}) => {
  const o = { ...DEFAULTS, ...options, collections: { ...DEFAULTS.collections, ...options.collections } }
  const c = o.collections
  const tenant = await upsert(payload, c.tenants, { domain: { equals: o.domain } }, { name: o.domain, domain: o.domain, slug: o.domain.split('.')[0] })

  const nested = await callTool<Nested>(o.url, 'textbook', { nested: true })
  const receipt = { address: nested.address, sha256: nested.sha256, theorems: nested.theorems }
  const page = (title: string, slug: string, description: string, parent?: string | number) => ({
    title, slug, tenant: tenant.id, _status: 'published', ...(parent ? { parent } : {}),
    hero: { type: 'lowImpact', richText: richText([title]) },
    layout: [{ blockType: 'content', columns: [{ size: 'full', richText: richText([description]) }] }],
    meta: { title, description }, receipt,
  })
  const clauseIds = new Map<string, string | number>()
  for (const clause of nested.result.clauses) {
    const description = `${clause.title}: ${clause.pages} module page(s) of qpu's catalogue, read from the Lean environment.`
    const doc = await upsert(payload, c.pages, { slug: { equals: clause.slug }, tenant: { equals: tenant.id } }, page(clause.title, clause.slug, description))
    clauseIds.set(clause.slug, doc.id)
  }
  for (const module of nested.result.pages) {
    const description = `${module.title}: ${module.productCount} theorem(s) as products and ${module.variantCount} textbook example(s) as variants.`
    await upsert(payload, c.pages, { slug: { equals: module.slug }, tenant: { equals: tenant.id } }, page(module.title, module.slug, description, clauseIds.get(module.parent)))
  }

  for (const key of o.novelties) {
    const answer = await callTool<Theorem>(o.url, 'textbook', { theorem: key })
    const t = answer.result
    const slug = key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    const description = (t.doc ?? t.statement ?? key).split('\n')[0]!.slice(0, 300)
    await upsert(payload, c.posts, { slug: { equals: slug }, tenant: { equals: tenant.id } }, {
      title: key, slug, tenant: tenant.id, _status: 'published', publishedAt: new Date().toISOString(),
      content: richText([t.doc ?? '', t.statement ?? '', t.module ? `Module: ${t.module}` : ''].filter(Boolean)),
      meta: { title: key, description },
      receipt: { address: answer.address, sha256: answer.sha256, theorems: answer.theorems },
    })
  }
  return { tenant: tenant.id, clauses: nested.result.clauses.length, pages: nested.result.pages.length, novelties: o.novelties.length }
}

export const qpuCatalogue =
  (options: QpuCatalogueOptions = {}): Plugin =>
  (config: Config): Config => {
    const o = { ...DEFAULTS, ...options, collections: { ...DEFAULTS.collections, ...options.collections } }
    const targets = new Set<string>([o.collections.pages, o.collections.posts, o.collections.products])
    return {
      ...config,
      collections: config.collections?.map((col) => (targets.has(col.slug) ? { ...col, fields: [...col.fields, receiptField] } : col)),
      jobs: {
        ...config.jobs,
        tasks: [
          ...(config.jobs?.tasks ?? []),
          {
            slug: 'qpuCatalogue',
            label: 'qpu catalogue',
            outputSchema: [
              { name: 'clauses', type: 'number' },
              { name: 'pages', type: 'number' },
              { name: 'novelties', type: 'number' },
            ],
            schedule: [{ cron: o.cron, queue: 'qpu' }],
            handler: async ({ req }) => {
              const { clauses, pages, novelties } = await syncCatalogue(req.payload, options)
              return { output: { clauses, pages, novelties } }
            },
          },
        ],
      },
    }
  }
