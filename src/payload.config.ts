// The reference host of the os plugin: the with-cloudflare-d1 runtime (one Worker, one D1 database, one R2 bucket) and `plugins: [os()]`,
// which mounts the whole framework. A repository that clones or mounts os keeps exactly this shape.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import { sqliteD1Adapter } from '@payloadcms/db-d1-sqlite'
import { resendAdapter } from '@payloadcms/email-resend'
import { r2Storage } from '@payloadcms/storage-r2'
import { type CloudflareContext, getCloudflareContext } from '@opennextjs/cloudflare'
import { buildConfig } from 'payload'
import type { GetPlatformProxyOptions } from 'wrangler'

import { os } from './os'
import { ID_TYPE, requireSecret } from './quantum'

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

const cloudflare = isCLI || !isProduction ? await getCloudflareContextFromWrangler() : await getCloudflareContext({ async: true })

export default buildConfig({
  admin: { importMap: { baseDir: path.resolve(dirname) } },
  // every document is addressed by a UUID, as qpu's registers are (textbook_hexbit_gateway_ftl); an id is an address, never a secret
  // push is off: the frozen migration is the only way the schema reaches a database, in development as in production
  db: sqliteD1Adapter({ binding: cloudflare.env.D1, idType: ID_TYPE, push: false }),
  plugins: [os()],
  // Workers' WebCrypto caps PBKDF2 at 100000 iterations, so passwords are hashed at Payload's 100000 setting; each hash names its own
  // iteration count in its prefix, so a hash made at another count still verifies
  auth: { passwordHashIterations: 100000 },
  // the secret signs every token: below 256 bits it would not meet the post-quantum floor, so the start refuses it (textbook_grover_search)
  secret: isCLI && process.env.PAYLOAD_SECRET === 'ignore' ? 'ignore' : requireSecret('PAYLOAD_SECRET', process.env.PAYLOAD_SECRET),
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  logger: isProduction ? cloudflareLogger : undefined,
  email: process.env.RESEND_API_KEY
    ? resendAdapter({ apiKey: process.env.RESEND_API_KEY, defaultFromAddress: process.env.EMAIL_FROM ?? 'no-reply@uuidna.com', defaultFromName: 'uuidna' })
    : undefined,
  storage: [r2Storage({ bucket: cloudflare.env.R2, collections: { media: true } })],
})

// Adapted from the with-cloudflare-d1 template: the CLI and development reach the bindings through wrangler's platform proxy
function getCloudflareContextFromWrangler(): Promise<CloudflareContext> {
  return import(/* webpackIgnore: true */ `${'__wrangler'.replaceAll('_', '')}`).then(({ getPlatformProxy }) =>
    getPlatformProxy({ environment: process.env.CLOUDFLARE_ENV, remoteBindings: isProduction } satisfies GetPlatformProxyOptions),
  )
}
