// qpu-verify: the three perspectives of one verification — technical, legal, accounting — read from ONE answer, so
// that a git hook and a Payload hook cannot reach different verdicts: both call `verifyAll`.
//
// It asked three doors until it was measured. Every qpu answer seals, in its own `_meta`, almost everything the
// other two doors were being asked for:
//
//   _meta.proof.answer     this answer's content address and its SHA-256 — the pair the fold's own bound requires,
//                          since the fold is tamper-evident but not collision-resistant on its own
//   _meta.proof.register   the capacity register and its parts, on EVERY answer, not only on metrics'
//   _meta.account          the coin and coil of this very call, balanced, with an explicit hallucination flag
//   _meta.leaks            found - redacted = 0, under textbook_leaks_redacted
//   _meta.bytes            the byte line of this answer, sealed and balanced, under textbook_chain_bits
//   _meta.license          the licence that what is built from the answer must carry
//
// So the gate now makes one call. What it no longer asks per commit is named here rather than quietly dropped:
// `legal { court: true }`'s count of gate rules, and `metrics`'s register coin. Both are the server's general
// posture, true of every answer alike and of no claim in particular; what replaced them — this answer's own coin,
// seal, leak check and register — is about the claim under test. That is a tighter gate on fewer calls, not a
// looser one, and the two global facts remain one call away for anyone who wants to assert them.
//
// Fail-closed by construction. `callSealed` throws when an answer carries no licence, an unreachable door throws,
// and every perspective must hold for the verdict to hold: nothing here can turn a missing answer into a pass.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { attribution, callSealed, type Door, type License } from '../catalogue/mcp'
import { type Held, heldWithin, type Witness, witness } from './witness'

/** qpu's hosted door, the same one the catalogue plugin reads. */
export const QPU_DOOR: Door = { url: process.env.QPU_URL ?? 'https://qpu.uuidna.com/mcp' }

/** A part of the register, in either of the two shapes the doors answer with. */
type Part = { bits?: number; digits?: number; free?: number; part?: string; qubits?: number }

/**
 * The register, in either shape.
 *
 * The two doors use the same key for different quantities, which is the whole 122/128 confusion in one field:
 * `metrics.quantumCapacity.register.qubits` is 128, the TOTAL, with the free count in `free`; `_meta.proof.register`
 * has no total and calls the FREE count `qubits`. Reading `free` first, and `qubits` only in its absence, is what
 * keeps them apart — the reverse would silently check 122 against 128 and refuse every honest answer.
 */
type Register = {
  bits?: number
  digits?: number
  free?: number
  formula?: string
  gateway?: number
  hexbit?: number
  parts?: Part[]
  perHandle?: number
  qubits?: number
  theorem?: string
  version?: number
}

type Proof = { answer?: { address?: string; sha256?: string }; register?: Register }
type Account = { balanced?: boolean; coils?: number; coins?: number; credits?: number; debits?: number; hallucination?: boolean }
type Leaks = { found?: number; holds?: boolean; redacted?: number }
type Bytes = { balanced?: boolean; bytes?: number; sealed?: boolean }
type Meta = { account?: Account; bytes?: Bytes; leaks?: Leaks; proof?: Proof }

export type Verdict = {
  /** every perspective holds */
  holds: boolean
  /** why it does not hold, one line per failure; empty when it holds */
  refusals: string[]
  /** how many doors were asked to reach this verdict: 0 when a held answer decided it */
  doors: number
  /** what the answer decided about itself with no door asked; null when the door was just asked */
  witness: null | Witness
  /**
   * What this run measured about itself, on whatever machine ran it. Nothing here is typed: the milliseconds are
   * read from the clock, the hexbit count from the register the answer carried. A speedup quoted from one machine
   * is a fact about that machine, so the gate prints its own line and no figure is written down beside it.
   */
  ceiling: { decidedInMs: number; doors: number; hexbits: number }
  technical: { accepted: boolean; statement: null | string; theorem: string }
  legal: { attribution: string; found: number; leaks: boolean; redacted: number; spdx: string }
  accounting: {
    address: string
    balanced: boolean
    credits: number
    debits: number
    hallucination: boolean
    reconciliation: Reconciliation
    sealed: boolean
    sha256: string
  }
}

