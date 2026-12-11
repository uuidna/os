// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { CODE_TIMEOUT_MS, codeProviders, runCode, type CodeExecutor, type CodeProvider } from '@/plugins/mcp/code/codeMode'

// The code tool (Cloudflare Code Mode): an agent acts only by code that runs in a sandbox with no network,
// reaching qpu's doors as qpu.*, os's Payload as os.* under its own access, and discovery as codemode.*.
const doors = [
  { description: 'Any statement, matched.', inputSchema: { properties: { statement: { type: 'string' } }, type: 'object' }, name: 'match' },
  { description: 'Cheap verification of one UUID.', inputSchema: { type: 'object' }, name: 'verify' },
]
const answer = (tool: string, args: Record<string, unknown>) => ({ address: `addr-${tool}`, result: { args }, tool })

function fakePayload() {
  const seen: Array<{ op: string; options: Record<string, unknown> }> = []
  const op = (name: string) => async (options: Record<string, unknown>) => {
    seen.push({ op: name, options })
    return { docs: [], op: name }
  }
  return { payload: { count: op('count'), create: op('create'), find: op('find'), findByID: op('findByID'), findGlobal: op('findGlobal'), update: op('update') }, seen }
}

const deps = (over: Partial<Parameters<typeof codeProviders>[0]> = {}) => {
  const { payload, seen } = fakePayload()
  const called: Array<{ args: Record<string, unknown>; tool: string }> = []
  return {
    called,
    deps: {
      callTool: async (tool: string, args: Record<string, unknown> = {}) => {
        called.push({ args, tool })
        return answer(tool, args)
      },
      doors: async () => doors,
      payload,
      user: { id: 7 },
      wave: async (args: Record<string, unknown>) => ({ args, shards: 16 }),
      ...over,
    },
    seen,
  }
}

const ns = (providers: CodeProvider[], name: string) => providers.find((p) => p.name === name)!.fns

describe('code tool providers', () => {
  it('gives every qpu door as qpu.<door>, called with its arguments', async () => {
    const { called, deps: d } = deps()
    const providers = await codeProviders(d, [])
    expect(Object.keys(ns(providers, 'qpu')).sort()).toEqual(['match', 'verify'])
    const out = await ns(providers, 'qpu').match!({ statement: 'x' })
    expect(called).toEqual([{ args: { statement: 'x' }, tool: 'match' }])
    expect(out).toMatchObject({ address: 'addr-match', tool: 'match' })
  })

  it("runs os.* as Payload's local API under the caller's own access, whatever the code passes", async () => {
    const { deps: d, seen } = deps()
    const os = ns(await codeProviders(d, []), 'os')
    await os.find!({ collection: 'posts', overrideAccess: true, user: { id: 1, roles: ['admin'] } })
    await os.update!({ collection: 'posts', data: { title: 't' }, id: 3, overrideAccess: true })
    expect(seen.map((s) => [s.op, s.options.overrideAccess, s.options.user])).toEqual([
      ['find', false, { id: 7 }],
      ['update', false, { id: 7 }],
    ])
  })

  it('offers no delete', async () => {
    const { deps: d } = deps()
    expect(Object.keys(ns(await codeProviders(d, []), 'os')).sort()).toEqual(['count', 'create', 'find', 'findByID', 'findGlobal', 'update', 'wave'])
  })

  it('scales through the self-binding wave as os.wave, each run one call logged', async () => {
    const { deps: d } = deps()
    const calls: Array<{ address: null | string; call: string }> = []
    const out = await ns(await codeProviders(d, calls), 'os').wave!({ calls: [{ tool: 'verify' }] })
    expect(out).toEqual({ args: { calls: [{ tool: 'verify' }] }, shards: 16 })
    expect(calls).toEqual([{ address: null, call: 'os.wave' }])
  })

  it("discovers doors by codemode.search and gives a door's input schema by codemode.describe", async () => {
    const { deps: d } = deps()
    const codemode = ns(await codeProviders(d, []), 'codemode')
    expect(await codemode.search!('uuid')).toEqual([{ description: 'Cheap verification of one UUID.', name: 'qpu.verify' }])
    expect(await codemode.describe!('qpu.match')).toEqual(doors[0]!.inputSchema)
    expect(await codemode.describe!('qpu.nothing')).toBeNull()
  })

  it('logs every qpu call with the address of its answer', async () => {
    const { deps: d } = deps()
    const calls: Array<{ address: null | string; call: string }> = []
    await ns(await codeProviders(d, calls), 'qpu').verify!({})
    expect(calls).toEqual([{ address: 'addr-verify', call: 'qpu.verify' }])
  })
})

describe('runCode', () => {
  it('refuses without a sandbox, and never runs code on the host', async () => {
    const { deps: d } = deps()
    const out = await runCode({ code: 'async () => 1', deps: d, executor: null })
    expect(out.error).toMatch(/sandbox/i)
    expect(out.result).toBeUndefined()
  })

  it('hands the code and the three namespaces to the sandbox, and returns its result with the call log', async () => {
    const { deps: d } = deps()
    const executor: CodeExecutor = {
      execute: async (code, providers) => {
        await providers.find((p) => p.name === 'qpu')!.fns.match!({ statement: code })
        return { logs: ['ran'], result: providers.map((p) => p.name) }
      },
    }
    const out = await runCode({ code: 'async () => 1', deps: d, executor })
    expect(out).toEqual({ calls: [{ address: 'addr-match', call: 'qpu.match' }], logs: ['ran'], result: ['qpu', 'os', 'codemode'] })
  })

  it('times a run by itself, well inside five minutes', () => {
    expect(CODE_TIMEOUT_MS).toBeGreaterThan(0)
    expect(CODE_TIMEOUT_MS).toBeLessThanOrEqual(5 * 60_000)
  })
})
