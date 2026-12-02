// The catalogue sync: qpu read over its MCP door, os written only through @payloadcms/plugin-mcp's tools (findDocuments, createDocuments,
// updateDocument) on os's own door, as the admin whose API key signs the calls, so every collection's access applies. Records are found
// by their slug or value first, so a run repeated changes nothing it already holds.
import { richText } from './lexical'
import { callTool, type Door, listTools } from './mcp'

export type SyncOptions = { qpu: Door; os: Door; domain: string; novelties: string[]; batch: number }

type Nested = { clauses: { title: string; slug: string; pages: number }[]; pages: { title: string; slug: string; parent: string; productCount: number; variantCount: number }[] }
type Category = Record<string, string[]>
type Theorem = { module?: string; statement?: string; doc?: string }

const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export const syncCatalogue = async (o: SyncOptions) => {
  const find = async (slug: string, where: Record<string, unknown>) =>
    (await callTool<{ id: string }[]>(o.os, 'findDocuments', { slug, where, limit: 1, depth: 0, select: { id: true } }))[0]?.id
  // a document absent is created, a document present is updated in place
  const upsert = async (slug: string, where: Record<string, unknown>, data: Record<string, unknown>, draft = false) => {
    const id = await find(slug, where)
    if (id) {
      await callTool(o.os, 'updateDocument', { slug, id, data, ...(draft ? { draft } : {}) })
      return id
    }
    const created = await callTool<{ docs: { id: string }[]; errors: { message?: string }[] }>(o.os, 'createDocuments', { slug, documents: [{ data }], ...(draft ? { draft } : {}) })
    if (!created.docs?.[0]?.id) throw new Error(`${slug}: ${JSON.stringify(created.errors ?? created)}`)
    return created.docs[0].id
  }

  const tenant = await upsert('tenants', { domain: { equals: o.domain } }, { name: o.domain, domain: o.domain, slug: o.domain.split('.')[0] })
  const scoped = { tenant: { equals: tenant } }

  // the documentation: qpu's clauses and modules as nested pages (plugin-nested-docs parents)
  const nested = await callTool<Nested>(o.qpu, 'textbook', { nested: true })
  const page = (title: string, slug: string, description: string, parent?: string) => ({
    title, slug, tenant, _status: 'published', ...(parent ? { parent } : {}),
    hero: { type: 'lowImpact', richText: richText([title]) },
    layout: [{ blockType: 'content', columns: [{ size: 'full', richText: richText([description]) }] }],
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
  for (const key of o.novelties) {
    const t = await callTool<Theorem>(o.qpu, 'textbook', { theorem: key })
    const description = (t.doc ?? t.statement ?? key).split('\n')[0]!.slice(0, 300)
    await upsert('posts', { and: [{ slug: { equals: slugOf(key) } }, scoped] }, {
      title: key, slug: slugOf(key), tenant, _status: 'published', publishedAt: new Date().toISOString(),
      content: richText([t.doc ?? '', t.statement ?? '', t.module ? `Module: ${t.module}` : ''].filter(Boolean)), meta: { title: key, description },
    })
  }

  // the catalogue: every qpu tool a product, every worked example a variant usable as that tool's call, every toolbox a category
  const tools = await listTools(o.qpu)
  const byTool = (await callTool<{ textbook: { tool: Category } }>(o.qpu, 'textbook', { category: 'tool' })).textbook.tool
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
      description: richText([tool.description ?? tool.name]),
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
