// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { SHARDS } from '@/quantum'
import { answerWaveShard, runWave, signWaveBody, waveMaxCallsOf, WAVE_SIGNATURE_HEADER, type WaveCall } from '@/plugins/mcp/code/wave'

// The wave: up to SHARDS² qpu calls split over qpu's SHARDS shards, each shard sent to the Worker itself through
// WORKER_SELF_REFERENCE, signed with the Payload secret, and answered in the order the calls were given.
const secret = 'test-secret'
const origin = 'https://os.example'
const callsOf = (n: number): WaveCall[] => Array.from({ length: n }, (_, i) => ({ args: { i }, tool: 'verify' }))
const runCall = async (call: WaveCall) => ({ echoed: call.args })
const shards = SHARDS
const WAVE_MAX_CALLS = waveMaxCallsOf(SHARDS)

/** A Worker bound to itself: every shard it is sent is answered by answerWaveShard, as the endpoint would. */
const selfOf = (allows = async () => true) => {
  const seen: string[] = []
  return {
    seen,
    self: {
      fetch: async (request: Request) => {
        seen.push(request.url)
        return answerWaveShard({ allows, body: await request.text(), runCall, secret, shards, signature: request.headers.get(WAVE_SIGNATURE_HEADER) })
      },
    },
  }
}

describe('runWave', () => {
  it('answers every call in order, one self call per non-empty shard', async () => {
    const { self, seen } = selfOf()
    const wave = await runWave({ calls: callsOf(40), origin, runCall, secret, self, shards, user: 7 })
    expect(wave.answers.map((a) => a.index)).toEqual([...Array(40).keys()])
    expect(wave.answers.every((a) => a.ok && (a.answer as { echoed: { i: number } }).echoed.i === a.index)).toBe(true)
    expect(wave.invocations).toBe(SHARDS)
    expect(seen.every((url) => url === `${origin}/api/wave/shard`)).toBe(true)
    expect(wave.shards.every((s) => s.via === 'self-binding')).toBe(true)
  })

  it('takes at most SHARDS² calls', async () => {
    expect(WAVE_MAX_CALLS).toBe(SHARDS * SHARDS)
    await expect(runWave({ calls: callsOf(WAVE_MAX_CALLS + 1), origin, runCall, secret, shards, user: 7 })).rejects.toThrow(RangeError)
  })

  it('runs a shard in this process when there is no self binding, or the self call fails', async () => {
    const none = await runWave({ calls: callsOf(3), origin, runCall, secret, self: null, shards, user: 7 })
    expect(none.answers).toHaveLength(3)
    expect(none.shards.every((s) => s.via === 'in-process')).toBe(true)
    const failing = { fetch: async () => new Response('no', { status: 500 }) }
    const fell = await runWave({ calls: callsOf(3), origin, runCall, secret, self: failing, shards, user: 7 })
    expect(fell.answers.every((a) => a.ok)).toBe(true)
    expect(fell.shards.every((s) => s.via === 'in-process')).toBe(true)
  })

  it('reports a failing call as not ok without failing the wave', async () => {
    const wave = await runWave({
      calls: callsOf(2),
      origin,
      runCall: async (c) => {
        if ((c.args as { i: number }).i === 1) throw new Error('refused')
        return 1
      },
      secret,
      self: null,
      shards,
      user: 7,
    })
    expect(wave.answers).toEqual([
      { answer: 1, index: 0, ok: true },
      { error: 'refused', index: 1, ok: false },
    ])
  })
})

describe('the shard endpoint', () => {
  const body = (over: Record<string, unknown> = {}) =>
    JSON.stringify({ calls: [{ index: 0, tool: 'verify', args: {} }], issuedAt: Date.now(), user: 7, ...over })

  it('answers a signed, fresh shard for a user the MCP admits', async () => {
    const text = body()
    const response = await answerWaveShard({ allows: async () => true, body: text, runCall, secret, shards, signature: await signWaveBody(secret, text) })
    expect(response.status).toBe(200)
    expect(((await response.json()) as { answers: unknown[] }).answers).toHaveLength(1)
  })

  it('is not found for a wrong signature, a stale shard, or a user the MCP refuses', async () => {
    const text = body()
    const stale = body({ issuedAt: Date.now() - 10 * 60_000 })
    const cases = [
      { allows: async () => true, body: text, signature: '00' },
      { allows: async () => true, body: stale, signature: await signWaveBody(secret, stale) },
      { allows: async () => false, body: text, signature: await signWaveBody(secret, text) },
      { allows: async () => true, body: text, signature: null },
    ]
    for (const c of cases) expect((await answerWaveShard({ ...c, runCall, secret, shards })).status).toBe(404)
  })
})
