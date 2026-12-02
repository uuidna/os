# localize-content

Description record (ISO/IEC/IEEE 15289) of the plugin `localize-content`.

- **Purpose.** Mark the content a reader reads (title, slug, hero, layout, content, description, meta, alt, caption,
  navItems) localized in every collection and global except tenants and users.
- **Why a plugin of our own.** No Payload package localizes fields across collections, including the fields other plugins add.
- **Order.** Listed last, so it also localizes what the plugins before it add (the SEO meta among them).
- **Schema contribution.** The named fields move to `_locales` tables. A locale is a text column there, so adding a locale
  changes no schema.
- **Modularity (ISO/IEC 25010), as qpu's MCP practises it.** It imports only `payload`.
