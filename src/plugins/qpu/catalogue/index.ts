// qpu-catalogue: qpu's documentation, novelties and tools kept in Payload's default collections (nested-docs pages, posts, ecommerce
// products, variant types, variant options and variants, categories), read over qpu's MCP door and written only through @payloadcms/sdk
// over Payload's REST API, by a scheduled job or by its program (cli.ts) with no user input. It adds no field or collection.
import { PayloadSDK } from '@payloadcms/sdk'
import type { Config, Plugin } from 'payload'

import { stdioClient } from './stdio'
import { mcpClient, sdkClient, syncCatalogue } from './sync'

export const manifest = {
  slug: 'qpu-catalogue',
  version: '0.2.0',
  // ISO/IEC 25010 modularity, a core feature of qpu's MCP (independent toolboxes, sealed content-addressed programs): the plugin imports
  // nothing outside its folder; ISO/IEC/IEEE 15289: README.md is its description record
  standards: ['ISO/IEC 25010:2023 maintainability (modularity)', 'ISO/IEC/IEEE 42010:2022 architecture description', 'ISO/IEC 4879:2024 vocabulary'],
  schema: { fields: [], jobs: ['qpuCatalogue task (a task slug is a text column: no schema)'] },
  // qpu's interface code: it and every record it writes carry qpu's licence, each record the attribution of the answer it was built from
  license: { spdx: 'CC-BY-NC-ND-4.0', url: 'https://uuidna.com/license', copyright: '© Tsvetan Rouschev' },
} as const

export type QpuCatalogueOptions = {
  /** qpu's hosted MCP door */
  qpuUrl?: string
  /** this app's origin, how the writes reach it (the SDK over REST for programs, plugin-mcp for agents), and the env variable holding the
   *  admin API key that signs them */
  osUrl?: string
  via?: 'sdk' | 'mcp' | 'stdio'
  apiKeyEnv?: string
  /** the tenant's domain the catalogue is written under */
  domain?: string
  /** the novelty theorems published as posts */
  novelties?: string[]
  /** cron the task is scheduled on; on Workers the Cron Trigger runs Payload's jobs */
  cron?: string
}

export const DEFAULTS = {
  qpuUrl: 'https://qpu.uuidna.com/api/mcp',
  osUrl: process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:3000',
  via: 'sdk' as 'sdk' | 'mcp' | 'stdio',
  apiKeyEnv: 'OS_MCP_API_KEY',
  domain: 'qpu.uuidna.com',
  novelties: ['Polynomial.prod_cyclotomic_eq_X_pow_add_one'],
  cron: '0 3 * * *',
} as const

export const run = async (options: QpuCatalogueOptions = {}) => {
  const o = { ...DEFAULTS, ...options }
  const key = process.env[o.apiKeyEnv]
  if (!key) throw new Error(`${o.apiKeyEnv} is not set: an admin's API key signs the catalogue's writes`)
  const authorization = `users API-Key ${key}`
  // stdio: plugin-mcp's own payload-mcp server, run by Payload outside Next, with the same tools and the same authorisation
  const stdio = o.via === 'stdio' ? stdioClient('payload-mcp', { PAYLOAD_MCP_AUTHORIZATION: authorization }) : null
  const client = stdio?.client ?? (o.via === 'mcp'
    ? mcpClient({ url: `${o.osUrl}/api/mcp`, headers: { authorization } })
    : sdkClient(new PayloadSDK({ baseURL: `${o.osUrl}/api`, baseInit: { headers: { authorization } } })))
  try {
    return await syncCatalogue({ qpu: { url: o.qpuUrl }, os: client, domain: o.domain, novelties: [...o.novelties] })
  } finally {
    stdio?.close()
  }
}

export const qpuCatalogue =
  (options: QpuCatalogueOptions = {}): Plugin =>
  (config: Config): Config => {
    const o = { ...DEFAULTS, ...options }
    return {
      ...config,
      jobs: {
        ...config.jobs,
        tasks: [
          ...(config.jobs?.tasks ?? []),
          {
            slug: 'qpuCatalogue',
            label: 'qpu catalogue',
            outputSchema: [
              { name: 'products', type: 'number' },
              { name: 'variants', type: 'number' },
              { name: 'pages', type: 'number' },
            ],
            schedule: [{ cron: o.cron, queue: 'qpu' }],
            handler: async () => {
              const { products, variants, pages } = await run(options)
              return { output: { products, variants, pages } }
            },
          },
        ],
      },
    }
  }
