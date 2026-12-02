import type { FieldAccess } from 'payload'

import { checkRole } from '@/access/utilities'

// plugin-ecommerce's isCustomer, as its types document it: a signed-in user who is not an admin
export const isCustomer: FieldAccess = ({ req: { user } }) => Boolean(user) && !checkRole(['admin'], user!)
