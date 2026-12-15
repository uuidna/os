// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  CNSA2_ALGORITHMS,
  inspectTlsRequest,
  openEnvelope,
  probeWebCryptoPqc,
  sealEnvelope,
  sha384Hex,
  type SubtleWithSupports,
} from '@/quantum'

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
})
