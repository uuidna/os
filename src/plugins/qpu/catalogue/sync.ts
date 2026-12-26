// The catalogue sync: qpu read over its MCP door, os written through a Client: @payloadcms/sdk over Payload's REST API for programs, or
// @payloadcms/plugin-mcp's tools for agents. Either way the admin whose API key signs the calls is the user, so every collection's access
// and validation apply. Records are found by their slug or value first, so a run repeated changes nothing it already holds.
import type { PayloadSDK } from '@payloadcms/sdk'

import { richText } from './lexical'
import { attribution, callLicensed, callTool, type Door, listTools } from './mcp'
import { verifyAll } from '../verify/index'

/** What the sync needs of os: find one id, create, update. */
export type Client = {
  find: (collection: string, where: Record<string, unknown>) => Promise<string | undefined>
  create: (collection: string, data: Record<string, unknown>) => Promise<string>
  update: (collection: string, id: string, data: Record<string, unknown>) => Promise<void>
}

/** os through @payloadcms/sdk over REST. */
export const sdkClient = (sdk: PayloadSDK): Client => ({
  find: async (collection, where) =>
    ((await sdk.find({ collection: collection as never, where: where as never, limit: 1, depth: 0, select: { id: true } as never })) as unknown as { docs: { id: string }[] }).docs[0]?.id,
  create: async (collection, data) => ((await sdk.create({ collection: collection as never, data: data as never })) as unknown as { id: string }).id,
  update: async (collection, id, data) => void (await sdk.update({ collection: collection as never, id, data: data as never })),
})

/** os through @payloadcms/plugin-mcp's tools on its /api/mcp door. */
export const mcpClient = (door: Door): Client => ({
  find: async (slug, where) => (await callTool<{ id: string }[]>(door, 'findDocuments', { slug, where, limit: 1, depth: 0, select: { id: true } }))[0]?.id,
  create: async (slug, data) => {
    const created = await callTool<{ docs: { id: string }[]; errors: { message?: string }[] }>(door, 'createDocuments', { slug, documents: [{ data }] })
    if (!created.docs?.[0]?.id) throw new Error(`${slug}: ${JSON.stringify(created.errors ?? created)}`)
    return created.docs[0].id
  },
  update: async (slug, id, data) => void (await callTool(door, 'updateDocument', { slug, id, data })),
})

export type SyncOptions = { qpu: Door; os: Client; domain: string; novelties: string[] }

type Nested = { clauses: { title: string; slug: string; pages: number }[]; pages: { title: string; slug: string; parent: string; productCount: number; variantCount: number }[] }
type Category = Record<string, string[]>
type Theorem = { module?: string; statement?: string; doc?: string }

