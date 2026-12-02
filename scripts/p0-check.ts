// P0 checks against the local database: four-eyes publishing and who may run jobs. Every document it creates is removed at the end.
import config from '@payload-config'
import { getPayload, type PayloadRequest } from 'payload'

const payload = await getPayload({ config })
const results: [string, boolean][] = []
const check = (name: string, ok: boolean) => results.push([name, ok])
const stamp = Date.now()
const created: { collection: 'users' | 'pages' | 'tenants'; id: string | number }[] = []

const user = async (roles: string[], n: string) => {
  const doc = await payload.create({ collection: 'users', data: { email: `${n}-${stamp}@example.test`, password: crypto.randomUUID() + crypto.randomUUID(), name: n, roles, _verified: true, skipSync: true } as never, overrideAccess: true })
  created.push({ collection: 'users', id: doc.id })
  return doc
}
const text = (t: string) => ({ root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text: t, format: 0, detail: 0, mode: 'normal', style: '', version: 1 }], direction: 'ltr', format: '', indent: 0, version: 1 }], direction: 'ltr', format: '', indent: 0, version: 1 } })

try {
  const author = await user(['admin'], 'author')
  const reviewer = await user(['admin'], 'reviewer')
  const customer = await user(['customer'], 'customer')
  const tenant = await payload.create({ collection: 'tenants', data: { name: `t${stamp}`, domain: `t${stamp}.example.test`, slug: `t${stamp}` } as never, overrideAccess: true })
  created.push({ collection: 'tenants', id: tenant.id })

  const page = await payload.create({
    collection: 'pages', user: author, overrideAccess: false, draft: true, context: { disableRevalidate: true },
    data: { title: 'four eyes', slug: `four-eyes-${stamp}`, tenant: tenant.id, _status: 'draft', hero: { type: 'lowImpact' }, layout: [{ blockType: 'content', columns: [{ size: 'full', richText: text('draft') }] }] } as never,
  })
  created.push({ collection: 'pages', id: page.id })

  try {
    await payload.update({ collection: 'pages', id: page.id, user: author, overrideAccess: false, context: { disableRevalidate: true }, data: { _status: 'published' } as never })
    check('the author is refused publishing their own page while another approver exists', false)
  } catch (e) {
    check('the author is refused publishing their own page while another approver exists', (e as Error).name === 'Forbidden')
  }
  const published = await payload.update({ collection: 'pages', id: page.id, user: reviewer, overrideAccess: false, context: { disableRevalidate: true }, data: { _status: 'published' } as never })
  check('another approver publishes it', published._status === 'published')

  const access = payload.config.jobs.access!
  const req = (u: unknown, authorization?: string) => ({ user: u, headers: new Headers(authorization ? { authorization } : {}) }) as unknown as PayloadRequest
  check('a customer may not run jobs', !(await access.run!({ req: req(customer) })))
  check('a customer may not queue jobs', !(await access.queue!({ req: req(customer) } as never)))
  check('an admin may run jobs', Boolean(await access.run!({ req: req(author) })))
  check('the cron bearer runs jobs', Boolean(await access.run!({ req: req(null, `Bearer ${process.env.CRON_SECRET}`) })))
  check('a wrong bearer does not', !(await access.run!({ req: req(null, `Bearer ${'0'.repeat(64)}`) })))
} finally {
  for (const { collection, id } of created.reverse()) await payload.delete({ collection, id, overrideAccess: true, context: { disableRevalidate: true } }).catch(() => {})
}

for (const [name, ok] of results) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`)
process.exit(results.every(([, ok]) => ok) ? 0 : 1)
