// Points this clone's git at hooks/ — the chain lives in the repository, not in each clone's .git/hooks.
//   node hooks/install.mjs
import { execFileSync } from 'node:child_process'
import { chmodSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const here = new URL('.', import.meta.url).pathname
for (const f of readdirSync(here)) if (!f.endsWith('.mjs')) chmodSync(join(here, f), 0o755)
execFileSync('git', ['config', 'core.hooksPath', 'hooks'], { stdio: 'inherit' })
console.log('hooks: core.hooksPath = hooks')