const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export const syncCatalogue = async (o: SyncOptions) => {
  // a document absent is created, a document present is updated in place
  const upsert = async (collection: string, where: Record<string, unknown>, data: Record<string, unknown>) => {
    const id = await o.os.find(collection, where)
    if (id) {
      await o.os.update(collection, id, data)
      return id
    }
    return o.os.create(collection, data)
  }

  const tenant = await upsert('tenants', { domain: { equals: o.domain } }, { name: o.domain, domain: o.domain, slug: o.domain.split('.')[0] })
  const scoped = { tenant: { equals: tenant } }

  // the documentation: qpu's clauses and modules as nested pages (plugin-nested-docs parents)
  const { result: nested, license: nestedLicense } = await callLicensed<Nested>(o.qpu, 'textbook', { nested: true })
  const credit = attribution(nestedLicense)
  const page = (title: string, slug: string, description: string, parent?: string) => ({
    title, slug, tenant, _status: 'published', ...(parent ? { parent } : {}),
    hero: { type: 'lowImpact', richText: richText([title]) },
    layout: [{ blockType: 'content', columns: [{ size: 'full', richText: richText([description, credit]) }] }],
    meta: { title, description },
  })
  const clauses = new Map<string, string>()
  for (const c of nested.clauses) {
    clauses.set(c.slug, await upsert('pages', { and: [{ slug: { equals: c.slug } }, scoped] }, page(c.title, c.slug, `${c.title}: ${c.pages} module page(s) of qpu's catalogue, read from the Lean environment.`)))
  }
  for (const m of nested.pages) {
    await upsert('pages', { and: [{ slug: { equals: m.slug } }, scoped] }, page(m.title, m.slug, `${m.title}: ${m.productCount} theorem(s) and ${m.variantCount} worked example(s).`, clauses.get(m.parent)))
  }

  // the blog: each novelty a post
  //
  // The gate sits here, at the one place that knows a post is a theorem: the key was asked of qpu by name. It cannot
  // sit in the collection hook for this path — Payload's REST API accepts no client-supplied context (no route under
  // @payloadcms/next sets req.context from the request), so a write arriving over the SDK can carry no claim for a
  // hook to read. The hook still guards every writer that can supply one. Fail-closed: verifyAll throws on an
  // unreachable door or an answer without a licence, and that stops the run rather than publishing an unproved claim.
  for (const key of o.novelties) {
    const verdict = await verifyAll(key, o.qpu)
    if (!verdict.holds) throw new Error(`qpu-verify: ${key} is not published — ${verdict.refusals.join('; ')}`)
    const { result: t, license } = await callLicensed<Theorem>(o.qpu, 'textbook', { theorem: key })
    const description = (t.doc ?? t.statement ?? key).split('\n')[0]!.slice(0, 300)
    await upsert('posts', { and: [{ slug: { equals: slugOf(key) } }, scoped] }, {
      title: key, slug: slugOf(key), tenant, _status: 'published', publishedAt: new Date().toISOString(),
      content: richText([t.doc ?? '', t.statement ?? '', t.module ? `Module: ${t.module}` : '', attribution(license)].filter(Boolean)), meta: { title: key, description },
    })
  }

  // the catalogue: every qpu tool a product, every worked example a variant usable as that tool's call, every toolbox a category
  const tools = await listTools(o.qpu)
  const { result: toolAnswer, license: toolLicense } = await callLicensed<{ textbook: { tool: Category } }>(o.qpu, 'textbook', { category: 'tool' })
  const byTool = toolAnswer.textbook.tool
  const byToolbox = (await callTool<{ textbook: { toolbox: Category } }>(o.qpu, 'textbook', { category: 'toolbox' })).textbook.toolbox
  const toolboxOf = new Map<string, string>()
  for (const [box, examples] of Object.entries(byToolbox)) for (const e of examples) toolboxOf.set(e, box)

  const categories = new Map<string, string>()
  for (const box of Object.keys(byToolbox)) categories.set(box, await upsert('categories', { and: [{ slug: { equals: box } }, scoped] }, { title: box, slug: box, tenant }))

  const exampleType = await upsert('variantTypes', { name: { equals: 'example' } }, { name: 'example', label: 'Worked example' })
  let products = 0, variants = 0
  for (const tool of tools) {
    const examples = byTool[tool.name] ?? []
    const box = examples.map((e) => toolboxOf.get(e)).find(Boolean)
    const product = await upsert('products', { and: [{ slug: { equals: tool.name } }, scoped] }, {
      title: tool.name, slug: tool.name, tenant, _status: 'published',
      description: richText([tool.description ?? tool.name, attribution(toolLicense)]),
      enableVariants: examples.length > 0, ...(examples.length ? { variantTypes: [exampleType] } : {}),
      ...(box ? { categories: [categories.get(box)] } : {}),
      meta: { title: tool.name, description: (tool.description ?? tool.name).slice(0, 300) },
    })
    products++
    for (const example of examples) {
      const option = await upsert('variantOptions', { and: [{ value: { equals: example } }, { variantType: { equals: exampleType } }] }, { variantType: exampleType, label: example, value: example })
      await upsert('variants', { and: [{ product: { equals: product } }, { options: { in: [option] } }] }, { product, options: [option], title: `${tool.name} · ${example}`, _status: 'published' })
      variants++
    }
  }
  return { tenant, clauses: nested.clauses.length, pages: nested.pages.length, novelties: o.novelties.length, categories: categories.size, products, variants }
}
