// The git side of qpu-verify: the program the shell hooks exec, in qpu's own hook convention
// (`exec node <program> hook <name>`), so the hook file stays a one-line client of a door.
//
//   node src/plugins/qpu/verify/cli.ts hook pre-commit [theorem ...]
//
// Exits 0 only when all three perspectives hold. Every other outcome — a refusal, an unreachable door, an answer
// carrying no licence — exits 1, because a hook that passes when it cannot check is not a gate.

import { lines, QPU_DOOR, verifyAll } from './index'

const argv = process.argv.slice(2)
const name = argv[0] === 'hook' ? (argv[1] ?? 'verify') : 'verify'
const claims = (argv[0] === 'hook' ? argv.slice(2) : argv).filter((a) => !a.startsWith('-'))
// the register's own claim, verified when the caller names none
const theorems = claims.length > 0 ? claims : ['Iso.vocabulary_whole']

let failed = false
for (const theorem of theorems) {
  try {
    const verdict = await verifyAll(theorem, QPU_DOOR)
    for (const line of lines(verdict)) console.log(`${name}: ${line}`)
    if (!verdict.holds) failed = true
  } catch (error) {
    console.log(`${name}: qpu-verify HARD — ${theorem} could not be verified: ${error instanceof Error ? error.message : String(error)}`)
    console.log(`${name}: next: check the door answers — QPU_URL=${QPU_DOOR.url}`)
    failed = true
  }
}

if (failed) {
  console.log(`${name}: BLOCKED. A claim that does not verify from all three perspectives does not land. Never --no-verify.`)
  process.exit(1)
}
