import type { CollectionAfterChangeHook } from 'payload'

import { revalidateTag } from 'next/cache'

export const revalidateRedirects: CollectionAfterChangeHook = ({ doc, req: { payload, context } }) => {
  // Next caches only inside the Next server, so outside it (a program, the payload-mcp stdio server) there is nothing to revalidate
  if (context.disableRevalidate || !process.env.NEXT_RUNTIME) return doc
  payload.logger.info(`Revalidating redirects`)

  revalidateTag('redirects', 'max')

  return doc
}
