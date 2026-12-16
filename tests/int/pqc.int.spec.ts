// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  CNSA2_ALGORITHMS,
  ML_DSA_87_PUBLIC_KEY_BYTES,
  ML_DSA_87_SIGNATURE_BYTES,
  inspectTlsRequest,
  openEnvelope,
  probeWebCryptoPqc,
  sealEnvelope,
  sealPayloadManifest,
  sha384Hex,
  sha512Hex,
  verifyPayloadManifest,
  type MlDsa87Attachment,
  type SubtleWithSupports,
} from '@/quantum'

const b64UrlZeroes = (bytes: number): string =>
  Buffer.alloc(bytes, 1).toString('base64url')

const STRONG_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

describe('CNSA 2.0 edge primitives', () => {
  it('exposes the exact 7 distinct CNSA 2.0 algorithms matching uuidna/qpu', () => {
    expect(CNSA2_ALGORITHMS).toEqual([
      'ML-KEM-1024',
      'ML-DSA-87',
      'LMS',
      'XMSS',
      'AES-256-GCM',
      'SHA-384',
      'SHA-512',
    ])
    expect(new Set(CNSA2_ALGORITHMS).size).toBe(CNSA2_ALGORITHMS.length)
  })

  it('probes native AES-256-GCM + SHA-384/512 and recognizes SubtleCrypto.supports() for ML-KEM-1024/ML-DSA-87', () => {
    const live = probeWebCryptoPqc()
    expect(live.aes256Gcm).toBe(true)
    expect(live.sha384).toBe(true)
    expect(live.sha512).toBe(true)

    const workerSubtle = {
      ...crypto.subtle,
      supports: (_op: string, alg: unknown) => {
        const name = typeof alg === 'string' ? alg : (alg as { name?: string })?.name
        return ['AES-GCM', 'SHA-384', 'SHA-512', 'ML-KEM-1024', 'ML-DSA-87'].includes(name ?? '')
      },
    } as SubtleWithSupports
    const workerProbe = probeWebCryptoPqc(workerSubtle)
    expect(workerProbe).toEqual({
      hasSubtleSupports: true,
      aes256Gcm: true,
      sha384: true,
      sha512: true,
      mlKem1024: true,
      mlDsa87: true,
      cnsa2Ready: true,
    })
  })

  it('seals and opens UTF-8 and binary payloads with AES-256-GCM and SHA-384 integrity', async () => {
    const text = 'CNSA 2.0 D1/R2 payload envelope'
    const env1 = await sealEnvelope(text, STRONG_KEY, 'd1:pages:1')
    const env2 = await sealEnvelope(text, STRONG_KEY, 'd1:pages:1')

    expect(env1.version).toBe('cnsa2-v1')
    expect(env1.alg).toBe('AES-256-GCM')
    expect(env1.digestAlg).toBe('SHA-384')
    expect(env1.digest).toHaveLength(96)
    expect(env1.digest).toBe(await sha384Hex(text))
    expect(env1.iv).not.toBe(env2.iv)

    const openedText = new TextDecoder().decode(await openEnvelope(env1, STRONG_KEY, 'd1:pages:1'))
    expect(openedText).toBe(text)

    const raw = new Uint8Array([0, 1, 2, 127, 255])
    const binEnv = await sealEnvelope(raw, STRONG_KEY)
    expect(await openEnvelope(binEnv, STRONG_KEY)).toEqual(raw)
  })

  it('fails closed on weak keys, tampered ciphertext, wrong AAD, wrong key, and digest mismatch', async () => {
    await expect(sealEnvelope('data', 'too-short')).rejects.toThrow(/needs 256/)

    const env = await sealEnvelope('sensitive record', STRONG_KEY, 'r2:blob')
    await expect(openEnvelope(env, STRONG_KEY, 'r2:other')).rejects.toThrow()
    await expect(openEnvelope(env, 'f'.repeat(64), 'r2:blob')).rejects.toThrow()

    const badCipher = { ...env, ciphertext: env.ciphertext.slice(0, -4) + 'AAAA' }
    await expect(openEnvelope(badCipher, STRONG_KEY, 'r2:blob')).rejects.toThrow()

    const badDigest = { ...env, digest: '0'.repeat(96) }
    await expect(openEnvelope(badDigest, STRONG_KEY, 'r2:blob')).rejects.toThrow(/digest mismatch/)
  })

  it('inspects request TLS metadata and flags weak TLS handshakes below TLSv1.3', () => {
    const req = () => new Request('https://os.example/api/health') as Request & { cf?: { tlsVersion?: string; tlsCipher?: string } }

    expect(inspectTlsRequest(req())).toMatchObject({ ok: true, tlsVersion: null, event: 'cnsa2.tls_absent' })

    const tls13 = Object.assign(req(), { cf: { tlsVersion: 'TLSv1.3', tlsCipher: 'AEAD-AES256-GCM-SHA384' } })
    expect(inspectTlsRequest(tls13)).toMatchObject({ ok: true, tlsVersion: 'TLSv1.3', event: 'cnsa2.tls_ok' })

    for (const weak of ['TLSv1.2', 'TLSv1.1', 'TLSv1']) {
      const r = Object.assign(req(), { cf: { tlsVersion: weak, tlsCipher: 'ECDHE-RSA-AES128-GCM-SHA256' } })
      expect(inspectTlsRequest(r)).toMatchObject({ ok: false, tlsVersion: weak, event: 'cnsa2.weak_tls_detected' })
    }
  })

  it('configures wrangler.jsonc with webcrypto_modern_algorithms, updated compatibility_date, and full log sampling', () => {
    const raw = readFileSync(resolve(process.cwd(), 'wrangler.jsonc'), 'utf8')
    const stripped = raw.replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1')
    const cfg = JSON.parse(stripped) as {
      compatibility_date: string
      compatibility_flags: string[]
      observability: { logs: { enabled: boolean; head_sampling_rate: number } }
    }
    expect(cfg.compatibility_date >= '2026-12-01').toBe(true)
    expect(cfg.compatibility_flags).toContain('webcrypto_modern_algorithms')
    expect(cfg.observability.logs.enabled).toBe(true)
    expect(cfg.observability.logs.head_sampling_rate).toBe(1)
  })

  it('computes NIST FIPS 180-4 SHA-512 digests and seals/verifies D1/R2 manifests with fail-closed ML-DSA-87 checks', async () => {
    const abcSha512 = await sha512Hex('abc')
    expect(abcSha512).toHaveLength(128)
    expect(abcSha512).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    )

    const envD1 = await sealEnvelope('d1 row payload', STRONG_KEY, 'd1:pages:42')
    const unsignedD1 = await sealPayloadManifest({ store: 'd1', resourceKey: 'pages/42', envelope: envD1 })
    expect(unsignedD1.manifestDigestAlg).toBe('SHA-512')
    expect(unsignedD1.manifestDigest).toHaveLength(128)
    expect(await verifyPayloadManifest(unsignedD1)).toMatchObject({ ok: true, signed: false })
    expect(await verifyPayloadManifest(unsignedD1, { requireSignature: true })).toMatchObject({
      ok: false,
      signed: false,
      reason: 'ML-DSA-87 signature required',
    })

    const attachment: MlDsa87Attachment = {
      algorithm: 'ML-DSA-87',
      keyId: 'os-root-2026',
      publicKey: b64UrlZeroes(ML_DSA_87_PUBLIC_KEY_BYTES),
      signature: b64UrlZeroes(ML_DSA_87_SIGNATURE_BYTES),
    }
    const envR2 = await sealEnvelope('r2 blob payload', STRONG_KEY, 'r2:media:hero')
    const signedR2 = await sealPayloadManifest({ store: 'r2', resourceKey: 'media/hero.png', envelope: envR2, signature: attachment })
    expect(await verifyPayloadManifest(signedR2, { requireSignature: true })).toMatchObject({ ok: true, signed: true })

    // Fail-closed on tampered envelope ciphertext, tampered manifestDigest, and invalid ML-DSA-87 sizes
    const tamperedEnv = { ...signedR2, envelope: { ...signedR2.envelope, ciphertext: signedR2.envelope.ciphertext.slice(0, -2) + 'AA' } }
    expect(await verifyPayloadManifest(tamperedEnv)).toMatchObject({ ok: false, reason: 'SHA-512 manifestDigest mismatch' })

    const tamperedDigest = { ...signedR2, manifestDigest: '0'.repeat(128) }
    expect(await verifyPayloadManifest(tamperedDigest)).toMatchObject({ ok: false, reason: 'SHA-512 manifestDigest mismatch' })

    const badSig = { ...signedR2, signature: { ...attachment, publicKey: b64UrlZeroes(1952) } }
    expect(await verifyPayloadManifest(badSig)).toMatchObject({
      ok: false,
      reason: `ML-DSA-87 publicKey must decode to ${ML_DSA_87_PUBLIC_KEY_BYTES} bytes`,
    })
    await expect(
      sealPayloadManifest({
        store: 'r2',
        resourceKey: 'media/hero.png',
        envelope: envR2,
        signature: { ...attachment, signature: b64UrlZeroes(3309) },
      }),
    ).rejects.toThrow(/4627/)
  })
})
