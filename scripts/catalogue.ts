// Runs the qpu-catalogue plugin's sync once, against the database the configuration binds (local D1 in development).
import config from '@payload-config'
import { getPayload } from 'payload'

import { syncCatalogue } from '../src/plugins/qpu/catalogue'

const payload = await getPayload({ config })
console.log(JSON.stringify(await syncCatalogue(payload)))
process.exit(0)
