// qpu-verify: the three perspectives of one verification — technical, legal, accounting — asked of the doors that
// own them, in one pass, so that a git hook and a Payload hook cannot reach different verdicts: both call `verifyAll`.
//
// Each perspective is answered by the door whose own theorems decide it, never by this file:
//   technical   verify { theorem }      — the kernel accepts the theorem, or it does not
//   legal       legal  { court: true }  — the gate rules, and the licence the answer itself carries
//   accounting  metrics { }             — the capacity gate and the coin's double entry
//
// Fail-closed by construction. `callLicensed` throws when an answer carries no licence, an unreachable door throws,
// and every perspective must hold for the verdict to hold: nothing here can turn a missing answer into a pass.

import { attribution, callLicensed, type Door } from '../catalogue/mcp'

/** qpu's hosted door, the same one the catalogue plugin reads. */
export const QPU_DOOR: Door = { url: process.env.QPU_URL ?? 'https://qpu.uuidna.com/mcp' }

export type Verdict = {
  /** every perspective holds */
  holds: boolean
  /** why it does not hold, one line per failure; empty when it holds */
  refusals: string[]
  technical: { theorem: string; accepted: boolean; statement: null | string }
  legal: { attribution: string; rules: number; spdx: string }
  accounting: {
    balanced: boolean
    coin: string
    credits: number
    debits: number
    evidence: string
    free: number
    gate: string
    holds: boolean
    qubits: number
    sealed: boolean
  }
}

type VerifyAnswer = { accepted?: boolean; statement?: null | string }
type LegalAnswer = { count?: number; rules?: unknown[] }
type MetricsAnswer = {
  quantumCapacity?: {
    free?: number
    gate?: { evidence?: string; holds?: boolean; theorem?: string }
    receipt?: { balanced?: boolean; coin?: string; credits?: number; debits?: number; sealed?: boolean }
    register?: { qubits?: number }
  }
}

/**
 * The three perspectives at once. `theorem` is the claim under test.
 *
 * The `verify` door resolves a bare name to the one the register holds (`vocabulary_whole` and
 * `Iso.vocabulary_whole` both answer accepted, with the same statement); the `textbook` door does not, and answers a
 * bare name with `accepted: false` and every field null. That is "not found", not "rejected", and reading the two as
 * the same thing is how a proved theorem gets mistaken for a broken one. A name neither door knows answers
 * `accepted: false` with a null statement here too, and is refused as unknown rather than as a failed proof.
 */
export const verifyAll = async (theorem: string, door: Door = QPU_DOOR): Promise<Verdict> => {
  const [technical, legal, accounting] = await Promise.all([
    callLicensed<VerifyAnswer>(door, 'verify', { theorem }),
    callLicensed<LegalAnswer>(door, 'legal', { court: true }),
    callLicensed<MetricsAnswer>(door, 'metrics', {}),
  ])

  const capacity = accounting.result.quantumCapacity ?? {}
  const receipt = capacity.receipt ?? {}
  const gate = capacity.gate ?? {}
  const refusals: string[] = []

  const accepted = technical.result.accepted === true
  const statement = technical.result.statement ?? null
  if (!accepted) {
    refusals.push(
      statement === null
        ? `technical: the register holds no theorem named ${theorem} — not found, which is not the same as rejected; name it as the register does`
        : `technical: the kernel does not accept ${theorem}`,
    )
  }

  const rules = legal.result.count ?? legal.result.rules?.length ?? 0
  if (rules === 0) refusals.push('legal: the court answered no rules, so no gate can cite one')

  if (gate.holds !== true) refusals.push(`accounting: the capacity gate ${gate.theorem ?? '(unnamed)'} does not hold`)
  if (receipt.balanced !== true) refusals.push('accounting: the register coin is not balanced')
  if (receipt.sealed !== true) refusals.push('accounting: the register coin is not sealed')
  if (receipt.debits !== receipt.credits) refusals.push(`accounting: double entry broken — ${receipt.debits} debited against ${receipt.credits} credited`)

  return {
    holds: refusals.length === 0,
    refusals,
    technical: { theorem, accepted, statement },
    legal: { attribution: attribution(legal.license), rules, spdx: legal.license.spdx },
    accounting: {
      balanced: receipt.balanced === true,
      coin: receipt.coin ?? '',
      credits: receipt.credits ?? -1,
      debits: receipt.debits ?? -1,
      evidence: gate.evidence ?? '',
      free: capacity.free ?? -1,
      gate: gate.theorem ?? '',
      holds: gate.holds === true,
      qubits: capacity.register?.qubits ?? -1,
      sealed: receipt.sealed === true,
    },
  }
}

/** One line per perspective, for a hook that writes to a terminal. */
export const lines = (v: Verdict): string[] => [
  `technical  ${v.technical.accepted ? 'accepted' : 'REFUSED'}  ${v.technical.theorem}`,
  `legal      ${v.legal.rules} gate rule(s)  ${v.legal.spdx}  ${v.legal.attribution}`,
  `accounting ${v.accounting.holds && v.accounting.balanced ? 'balanced' : 'REFUSED'}  ${v.accounting.debits} debit / ${v.accounting.credits} credit on ${v.accounting.coin}  ${v.accounting.evidence}`,
  ...v.refusals.map((r) => `  refused: ${r}`),
]