/** The register's two units, summed from the parts the answer carried — never from a constant written here. */
export type Reconciliation = {
  /** every sum below agrees with the register in the same answer, and the formula if one was stated */
  holds: boolean
  /** hex digits: the parts' sum, then the register's own count */
  digits: { parts: number; register: number }
  /** bits: the parts' sum, then the register's own count */
  bits: { parts: number; register: number }
  /** free bits: the parts' sum, then the register's own count */
  free: { parts: number; register: number }
  /**
   * The door's own formula. `stated` is false for a shape that carries no version and gateway counts — then there is
   * no formula to check and none is claimed; the sums alone carry the reconciliation, and this field says so rather
   * than reporting a check that never ran as passed.
   */
  formula: { holds: boolean; stated: boolean; text: string }
  /** which part carries each unfree bit, so the 6 are named and not merely subtracted */
  sealed: { bits: number; part: string }[]
}

/**
 * One register out of either shape.
 *
 * `_meta.proof.register` gives each part only its qubits, so a part's digit count is derived by dividing by the
 * hexbit width; a width that does not divide it exactly yields NaN, which fails every comparison below rather than
 * rounding into a total that looks right.
 */
const normalise = (register: Register): Required<Pick<Register, 'bits' | 'digits' | 'free' | 'hexbit'>> & {
  formula: string
  gateway: null | number
  parts: { bits: number; digits: number; free: number; part: string }[]
  version: null | number
} => {
  const hexbit = register.hexbit ?? 0
  const parts = (register.parts ?? []).map((p) => {
    const bits = p.bits ?? p.qubits ?? 0
    return {
      bits,
      digits: p.digits ?? (hexbit > 0 && bits % hexbit === 0 ? bits / hexbit : NaN),
      free: p.free ?? 0,
      part: p.part ?? '(unnamed)',
    }
  })
  const bits = register.bits ?? parts.reduce((t, p) => t + p.bits, 0)
  return {
    bits,
    // metrics states the digit count; _meta.proof does not, so it comes from the width there
    digits: register.digits ?? (hexbit > 0 && bits % hexbit === 0 ? bits / hexbit : NaN),
    formula: register.formula ?? '',
    free: register.free ?? register.qubits ?? -1,
    gateway: register.gateway ?? null,
    hexbit,
    parts,
    version: register.version ?? null,
  }
}

/**
 * The parts summed against the register they came from. A part whose figures are missing contributes nothing to the
 * sums, so an answer that drops a part fails the comparison instead of quietly reducing the total it is checked
 * against: there is no reading of a short answer that passes.
 */
export const reconcile = (input: Register = {}): Reconciliation => {
  const r = normalise(input)
  const digits = { parts: r.parts.reduce((t, p) => t + p.digits, 0), register: r.digits }
  const bits = { parts: r.parts.reduce((t, p) => t + p.bits, 0), register: r.bits }
  const free = { parts: r.parts.reduce((t, p) => t + p.free, 0), register: r.free }
  // The formula read as arithmetic, not as a string: digits at hexbit width, less the version nibble and the gateway
  // bits, is the free count. Computed from the figures beside it, so a stale formula string cannot pass.
  const stated = r.version !== null && r.gateway !== null && r.hexbit > 0
  const formula = {
    holds: stated && r.digits * r.hexbit - r.version! - r.gateway! === r.free && r.digits * r.hexbit === r.bits,
    stated,
    text: r.formula,
  }
  const sealed = r.parts.filter((p) => p.bits > p.free).map((p) => ({ bits: p.bits - p.free, part: p.part }))
  return {
    holds:
      r.parts.length > 0 &&
      digits.parts === digits.register &&
      bits.parts === bits.register &&
      free.parts === free.register &&
      (!stated || formula.holds),
    digits,
    bits,
    free,
    formula,
    sealed,
  }
}

type VerifyAnswer = { accepted?: boolean; statement?: null | string }

/**
 * The three perspectives at once, from one answer. `theorem` is the claim under test.
 *
 * The `verify` door resolves a bare name to the one the register holds (`vocabulary_whole` and
 * `Iso.vocabulary_whole` both answer accepted, with the same statement); the `textbook` door does not, and answers a
 * bare name with `accepted: false` and every field null. That is "not found", not "rejected", and reading the two as
 * the same thing is how a proved theorem gets mistaken for a broken one. A name neither door knows answers
 * `accepted: false` with a null statement here too, and is refused as unknown rather than as a failed proof.
 */
export const verifyAll = async (theorem: string, door: Door = QPU_DOOR): Promise<Verdict> => {
  const from = performance.now()
  const answer = await callSealed<VerifyAnswer>(door, 'verify', { theorem })
  return perspectives(theorem, answer.result, answer.meta, answer.license, 1, null, from)
}

/**
 * The three perspectives read off one answer, whether it has just arrived or was held.
 *
 * One implementation, so the fast path and the door path cannot reach different verdicts — the whole point of the
 * gate. `doors` records how many calls it took and `w` the witness that decided a held answer, so a verdict always
 * says on what it rests.
 */
