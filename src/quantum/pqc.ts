import { requireSecret } from './index'

/** Strict NSA CNSA 2.0 allowlist aligned with `cnsa2Algorithms` in uuidna/qpu. */
export const CNSA2_ALGORITHMS = [
  'ML-KEM-1024',
  'ML-DSA-87',
  'LMS',
  'XMSS',
  'AES-256-GCM',
  'SHA-384',
  'SHA-512',
] as const

export const CNSA2_MIN_TLS_VERSION = 'TLSv1.3' as const

export type SubtleWithSupports = SubtleCrypto & {
  supports?: (operation: string, algorithm: unknown) => boolean
}

export type PqcProbeResult = {
  hasSubtleSupports: boolean
  aes256Gcm: boolean
  sha384: boolean
  sha512: boolean
  mlKem1024: boolean
  mlDsa87: boolean
  cnsa2Ready: boolean
}

export type SealedEnvelope = {
  version: 'cnsa2-v1'
  alg: 'AES-256-GCM'
  digestAlg: 'SHA-384'
  iv: string
  ciphertext: string
  digest: string
}

export type TlsInspection = {
  ok: boolean
  tlsVersion: string | null
  tlsCipher: string | null
  event: 'cnsa2.tls_ok' | 'cnsa2.tls_absent' | 'cnsa2.weak_tls_detected'
  reason: string
}

const enc = new TextEncoder()

const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

const asBytes = (data: Uint8Array | string): Uint8Array =>
  typeof data === 'string' ? enc.encode(data) : data

