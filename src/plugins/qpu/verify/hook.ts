// The Payload side of qpu-verify: the same verification as the git hook, as a collection hook.
//
// A document that carries a claim does not save while that claim's three perspectives do not hold. The refusal is an
// APIError, so Payload answers it to the admin UI and to the REST and MCP writers alike, with the perspective that
// refused named in the message.

import type { CollectionBeforeChangeHook } from 'payload'

import { APIError } from 'payload'

import type { Door } from '../catalogue/mcp'

import { QPU_DOOR, verifyAll } from './index'

export type QpuVerifiedOptions = {
  /** qpu's door; omit for the hosted one. */
  door?: Door
  /**
   * Which theorem the document claims: a field name to read it from, or a function of the document and the request's
   * own context. A document that names none is passed through — this hook gates claims, it does not invent them.
   *
   * `context` matters because a claim is often not a column. `gate:schema` freezes the D1 schema and the generated
   * types as a contract, so a collection cannot grow a `theorem` field without failing that gate; Payload's
   * per-request context carries the claim instead, and the writer that knows a document is a theorem says so there.
   * Guessing from a title would be worse than no gate: it would refuse every ordinary post.
   */
  theorem: ((args: { context: Record<string, unknown>; data: Record<string, unknown> }) => string | undefined) | string
}

/**
 * Refuses a create or update whose claim does not verify from all three perspectives at once.
 *
 * The three are asked of qpu's own doors on every write rather than cached, because a claim that held at the last
 * deploy is not a claim that holds now: the kernel's acceptance, the court's rules and the register's balance are
 * each live facts. A door that cannot be reached refuses the write; it never passes it.
 */
export const qpuVerified =
  (options: QpuVerifiedOptions): CollectionBeforeChangeHook =>
  async ({ data, operation, req }) => {
    if (operation !== 'create' && operation !== 'update') return data

    const claimed =
      typeof options.theorem === 'function'
        ? options.theorem({ context: (req.context ?? {}) as Record<string, unknown>, data: data as Record<string, unknown> })
        : (data as Record<string, unknown>)[options.theorem]
    const theorem = typeof claimed === 'string' ? claimed.trim() : ''
    if (!theorem) return data

    let verdict
    try {
      verdict = await verifyAll(theorem, options.door ?? QPU_DOOR)
    } catch (error) {
      // fail closed: an unreachable or unlicensed door is a refusal, never a pass
      throw new APIError(`qpu-verify: ${theorem} could not be verified — ${error instanceof Error ? error.message : String(error)}`, 502)
    }

    if (!verdict.holds) throw new APIError(`qpu-verify: ${theorem} does not hold — ${verdict.refusals.join('; ')}`, 422)

    req.payload.logger.info(
      `qpu-verify: ${theorem} holds — kernel accepted, no leak, ${verdict.accounting.debits}/${verdict.accounting.credits} balanced, answer ${verdict.accounting.address} in ${verdict.doors} door call(s)`,
    )
    return data
  }
