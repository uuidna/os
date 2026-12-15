// The configuration values qpu's kernel-accepted theorems decide, read from a copy of qpu's metrics answer (receipts.json), never typed twice.
// That copy carries no UUID or hash to verify it by, so it is not trusted: every value is recomputed from its own formula below, and a
// copy that disagrees is refused at load. A value no theorem decides is not invented here: it keeps Payload's documented default and is named in OWED.
import receipts from './receipts.json'

type Receipts = typeof receipts
type Strength = Receipts['security']['address']

/** The fields of a copied qpu answer that do not recompute: a key's grover preimage is half its bits, it meets the floor
 *  only if that half reaches the floor, and the register's free bits are its digits times hexbit width less version and gateway. */
export const mismatchesOf = (r: Receipts): string[] => {
  const strength = (name: string, s: Strength): [string, boolean][] => [
    [`security.${name}.preimage.classical`, s.preimage.classical === s.bits],
    [`security.${name}.preimage.grover`, s.preimage.grover === s.bits / 2],
    [`security.${name}.collision.classical`, s.collision.classical === s.bits / 2],
    [`security.${name}.collision.quantum`, s.collision.quantum === `${s.bits}/3`],
    [`security.${name}.meetsFloor`, s.meetsFloor === s.bits / 2 >= s.floor],
  ]
  const g = r.register
  const free = g.digits * g.hexbit - g.version - g.gateway
  return [
    ...strength('address', r.security.address),
    ...strength('digest', r.security.digest),
    ['security.floor', r.security.address.floor === r.security.digest.floor],
    ['security.address.bits', r.security.address.bits === g.free],
    ['register.bits', g.bits === g.digits * g.hexbit],
    ['register.free', g.free === free],
    ['register.formula', g.formula === `${g.digits} * ${g.hexbit} - ${g.version} - ${g.gateway} = ${g.free}` && g.free === free],
  ]
    .filter(([, ok]) => !ok)
    .map(([at]) => at as string)
}

const refused = mismatchesOf(receipts)
if (refused.length) throw new Error(`src/quantum/receipts.json does not recompute (${refused.join(', ')}); refresh it from qpu metrics {}`)

const { security, register, shards, bytes } = receipts

/** The post-quantum floor, in bits of security under Grover's search (textbook_grover_search). */
export const SECURITY_FLOOR_BITS = security.digest.floor
/** A secret keeps half its bits against Grover, so a secret meets the floor at twice the floor's bits: a 256-bit digest (meetsFloor: true). */
export const SECRET_BITS = security.digest.bits
export const SECRET_BYTES = SECRET_BITS / 8
/** A UUID's 122 random bits give 61 against Grover (meetsFloor: false): an address, never a secret. */
export const ADDRESS_IS_SECRET = security.address.meetsFloor

/** A secret of SECRET_BITS from the platform's CSPRNG, as hex. */
export const secret = (): string => Array.from(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)), (b) => b.toString(16).padStart(2, '0')).join('')

/** A configured secret below the floor is refused at start, never used: PAYLOAD_SECRET, the Stripe webhook secret, the cron secret. */
export const requireSecret = (name: string, value: string | undefined): string => {
  // a hex string carries 4 bits a character; any other text is counted at its UTF-8 bytes
  const bits = value === undefined ? 0 : /^[0-9a-f]+$/i.test(value) ? value.length * 4 : new TextEncoder().encode(value).length * 8
  if (bits < SECRET_BITS) throw new Error(`${name} carries ${bits} bits; the post-quantum floor needs ${SECRET_BITS} (${security.theorems.join(', ')})`)
  return value!
}

/** The share count qpu splits a long task into; the theorems prove the shares cover it exactly once for any count (textbook_shards_cover,
 *  textbook_shards_disjoint), so 16 is qpu's choice, not a theorem's. */
export const SHARDS = shards.count
/** Every document is addressed by a UUID, as qpu's registers are (textbook_hexbit_gateway_ftl). */
export const ID_TYPE = 'uuid' as const
export const REGISTER = register
export const SKU_THEOREM = bytes.theorem

export * from './pqc'

/** Settings no theorem decides yet: each keeps Payload's documented default until a theorem decides it. */
export const OWED = [
  'auth.tokenExpiration', 'auth.maxLoginAttempts', 'auth.lockTime', 'search.reindex batch size', 'importExport batch size',
  'localization locales', 'cache lifetimes of the frontend', 'jobs cadence (the Cron Trigger, every five minutes)',
] as const
