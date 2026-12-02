// The plugin's own MCP client: one JSON-RPC tools/call over streamable HTTP, its answer read from structuredContent or from the JSON text
// the tool returns, whether the server answers in JSON or in a server-sent event.

export type Door = { url: string; headers?: Record<string, string> }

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
