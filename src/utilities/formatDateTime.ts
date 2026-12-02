import { format } from 'date-fns'

// the website template passes a timestamp and reads MM/DD/YYYY; the ecommerce template passes { date, format } in date-fns' tokens
export const formatDateTime = (arg: string | { date: string; format?: string }): string => {
  if (typeof arg === 'string') return arg ? format(new Date(arg), 'MM/dd/yyyy') : format(new Date(), 'MM/dd/yyyy')
  return arg.date ? format(new Date(arg.date), arg.format ?? 'dd/MM/yyyy') : ''
}
