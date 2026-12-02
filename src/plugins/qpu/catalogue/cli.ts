// The plugin's program: the same sync the scheduled job runs, run once from a shell or a skill. OS_URL names the os origin and OS_VIA how
// the writes reach it: sdk (the default, @payloadcms/sdk over REST), mcp (plugin-mcp's tools over HTTP) or stdio (plugin-mcp's own
// payload-mcp server, run by Payload outside Next).
import { run } from './index'

const via = process.env.OS_VIA === 'mcp' || process.env.OS_VIA === 'stdio' ? process.env.OS_VIA : 'sdk'
console.log(JSON.stringify(await run({ via, ...(process.env.OS_URL ? { osUrl: process.env.OS_URL } : {}) })))
