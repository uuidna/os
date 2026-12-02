// The plugin's program: the same sync the scheduled job runs, run once from a shell or a skill, against the os door the environment names.
import { run } from './index'

console.log(JSON.stringify(await run({ ...(process.env.OS_MCP_URL ? { osUrl: process.env.OS_MCP_URL } : {}) })))
