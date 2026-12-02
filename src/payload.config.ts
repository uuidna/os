// The quantum computer OS interface: Payload 4's website template as the architecture, merged with its ecommerce template and served by
// its with-cloudflare-d1 runtime (one Worker, one D1 database, one R2 bucket) for every uuidna repository.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import { sqliteD1Adapter } from '@payloadcms/db-d1-sqlite'
import { resendAdapter } from '@payloadcms/email-resend'
import { r2Storage } from '@payloadcms/storage-r2'
import { type CloudflareContext, getCloudflareContext } from '@opennextjs/cloudflare'
import { buildConfig, type PayloadRequest } from 'payload'
import type { GetPlatformProxyOptions } from 'wrangler'

import { Categories } from './collections/Categories'
import { Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { Posts } from './collections/Posts'
import { Users } from './collections/Users'
import { defaultLexical } from './fields/defaultLexical'
import { Footer } from './Footer/config'
import { Header } from './Header/config'
import { plugins } from './plugins'
import { ID_TYPE, requireSecret } from './quantum'
import { getServerSideURL } from './utilities/getURL'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)
const realpath = (value: string) => (fs.existsSync(value) ? fs.realpathSync(value) : undefined)
const isCLI = process.argv.some((value) => realpath(value)?.endsWith(path.join('payload', 'bin.js')))
const isProduction = process.env.NODE_ENV === 'production'

// Workers have no pino-pretty: production logs go through console.* as JSON, as the with-cloudflare-d1 template does
const createLog = (level: string, fn: typeof console.log) => (objOrMsg: object | string, msg?: string) =>
  fn(JSON.stringify(typeof objOrMsg === 'string' ? { level, msg: objOrMsg } : { level, ...objOrMsg, msg: msg ?? (objOrMsg as { msg?: string }).msg }))
const cloudflareLogger = {
  level: process.env.PAYLOAD_LOG_LEVEL || 'info',
  trace: createLog('trace', console.debug),
  debug: createLog('debug', console.debug),
  info: createLog('info', console.log),
  warn: createLog('warn', console.warn),
  error: createLog('error', console.error),
  fatal: createLog('fatal', console.error),
  silent: () => {},
} as any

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

const cloudflare = isCLI || !isProduction ? await getCloudflareContextFromWrangler() : await getCloudflareContext({ async: true })

export default buildConfig({
  admin: {
    importMap: { baseDir: path.resolve(dirname) },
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
  // every document is addressed by a UUID, as qpu's registers are (textbook_hexbit_gateway_ftl); an id is an address, never a secret
  // push is off: the frozen migration is the only way the schema reaches a database, in development as in production
  db: sqliteD1Adapter({ binding: cloudflare.env.D1, idType: ID_TYPE, push: false }),
  collections: [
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
  localization: { locales: [{ code: 'en', label: 'English' }], defaultLocale: 'en', fallback: true },
  cors: [getServerSideURL()].filter(Boolean),
  globals: [Header, Footer],
  plugins,
  // the secret signs every token: below 256 bits it would not meet the post-quantum floor, so the start refuses it (textbook_grover_search)
  secret: isCLI && process.env.PAYLOAD_SECRET === 'ignore' ? 'ignore' : requireSecret('PAYLOAD_SECRET', process.env.PAYLOAD_SECRET),
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  logger: isProduction ? cloudflareLogger : undefined,
  email: process.env.RESEND_API_KEY
    ? resendAdapter({ apiKey: process.env.RESEND_API_KEY, defaultFromAddress: process.env.EMAIL_FROM ?? 'no-reply@uuidna.com', defaultFromName: 'uuidna' })
    : undefined,
  storage: [r2Storage({ bucket: cloudflare.env.R2, collections: { media: true } })],
  jobs: {
    // only an admin, or the Cron Trigger presenting CRON_SECRET (256 bits), runs jobs; only an admin queues or cancels one
    access: {
      run: ({ req }: { req: PayloadRequest }): boolean => isAdminUser(req) || bearerIsCron(req),
      queue: ({ req }: { req: PayloadRequest }): boolean => isAdminUser(req),
      cancel: ({ req }: { req: PayloadRequest }): boolean => isAdminUser(req),
    },
    tasks: [],
  },
})

// Adapted from the with-cloudflare-d1 template: the CLI and development reach the bindings through wrangler's platform proxy
function getCloudflareContextFromWrangler(): Promise<CloudflareContext> {
  return import(/* webpackIgnore: true */ `${'__wrangler'.replaceAll('_', '')}`).then(({ getPlatformProxy }) =>
    getPlatformProxy({ environment: process.env.CLOUDFLARE_ENV, remoteBindings: isProduction } satisfies GetPlatformProxyOptions),
  )
}
