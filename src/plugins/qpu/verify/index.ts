// qpu-verify: the three perspectives of one verification — technical, legal, accounting — asked of the doors that
// own them, in one pass, so that a git hook and a Payload hook cannot reach different verdicts: both call `verifyAll`.
//
// Each perspective is answered by the door whose own theorems decide it, never by this file:
//   technical   verify { theorem }      — the kernel accepts the theorem, or it does not
//   legal       legal  { court: true }  — the gate rules, and the licence the answer itself carries
//   accounting  metrics { }             — the capacity gate, the coin's double entry, and the register reconciled
//
// The register is counted in two units at once, and reading one as the other is the mistake this gate exists to
// stop: `digits` counts hex digits (32, one per ledger line), `free` counts bits (122). They are the same register,
// bridged by `metrics.quantumCapacity.parts` — handle, version, program, variant, tail — which sums to both. The
// door states the bridge as `32 * 4 - 4 - 2 = 122` under `textbook_hexbit_gateway_ftl`; this file checks that the
// parts it was handed actually sum that way, rather than quoting the formula and trusting it.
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
    reconciliation: Reconciliation
    sealed: boolean
  }
}

type VerifyAnswer = { accepted?: boolean; statement?: null | string }
type LegalAnswer = { count?: number; rules?: unknown[] }
type Part = { bits?: number; digits?: number; free?: number; part?: string }
type Register = {
  bits?: number
  digits?: number
  free?: number
  formula?: string
  gateway?: number
  hexbit?: number
  qubits?: number
  theorem?: string
  version?: number
}
type MetricsAnswer = {
  quantumCapacity?: {
    free?: number
    gate?: { evidence?: string; holds?: boolean; theorem?: string }
    parts?: Part[]
    receipt?: { balanced?: boolean; coin?: string; credits?: number; debits?: number; sealed?: boolean }
    register?: Register
  }
}

/** The register's two units, summed from the parts the door handed over — never from a constant written here. */
export type Reconciliation = {
  /** every sum below agrees with the register the same answer carries */
  holds: boolean
  /** hex digits: the parts' sum, then the register's own count */
  digits: { parts: number; register: number }
  /** bits: the parts' sum, then the register's own count */
  bits: { parts: number; register: number }
  /** free bits: the parts' sum, then the register's own count */
  free: { parts: number; register: number }
  /** the door's own formula, and whether its arithmetic lands on the free count */
  formula: { holds: boolean; text: string }
  /** which part carries each unfree bit, so the 6 are named and not merely subtracted */
  sealed: { bits: number; part: string }[]
}

const sum = (parts: Part[], of: (p: Part) => number): number => parts.reduce((t, p) => t + of(p), 0)

/**
 * The parts summed against the register they came from. A part whose figures are missing contributes nothing to the
 * sums, so an answer that drops a part fails the comparison instead of quietly reducing the total it is checked
 * against: there is no reading of a short answer that passes.
 */
export const reconcile = (capacity: { parts?: Part[]; register?: Register } = {}): Reconciliation => {
  const parts = capacity.parts ?? []
  const register = capacity.register ?? {}
  const digits = { parts: sum(parts, (p) => p.digits ?? 0), register: register.digits ?? -1 }
  const bits = { parts: sum(parts, (p) => p.bits ?? 0), register: register.bits ?? -1 }
  const free = { parts: sum(parts, (p) => p.free ?? 0), register: register.free ?? -1 }
  const hexbit = register.hexbit ?? 0
  const text = register.formula ?? ''
  // The formula read as arithmetic, not as a string: digits at hexbit width, less the version nibble and the
  // gateway bits, is the free count. Computed from the figures beside it, so a stale formula string cannot pass.
  const computed = digits.register * hexbit - (register.version ?? 0) - (register.gateway ?? 0)
  const formula = { holds: computed === free.register && digits.register * hexbit === bits.register, text }
  const sealed = parts
    .filter((p) => (p.bits ?? 0) > (p.free ?? 0))
    .map((p) => ({ bits: (p.bits ?? 0) - (p.free ?? 0), part: p.part ?? '(unnamed)' }))
  return {
    holds:
      parts.length > 0 &&
      digits.parts === digits.register &&
      bits.parts === bits.register &&
      free.parts === free.register &&
      formula.holds,
    digits,
    bits,
    free,
    formula,
    sealed,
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

  const reconciliation = reconcile(capacity)
  if (!reconciliation.holds) {
    const { bits, digits, formula, free } = reconciliation
    if (digits.parts !== digits.register) refusals.push(`accounting: the parts hold ${digits.parts} digit(s) against the register's ${digits.register}`)
    if (bits.parts !== bits.register) refusals.push(`accounting: the parts hold ${bits.parts} bit(s) against the register's ${bits.register}`)
    if (free.parts !== free.register) refusals.push(`accounting: the parts hold ${free.parts} free bit(s) against the register's ${free.register}`)
    if (!formula.holds) refusals.push(`accounting: the register's own arithmetic does not close — ${formula.text || '(no formula given)'}`)
    if (refusals.length === 0) refusals.push('accounting: the register answered no parts, so its two units cannot be reconciled')
  }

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
      reconciliation,
      sealed: receipt.sealed === true,
    },
  }
}

/** One line per perspective, for a hook that writes to a terminal. */
export const lines = (v: Verdict): string[] => [
  `technical  ${v.technical.accepted ? 'accepted' : 'REFUSED'}  ${v.technical.theorem}`,
  `legal      ${v.legal.rules} gate rule(s)  ${v.legal.spdx}  ${v.legal.attribution}`,
  `accounting ${v.accounting.holds && v.accounting.balanced ? 'balanced' : 'REFUSED'}  ${v.accounting.debits} debit / ${v.accounting.credits} credit on ${v.accounting.coin}  ${v.accounting.evidence}`,
  `register   ${r0(v)}`,
  ...v.refusals.map((r) => `  refused: ${r}`),
]

/** The register in one line: both units, and where the unfree bits sit. */
const r0 = (v: Verdict): string => {
  const { bits, digits, free, holds, sealed } = v.accounting.reconciliation
  const where = sealed.map((s) => `${s.bits} in ${s.part}`).join(', ')
  return `${holds ? 'reconciled' : 'REFUSED'}  ${digits.parts} digit(s) = ${bits.parts} bit(s) = ${free.parts} free + ${bits.parts - free.parts} sealed (${where || 'none'})`
}