const perspectives = (
  theorem: string,
  result: VerifyAnswer,
  rawMeta: Record<string, unknown>,
  license: License,
  doors: number,
  w: null | Witness,
  from: number,
): Verdict => {
  const answer = { license, result }
  const meta = rawMeta as Meta
  const proof = meta.proof ?? {}
  const account = meta.account ?? {}
  const leaks = meta.leaks ?? {}
  const bytes = meta.bytes ?? {}
  const refusals: string[] = []

  const accepted = answer.result.accepted === true
  const statement = answer.result.statement ?? null
  if (!accepted) {
    refusals.push(
      statement === null
        ? `technical: the register holds no theorem named ${theorem} — not found, which is not the same as rejected; name it as the register does`
        : `technical: the kernel does not accept ${theorem}`,
    )
  }

  // Legal: the licence this answer carries, and its own redaction check. `callSealed` has already thrown if the
  // licence is missing, so reaching here means it is present; what is checked here is that nothing leaked with it.
  if (leaks.holds !== true) refusals.push(`legal: the answer's redaction check does not hold — ${leaks.found ?? '?'} found, ${leaks.redacted ?? '?'} redacted`)

  // Accounting: this call's own coin, this answer's own byte line, and the register the answer carried.
  if (account.balanced !== true) refusals.push(`accounting: this call's coin is not balanced — ${account.debits ?? '?'} debited against ${account.credits ?? '?'} credited`)
  if (account.debits !== account.credits) refusals.push(`accounting: double entry broken — ${account.debits} debited against ${account.credits} credited`)
  if (account.hallucination === true) refusals.push('accounting: the answer is flagged as hallucinated')
  if (bytes.sealed !== true) refusals.push('accounting: the answer\u2019s byte line is not sealed')
  if (bytes.balanced !== true) refusals.push('accounting: the answer\u2019s byte line is not balanced')

  const address = proof.answer?.address ?? ''
  const sha256 = proof.answer?.sha256 ?? ''
  if (!address) refusals.push('accounting: the answer carries no content address, so it cannot be verified again without asking')
  if (!sha256) refusals.push('accounting: the answer carries no SHA-256, and the fold alone is not collision-resistant')

  const reconciliation = reconcile(proof.register)
  if (proof.register === undefined) {
    // Said once and plainly: without a register there is nothing to sum, and three comparisons against absent
    // figures only bury that under arithmetic about NaN.
    refusals.push('accounting: the answer carried no register, so its two units cannot be reconciled')
  } else if (!reconciliation.holds) {
    const { bits, digits, formula, free } = reconciliation
    if (digits.parts !== digits.register) refusals.push(`accounting: the parts hold ${digits.parts} digit(s) against the register's ${digits.register}`)
    if (bits.parts !== bits.register) refusals.push(`accounting: the parts hold ${bits.parts} bit(s) against the register's ${bits.register}`)
    if (free.parts !== free.register) refusals.push(`accounting: the parts hold ${free.parts} free bit(s) against the register's ${free.register}`)
    if (formula.stated && !formula.holds) refusals.push(`accounting: the register's own arithmetic does not close — ${formula.text || '(no formula given)'}`)
    if (reconciliation.sealed.length === 0 && free.register !== bits.register) refusals.push('accounting: unfree bits are counted but no part carries them')
  }

  if (w && !w.holds) refusals.push(...w.refusals)

  return {
    holds: refusals.length === 0,
    refusals,
    doors,
    witness: w,
    ceiling: {
      decidedInMs: Math.round((performance.now() - from) * 10) / 10,
      doors,
      hexbits: w?.cluster.hexbits ?? reconciliation.digits.register,
    },
    technical: { accepted, statement, theorem },
    legal: {
      attribution: attribution(answer.license as License),
      found: leaks.found ?? -1,
      leaks: leaks.holds === true,
      redacted: leaks.redacted ?? -1,
      spdx: answer.license.spdx,
    },
    accounting: {
      address,
      balanced: account.balanced === true && bytes.balanced === true,
      credits: account.credits ?? -1,
      debits: account.debits ?? -1,
      hallucination: account.hallucination === true,
      reconciliation,
      sealed: bytes.sealed === true,
      sha256,
    },
  }
}

/** The register in one line: both units, and where the unfree bits sit. */
const register = (v: Verdict): string => {
  const { bits, digits, free, holds, sealed } = v.accounting.reconciliation
  const where = sealed.map((s) => `${s.bits} in ${s.part}`).join(', ')
  return `${holds ? 'reconciled' : 'REFUSED'}  ${digits.parts} digit(s) = ${bits.parts} bit(s) = ${free.parts} free + ${bits.parts - free.parts} sealed (${where || 'none'})`
}

