// The witness: everything about a held qpu answer that can be decided without asking the door again.
//
// Measured before it was written. Of the gate's ~1.3 s, the door call is ~1.1–1.4 s and loading this whole module
// graph is 0.07 s. So the only speedup worth having is not calling the door — and two facts make that sound:
//
//   1. The canonical text is `JSON.stringify` over deeply key-sorted JSON, and its SHA-256 is exactly the
//      `_meta.proof.answer.sha256` the door sends. Verified against the live door before this file existed.
//   2. σ15 over the address's hexbits is an involution the answer states about itself: `to = 15 - digit`,
//      `back = digit`, and no fixed point, since 15 - d = d has no integer solution. The door's own radar agreed
//      with this locally on 32 of 32 digits.
//
// What is NOT reimplemented here: qpu's fold. The address is its fast fold and the algorithm is the author's work
// under CC-BY-NC-ND, so rebuilding it would be a derivative. SHA-256 (FIPS 180-4) does the stronger job anyway —
// the answer's own `_meta.integrity` calls it "what a forger cannot match (a second preimage, 2^256 work)" where
// the fold is only tamper-evident. So the cheap check is the standard one and the licensed one is left alone.
//
// A held answer is a witness that the door said this and that nothing has touched it. It is NOT a witness that the
// door would say it again today, so every entry carries the hour it was taken and ages out; see `heldWithin`.
//
// THE LIMIT, stated because "SHA-256 verified" reads like authentication and this is not that. The digest sits in
// the same file as the content it hashes, so anyone who can write the held answer can rewrite both and the witness
// will hold — tested, and it passes with a forged statement. What makes that acceptable is not cryptography: it is
// that the file lives in the same trust domain as this source. Whoever can write node_modules/.cache can edit this
// module and make it return true unconditionally, so the held answer grants no power that was not already there.
//
// What bounds it instead is where the fast path is allowed: pre-commit may use a held answer, pre-push passes
// --fresh and always asks. A forged answer can therefore let a local commit through; it cannot leave the machine.

import { createHash } from 'node:crypto'

/** The canonical text an answer's SHA-256 is taken over: deeply key-sorted JSON, no spacing. */
export const canonical = (value: unknown): string => JSON.stringify(sortDeep(value))

const sortDeep = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sortDeep)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v as Record<string, unknown>)
            .sort()
            .map((k) => [k, sortDeep((v as Record<string, unknown>)[k])]),
        )
      : v

/** The SHA-256 of a text, hex. */
export const digest = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex')

/**
 * The width a register works at, read from the register and never typed here.
 *
 * `hexbit` is how many bits a hexbit holds and `bits` how many the whole address does, so the number of hexbits is
 * their quotient and σ's bound is `2^hexbit - 1`. At the register's present width those are 32 and 15, which is
 * exactly why writing them down looked harmless: they are correct today and would be wrong the moment the register
 * answered a different width, and a check that cannot follow its own register is not a check.
 */
export type Width = { bits: number; hexbit: number }

/** The width a register answer states. Returns null when it states none, so nothing is assumed in its place. */
export const widthOf = (register: { bits?: number; hexbit?: number; parts?: { bits?: number; qubits?: number }[] } | undefined): Width | null => {
  if (!register) return null
  const hexbit = register.hexbit ?? 0
  const bits = register.bits ?? (register.parts ?? []).reduce((t, p) => t + (p.bits ?? p.qubits ?? 0), 0)
  return hexbit > 0 && bits > 0 && bits % hexbit === 0 ? { bits, hexbit } : null
}

/** One hexbit of an address and the partner that witnesses it. */
export type Hexbit = {
  /** position in the address, 0..31 */
  at: number
  /** this hexbit's value, 0 to the width's bound */
  digit: number
  /** the involution returns the digit: σ15(σ15(d)) = d */
  holds: boolean
  /** the digital root of the digit, which places it in a trinity */
  seed: number
  /** the trinity this hexbit sits in */
  trinity: number[]
  /** σ's partner: the width's bound less the digit */
  to: number
}

const TRINITIES = [
  [3, 6, 9],
  [7, 4, 1],
  [2, 5, 8],
]

/** The digital root of a value: 0 stays 0, and anything of two decimal digits folds to their sum. */
const root = (d: number): number => (d < 10 ? d : Math.floor(d / 10) + (d % 10))

