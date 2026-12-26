// The git side of qpu-verify: the program the shell hooks exec, in qpu's own hook convention
// (`exec node <program> hook <name>`), so the hook file stays a one-line client of a door.
//
//   node src/plugins/qpu/verify/cli.ts hook pre-commit
//   node src/plugins/qpu/verify/cli.ts --theorem=Iso.vocabulary_whole --theorem=Vocabulary.basis_length
//   QPU_THEOREMS='Iso.vocabulary_whole Vocabulary.basis_length' node src/plugins/qpu/verify/cli.ts hook pre-push
//
// After `hook <name>`, EVERY remaining argument is git's and none of it is a claim. Git gives each hook its own
// argv — pre-push receives the remote's name and URL, commit-msg the message file, post-checkout three revisions —
// and reading those as theorem names makes the gate refuse what it should pass. (It did: the first real push was
// blocked by "the register holds no theorem named origin".) A claim is named only by --theorem= or QPU_THEOREMS.
//
// Exits 0 only when all three perspectives hold. Every other outcome — a refusal, an unreachable door, an answer
// carrying no licence — exits 1, because a hook that passes when it cannot check is not a gate.

import { lines, QPU_DOOR, verifyFast } from './index'

const argv = process.argv.slice(2)
const invokedAsHook = argv[0] === 'hook'
const name = invokedAsHook ? (argv[1] ?? 'verify') : 'verify'

/**
 * --fresh asks the door even when an answer is held. pre-push passes it: its own contract is that a claim which held
 * at commit is not a claim that holds now, and a held answer cannot speak to that however intact it is.
 */
const fresh = argv.includes('--fresh') || process.env.QPU_VERIFY_FRESH === '1'

/** Claims come from --theorem= and QPU_THEOREMS only; a bare argument counts solely outside a hook. */
const flagged = argv.filter((a) => a.startsWith('--theorem=')).map((a) => a.slice('--theorem='.length))
const fromEnv = (process.env.QPU_THEOREMS ?? '').split(/\s+/).filter(Boolean)
const bare = invokedAsHook ? [] : argv.filter((a) => !a.startsWith('-'))
const named = [...flagged, ...fromEnv, ...bare].filter(Boolean)
// the register's own claim, verified when the caller names none
const theorems = named.length > 0 ? named : ['Iso.vocabulary_whole']

let failed = false
for (const theorem of theorems) {
  try {
    const verdict = await verifyFast(theorem, QPU_DOOR, { fresh })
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
