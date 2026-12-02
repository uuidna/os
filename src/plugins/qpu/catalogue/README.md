# qpu-catalogue

Description record (ISO/IEC/IEEE 15289) of the plugin `qpu-catalogue`.

- **Purpose.** Keep qpu's nested catalogue and its novelties in Payload with no user input. Clause pages and module pages
  (plugin-nested-docs parents) come from `textbook { nested: true }`; each novelty theorem becomes a post from
  `textbook { theorem }`. Both are read from qpu's hosted MCP door.
- **Why a plugin of our own.** No Payload package reads an MCP server into collections.
- **Interfaces.** `qpuCatalogue(options)` is a Payload `Plugin`; `syncCatalogue(payload, options)` runs the same work directly.
  The options are the door's url, the tenant's domain, the target collection slugs, the novelty theorem keys and the cron.
- **Schema contribution.** A read-only `receipt` group (address, sha256, theorems) on pages, posts and products, and the
  job task `qpuCatalogue` scheduled on the `qpu` queue.
- **Modularity (ISO/IEC 25010), as qpu's MCP practises it.** qpu's toolboxes are independent and every program is
  content-addressed and sealed; this plugin likewise imports only `payload` and its own files (`mcp.ts`, `lexical.ts`), and
  every document it writes carries the receipt of the sealed answer it was built from.
- **Idempotence.** A document is found by slug and tenant, then updated or created; hooks see `context.disableRevalidate`.
