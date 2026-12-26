// Every monthly fee a client has had, and from when. Clients keeps only today's fee; without this a raise would change
// earlier months, and pausing a client would clear what they still owe.
// The database does this itself (client_fee in 29_business_money.sql). syncFee is the same for figures kept in the browser.
import type { Client } from './clientData'

export interface Fee {
  id: number
  client_id: number
  amount: number
  /** yyyy-mm */
  from_month: string
  /** Last month it counts, or null while it still does. */
  to_month: string | null
  /** The month it was entered in. */
  since: string
}

export const isBilling = (c: Pick<Client, 'hidden' | 'status'>) => !c.hidden && (c.status === 'Active' || c.status === 'Onboarding')
const before = (m: string) => (m.slice(5) === '01' ? +m.slice(0, 4) - 1 + '-12' : m.slice(0, 5) + String(+m.slice(5) - 1).padStart(2, '0'))

/** The fees after a client was saved in month `m`. */
export function syncFee(all: Fee[], c: Pick<Client, 'id' | 'hidden' | 'status' | 'monthly_fee' | 'start_date'>, m: string): Fee[] {
  const mine = all.filter((f) => f.client_id === c.id).sort((a, b) => (a.from_month < b.from_month ? 1 : -1)), last = mine[0]
  const fee = Number(c.monthly_fee) || 0, start = c.start_date?.slice(0, 7), on = isBilling(c)
  const put = (x: Partial<Fee>) => all.map((f) => (f === last ? { ...f, ...x } : f))
  const add = (list: Fee[], from: string) => [...list, { id: Math.max(0, ...all.map((f) => f.id)) + 1, client_id: c.id, amount: fee, from_month: from, to_month: null, since: m }]
  if (!on || fee <= 0) {
    if (!last || last.to_month) return all
    // A fee cleared in the month it was entered was a mistake. Pausing or ending keeps this month.
    if (last.from_month > m || (on && (last.since === m || last.from_month === m))) return all.filter((f) => f !== last)
    return put({ to_month: on ? before(m) : m })
  }
  if (!last) return add(all, start || m)
  if (!last.to_month) {
    if (last.amount === fee || last.since === m || last.from_month >= m) return put({ amount: fee, from_month: mine.length === 1 && start ? start : last.from_month })
    return add(put({ to_month: before(m) }), m)
  }
  if (last.from_month >= m || (last.to_month >= m && last.amount === fee)) return put({ amount: fee, to_month: null })
  return add(put({ to_month: last.to_month < before(m) ? last.to_month : before(m) }), m)
}

/** What a client pays in a month. */
export function feeOf(all: Fee[], clientId: number, m: string): number {
  const f = all.filter((x) => x.client_id === clientId && x.from_month <= m).sort((a, b) => (a.from_month < b.from_month ? 1 : -1))[0]
  return f && (!f.to_month || m <= f.to_month) ? f.amount : 0
}
