import { describe, it, expect } from 'vitest'
import receipts from '../../src/quantum/receipts.json'
import { mismatchesOf } from '../../src/quantum/index'

// receipts.json is a copy of qpu's metrics answer with no UUID or hash to verify it by, so nothing in it is taken on
// trust: each value is recomputed from its own formula, and a copy that disagrees is refused before os uses it.
describe('quantum: the copied qpu answer is recomputed, not trusted', () => {
  it('the shipped copy recomputes to itself', () => {
    expect(mismatchesOf(receipts)).toEqual([])
  })

  it('a tampered copy is refused, field by field', () => {
    const tampered = structuredClone(receipts)
    tampered.security.address.meetsFloor = true
    tampered.security.digest.preimage.grover = 256
    tampered.register.free = 128
    expect(mismatchesOf(tampered)).toEqual([
      'security.address.meetsFloor',
      'security.digest.preimage.grover',
      'security.address.bits',
      'register.free',
      'register.formula',
    ])
  })
})
