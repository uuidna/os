# qpu-catalogue

Description record (ISO/IEC/IEEE 15289) of the plugin `qpu-catalogue`.

- **Licence.** This plugin is qpu's interface code, and everything it writes is built from qpu's answers. Both carry qpu's
  licence, CC-BY-NC-ND-4.0, © Tsvetan Rouschev (https://uuidna.com/license). Each record it writes ends with the attribution
  line taken from the `_meta.license` of the qpu answer it was built from, and an answer that carries no licence builds
  nothing. qpu itself stays independent of Payload: it exports its answers, and this plugin maps them.
- **Purpose.** Keep qpu's documentation, novelties and tools in Payload's default collections, with no user input:
  - nested-docs pages for the clauses and modules (`textbook { nested: true }`);
  - posts for the novelties (`textbook { theorem }`);
  - categories for the toolboxes;
  - ecommerce products for the MCP tools (`tools/list`), with the variant type `example` and one variant option and
    variant per worked example (`textbook { category: 'tool' }`).
- **Why a plugin of our own.** No Payload package reads an MCP server into collections.
- **Interfaces.**
  - `qpuCatalogue(options)` is a Payload `Plugin` that schedules the `qpuCatalogue` job.
  - `run(options)` runs the sync once; `cli.ts` is its program (`pnpm run catalogue`).
  - The writes reach os through a `Client`: `sdkClient` (@payloadcms/sdk over REST, for programs) or `mcpClient`
    (@payloadcms/plugin-mcp's tools, for agents). `OS_VIA=mcp` selects plugin-mcp. Either way an admin's API key
    (`OS_MCP_API_KEY`) signs the calls, so every collection's access and validation apply.
- **Schema contribution.** None. A job's task slug is a text column.
- **Idempotence.** Each record is found by its slug or value first, then updated or created.
- **Modularity (ISO/IEC 25010), as qpu's MCP practises it.** It imports only `payload`, `@payloadcms/sdk` and its own files.
