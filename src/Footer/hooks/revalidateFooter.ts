import type { GlobalAfterChangeHook } from 'payload'

import { revalidateTag } from 'next/cache'

export const revalidateFooter: GlobalAfterChangeHook = ({ doc, req: { payload, context } }) => {
  // Next caches only inside the Next server, so outside it (a program, the payload-mcp stdio server) there is nothing to revalidate
  if (!context.disableRevalidate && process.env.NEXT_RUNTIME) {
    payload.logger.info(`Revalidating footer`)

    revalidateTag('global_footer', 'max')
  }

  return doc
}
