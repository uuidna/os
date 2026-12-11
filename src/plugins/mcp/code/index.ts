// mcp-code: the MCP `code` tool, Cloudflare Code Mode as psg.bg runs it (psg 6b9e385). An agent's code runs in a Dynamic
// Worker on the LOADER binding with no network, reaching qpu.*, os.* (as the caller) and os.wave (the Worker bound to
// itself). The plugin adds the wave's shard endpoint; the tool itself is handed to plugin-mcp's top-level `tools`.
// Everything outside this folder is handed in: the MCP's access rule, the qpu MCP client and qpu's shard count.
import { defineTool } from '@payloadcms/plugin-mcp'
import type { Plugin, PayloadRequest } from 'payload'

import { type Door, runCode } from './codeMode'
import { runWave, type SelfFetcher, type WaveCall, waveShardEndpoint } from './wave'

export type McpCodeOptions = {
  /** The MCP's own access rule: the shard endpoint admits exactly whom the MCP admits. */
  access: (args: { req: PayloadRequest }) => boolean | Promise<boolean>
  callTool: (tool: string, args?: Record<string, unknown>) => Promise<unknown>
  doors: () => Promise<Door[]>
  /** qpu's shard count, read from qpu's own answer (src/quantum). */
  shards: number
}

const selfOf = async (): Promise<SelfFetcher | null> => {
  const { getCloudflareContext } = await import('@opennextjs/cloudflare')
  const env = (await getCloudflareContext({ async: true }).then((c) => c.env).catch(() => ({}))) as { WORKER_SELF_REFERENCE?: SelfFetcher }
  return env.WORKER_SELF_REFERENCE ?? null
}

const callsOf = (value: unknown): WaveCall[] =>
  Array.isArray(value)
    ? value.flatMap((c) => (c && typeof c === 'object' && typeof (c as WaveCall).tool === 'string' ? [{ args: (c as WaveCall).args ?? {}, tool: (c as WaveCall).tool }] : []))
    : []

export const mcpCode = (o: McpCodeOptions) => {
  const runCall = ({ args, tool }: WaveCall) => o.callTool(tool, args ?? {})
  const tool = defineTool({
    description:
      'Cloudflare Code Mode: write one async arrow function; it runs in a sandboxed Worker with no network and returns its result, its console output and the log of every call it made. Inside, the only ways out are: qpu.<door>(args) for every qpu door; os.find/findByID/count/findGlobal/create/update(options) as you, under your access (no delete); os.wave({ calls: [{ tool, args }] }) for up to shards² qpu calls, each shard run by this Worker through its binding to itself; codemode.search(query) and codemode.describe("qpu.<door>") to discover doors. Without the sandbox binding nothing runs.',
    input: {
      type: 'object',
      properties: {
        code: { description: 'An async arrow function, for example: async () => (await qpu.metrics({})).register', type: 'string' },
      },
      required: ['code'],
    },
  }).handler(async ({ input, req }) => {
    const self = await selfOf()
    const out = await runCode({
      code: typeof input.code === 'string' ? input.code : '',
      deps: {
        callTool: o.callTool,
        doors: o.doors,
        payload: req.payload as never,
        user: req.user,
        wave: async (args) =>
          runWave({
            calls: callsOf(args.calls),
            origin: req.payload.config.serverURL || new URL(req.url ?? 'http://localhost').origin,
            runCall,
            secret: req.payload.secret,
            self,
            shards: o.shards,
            user: (req.user as { id?: number | string } | null)?.id ?? null,
          }),
      },
    })
    return { content: [{ text: JSON.stringify(out, null, 2), type: 'text' }], isError: Boolean(out.error) }
  })
  const plugin: Plugin = (config) => ({
    ...config,
    endpoints: [...(config.endpoints ?? []), waveShardEndpoint({ access: o.access, runCall, shards: o.shards })],
  })
  return { plugin, tool }
}