const toBase64Url = (bytes: Uint8Array): string => {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

const fromBase64Url = (value: string): Uint8Array => {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const bin = atob(padded)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const safeSupports = (subtle: SubtleWithSupports, op: string, alg: unknown): boolean => {
  if (typeof subtle.supports !== 'function') return false
  try {
    return Boolean(subtle.supports(op, alg))
  } catch {
    return false
  }
}

/**
 * Probes Web Crypto CNSA 2.0 capabilities (`AES-256-GCM`, `SHA-384`, `SHA-512`, and
 * Cloudflare `webcrypto_modern_algorithms` `ML-KEM-1024` / `ML-DSA-87` via `SubtleCrypto.supports()`).
 */
export function probeWebCryptoPqc(subtle: SubtleWithSupports | undefined = globalThis.crypto?.subtle as SubtleWithSupports | undefined): PqcProbeResult {
  if (!subtle) {
    return { hasSubtleSupports: false, aes256Gcm: false, sha384: false, sha512: false, mlKem1024: false, mlDsa87: false, cnsa2Ready: false }
  }
  const hasSubtleSupports = typeof subtle.supports === 'function'
  const aes256Gcm = hasSubtleSupports
    ? safeSupports(subtle, 'encrypt', { name: 'AES-GCM', length: 256 })
    : typeof subtle.encrypt === 'function' && typeof subtle.importKey === 'function'
  const sha384 = hasSubtleSupports
    ? safeSupports(subtle, 'digest', 'SHA-384')
    : typeof subtle.digest === 'function'
  const sha512 = hasSubtleSupports
    ? safeSupports(subtle, 'digest', 'SHA-512')
    : typeof subtle.digest === 'function'
  const mlKem1024 =
    safeSupports(subtle, 'generateKey', { name: 'ML-KEM-1024' }) ||
    safeSupports(subtle, 'encapsulateBits', { name: 'ML-KEM-1024' })
  const mlDsa87 =
    safeSupports(subtle, 'generateKey', { name: 'ML-DSA-87' }) ||
    safeSupports(subtle, 'sign', { name: 'ML-DSA-87' })
  return {
    hasSubtleSupports,
    aes256Gcm,
    sha384,
    sha512,
    mlKem1024,
    mlDsa87,
    cnsa2Ready: aes256Gcm && sha384 && sha512 && mlKem1024 && mlDsa87,
  }
}

/** Computes a lowercase hexadecimal `SHA-384` digest via Web Crypto. */
export async function sha384Hex(data: Uint8Array | string): Promise<string> {
  const bytes = asBytes(data)
  const digest = await crypto.subtle.digest('SHA-384', toArrayBuffer(bytes))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function deriveEnvelopeKey(keyMaterial: string, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  const checked = requireSecret('ENVELOPE_KEY', keyMaterial)
  const hashed = new Uint8Array(await crypto.subtle.digest('SHA-384', toArrayBuffer(enc.encode(checked))))
  return crypto.subtle.importKey('raw', toArrayBuffer(hashed.slice(0, 32)), { name: 'AES-GCM' }, false, [usage])
}

/**
 * Seals plaintext bytes or UTF-8 string into an authenticated CNSA 2.0 `AES-256-GCM`
 * envelope paired with a `SHA-384` plaintext digest.
 */
export async function sealEnvelope(
  plaintext: Uint8Array | string,
  keyMaterial: string,
  aad?: string,
): Promise<SealedEnvelope> {
  const bytes = asBytes(plaintext)
  const key = await deriveEnvelopeKey(keyMaterial, 'encrypt')
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const digest = await sha384Hex(bytes)
  const params: AesGcmParams = aad !== undefined
    ? { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: toArrayBuffer(enc.encode(aad)) }
    : { name: 'AES-GCM', iv: toArrayBuffer(iv) }
  const encrypted = new Uint8Array(await crypto.subtle.encrypt(params, key, toArrayBuffer(bytes)))
  return {
    version: 'cnsa2-v1',
    alg: 'AES-256-GCM',
    digestAlg: 'SHA-384',
    iv: toBase64Url(iv),
    ciphertext: toBase64Url(encrypted),
    digest,
  }
}

/**
 * Opens and verifies a `cnsa2-v1` envelope, failing closed on invalid header metadata,
 * weak key material, GCM authentication failure, or `SHA-384` digest mismatch.
 */
export async function openEnvelope(
  envelope: SealedEnvelope,
  keyMaterial: string,
  aad?: string,
): Promise<Uint8Array> {
  if (envelope.version !== 'cnsa2-v1' || envelope.alg !== 'AES-256-GCM' || envelope.digestAlg !== 'SHA-384') {
    throw new Error(`Unsupported CNSA 2.0 envelope header: ${envelope.version}/${envelope.alg}/${envelope.digestAlg}`)
  }
  const key = await deriveEnvelopeKey(keyMaterial, 'decrypt')
  const iv = fromBase64Url(envelope.iv)
  const ciphertext = fromBase64Url(envelope.ciphertext)
  const params: AesGcmParams = aad !== undefined
    ? { name: 'AES-GCM', iv: toArrayBuffer(iv), additionalData: toArrayBuffer(enc.encode(aad)) }
    : { name: 'AES-GCM', iv: toArrayBuffer(iv) }
  const plaintext = new Uint8Array(await crypto.subtle.decrypt(params, key, toArrayBuffer(ciphertext)))
  const actualDigest = await sha384Hex(plaintext)
  if (actualDigest !== envelope.digest) {
    throw new Error('CNSA 2.0 envelope SHA-384 digest mismatch')
  }
  return plaintext
}

/**
 * Inspects Cloudflare edge TLS metadata (`request.cf.tlsVersion` / `tlsCipher`) and flags
 * any external handshake below `TLSv1.3` for weak-crypto alerting and optional enforcement.
 */
export function inspectTlsRequest(
  request: Request & { cf?: { tlsVersion?: string; tlsCipher?: string } },
): TlsInspection {
  const tlsVersion = request.cf?.tlsVersion ?? null
  const tlsCipher = request.cf?.tlsCipher ?? null
  if (!tlsVersion) {
    return {
      ok: true,
      tlsVersion: null,
      tlsCipher,
      event: 'cnsa2.tls_absent',
      reason: 'no edge TLS metadata on request',
    }
  }
  if (tlsVersion === CNSA2_MIN_TLS_VERSION) {
    return {
      ok: true,
      tlsVersion,
      tlsCipher,
      event: 'cnsa2.tls_ok',
      reason: 'TLS 1.3 verified',
    }
  }
  return {
    ok: false,
    tlsVersion,
    tlsCipher,
    event: 'cnsa2.weak_tls_detected',
    reason: 'TLS version below CNSA 2.0 floor (TLSv1.3 required)',
  }
}
