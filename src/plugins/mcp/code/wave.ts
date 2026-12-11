/**
 * The wave: a batch of qpu calls split over qpu's shard count (handed in: src/quantum reads it from qpu's own answer), each shard
 * sent to the Worker itself through WORKER_SELF_REFERENCE, so the shards run as separate requests. A shard carries the
 * user it runs for and its time of issue, signed with the Payload secret; the endpoint answers only a signed, fresh shard
 * for a user the MCP admits, and is not found otherwise. Without a self binding, or when a self call fails, the shard
 * runs in this process, so a wave always answers every call, in the order the calls were given.
 */
import type { Endpoint, PayloadRequest } from 'payload'

export const WAVE_SHARD_PATH = '/wave/shard'
/** A wave takes at most shards² calls: one shard's worth of calls on each shard. */
export const waveMaxCallsOf = (shards: number): number => shards * shards
/** A shard is answered within the minute it was issued: one code run lasts at most that long (codeMode.ts). */
export const WAVE_MAX_AGE_MS = 60_000
export const WAVE_SIGNATURE_HEADER = 'x-os-wave-signature'

export type WaveCall = { args?: Record<string, unknown>; tool: string }
export type WaveAnswer = { answer?: unknown; error?: string; index: number; ok: boolean }
export type RunWaveCall = (call: WaveCall) => Promise<unknown>
export type SelfFetcher = { fetch: (request: Request) => Promise<Response> }
export type WaveShardReport = { shard: number; size: number; via: 'in-process' | 'self-binding' }
export type Wave = { answers: WaveAnswer[]; invocations: number; shards: WaveShardReport[] }

type Indexed = WaveCall & { index: number }
type ShardBody = { calls: Indexed[]; issuedAt: number; user: number | string }

const encoder = new TextEncoder()
const keyOf = (secret: string, usage: 'sign' | 'verify') =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { hash: 'SHA-256', name: 'HMAC' }, false, [usage])
const hexOf = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
const bytesOf = (hex: string): Uint8Array<ArrayBuffer> | null => {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) return null
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2))
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(2 * i, 2 * i + 2), 16)
  return out
}
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** HMAC-SHA-256 of a shard body under the Payload secret, as hex. */
export const signWaveBody = async (secret: string, text: string): Promise<string> =>
  hexOf(await crypto.subtle.sign('HMAC', await keyOf(secret, 'sign'), encoder.encode(text)))

const runShard = (calls: Indexed[], runCall: RunWaveCall): Promise<WaveAnswer[]> =>
  Promise.all(
    calls.map(async ({ index, ...call }) => {
      try {
        return { answer: await runCall(call), index, ok: true }
      } catch (error) {
        return { error: messageOf(error), index, ok: false }
      }
    }),
  )

const notFound = () => new Response('Not Found', { status: 404 })

/** One shard sent to the Worker itself: answered only when signed, fresh, and for a user the MCP admits. */
export async function answerWaveShard(input: {
  allows: (user: number | string) => Promise<boolean>
  body: string
  now?: () => number
  runCall: RunWaveCall
  secret: string
  shards: number
  signature: null | string
}): Promise<Response> {
  const { allows, body, now = Date.now, runCall, secret, shards, signature } = input
  const given = signature ? bytesOf(signature) : null
  if (!given || !(await crypto.subtle.verify('HMAC', await keyOf(secret, 'verify'), given, encoder.encode(body)))) return notFound()
  let parsed: ShardBody
  try {
    parsed = JSON.parse(body) as ShardBody
  } catch {
    return notFound()
  }
  if (!Array.isArray(parsed.calls) || parsed.calls.length > waveMaxCallsOf(shards)) return notFound()
  if (typeof parsed.issuedAt !== 'number' || Math.abs(now() - parsed.issuedAt) > WAVE_MAX_AGE_MS) return notFound()
  if (!(await allows(parsed.user))) return notFound()
  return Response.json({ answers: await runShard(parsed.calls, runCall) })
}

/** POST /api/wave/shard: the Worker's own shards. Not for clients; `access` is the MCP's own access rule. */
export const waveShardEndpoint = ({
  access,
  runCall,
  shards,
}: {
  access: (args: { req: PayloadRequest }) => boolean | Promise<boolean>
  runCall: RunWaveCall
  shards: number
}): Endpoint => ({
  method: 'post',
  path: WAVE_SHARD_PATH,
  handler: async (req) =>
    answerWaveShard({
      allows: async (id) => {
        // the user is loaded the way a sign-in loads one; what that user may do is the MCP's access to say
        const user = await req.payload.findByID({ id, collection: 'users', depth: 0, disableErrors: true, overrideAccess: true })
        if (!user) return false
        req.user = { ...user, collection: 'users' } as PayloadRequest['user']
        return access({ req })
      },
      body: (await req.text?.()) ?? '',
      runCall,
      secret: req.payload.secret,
      shards,
      signature: req.headers.get(WAVE_SIGNATURE_HEADER),
    }),
})

async function askSelf(self: SelfFetcher, url: string, secret: string, body: ShardBody): Promise<WaveAnswer[] | null> {
  try {
    const text = JSON.stringify(body)
    const response = await self.fetch(
      new Request(url, { body: text, headers: { 'content-type': 'application/json', [WAVE_SIGNATURE_HEADER]: await signWaveBody(secret, text) }, method: 'POST' }),
    )
    if (!response.ok) return null
    const { answers } = (await response.json()) as { answers?: WaveAnswer[] }
    return Array.isArray(answers) && answers.length === body.calls.length ? answers : null
  } catch {
    return null
  }
}

/** Runs the calls as one wave over `shards` shards: call i goes to shard i mod shards. */
export async function runWave(options: {
  calls: WaveCall[]
  now?: () => number
  /** The Worker's own origin, for example https://os.uuidna.com. */
  origin: string
  runCall: RunWaveCall
  secret: string
  self?: null | SelfFetcher
  shards: number
  /** The Payload user the wave runs for; without one no shard is sent to the Worker itself. */
  user?: null | number | string
}): Promise<Wave> {
  const { calls, now = Date.now, origin, runCall, secret, self, shards: count, user } = options
  const max = waveMaxCallsOf(count)
  if (calls.length > max) throw new RangeError(`a wave takes at most ${max} calls, got ${calls.length}`)
  const url = new URL(`/api${WAVE_SHARD_PATH}`, origin).toString()
  let invocations = 0
  const shards = await Promise.all(
    Array.from({ length: count }, (_, shard) => calls.map((call, index) => ({ ...call, index })).filter(({ index }) => index % count === shard))
      .map(async (items, shard) => {
        if (items.length === 0) return { answers: [] as WaveAnswer[], report: null }
        const sent = self && user != null ? await askSelf(self, url, secret, { calls: items, issuedAt: now(), user }) : null
        if (sent) invocations += 1
        const answers = sent ?? (await runShard(items, runCall))
        return { answers, report: { shard, size: items.length, via: sent ? 'self-binding' : 'in-process' } as WaveShardReport }
      }),
  )
  return {
    answers: shards.flatMap((s) => s.answers).sort((a, b) => a.index - b.index),
    invocations,
    shards: shards.flatMap((s) => (s.report ? [s.report] : [])),
  }
}
