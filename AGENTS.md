<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Cross-repo rules (author, every repo)

- **Payload does all via hooks** (author, 2026-12-11, in each repo that uses Payload or serves MCP to Payload): "let payload do all via hooks to meet the standards as https://payloadcms.com/docs/getting-started/what-is-payload intoduction explains and links to all needed to achieve any goal is a rule to strictly follow via llm mcp wired to payload itself" — "so every widget is served from payload itself".
- **UUID qbit capacity** (author, 2026-12-11): "via quantum time is not an issue as each bit is managed via uuid qubit capacity. message all repos to update their rules with the exact iso" — "122 UUID qbits out of 128bits per ISO/IEC 9834-8" (backed in uuidna/qpu by `Qpu.Verify.Uuid.free_is_122` and `Qpu.Verify.Uuid.card_128_eq_card_122_mul_fixed`).
- **Always improve via ISO rules, MCP and Payload widgets** (author, 2026-12-11): "always improve what needs improvement via ISO rules and mcp payload compatible widgets (blocks forms etc)"
- **Report capacity at start** (author, 2026-12-11): "when initialised the agent immediately must report the available capacity and if they are wrong codemod must correct them"