/** One line per perspective, for a hook that writes to a terminal. */
export const lines = (v: Verdict): string[] => [
  `technical  ${v.technical.accepted ? 'accepted' : 'REFUSED'}  ${v.technical.theorem}`,
  `legal      ${v.legal.leaks ? 'no leak' : 'LEAKED'}  ${v.legal.spdx}  ${v.legal.attribution}`,
  `accounting ${v.accounting.balanced ? 'balanced' : 'REFUSED'}  ${v.accounting.debits} debit / ${v.accounting.credits} credit  sealed ${v.accounting.sealed}  ${v.accounting.address}`,
  `register   ${register(v)}`,
  `doors      ${v.doors} asked, sha256 ${v.accounting.sha256.slice(0, 16)}…`,
  `ceiling    ${v.ceiling.hexbits} hexbit(s) decided over ${v.ceiling.doors} door call(s) in ${v.ceiling.decidedInMs} ms, on this machine`,
  ...(v.witness
    ? [
        `witness    ${v.witness.cluster.hexbits} hexbit(s) by trinity ${Object.entries(v.witness.cluster.byTrinity).map(([t, n]) => `${t}:${n}`).join(' ')}  rehashed here, no door asked`,
      ]
    : []),
  ...v.refusals.map((r) => `  refused: ${r}`),
]


// ---------------------------------------------------------------------------------------------------------------
// The fast path: a held answer, verified here, costs no door call.
//
// Measured: the door call is 1.10–1.37 s and loading this module graph is 0.07–0.09 s, so the door IS the gate's
// runtime. A held answer whose canonical text still rehashes to the SHA-256 it carried, and whose address's hexbit
// cluster decides, needs no call at all.
//
// The cache lives under node_modules/.cache, which no repository tracks, so nothing here can be committed by
// accident. An entry ages out: a witness says the answer is intact, never that the door would still give it.

/** Where held answers live. Outside the tree on purpose: a verification record is not source. */
export const HELD_DIR = process.env.QPU_HELD_DIR ?? join(process.cwd(), 'node_modules', '.cache', 'qpu-verify')

/** How long a held answer is accepted without asking again. */
export const HELD_HOURS = Number(process.env.QPU_HELD_HOURS ?? 24)

const heldPath = (theorem: string) => join(HELD_DIR, `${theorem.replace(/[^\w.-]/g, '_')}.json`)

/** Read a held answer, or null when there is none and when one cannot be read. */
export const readHeld = (theorem: string): Held | null => {
  const path = heldPath(theorem)
  if (!existsSync(path)) return null
  try {
    const held = JSON.parse(readFileSync(path, 'utf8')) as Held
    return held.theorem === theorem && typeof held.address === 'string' && typeof held.at === 'string' ? held : null
  } catch {
    return null
  }
}

/** Keep an answer for next time. Failure to write is not failure to verify, so it is swallowed. */
export const keepHeld = (held: Held): void => {
  try {
    mkdirSync(HELD_DIR, { recursive: true })
    writeFileSync(heldPath(held.theorem), JSON.stringify(held))
  } catch {
    /* a cache that cannot be written just means the next run asks the door */
  }
}

/**
 * The claim verified, by a held answer where one decides and by the door where none does.
 *
 * Order matters: the witness runs first and a held answer that fails it is discarded rather than reported, because a
 * kept copy that does not rehash to its own SHA-256 says nothing about the claim — only that the copy is bad. The
 * door is then asked exactly as if nothing had been held.
 */
export const verifyFast = async (
  theorem: string,
  door: Door = QPU_DOOR,
  options: { fresh?: boolean; hours?: number } = {},
): Promise<Verdict> => {
  const from = performance.now()
  const hours = options.hours ?? HELD_HOURS
  if (!options.fresh) {
    const held = readHeld(theorem)
    if (held && heldWithin(held, hours)) {
      const w = witness(held)
      if (w.holds) return perspectives(theorem, held.result as VerifyAnswer, held.meta, held.license, 0, w, from)
    }
  }
  const answer = await callSealed<VerifyAnswer>(door, 'verify', { theorem })
  const address = ((answer.meta.proof ?? {}) as { answer?: { address?: string } }).answer?.address ?? ''
  if (address) keepHeld({ address, at: new Date().toISOString(), license: answer.license, meta: answer.meta, result: answer.result, theorem })
  return perspectives(theorem, answer.result, answer.meta, answer.license, 1, null, from)
}
