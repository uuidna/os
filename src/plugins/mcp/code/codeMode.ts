/**
 * The code tool: Cloudflare Code Mode (https://developers.cloudflare.com/agents/tools/codemode/), as psg.bg runs it.
 * An agent acts by writing code, and the code runs in a Dynamic Worker with no network (`globalOutbound: null`: fetch
 * and connect throw). It reaches the world only through the namespaces the host hands it:
 *   qpu.<door>(args)     every door of qpu's MCP, through the qpu MCP client handed in (src/plugins/index.ts)
 *   os.<op>(options)     Payload's local API, always as the caller and under their access; no delete
 *   os.wave({ calls })   up to shards² qpu calls over qpu's shard count, each shard sent to the Worker itself through
 *                        WORKER_SELF_REFERENCE (wave.ts)
 *   codemode.search(query), codemode.describe(name)   discovery, as Cloudflare's runtime names it
 * There is no host fallback: without the sandbox binding (LOADER) the tool refuses and runs nothing.
 */

/** Cloudflare Code Mode, DynamicWorkerExecutor `timeout`: "Execution timeout in milliseconds", default 60000.
 *  https://developers.cloudflare.com/agents/tools/codemode/api-reference/ — one run is one job, timed by itself. */
export const CODE_TIMEOUT_MS = 60_000

type Fn = (...args: unknown[]) => Promise<unknown>
export type CodeProvider = { fns: Record<string, Fn>; name: string }
export type CodeExecutor = {
  execute(code: string, providers: CodeProvider[]): Promise<{ error?: string; logs?: string[]; result: unknown }>
}
export type CodeCall = { address: null | string; call: string }
export type Door = { description?: string; inputSchema?: unknown; name: string }

const OPS = ['count', 'create', 'find', 'findByID', 'findGlobal', 'update'] as const

export type CodeDeps = {
  callTool: (tool: string, args?: Record<string, unknown>) => Promise<unknown>
  doors: () => Promise<Door[]>
  /** Payload's local API (req.payload); only these six operations are reachable. */
  payload: Record<(typeof OPS)[number], (options: never) => Promise<unknown>>
  user: unknown
  /** The self-binding wave (wave.ts). */
  wave: (args: Record<string, unknown>) => Promise<unknown>
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

const addressOf = (answer: unknown): null | string => {
  const address = record(answer).address
  return typeof address === 'string' ? address : null
}

/** The namespaces the sandbox sees; every qpu call is logged with the address of its answer. */
export async function codeProviders(deps: CodeDeps, calls: CodeCall[]): Promise<CodeProvider[]> {
  const doors = await deps.doors()
  const qpu: Record<string, Fn> = {}
  for (const door of doors) {
    qpu[door.name] = async (args) => {
      const answer = await deps.callTool(door.name, record(args))
      calls.push({ address: addressOf(answer), call: `qpu.${door.name}` })
      return answer
    }
  }
  // Whatever the code passes, it is the caller who asks, under their own access: never overrideAccess.
  const asCaller = (op: (typeof OPS)[number]): Fn => async (options) =>
    (deps.payload[op] as (o: unknown) => Promise<unknown>)({ depth: 0, ...record(options), overrideAccess: false, user: deps.user })
  const os: Record<string, Fn> = {}
  for (const op of OPS) os[op] = asCaller(op)
  os.wave = async (args) => {
    const out = await deps.wave(record(args))
    calls.push({ address: null, call: 'os.wave' })
    return out
  }
  const codemode: Record<string, Fn> = {
    describe: async (name) => doors.find((door) => `qpu.${door.name}` === name)?.inputSchema ?? null,
    search: async (query) => {
      const q = String(query ?? '').toLowerCase()
      return doors
        .filter((door) => `${door.name} ${door.description ?? ''}`.toLowerCase().includes(q))
        .map((door) => ({ description: door.description ?? '', name: `qpu.${door.name}` }))
    },
  }
  return [
    { fns: qpu, name: 'qpu' },
    { fns: os, name: 'os' },
    { fns: codemode, name: 'codemode' },
  ]
}

/** Cloudflare's DynamicWorkerExecutor on the LOADER binding, or null where there is no sandbox. */
export async function sandboxExecutor(): Promise<CodeExecutor | null> {
  const { getCloudflareContext } = await import('@opennextjs/cloudflare')
  const env = (await getCloudflareContext({ async: true }).then((c) => c.env).catch(() => ({}))) as { LOADER?: unknown }
  if (!env.LOADER) return null
  const { DynamicWorkerExecutor } = await import('@cloudflare/codemode')
  return new DynamicWorkerExecutor({
    globalOutbound: null,
    loader: env.LOADER as ConstructorParameters<typeof DynamicWorkerExecutor>[0]['loader'],
    timeout: CODE_TIMEOUT_MS,
  }) as unknown as CodeExecutor
}

/** Runs one block of code in the sandbox; `executor: null` is no sandbox, `undefined` takes the LOADER's. */
export async function runCode(input: {
  code: string
  deps: CodeDeps
  executor?: CodeExecutor | null
}): Promise<{ calls: CodeCall[]; error?: string; logs?: string[]; result?: unknown }> {
  const calls: CodeCall[] = []
  const executor = input.executor === undefined ? await sandboxExecutor() : input.executor
  if (!executor) return { calls, error: 'no sandbox: the LOADER binding is missing, so no code runs' }
  const providers = await codeProviders(input.deps, calls)
  const out = await executor.execute(input.code, providers)
  return { calls, ...(out.error ? { error: out.error } : {}), ...(out.logs ? { logs: out.logs } : {}), ...(out.error ? {} : { result: out.result }) }
}
