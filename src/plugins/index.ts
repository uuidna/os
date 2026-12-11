// Every plugin of the Payload 4 website and ecommerce templates, and the official plugins that add schema and run on Workers, configured
// once so the schema they make is the frozen contract (src/migrations): a configuration change that would change it fails the gate.
// A plugin of our own exists only where no Payload package delivers the need; each lives in the folders its slug names (a dash is a
// subfolder) and imports nothing outside them, modular as qpu's toolboxes are (ISO/IEC 25010).
import { ecommercePlugin, EUR, GBP, USD } from '@payloadcms/plugin-ecommerce'
import { stripeAdapter } from '@payloadcms/plugin-ecommerce/payments/stripe'
import { formBuilderPlugin } from '@payloadcms/plugin-form-builder'
import { importExportPlugin } from '@payloadcms/plugin-import-export'
import { mcpPlugin } from '@payloadcms/plugin-mcp'
import { multiTenantPlugin } from '@payloadcms/plugin-multi-tenant'
import { nestedDocsPlugin } from '@payloadcms/plugin-nested-docs'
import { redirectsPlugin, redirectTypes } from '@payloadcms/plugin-redirects'
import { searchPlugin } from '@payloadcms/plugin-search'
import { seoPlugin } from '@payloadcms/plugin-seo'
import { stripePlugin } from '@payloadcms/plugin-stripe'
import type { GenerateTitle, GenerateURL } from '@payloadcms/plugin-seo/types'
import { FixedToolbarFeature, HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import type { Plugin } from 'payload'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { adminOrPublishedStatus } from '@/access/adminOrPublishedStatus'
import { isCustomer } from '@/access/isCustomer'
import { isAdmin } from '@/access/isAdmin'
import { isDocumentOwner } from '@/access/isDocumentOwner'
import { ProductsCollection } from '@/collections/Products'
import { localizeContent } from '@/plugins/localize/content'
import { mcpCode } from '@/plugins/mcp/code'
import { publishApproval } from '@/plugins/publish/approval'
import { DEFAULTS as QPU_CATALOGUE, qpuCatalogue } from '@/plugins/qpu/catalogue'
import { callTool as callQpuTool, listTools as listQpuTools } from '@/plugins/qpu/catalogue/mcp'
import { revalidateRedirects } from '@/hooks/revalidateRedirects'
import type { Page, Post, Product } from '@/payload-types'
import { secret, SHARDS } from '@/quantum'
import { beforeSyncWithSearch } from '@/search/beforeSync'
import { searchFields } from '@/search/fieldOverrides'
import { getServerSideURL } from '@/utilities/getURL'

const SITE = 'uuidna'

// MCP writes create and update only, and every collection's own access decides who may; deleting, duplicating and restoring stay
// with people in the admin
const MCP_TOOLS = { delete: false, duplicate: false, restoreVersion: false } as const
// every collection the configuration holds, so none is exposed with the default tools; payload-* are Payload's own
const MCP_COLLECTIONS = [
  'folders', 'tenants', 'pages', 'posts', 'media', 'categories', 'users', 'redirects', 'forms', 'form-submissions', 'search', 'addresses',
  'variants', 'variantTypes', 'variantOptions', 'products', 'carts', 'orders', 'transactions', 'exports', 'imports',
] as const

const generateTitle: GenerateTitle<Page | Post | Product> = ({ doc }) => (doc?.title ? `${doc.title} | ${SITE}` : SITE)

// a nested page's URL is its breadcrumbs' path (plugin-nested-docs), a post lives under /posts and a product under /products
const generateURL: GenerateURL<Page | Post | Product> = ({ collectionConfig, doc }) => {
  const url = getServerSideURL()
  if (!doc?.slug) return url
  if (collectionConfig?.slug === 'posts') return `${url}/posts/${doc.slug}`
  if (collectionConfig?.slug === 'products') return `${url}/products/${doc.slug}`
  const crumbs = (doc as Page & { breadcrumbs?: { url?: string | null }[] }).breadcrumbs
  return `${url}${crumbs?.at(-1)?.url ?? `/${doc.slug}`}`
}

const richConfirmation = lexicalEditor({
  features: ({ rootFeatures }) => [...rootFeatures, FixedToolbarFeature(), HeadingFeature({ enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4'] })],
})

/** The collections every tenant (uuidna.com, qpu.uuidna.com, every repository's site) holds its own documents in. */
const TENANT_COLLECTIONS = ['pages', 'posts', 'media', 'categories', 'products', 'forms', 'form-submissions', 'redirects', 'search'] as const

// only an admin uses MCP; every collection's own access still decides each call
const mcpAccess = ({ req }: { req: { user?: unknown } }) => Boolean((req.user as { roles?: string[] } | null)?.roles?.includes('admin'))
const QPU_DOOR = { url: QPU_CATALOGUE.qpuUrl }
// the MCP `code` tool (Cloudflare Code Mode) and the shard endpoint of its self-binding wave
const code = mcpCode({
  access: mcpAccess,
  callTool: (tool, args) => callQpuTool(QPU_DOOR, tool, args ?? {}),
  doors: () => listQpuTools(QPU_DOOR),
  shards: SHARDS,
})

export const plugins: Plugin[] = [
  redirectsPlugin({
    collections: ['pages', 'posts', 'products'],
    // every redirect status HTTP defines (RFC 9110 sections 15.4.2-15.4.9), a select, never typed
    redirectTypes: [...redirectTypes],
    overrides: {
      // @ts-expect-error - a valid override; mapped fields do not resolve to the same type
      fields: ({ defaultFields }) =>
        defaultFields.map((field) =>
          'name' in field && field.name === 'from' ? { ...field, admin: { description: 'The site rebuilds when this changes.' } } : field,
        ),
      hooks: { afterChange: [revalidateRedirects] },
    },
  }),
  // documentation is nested pages: each page has a parent and breadcrumbs, and so does each category
  nestedDocsPlugin({
    collections: ['pages', 'categories'],
    generateURL: (docs) => docs.reduce((url, doc) => `${url}/${doc.slug}`, ''),
  }),
  seoPlugin({
    collections: ['pages', 'posts', 'products'],
    uploadsCollection: 'media',
    tabbedUI: true,
    generateTitle,
    generateURL,
  }),
  formBuilderPlugin({
    fields: { payment: false },
    formSubmissionOverrides: { access: { delete: isAdmin, read: isAdmin, update: isAdmin }, admin: { group: 'Content' } },
    formOverrides: {
      access: { create: isAdmin, delete: isAdmin, read: isAdmin, update: isAdmin },
      admin: { group: 'Content' },
      fields: ({ defaultFields }) =>
        defaultFields.map((field) => ('name' in field && field.name === 'confirmationMessage' ? { ...field, editor: richConfirmation } : field)),
    },
  }),
  searchPlugin({
    collections: ['pages', 'posts', 'products'],
    beforeSync: beforeSyncWithSearch,
    searchOverrides: { fields: ({ defaultFields }) => [...defaultFields, ...searchFields] },
  }),
  ecommercePlugin({
    access: { adminOnlyFieldAccess, adminOrPublishedStatus, isAdmin, isCustomer, isDocumentOwner },
    customers: { slug: 'users' },
    // ISO 4217: every currency the package ships, EUR the default as qpu's own order receipts are priced; each adds its priceIn<CODE> columns
    currencies: { supportedCurrencies: [EUR, USD, GBP], defaultCurrency: 'EUR' },
    orders: {
      ordersCollectionOverride: ({ defaultCollection }) => ({
        ...defaultCollection,
        fields: [
          ...defaultCollection.fields,
          {
            // an order's access token is a secret, so it carries SECRET_BITS (256) and meets the post-quantum floor; a UUID's 122 bits do not
            // (textbook_grover_search)
            name: 'accessToken',
            type: 'text',
            unique: true,
            index: true,
            admin: { position: 'sidebar', readOnly: true },
            hooks: { beforeValidate: [({ value, operation }) => (operation === 'create' || !value ? secret() : value)] },
          },
        ],
      }),
    },
    payments: {
      paymentMethods: [
        stripeAdapter({
          secretKey: process.env.STRIPE_SECRET_KEY ?? '',
          publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '',
          webhookSecret: process.env.STRIPE_WEBHOOKS_SIGNING_SECRET ?? '',
        }),
      ],
    },
    products: { productsCollectionOverride: ProductsCollection },
  }),
  multiTenantPlugin({
    collections: Object.fromEntries(TENANT_COLLECTIONS.map((slug) => [slug, {}])),
    userHasAccessToAllTenants: (user) => Boolean((user as { roles?: string[] } | null)?.roles?.includes('admin')),
  }),
  importExportPlugin({
    collections: [{ slug: 'pages' }, { slug: 'posts' }, { slug: 'products' }, { slug: 'categories' }, { slug: 'redirects' }],
  }),
  // the catalogue served over MCP: products are qpu's tools, variants their usable quantum processing variants
  mcpPlugin({
    access: mcpAccess,
    collections: Object.fromEntries(MCP_COLLECTIONS.map((slug) => [slug, { tools: MCP_TOOLS }])),
    tools: { code: code.tool },
  }),
  code.plugin,
  // customers and products mirrored in Stripe; payments themselves run through plugin-ecommerce's Stripe adapter
  stripePlugin({
    stripeSecretKey: process.env.STRIPE_SECRET_KEY ?? '',
    stripeWebhooksEndpointSecret: process.env.STRIPE_WEBHOOKS_SIGNING_SECRET,
    sync: [
      { collection: 'users', stripeResourceType: 'customers', stripeResourceTypeSingular: 'customer', fields: [{ fieldPath: 'name', stripeProperty: 'name' }, { fieldPath: 'email', stripeProperty: 'email' }] },
      { collection: 'products', stripeResourceType: 'products', stripeResourceTypeSingular: 'product', fields: [{ fieldPath: 'title', stripeProperty: 'name' }] },
    ],
  }),
  // an author publishes their own document only when no other approver exists (ISO/IEC 27001 A.5.3)
  publishApproval(),
  // qpu's nested catalogue and novelties, kept by a scheduled job with no user input
  qpuCatalogue(),
  // last, so every field the plugins above add is localized too
  localizeContent,
]
