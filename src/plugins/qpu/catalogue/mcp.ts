// The plugin's own MCP client: one JSON-RPC tools/call to qpu's hosted door, its answer read from JSON or from a server-sent event.

export type McpAnswer<T> = { result: T; address: string | null; sha256: string | null; theorems: string[]; jsonLd: Record<string, unknown> | null }

export const callTool = async <T>(url: string, name: string, args: Record<string, unknown>): Promise<McpAnswer<T>> => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  if (!response.ok) throw new Error(`${name}: ${url} answered ${response.status}`)
  const text = await response.text()
  // a streamable HTTP answer is one `data:` line; a plain one is the JSON itself
  const json = text.startsWith('event:') || text.startsWith('data:') ? text.split('\n').find((l) => l.startsWith('data:'))!.slice(5) : text
  const envelope = JSON.parse(json) as {
    error?: { message: string }
    result?: { isError?: boolean; structuredContent?: T; _meta?: { proof?: { answer?: { address?: string; sha256?: string }; theorems?: string[] }; jsonLd?: Record<string, unknown> } }
  }
  if (envelope.error) throw new Error(`${name}: ${envelope.error.message}`)
  const result = envelope.result
  if (!result || result.isError || result.structuredContent === undefined) throw new Error(`${name}: no structured answer`)
  const proof = result._meta?.proof
  return {
    result: result.structuredContent,
    address: proof?.answer?.address ?? null,
    sha256: proof?.answer?.sha256 ?? null,
    theorems: proof?.theorems ?? [],
    jsonLd: result._meta?.jsonLd ?? null,
  }
}
