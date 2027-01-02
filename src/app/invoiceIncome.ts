// Invoices made from proposals, shown as income in Business. They are read fresh each time and never copied into the
// money entries, so an invoice and Business cannot disagree and no payment is typed twice.
// - Amounts are without GST, like monthly fees: GST is passed on to the government.
// - Monthly work takes the place of that client's monthly fee for the month; it is never added on top of it.
// - A pro forma counts once something is paid on it, a final invoice always, a cancelled one never.
// - If the same month was also settled by hand, the one with more received is used, never both.
import { isMonthly, plusMonths, r2, totals, type Bill } from './billData'
import { clientKey, type Client } from './clientData'
import { blankEntry, INCOME_CATS, paidOf, type Entry, type Payment } from './salaryData'

interface Part { bill: Bill; month: string; monthly: boolean; amount: number; payments: Payment[] }
const first = (d: string) => d.slice(0, 7) + '-01'
const numberOf = (b: Bill) => (b.stage === 'final' ? b.number : b.pf_number) || 'Invoice'

/** One bill as amounts per month, without GST. Payments settle the earliest month first. */
export function partsOfBill(b: Bill): Part[] {
  if (b.status !== 'open' || (b.stage === 'proforma' && !b.payments.length)) return []
  const { net, total } = totals(b.data)
  if (!(total > 0)) return []
  const sum = (monthly: boolean) => r2(b.data.lines.reduce((n, l) => n + (l.monthly === monthly ? l.amount : 0), 0))
  const made = first(b.pf_date || b.issued || b.updated_at), once = sum(false), each = sum(true)
  const out: Part[] = []
  if (each && isMonthly(b.data)) for (let i = 0; i < b.data.months; i++) out.push({ bill: b, month: first(b.data.from ? plusMonths(first(b.data.from), i) : made), monthly: true, amount: each, payments: [] })
  if (once) out.push({ bill: b, month: made, monthly: false, amount: once, payments: [] })
  out.sort((x, y) => x.month.localeCompare(y.month))
  let paid = 0, used = 0, at = 0
  for (const p of [...b.payments].sort((x, y) => x.on.localeCompare(y.on))) {
    paid = r2(paid + p.amount)
    // Worked out from the running total, so the parts always add up to the whole.
    let rest = r2(r2((paid * net) / total) - used)
    used = r2(used + rest)
    while (rest > 0) {
      const x = out[at], room = r2(x.amount - paidOf(x)), put = at === out.length - 1 ? rest : Math.min(rest, room)
      if (put > 0) x.payments.push({ on: p.on, amount: put, note: [numberOf(b), p.note].filter(Boolean).join(', '), advance: false })
      rest = r2(rest - put)
      if (rest > 0) at++
    }
  }
  return out
}

/** The entries with the invoices in them. Rows that come from an invoice carry its id in `bill`. */
export function withInvoices(entries: Entry[], bills: Bill[], clients: Client[]): Entry[] {
  const out = [...entries], taken = new Set<number>(), fees = new Map<string, Part[]>()
  let id = -1
  const clientOf = (b: Bill) => clients.find((c) => c.id === b.data.who?.client) || clients.find((c) => clientKey(c.name) === clientKey(b.client))
  const row = (p: Part[], c: Client | undefined): Entry => ({
    ...blankEntry(p[0].month, 'income'), id: id--, client_id: c?.id ?? null, amount: r2(p.reduce((n, x) => n + x.amount, 0)),
    payments: p.flatMap((x) => x.payments).sort((a, b) => a.on.localeCompare(b.on)), label: p[0].bill.client, bill: p[0].bill.id,
    notes: 'From ' + p.map((x) => numberOf(x.bill)).join(', ') + ', without GST',
  })
  const add = (e: Entry) => { const last = e.payments[e.payments.length - 1]; out.push({ ...e, paid_on: last && paidOf(e) >= e.amount ? last.on : null }) }

  for (const b of [...bills].sort((x, y) => x.id - y.id)) for (const p of partsOfBill(b)) {
    if (p.monthly) { const k = (clientOf(b)?.id ?? clientKey(b.client)) + '|' + p.month; fees.set(k, [...(fees.get(k) || []), p]); continue }
    const c = clientOf(b), e = row([p], c)
    // The same job typed in Business by hand: same client, month and amount (with or without GST).
    const twin = out.findIndex((x) => x.id > 0 && !taken.has(x.id) && x.kind === 'income' && !x.source_key && x.month === p.month && !!c && x.client_id === c.id && (x.amount === p.amount || x.amount === totals(b.data).total))
    if (twin >= 0) { taken.add(out[twin].id); if (paidOf(out[twin]) > paidOf(e)) continue; out.splice(twin, 1) }
    add({ ...e, category: c?.billing === 'On and off' ? INCOME_CATS[1] : INCOME_CATS[2], label: b.client + ': ' + numberOf(b) })
  }
  for (const list of fees.values()) {
    const c = clientOf(list[0].bill), e = row(list, c), key = c ? 'client:' + c.id : null
    const at = key ? out.findIndex((x) => x.source_key === key && x.month === e.month) : -1
    if (at >= 0) { if (paidOf(out[at]) > paidOf(e)) continue; out.splice(at, 1) }
    add({ ...e, category: c?.billing === 'On and off' ? INCOME_CATS[1] : INCOME_CATS[0], source_key: key })
  }
  return out
}
