// publish-approval: a document is published by someone other than its author whenever a second approver exists (segregation of duties);
// the sole approver of a tenant may publish their own work, and the authorship and versions record who did, as the compensating control.
import type { CollectionBeforeChangeHook, CollectionConfig, Config, Plugin } from 'payload'
import { Forbidden } from 'payload'

export const manifest = {
  slug: 'publish-approval',
  version: '0.1.0',
  standards: [
    'ISO/IEC 27001:2022 A.5.3 segregation of duties, A.8.32 change management',
    'ISO 9001:2015 8.6 release: the person authorising release is recorded',
    'ISO/IEC 25010:2023 maintainability (modularity)',
  ],
  schema: { fields: ['createdBy and updatedBy (Payload authorship) on each guarded collection'] },
} as const

export type PublishApprovalOptions = {
  /** collections whose publishing is guarded; each must have drafts */
  collections?: string[]
  /** the auth collection approvers sign in through */
  users?: string
  /** whether a user may approve: by default a user whose roles include admin */
  isApprover?: (user: Record<string, unknown>) => boolean
}

const DEFAULTS = {
  collections: ['pages', 'posts', 'products'],
  users: 'users',
  isApprover: (user: Record<string, unknown>) => Array.isArray(user.roles) && (user.roles as string[]).includes('admin'),
}

// Payload's createdBy is polymorphic, { relationTo, value }, its value an id or the populated user
const idOf = (value: unknown): unknown => {
  if (!value || typeof value !== 'object') return value
  if ('value' in value) return idOf((value as { value: unknown }).value)
  return 'id' in value ? (value as { id: unknown }).id : value
}

const guard =
  (o: typeof DEFAULTS): CollectionBeforeChangeHook =>
  async ({ data, originalDoc, req, operation }) => {
    // a publish by the system (a scheduled job, a seed) has no user: it carries the approval of whoever scheduled it
    if (!req.user || data?._status !== 'published') return data
    const user = req.user as unknown as Record<string, unknown>
    if (!o.isApprover(user)) throw new Forbidden(req.t)
    const author = operation === 'create' ? user.id : idOf(originalDoc?.createdBy)
    if (author !== user.id) return data
    // the author is approving their own work: allowed only when no other approver exists
    const others = await req.payload.find({ collection: o.users as never, where: { id: { not_equals: user.id } } as never, limit: 100, depth: 0, overrideAccess: true, req })
    if (others.docs.some((d) => o.isApprover(d as unknown as Record<string, unknown>))) {
      throw new Forbidden(req.t)
    }
    return data
  }

export const publishApproval =
  (options: PublishApprovalOptions = {}): Plugin =>
  (config: Config): Config => {
    const o = { ...DEFAULTS, ...options }
    const targets = new Set(o.collections)
    const guarded = (c: CollectionConfig): CollectionConfig => ({
      ...c,
      authorship: { createdBy: true, updatedBy: true },
      hooks: { ...c.hooks, beforeChange: [...(c.hooks?.beforeChange ?? []), guard(o)] },
    })
    return { ...config, collections: config.collections?.map((c) => (targets.has(c.slug) ? guarded(c) : c)) }
  }