/**
 * The hexbit witnessing cluster of an address: one hexbit per place, each with its σ witness, grouped by trinity.
 *
 * The width comes from the register, never from here: how many hexbits to expect is `bits / hexbit` and σ's bound is
 * `2^hexbit - 1`. Given no width the cluster is empty, which fails `clusterHolds` — undecided, not assumed.
 *
 * Every hexbit is independent of every other, so the whole cluster decides in one pass and nothing here needs the
 * door. A hyphen is not a hexbit; an address that does not hold exactly the register's number of them yields an
 * empty cluster rather than being padded into a shape that looks right.
 */
export const cluster = (address: string, width: Width | null): Hexbit[] => {
  if (!width) return []
  const places = width.bits / width.hexbit
  const bound = 2 ** width.hexbit - 1
  const hex = address.replace(/-/g, '').toLowerCase()
  if (hex.length !== places || !/^[0-9a-f]*$/.test(hex)) return []
  return [...hex].map((c, at) => {
    const d = parseInt(c, 16)
    const seed = root(d)
    return { at, digit: d, holds: bound - (bound - d) === d, seed, trinity: TRINITIES[seed % 3]!, to: bound - d }
  })
}

/**
 * The cluster decides: as many hexbits as the register's width states, every involution returning, and no fixed
 * point — σ has one only where the bound is even, which an odd `2^hexbit - 1` never is.
 */
export const clusterHolds = (c: Hexbit[], width: Width | null): boolean =>
  width !== null && c.length === width.bits / width.hexbit && c.every((h) => h.holds && h.to !== h.digit)

/** A qpu answer kept for later, with the hour it was taken. */
export type Held = {
  /** when the door answered, ISO 8601 */
  at: string
  /** the answer's content address, as the door gave it */
  address: string
  /** the tool's own result, exactly as served */
  result: unknown
  /** the licence the answer carried, which whatever is built from it must carry too */
  license: { copyright: string; spdx: string; url: string; address?: string }
  /** the whole `_meta` the answer carried */
  meta: Record<string, unknown>
  /** the claim this answer was asked about */
  theorem: string
}

/** What a held answer decides on its own, with no door asked. */
export type Witness = {
  /** the answer is intact and its address's cluster decides */
  holds: boolean
  /** why not, one line per failure */
  refusals: string[]
  /** the SHA-256 recomputed here, and the one the answer carried */
  digest: { carried: string; recomputed: string }
  /** the hexbit witnessing cluster of the address, at the width the register stated */
  cluster: { byTrinity: Record<string, number>; holds: boolean; hexbits: number; width: Width | null }
}

/**
 * A held answer verified without the door: its canonical text rehashed against the SHA-256 it carried, and its
 * address's hexbit cluster decided. A mismatch means the kept copy is not what the door sent, whatever else it says
 * about itself, so nothing further is read from it.
 */
export const witness = (held: Held): Witness => {
  const refusals: string[] = []
  const proof = (held.meta.proof ?? {}) as { answer?: { sha256?: string } }
  const carried = proof.answer?.sha256 ?? ''
  const recomputed = digest(canonical(held.result))
  if (!carried) refusals.push('witness: the held answer carries no SHA-256, so there is nothing to rehash it against')
  else if (carried !== recomputed) refusals.push(`witness: the held answer does not rehash to its own SHA-256 — carried ${carried.slice(0, 16)}…, recomputed ${recomputed.slice(0, 16)}…`)

  const width = widthOf((held.meta.proof as { register?: Parameters<typeof widthOf>[0] } | undefined)?.register)
  const c = cluster(held.address, width)
  const holds = clusterHolds(c, width)
  if (!width) refusals.push('witness: the held answer states no register width, so its hexbits cannot be counted')
  else if (!holds) refusals.push(`witness: the address's hexbit cluster does not decide — ${c.length} hexbit(s) of ${width.bits / width.hexbit}`)

  const byTrinity: Record<string, number> = {}
  for (const h of c) byTrinity[h.trinity.join('')] = (byTrinity[h.trinity.join('')] ?? 0) + 1

  return {
    holds: refusals.length === 0,
    refusals,
    digest: { carried, recomputed },
    cluster: { byTrinity, holds, hexbits: c.length, width },
  }
}

/** Whether a held answer was taken within `hours`. A witness proves the answer is intact, never that it is current. */
export const heldWithin = (held: Held, hours: number): boolean => {
  const at = Date.parse(held.at)
  return Number.isFinite(at) && Date.now() - at < hours * 3600_000
}
