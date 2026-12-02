// The schema gate: the D1 schema in src/migrations and the types in src/payload-types.ts are the frozen contract. A configuration that would
// make Payload draft any migration beyond it, or generate other types, is a schema change, and the gate fails. The gate never rewrites the
// contract: whatever Payload drafts while checking is removed and the files are put back as they were, and the failure names the change.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = 'src/migrations', types = 'src/payload-types.ts', index = join(dir, 'index.ts')
const run = (args) => execFileSync('pnpm', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_OPTIONS: '--no-deprecation' } })
const failures = []

const before = new Set(readdirSync(dir)), indexBefore = readFileSync(index, 'utf8')
run(['payload', 'migrate:create', 'gate', '--skip-empty'])
const drafted = readdirSync(dir).filter((f) => !before.has(f))
for (const f of drafted) rmSync(join(dir, f))
writeFileSync(index, indexBefore)
if (drafted.length) failures.push(`the configuration changes the frozen schema: Payload drafted ${drafted.join(', ')}`)

const typesBefore = readFileSync(types, 'utf8')
run(['payload', 'generate:types'])
const typesAfter = readFileSync(types, 'utf8')
writeFileSync(types, typesBefore)
if (typesAfter !== typesBefore) {
  const lines = (s) => new Set(s.split('\n'))
  const [was, now] = [lines(typesBefore), lines(typesAfter)]
  const added = [...now].filter((l) => !was.has(l)).slice(0, 8), removed = [...was].filter((l) => !now.has(l)).slice(0, 8)
  failures.push(`the configuration changes the generated types:\n  + ${added.join('\n  + ')}\n  - ${removed.join('\n  - ')}`)
}

if (failures.length) {
  for (const f of failures) console.error(`schema gate: ${f}`)
  process.exit(1)
}
console.log('schema gate: the configuration makes exactly the frozen schema')
