// The plugin's own MCP client: one JSON-RPC tools/call over streamable HTTP, its answer read from structuredContent or from the JSON text
// the tool returns, whether the server answers in JSON or in a server-sent event.

export type Door = { url: string; headers?: Record<string, string> }

/** The licence every qpu answer carries in _meta.license: what is built from the answer carries it too. */
export type License = { spdx: string; url: string; copyright: string; address?: string }

/**
 * A qpu answer with the whole `_meta` it carries, not only its licence.
 *
 * Every answer seals far more than the tool's own result: `proof` (its content address, its SHA-256 and the register),
 * `account` (the coin and coil of that very call), `integrity`, `leaks` and `bytes`. A caller that reads only
 * `structuredContent` throws those away and has to ask another door for what it was already handed.
 */
export const callSealed = async <T>(
  door: Door,
  name: string,
  args: Record<string, unknown>,
): Promise<{ license: License; meta: Record<string, unknown>; result: T }> => {
  const response = await fetch(door.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...door.headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  const text = await response.text()
  const json = text.startsWith('event:') || text.startsWith('data:') ? text.split('\n').filter((l) => l.startsWith('data:')).at(-1)!.slice(5) : text
  const envelope = JSON.parse(json) as {
    result?: { isError?: boolean; structuredContent?: T; _meta?: Record<string, unknown> & { license?: License } }
  }
  const result = envelope.result
  if (!result || result.isError || result.structuredContent === undefined) throw new Error(`${name}: no structured answer`)
  if (!result._meta?.license?.spdx) throw new Error(`${name}: the answer carries no licence, so nothing is built from it`)
  return { license: result._meta.license, meta: result._meta, result: result.structuredContent }
}

/** A qpu answer with the licence it carries. The same call as `callSealed`, for a caller that needs no other seal. */
export const callLicensed = async <T>(door: Door, name: string, args: Record<string, unknown>): Promise<{ result: T; license: License }> => {
  const { license, result } = await callSealed<T>(door, name, args)
  return { result, license }
}

/** The attribution line a record built from a qpu answer carries, from that answer's own licence. */
export const attribution = (l: License) => `${l.copyright} · ${l.spdx} (${l.url})${l.address ? ` · qpu answer ${l.address}` : ''}`

export const callTool = async <T = unknown>(door: Door, name: string, args: Record<string, unknown>): Promise<T> => {
  const response = await fetch(door.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...door.headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  if (!response.ok) throw new Error(`${name}: ${door.url} answered ${response.status} ${await response.text()}`)
  const text = await response.text()
  const json = text.startsWith('event:') || text.startsWith('data:') ? text.split('\n').filter((l) => l.startsWith('data:')).at(-1)!.slice(5) : text
  const envelope = JSON.parse(json) as {
    error?: { message: string }
    result?: { isError?: boolean; structuredContent?: T; content?: { type: string; text?: string }[] }
  }
  if (envelope.error) throw new Error(`${name}: ${envelope.error.message}`)
  const result = envelope.result
  const textContent = result?.content?.find((c) => c.type === 'text')?.text
  if (!result || result.isError) throw new Error(`${name}: ${textContent ?? 'refused'}`)
  if (result.structuredContent !== undefined) return result.structuredContent
  if (textContent === undefined) throw new Error(`${name}: no answer`)
  // plugin-mcp answers in text: a sentence, then its documents as fenced JSON blocks, one per document
  return jsonBlocks(textContent) as T
}

/** The fenced JSON blocks of a plugin-mcp text answer, each parsed, in order. */
export const jsonBlocks = (text: string): unknown[] => [...text.matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) => JSON.parse(m[1]!))

export const listTools = async (door: Door) => {
  const response = await fetch(door.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...door.headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  })
  const text = await response.text()
  const json = text.startsWith('event:') || text.startsWith('data:') ? text.split('\n').filter((l) => l.startsWith('data:')).at(-1)!.slice(5) : text
  return (JSON.parse(json) as { result: { tools: { name: string; description?: string }[] } }).result.tools
}
