// plugin-mcp's own stdio transport (`payload-mcp`): the same tools, served by Payload's runtime outside Next, authorised by the admin's API
// key in PAYLOAD_MCP_AUTHORIZATION. Newline-delimited JSON-RPC: initialize, initialized, then tools/call, each answer matched by its id.
import { spawn } from 'node:child_process'

import type { Client } from './sync'
import { jsonBlocks } from './mcp'

export const stdioClient = (command: string, env: Record<string, string>): { client: Client; close: () => void } => {
  const child = spawn(command, [], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'inherit'] })
  const pending = new Map<number, (message: { result?: unknown; error?: { message: string } }) => void>()
  let buffer = '', next = 1
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk
    let at: number
    while ((at = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, at).trim()
      buffer = buffer.slice(at + 1)
      if (!line.startsWith('{')) continue
      const message = JSON.parse(line) as { id?: number; result?: unknown; error?: { message: string } }
      if (message.id !== undefined) pending.get(message.id)?.(message), pending.delete(message.id)
    }
  })
  const request = (method: string, params: unknown) =>
    new Promise<unknown>((resolve, reject) => {
      const id = next++
      pending.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)))
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    })
  const ready = request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'qpu-catalogue', version: '0.2.0' } }).then(() =>
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`),
  )
  const call = async <T>(name: string, args: Record<string, unknown>): Promise<T> => {
    await ready
    const result = (await request('tools/call', { name, arguments: args })) as { isError?: boolean; structuredContent?: T; content?: { type: string; text?: string }[] }
    const text = result.content?.find((c) => c.type === 'text')?.text
    if (result.isError) throw new Error(`${name}: ${text ?? 'refused'}`)
    return (result.structuredContent ?? jsonBlocks(text ?? '')) as T
  }
  return {
    client: {
      find: async (slug, where) => (await call<{ id: string }[]>('findDocuments', { slug, where, limit: 1, depth: 0, select: { id: true } }))[0]?.id,
      create: async (slug, data) => {
        const created = await call<{ docs: { id: string }[]; errors: { message?: string }[] }>('createDocuments', { slug, documents: [{ data }] })
        if (!created.docs?.[0]?.id) throw new Error(`${slug}: ${JSON.stringify(created.errors ?? created)}`)
        return created.docs[0].id
      },
      update: async (slug, id, data) => void (await call('updateDocument', { slug, id, data })),
    },
    close: () => child.kill(),
  }
}
