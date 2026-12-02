// os: the framework as one Payload plugin. Payload's website template is the architecture, merged with its ecommerce template, every
// official plugin and the plugins of our own, so any host (qpu, uuidna, any repository) mounts the same collections, globals, plugins,
// localization and job rules with `plugins: [os()]` and gets the same schema, the same generated types and so the same @payloadcms/sdk
// client. The host keeps only its runtime: database, storage, email, secret, logger and admin import map.
import type { Config, PayloadRequest, Plugin } from 'payload'

import { Categories } from './collections/Categories'
import { Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { Posts } from './collections/Posts'
import { Users } from './collections/Users'
import { defaultLexical } from './fields/defaultLexical'
import { Footer } from './Footer/config'
import { Header } from './Header/config'
import { plugins } from './plugins'
import { requireSecret } from './quantum'
import { getServerSideURL } from './utilities/getURL'

const isAdminUser = (req: PayloadRequest) => Boolean((req.user as { roles?: string[] } | null)?.roles?.includes('admin'))
// the cron's bearer is compared in constant time, and a CRON_SECRET below the post-quantum floor is refused, never compared
const bearerIsCron = (req: PayloadRequest): boolean => {
  const cron = process.env.CRON_SECRET
  if (!cron) return false
  const expected = new TextEncoder().encode(`Bearer ${requireSecret('CRON_SECRET', cron)}`)
  const given = new TextEncoder().encode(req.headers.get('authorization') ?? '')
  if (given.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < given.length; i++) diff |= given[i]! ^ expected[i]!
  return diff === 0
}

export const os =
  (): Plugin =>
  async (host: Config): Promise<Config> => {
    const mounted: Config = {
      ...host,
      admin: {
        ...host.admin,
        user: Users.slug,
        livePreview: {
          breakpoints: [
            { label: 'Mobile', name: 'mobile', width: 375, height: 667 },
            { label: 'Tablet', name: 'tablet', width: 768, height: 1024 },
            { label: 'Desktop', name: 'desktop', width: 1440, height: 900 },
          ],
        },
      },
      editor: defaultLexical,
      collections: [
        ...(host.collections ?? []),
        { slug: 'folders', folders: true, admin: { useAsTitle: 'name' }, fields: [{ name: 'name', type: 'text', required: true, label: 'Folder Name' }] },
        {
          slug: 'tenants',
          admin: { useAsTitle: 'name', group: 'Tenants' },
          access: { read: () => true },
          fields: [
            { name: 'name', type: 'text', required: true },
            { name: 'domain', type: 'text', required: true, unique: true, index: true },
            { name: 'slug', type: 'text', required: true, unique: true, index: true },
          ],
        },
        Pages,
        Posts,
        Media,
        Categories,
        Users,
      ],
      // content is localized; in D1 a locale is a text column, so a locale added here later changes no schema
      localization: host.localization || { locales: [{ code: 'en', label: 'English' }], defaultLocale: 'en', fallback: true },
      cors: host.cors ?? [getServerSideURL()].filter(Boolean),
      globals: [...(host.globals ?? []), Header, Footer],
      jobs: {
        ...host.jobs,
        // only an admin, or the Cron Trigger presenting CRON_SECRET (256 bits), runs jobs; only an admin queues or cancels one
        access: {
          run: ({ req }: { req: PayloadRequest }): boolean => isAdminUser(req) || bearerIsCron(req),
          queue: ({ req }: { req: PayloadRequest }): boolean => isAdminUser(req),
          cancel: ({ req }: { req: PayloadRequest }): boolean => isAdminUser(req),
        },
        tasks: host.jobs?.tasks ?? [],
      },
    }
    // every plugin of the framework is listed in config.plugins, where Payload 4 plugins find each other by slug (plugin-mcp keeps its
    // sanitized options on its own entry there), and applied in order; buildConfig runs only the list it copied before os ran, so none
    // runs twice
    let config: Config = { ...mounted, plugins: [...(host.plugins ?? []), ...plugins] }
    for (const plugin of plugins) config = await plugin(config)
    return config
  }
