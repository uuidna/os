// localize-content: the content a reader reads, localized in every collection and global, after every other plugin has added its fields.
import type { Config, Field, Plugin, Tab } from 'payload'

export const manifest = {
  slug: 'localize-content',
  version: '0.1.0',
  standards: ['ISO/IEC 25010:2023 maintainability (modularity)', 'ISO 639 language codes (the locales Payload is configured with)'],
  schema: { fields: ['localized: true on the named content fields (their values move to _locales tables)'] },
} as const

/** The content a reader reads, localized; addresses, prices, inventory, relations and dates stay one value for every locale. */
export const LOCALIZED = new Set(['title', 'slug', 'hero', 'layout', 'content', 'description', 'meta', 'alt', 'caption', 'navItems'])

// a named field whose name is content is localized whole; tabs, rows and collapsibles are walked into, a named tab counting as its name
const walk = (fields: Field[]): Field[] =>
  fields.map((field) => {
    if ('name' in field && typeof field.name === 'string' && LOCALIZED.has(field.name) && field.type !== 'ui' && field.type !== 'join') {
      return { ...field, localized: true } as Field
    }
    if (field.type === 'tabs') {
      return {
        ...field,
        tabs: field.tabs.map((tab: Tab) =>
          'name' in tab && tab.name && LOCALIZED.has(tab.name) ? ({ ...tab, localized: true } as Tab) : ({ ...tab, fields: walk(tab.fields) } as Tab),
        ),
      }
    }
    if (field.type === 'row' || field.type === 'collapsible') return { ...field, fields: walk(field.fields) }
    return field
  })

/** A tenant is one domain in every language, and a user one account: neither is localized. */
const UNLOCALIZED = new Set(['tenants', 'users'])

/** Runs after every other plugin, so the fields the plugins add (the SEO meta among them) are localized too. */
export const localizeContent: Plugin = (config: Config): Config => ({
  ...config,
  collections: config.collections?.map((c) => (UNLOCALIZED.has(c.slug) ? c : { ...c, fields: walk(c.fields) })),
  globals: config.globals?.map((g) => ({ ...g, fields: walk(g.fields) })),
})
