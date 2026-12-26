// Salaries, stipends, other money in and out, and the profit worked out from them (Business page).
// Saved in the database once supabase/29_business_money.sql has been run; until then in this browser.
import { sb } from '../supa'
import { clientKey, type Client } from './clientData'
import { feeOf, syncFee, type Fee } from './fees'
import { now } from './lib'

export type PayKind = 'Salary' | 'Stipend'
/** Monthly pay from one month on. A raise is a new row, so earlier months keep the old amount. */
export interface PayRate {
  id: number
  /** null = someone without an account. */
  member_id: string | null
  person: string
  kind: PayKind
  amount: number
  /** yyyy-mm */
  from_month: string
  /** Last month paid (yyyy-mm), or null while still being paid. */
  to_month: string | null
}
export type PayFields = Omit<PayRate, 'id'>

/** client = a payment from a client (a month's retainer, or a project payment); income = other money in; cost = money out. */
/** One part of a payment split, as written in the proposal: Advance 50%, Partial 25%, Balance 25%. */
export interface Phase {
  title: string
  pct: number
  /** When it is due, in the proposal's words. */
  text: string
  /** One-time projects: the month it is expected (yyyy-mm). Monthly work is all due in its own month. */
  month: string
}

export type EntryType = 'client' | 'income' | 'cost'
export interface Entry {
  id: number
  type: EntryType
  client_id: number | null
  /** Set on payments and costs of a one-off project. */
  project_id: number | null
  name: string
  /** yyyy-mm */
  month: string
  amount: number
  /** GST inside amount; profit leaves it out. */
  gst: number
  /** Counts every month from `month` to `to_month`. */
  repeats: boolean
  to_month: string | null
  /** A retainer payment: the month of work it is for, when that is not the month it was paid in. */
  for_month?: string | null
  /** A retainer payment: what was agreed for that month. 0 = this payment settles the month. */
  agreed?: number
  /** TDS the client kept back. Inside amount: it is income, and comes off the income tax. */
  tds?: number
  /** Before GST: owed but not coming in, or taken off by a credit note. Settles what is owed; not income. */
  waived?: number
  /** When adding: what was settled as far as this screen knows. Refused if someone recorded money in the meantime. */
  paid_before?: number
}
export type EntryFields = Omit<Entry, 'id'>

export const blankEntry = (month: string): EntryFields => ({ type: 'cost', client_id: null, project_id: null, name: '', month, amount: 0, gst: 0, repeats: false, to_month: null })

export const PROJECT_STATUS = ['Running', 'Finished', 'Cancelled'] as const
/** One-off work for a client. Monthly retainers are the client's monthly fee, not a project. */
export interface Project {
  id: number
  client_id: number | null
  client: string
  name: string
  service: string
  /** Agreed, before GST. */
  amount: number
  /** Month the rest of the money is expected (yyyy-mm). */
  due_month: string
  /** Costs not entered yet, before GST. */
  costs_to_come: number
  status: (typeof PROJECT_STATUS)[number]
  /** How the price is split. Empty = one payment. */
  phases?: Phase[]
}
export type ProjectFields = Omit<Project, 'id'>

export interface InvoiceLine {
  name: string
  text: string
  /** Billed here, before GST. */
  amount: number
  /** The whole price, when only a part of it is billed here. */
  full?: number
  /** One-time work belongs to a project; the rest is the month's retainer. */
  once: boolean
  project_id: number | null
}
/** none · local = CGST + SGST (client in Tamil Nadu) · other = IGST (client in another state) */
export type Tax = 'none' | 'local' | 'other'
/**
 * An invoice only says what is owed. Money received stays in Entry: a retainer payment for `month`, or payments on the
 * projects its lines belong to. So a payment marked on any page settles the invoice too, and nothing counts twice.
 */
export interface Invoice {
  id: number
  number: string
  proposal_id: number | null
  client_id: number | null
  client: string
  address: string
  gstin: string
  /** yyyy-mm-dd */
  issued: string
  due: string
  /** The month its monthly lines are for (yyyy-mm). */
  month: string
  lines: InvoiceLine[]
  /** What is agreed for the month, also when this invoice bills only a part of it. */
  monthly: number
  /** The split, and which part this invoice bills (null = all of it). */
  phases?: Phase[]
  phase?: number | null
  tax: Tax
  pay_to: string
  /** Service code printed on a tax invoice. */
  sac?: string
  /** The client's state (place of supply). */
  place?: string
  /** A credit note takes something off the invoice `credit_of`. It has no monthly work or project of its own. */
  kind?: 'invoice' | 'credit'
  credit_of?: number | null
  status: 'Open' | 'Cancelled'
}
export type InvoiceFields = Omit<Invoice, 'id'>

/** GST rate on the agency's services. */
export const GST = 18
export const gstIn = (amount: number) => Math.round(amount * GST / (100 + GST) * 100) / 100
const r2 = (v: number) => Math.round(v * 100) / 100
export const net = (e: Pick<Entry, 'amount' | 'gst'>) => e.amount - e.gst

/** Everything the profit is worked out from. */
export interface Book { clients: Client[]; fees: Fee[]; /** Months up to this one are closed (yyyy-mm). '' = none. */ locked: string; pay: PayRate[]; money: Entry[]; projects: Project[]; invoices: Invoice[]; /** The split in each client's newest proposal for monthly work, by clientKey. */ splits?: Record<string, Phase[]> }

// ---- months ----
export const THIS_MONTH = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0')
export function addMonths(m: string, n: number): string {
  const i = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 1 + n
  return Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0')
}
/** The n months ending with `end`, oldest first. */
export const monthsTo = (end: string, n: number) => Array.from({ length: n }, (_, i) => addMonths(end, i - n + 1))
/** Every month from a to b. */
export function monthsBetween(a: string, b: string): string[] {
  const out: string[] = []
  for (let m = a; m <= b; m = addMonths(m, 1)) out.push(m)
  return out
}
export function monthName(m: string, style: 'long' | 'short' = 'long'): string {
  return new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1).toLocaleDateString('en-IN', { month: style, year: 'numeric' })
}

// ---- working it out ----
export const payKey = (p: Pick<PayRate, 'member_id' | 'person'>) => p.member_id || 'name:' + p.person.trim().toLowerCase()

/** The pay in force for one person in a month: their latest row that had started, unless it has ended. */
export function rateIn(rows: PayRate[], m: string): PayRate | null {
  const r = rows.filter((x) => x.from_month <= m).sort((a, b) => (a.from_month < b.from_month ? 1 : -1))[0]
  return r && (!r.to_month || m <= r.to_month) ? r : null
}

/** Everyone's pay in a month. */
export function payIn(rows: PayRate[], m: string): PayRate[] {
  const by = new Map<string, PayRate[]>()
  rows.forEach((r) => by.set(payKey(r), [...(by.get(payKey(r)) || []), r]))
  return [...by.values()].map((x) => rateIn(x, m)).filter((x): x is PayRate => !!x)
}

/** What came in for a client's month of work, in one or more payments. */
export const retainerPaid = (b: Book, clientId: number, m: string) => b.money.filter((e) => e.type === 'client' && e.project_id === null && e.client_id === clientId && (e.for_month || e.month) === m)
/** The open invoices that bill a client's month. */
export const invoicesFor = (b: Book, clientId: number, m: string) => b.invoices.filter((i) => i.status === 'Open' && i.monthly > 0 && i.client_id === clientId && i.month === m)
/** What payments settle, before GST: money received, and money that is not coming in. */
const settled = (list: Entry[]) => r2(list.reduce((s, e) => s + net(e) + (e.waived || 0), 0))
/** What is agreed for a client's month. Null once it is settled whatever the fee is now. */
function agreedFor(b: Book, c: Client, m: string): number | null {
  const inv = Math.max(0, ...invoicesFor(b, c.id, m).map((i) => i.monthly))
  if (inv) return inv
  const paid = retainerPaid(b, c.id, m)
  return paid.length ? Math.max(...paid.map((e) => e.agreed || 0)) || null : feeOf(b.fees, c.id, m)
}
/** What is still owed on a client's month, before GST. */
export function retainerLeft(b: Book, c: Client, m: string): number {
  const due = agreedFor(b, c, m)
  const left = due === null ? 0 : due - settled(retainerPaid(b, c.id, m))
  return left < 1 ? 0 : left
}
/** How a client pays each month: as on their latest invoice, else as in their proposal. */
export function splitOf(b: Book, c: Client, m: string): Phase[] {
  const inv = b.invoices.filter((i) => i.status === 'Open' && i.monthly > 0 && i.client_id === c.id && i.month <= m).sort((x, y) => (x.month === y.month ? y.id - x.id : x.month < y.month ? 1 : -1))[0]
  return inv ? inv.phases || [] : b.splits?.[clientKey(c.name)] || []
}

// ---- payment phases ----
/** The split as typed in a proposal ("50%"). Null when the shares do not add up to 100. */
export function phasesFrom(splits: Array<{ pct: string; title: string; text: string }>): Phase[] | null {
  const list = splits.map((s, i) => ({ title: s.title.trim() || 'Part ' + (i + 1), pct: parseFloat(s.pct) || 0, text: s.text.trim(), month: '' })).filter((p) => p.pct > 0)
  return Math.abs(list.reduce((t, p) => t + p.pct, 0) - 100) < 0.5 ? (list.length > 1 ? list : []) : null
}
/** A project's first part is expected now and the rest the month after, until someone changes it. */
export const datePhases = (list: Phase[], from: string): Phase[] => list.map((p, i) => ({ ...p, month: addMonths(from, i ? 1 : 0) }))
export interface Part extends Phase { i: number; amount: number; left: number }
/** Splits a price. Money received settles the parts in order. The last part takes the rounding. */
export function partsOf(price: number, phases: Phase[], paid = 0): Part[] {
  let sum = 0
  return phases.map((p, i) => {
    const amount = i === phases.length - 1 ? r2(price - sum) : r2(price * p.pct / 100)
    const left = r2(Math.min(amount, Math.max(0, sum + amount - paid)))
    sum = r2(sum + amount)
    return { ...p, i, amount, left: left < 1 ? 0 : left }
  })
}

const counts = (e: Entry, m: string) => e.month === m || (e.repeats && e.month <= m && (!e.to_month || m <= e.to_month))
export const entriesIn = (entries: Entry[], m: string, type: EntryType) => entries.filter((e) => e.type === type && counts(e, m))

const projectPaid = (b: Book, id: number) => b.money.filter((e) => e.type === 'client' && e.project_id === id)
export const paidOn = (b: Book, p: Project) => settled(projectPaid(b, p.id))
/** What the client still owes on a project, before GST. */
export const leftOn = (b: Book, p: Project) => (p.status === 'Cancelled' ? 0 : Math.max(0, p.amount - paidOn(b, p)))
/** The month a project's remaining money counts in: late money counts now. */
const dueIn = (p: Project) => (p.due_month < THIS_MONTH ? THIS_MONTH : p.due_month)

/** The first month anything was recorded: a payment, a one-off amount or a client's fee. Before it there is pay but no income on record, so profit would only mislead. */
export const recordsStart = (b: Book) => [...b.money.filter((e) => !e.repeats).map((e) => e.month), ...b.fees.map((f) => f.since)].reduce((a, m) => (m < a ? m : a), THIS_MONTH)

/** One line of work: a client's retainer, a one-off project, or other income. */
export interface Item {
  key: string
  /** 'c-12', or 'c-name:...' for a client deleted since. Empty for other income. */
  clientKey: string
  client: string
  project: Project | null
  name: string
  /** Kind of work (a service). A retainer covering several services cannot be split between them. */
  work: string
  /** Money in with GST, the GST in it, and without. */
  gross: number
  gst: number
  income: number
  costs: number
  toCome: number
}
export const RETAINERS = 'Retainers with several services'
export const OTHER = 'Other income'

export interface Statement {
  items: Item[]
  gross: number
  gst: number
  income: number
  retainers: number
  projects: number
  other: number
  /** Costs entered against a client or project. */
  direct: number
  salaries: number
  stipends: number
  office: number
  toCome: number
  /** All costs together. */
  out: number
  profit: number
}

/**
 * Adds up a run of months.
 * got: money actually received. due: as if every client pays what is agreed, for this month and later ones.
 */
export function statement(b: Book, months: string[], mode: 'got' | 'due'): Statement {
  const items = new Map<string, Item>()
  const end = months[months.length - 1]
  const clientOf = (id: number | null, name: string): Pick<Item, 'clientKey' | 'client'> => {
    const c = id === null ? undefined : b.clients.find((x) => x.id === id)
    return c ? { clientKey: 'c-' + c.id, client: c.name } : { clientKey: 'c-name:' + name.trim().toLowerCase(), client: name }
  }
  const item = (key: string, make: () => Pick<Item, 'clientKey' | 'client' | 'project' | 'name' | 'work'>) => {
    let x = items.get(key)
    if (!x) { x = { key, ...make(), gross: 0, gst: 0, income: 0, costs: 0, toCome: 0 }; items.set(key, x) }
    return x
  }
  const retainer = (id: number | null, name: string) => {
    const who = clientOf(id, name)
    const sv = b.clients.find((x) => x.id === id)?.services || []
    return item('r-' + who.clientKey, () => ({ ...who, project: null, name: 'Monthly retainer', work: sv.length === 1 ? sv[0] : RETAINERS }))
  }
  const project = (p: Project) => item('p-' + p.id, () => ({ ...clientOf(p.client_id, p.client), project: p, name: p.name, work: p.service || 'Other work' }))
  const add = (x: Item, e: Entry) => {
    if (mode === 'got') { x.gross += e.amount; x.gst += e.gst } else x.gross += net(e)
    x.income += net(e)
  }

  let salaries = 0, stipends = 0, office = 0
  for (const m of months) {
    for (const e of b.money) {
      if (!counts(e, m)) continue
      const p = e.project_id === null ? null : b.projects.find((x) => x.id === e.project_id) || null
      if (e.type === 'client') add(p ? project(p) : retainer(e.client_id, e.name), e)
      else if (e.type === 'income') add(item('other', () => ({ clientKey: '', client: '', project: null, name: OTHER, work: OTHER })), e)
      else if (p) project(p).costs += net(e)
      else if (e.client_id !== null) retainer(e.client_id, '').costs += net(e)
      else office += net(e)
    }
    // Retainers not marked as paid yet. A recorded payment settles its month, whatever the fee is.
    if (mode === 'due') for (const c of b.clients) {
      const fee = retainerLeft(b, c, m)
      if (fee) { const x = retainer(c.id, c.name); x.gross += fee; x.income += fee }
    }
    for (const r of payIn(b.pay, m)) { if (r.kind === 'Salary') salaries += r.amount; else stipends += r.amount }
  }
  if (mode === 'due') for (const p of b.projects) {
    if (dueIn(p) > end) continue
    const left = leftOn(b, p), more = p.status === 'Running' ? p.costs_to_come : 0
    if (left || more) { const x = project(p); x.gross += left; x.income += left; x.toCome += more }
  }

  const list = [...items.values()]
  const sum = (f: (x: Item) => number) => list.reduce((s, x) => s + f(x), 0)
  const income = sum((x) => x.income), direct = sum((x) => x.costs), toCome = sum((x) => x.toCome)
  const other = items.get('other')?.income || 0, projects = sum((x) => (x.project ? x.income : 0))
  const out = direct + toCome + salaries + stipends + office
  return { items: list, gross: sum((x) => x.gross), gst: sum((x) => x.gst), income, retainers: income - other - projects, projects, other, direct, salaries, stipends, office, toCome, out, profit: income - out }
}

export interface Owed {
  key: string
  clientId: number | null
  client: string
  what: string
  /** The month of work, or the month a project's money is expected. */
  month: string
  /** Owed on this row, before GST. */
  amount: number
  /** Owed on the whole project or month. */
  left: number
  project: Project | null
  /** The part this row is for. A month of work is one row, and this is its next part. Null = one payment. */
  part: Part | null
  /** Nothing before it is unpaid, so the next payment goes here. */
  next: boolean
  /** The whole price. */
  price: number
}
function retainerOwed(b: Book, c: Client, m: string): Owed | null {
  const amount = retainerLeft(b, c, m)
  if (!amount) return null
  const price = agreedFor(b, c, m) || amount
  const part = partsOf(price, splitOf(b, c, m), settled(retainerPaid(b, c.id, m))).find((p) => p.left > 0) || null
  return { key: c.id + m, clientId: c.id, client: c.name, what: 'Monthly', month: m, amount, left: amount, project: null, price, part, next: true }
}
/** What is owed on a project: one row for each unpaid part, or one for all of it. */
function projectOwed(b: Book, p: Project): Owed[] {
  const left = leftOn(b, p)
  if (left < 1) return []
  const row = { clientId: p.client_id, client: p.client, what: p.name, left, project: p, price: p.amount }
  const parts = partsOf(p.amount, p.phases || [], paidOn(b, p)).filter((x) => x.left > 0)
  if (!parts.length) return [{ ...row, key: 'p' + p.id, month: p.due_month, amount: left, part: null, next: true }]
  return parts.map((part, i) => ({ ...row, key: 'p' + p.id + '-' + part.i, month: part.month || p.due_month, amount: part.left, part, next: !i }))
}
const some = <T,>(x: T | null): x is T => x !== null
/** Money clients owe up to this month: monthly work since records start, and projects whose money is due. */
export function stillToCollect(b: Book): Owed[] {
  const all = monthsBetween(recordsStart(b), THIS_MONTH)
  // A month that has an invoice or a part payment counts too, however old it is.
  const older = (c: Client) => [...b.invoices.filter((i) => i.status === 'Open' && i.monthly > 0 && i.client_id === c.id).map((i) => i.month), ...b.money.filter((e) => e.type === 'client' && e.project_id === null && e.client_id === c.id).map((e) => e.for_month || e.month)]
  return [...b.clients.flatMap((c) => [...new Set([...all, ...older(c).filter((m) => m <= THIS_MONTH)])].map((m) => retainerOwed(b, c, m))), ...b.projects.flatMap((p) => projectOwed(b, p)).filter((o) => o.month <= THIS_MONTH)]
    .filter(some).sort((x, y) => (x.month < y.month ? -1 : x.month > y.month ? 1 : y.amount - x.amount))
}
/** Money expected after this month: later parts of projects, and work invoiced ahead. */
export function comingLater(b: Book): Owed[] {
  const ahead = [...new Set(b.invoices.filter((i) => i.status === 'Open' && i.monthly > 0 && i.month > THIS_MONTH).map((i) => i.month))]
  return [...ahead.flatMap((m) => b.clients.filter((c) => invoicesFor(b, c.id, m).length).map((c) => retainerOwed(b, c, m))), ...b.projects.flatMap((p) => projectOwed(b, p)).filter((o) => o.month > THIS_MONTH)]
    .filter(some).sort((x, y) => (x.month < y.month ? -1 : x.month > y.month ? 1 : 0))
}

// ---- invoices ----
/** CGST and SGST are each rounded, as they are printed. */
export const taxOn = (amount: number, tax: Tax) => (tax === 'none' ? 0 : tax === 'local' ? 2 * r2(amount * GST / 200) : r2(amount * GST / 100))
export const invoiceNet = (i: Pick<Invoice, 'lines'>) => r2(i.lines.reduce((s, l) => s + l.amount, 0))

export interface InvoicePart { project: Project | null; amount: number; left: number; /** GST still owed. */ gst: number }
/** The month's work and each project on the invoice, with what is still owed on it. */
export function invoiceParts(b: Book, inv: Invoice): InvoicePart[] {
  const out: InvoicePart[] = []
  const at = inv.phase ?? null
  /** Payments settle the parts before this one first. */
  const left = (amount: number, before: number, paid: number) => Math.max(0, r2(Math.min(amount, amount - (paid - before))))
  const earlier = (price: number) => partsOf(price, inv.phases || []).slice(0, at || 0).reduce((s, p) => s + p.amount, 0)
  // Invoices that are not tied to a part settle oldest first.
  const older = b.invoices.filter((x) => x.status === 'Open' && x.id !== inv.id && (x.issued < inv.issued || (x.issued === inv.issued && x.id < inv.id)))
  // GST is owed only where an invoice charges it, so only earlier invoices take from what came in.
  const parts0 = at === null ? [] : Array.from({ length: at }, (_, i) => partInvoice(b, inv, i)).filter((x): x is Invoice => !!x)
  const gstLeft = (amount: number, before: number, paid: Entry[]) => { const t = taxOn(amount, inv.tax); return left(t, Math.min(before, gstPaid(paid, inv.tax)), gstPaid(paid, inv.tax)) }
  if (inv.monthly > 0) {
    const amount = r2(inv.lines.filter((l) => !l.once).reduce((s, l) => s + l.amount, 0))
    const paid = inv.client_id === null ? [] : retainerPaid(b, inv.client_id, inv.month)
    const others = parts0.flatMap((x) => [taxOn(r2(x.lines.filter((l) => !l.once).reduce((s, l) => s + l.amount, 0)), x.tax)])
    out.push({ project: null, amount, left: left(amount, at === null ? 0 : earlier(inv.monthly), settled(paid)), gst: gstLeft(amount, others.reduce((s, v) => s + v, 0), paid) })
  }
  const seen = new Map<number, number>(), seenGst = new Map<number, number>()
  for (const l of inv.lines) {
    const project = l.once ? b.projects.find((p) => p.id === l.project_id) : undefined
    if (!project) continue
    const before = (at === null ? older.flatMap((x) => x.lines).filter((x) => x.project_id === project.id).reduce((s, x) => s + x.amount, 0) : earlier(inv.lines.filter((x) => x.project_id === project.id).reduce((s, x) => s + (x.full ?? x.amount), 0))) + (seen.get(project.id) || 0)
    seen.set(project.id, (seen.get(project.id) || 0) + l.amount)
    const gstBefore = (at === null ? older : parts0).reduce((s, x) => s + taxOn(r2(x.lines.filter((y) => y.project_id === project.id).reduce((t, y) => t + y.amount, 0)), x.tax), 0) + (seenGst.get(project.id) || 0)
    seenGst.set(project.id, (seenGst.get(project.id) || 0) + taxOn(l.amount, inv.tax))
    out.push({ project, amount: l.amount, left: left(l.amount, before, paidOn(b, project)), gst: gstLeft(l.amount, gstBefore, projectPaid(b, project.id)) })
  }
  // Rounding each line's GST can leave a paisa between them and the invoice.
  const full = r2(taxOn(invoiceNet(inv), inv.tax) - out.reduce((s, p) => s + taxOn(p.amount, inv.tax), 0))
  if (full && out.length && out.every((p) => p.gst === taxOn(p.amount, inv.tax))) out[out.length - 1].gst = r2(out[out.length - 1].gst + full)
  return out
}
/** GST received, and GST no longer owed because the amount it was on is not coming in. */
const gstPaid = (list: Entry[], tax: Tax) => r2(list.reduce((s, e) => s + e.gst + taxOn(e.waived || 0, tax), 0))
/** Still owed on an invoice: before GST, and with it. */
export const invoiceLeft = (b: Book, inv: Invoice) => { const v = r2(invoiceParts(b, inv).reduce((s, p) => s + p.left, 0)); return v < 1 ? 0 : v }
export const invoiceDue = (b: Book, inv: Invoice) => { const v = r2(invoiceParts(b, inv).reduce((s, p) => s + p.left + p.gst, 0)); return v < 1 ? 0 : v }
export const isCredit = (i: Pick<Invoice, 'kind'>) => i.kind === 'credit'
/** Taken off an invoice by credit notes, before GST. */
export const credited = (b: Book, inv: Invoice) => r2(b.invoices.filter((i) => isCredit(i) && i.credit_of === inv.id && i.status === 'Open').reduce((s, i) => s + invoiceNet(i), 0))

/** The next number in the financial year: SE/26-27/001. */
export function nextNumber(b: Book, day: string, kind = 'SE'): string {
  const y = +day.slice(0, 4) - (day.slice(5, 7) >= '04' ? 0 : 1)
  const pre = kind + '/' + String(y).slice(2) + '-' + String(y + 1).slice(2) + '/'
  const n = Math.max(0, ...b.invoices.filter((i) => i.number.startsWith(pre)).map((i) => parseInt(i.number.slice(pre.length), 10) || 0))
  return pre + String(n + 1).padStart(3, '0')
}

/** Runs steps in order. If one fails, takes back the ones before it. */
async function allOrNothing<T>(run: (undo: (fn: () => Promise<unknown>) => void) => Promise<T>): Promise<T> {
  const back: Array<() => Promise<unknown>> = []
  try { return await run((fn) => back.push(fn)) } catch (e) {
    for (const fn of back.reverse()) await fn().catch(() => { /* keep taking back the rest */ })
    throw e
  }
}

/** Saves an invoice, with a project for each one-time line that has none yet. */
export function addInvoice(b: Book, f: InvoiceFields, services: string[]): Promise<{ invoice: Invoice; projects: Project[] }> {
  return allOrNothing(async (undo) => {
    const projects: Project[] = [], lines: InvoiceLine[] = []
    for (const [i, l] of f.lines.entries()) {
      if (!l.once) { lines.push(l); continue }
      const old = b.projects.find((p) => p.id === l.project_id)
      if (old) {
        // Billed beyond the agreed price: the price follows. Billed in full: the money is expected from now.
        const billed = [...b.invoices.filter((x) => x.status === 'Open'), { lines: f.lines }].flatMap((x) => x.lines).filter((x) => x.project_id === old.id).reduce((s, x) => s + x.amount, 0)
        const full = f.lines.filter((x) => x.project_id === old.id).reduce((s, x) => s + (x.full ?? x.amount), 0)
        // The first bill in parts gives the project its split.
        const split = f.phases?.length && !old.phases?.length && full >= old.amount
        const due = !split && !old.phases?.length && billed >= old.amount && old.due_month > f.issued.slice(0, 7) ? f.issued.slice(0, 7) : old.due_month
        if (billed > old.amount || due !== old.due_month || split) { projects.push(await saveProject({ ...old, amount: Math.max(old.amount, r2(billed), split ? full : 0), due_month: due, phases: split ? datePhases(f.phases!, f.issued.slice(0, 7)) : old.phases }, old.id)); undo(() => saveProject(old, old.id)) }
        lines.push(l); continue
      }
      const p = await saveProject({ client_id: f.client_id, client: f.client, name: l.name, service: services[i] || '', amount: l.full ?? l.amount, due_month: f.issued.slice(0, 7), costs_to_come: 0, status: 'Running', phases: datePhases(f.phases || [], f.issued.slice(0, 7)) })
      undo(() => deleteProject(p.id))
      projects.push(p); lines.push({ ...l, project_id: p.id })
    }
    return { invoice: await saveInvoice({ ...f, lines }), projects }
  })
}

/** Money for something owed: what reached the bank, the TDS they kept back, and whether the rest is not coming. */
export interface Paid { cash: number; tds?: number; waive?: boolean }

/** Records money on an invoice, with GST, shared over its lines by what each still owes. Returns the new payments. */
export function payInvoice(b: Book, inv: Invoice, paid: Paid, month: string, only?: (p: InvoicePart) => boolean): Promise<Entry[]> {
  const parts = invoiceParts(b, inv).filter((p) => p.left + p.gst > 0 && (!only || only(p)))
  const due = r2(parts.reduce((s, p) => s + p.left + p.gst, 0)), gross = r2(paid.cash + (paid.tds || 0))
  const k = Math.abs(gross - due) < 0.01 ? 1 : gross / due
  return allOrNothing(async (undo) => {
    const out: Entry[] = []
    let rest = gross, restTds = paid.tds || 0
    for (const [i, p] of parts.entries()) {
      const last = i === parts.length - 1, amount = last ? rest : r2((p.left + p.gst) * k)
      const gst = k === 1 ? p.gst : r2(amount * p.gst / (p.left + p.gst)), tds = last ? restTds : r2((paid.tds || 0) * amount / (gross || 1))
      rest = r2(rest - amount); restTds = r2(restTds - tds)
      const waived = paid.waive ? Math.max(0, r2(p.left - (amount - gst))) : 0
      if (amount <= 0 && !waived) continue
      const f = { client_id: p.project ? p.project.client_id : inv.client_id, project_id: p.project?.id ?? null, for_month: p.project ? null : inv.month }
      const e = await saveEntry({ ...blankEntry(month), ...f, type: 'client', name: inv.client, amount, gst, tds, waived, agreed: p.project ? 0 : inv.monthly, paid_before: settledFor([...b.money, ...out], f, month) })
      undo(() => deleteEntry(e.id))
      out.push(e)
    }
    return out
  })
}
/** What is settled already on a project or a client's month. */
const settledFor = (list: Entry[], f: Pick<Entry, 'client_id' | 'project_id' | 'for_month'>, month: string) =>
  settled(list.filter((e) => e.type === 'client' && (f.project_id !== null ? e.project_id === f.project_id : e.project_id === null && e.client_id === f.client_id && (e.for_month || e.month) === (f.for_month || month))))

/** What to ask for on something owed: its next part, with GST when an invoice charges it or `gst` says so. */
export function askFor(b: Book, o: Owed, gst: boolean): { net: number; gst: number } {
  const inv = invoiceOf(b, o), v = o.part ? o.part.left : o.amount
  return { net: v, gst: taxOn(v, inv ? inv.tax : gst ? 'local' : 'none') }
}
/** Records money received on something owed. Amounts are what came in, so GST is taken out of them. */
export async function receive(b: Book, o: Owed, paid: Paid, month: string, withGst = false): Promise<Entry> {
  const ask = askFor(b, o, withGst), amount = r2(paid.cash + (paid.tds || 0))
  const gst = !ask.gst ? 0 : Math.abs(amount - r2(ask.net + ask.gst)) < 0.01 ? ask.gst : gstIn(amount)
  const f = { client_id: o.clientId, project_id: o.project?.id ?? null, for_month: o.project ? null : o.month }
  return saveEntry({ ...blankEntry(month), ...f, type: 'client', name: o.client, amount, gst, tds: paid.tds || 0, waived: paid.waive ? Math.max(0, r2(ask.net - (amount - gst))) : 0, agreed: o.project ? 0 : o.price, paid_before: settledFor(b.money, f, month) })
}

/** The usual invoice for a client's month, copied from their last one. Null when they have none yet, or have this month's. */
export function monthlyDraft(b: Book, clientId: number, m: string, issued: string, due: string): InvoiceFields | null {
  const c = b.clients.find((x) => x.id === clientId), fee = c ? agreedFor(b, c, m) : 0
  const last = b.invoices.filter((i) => i.status === 'Open' && i.monthly > 0 && i.client_id === clientId && i.month < m).sort((x, y) => (x.month === y.month ? y.id - x.id : x.month < y.month ? 1 : -1))[0]
  if (!c || !fee || !last || invoicesFor(b, clientId, m).length || !retainerLeft(b, c, m)) return null
  const own = last.lines.filter((l) => !l.once).map((l) => ({ ...l, amount: l.full ?? l.amount, full: undefined }))
  const lines = Math.abs(own.reduce((s, l) => s + l.amount, 0) - fee) < 1 ? own : [{ ...own[0], name: own.length > 1 ? 'Monthly work' : own[0].name, text: own.length > 1 ? own.map((l) => l.name).join(', ').slice(0, 400) : own[0].text, amount: fee }]
  const { id: _, ...f } = last, at = last.phases?.length ? 0 : null
  return { ...f, number: nextNumber(b, issued), proposal_id: null, client: c.name, issued, due, month: m, monthly: fee, phase: at, lines: at === null ? lines : linesFor(lines, last.phases!, at) }
}

/** Makes an invoice again with changes: the old one is cancelled, and payments stay with the work they were for. */
export function replaceInvoice(b: Book, old: Invoice, f: InvoiceFields, services: string[]): Promise<{ invoice: Invoice; projects: Project[]; old: Invoice }> {
  return allOrNothing(async (undo) => {
    const { id, ...was } = old
    const gone = await saveInvoice({ ...was, status: 'Cancelled' }, id)
    undo(() => saveInvoice(was, id))
    const rest = { ...b, invoices: b.invoices.map((i) => (i.id === id ? gone : i)) }, projects: Project[] = []
    // A price that was agreed on the old invoice follows the new one.
    for (const pid of new Set(old.lines.map((l) => l.project_id))) {
      const p = b.projects.find((x) => x.id === pid), sum = (a: InvoiceLine[]) => r2(a.filter((l) => l.project_id === pid).reduce((s, l) => s + (l.full ?? l.amount), 0))
      if (!p || p.amount !== sum(old.lines) || p.amount === sum(f.lines)) continue
      const v = sum(f.lines), x = await saveProject(v ? { ...p, amount: v } : { ...p, status: 'Cancelled' }, p.id)
      undo(() => saveProject(p, p.id)); projects.push(x)
    }
    const r = await addInvoice({ ...rest, projects: b.projects.map((p) => projects.find((x) => x.id === p.id) || p) }, f, services)
    return { invoice: r.invoice, projects: [...projects.filter((p) => !r.projects.some((x) => x.id === p.id)), ...r.projects], old: gone }
  })
}

/** What a credit note does: less to collect, and when more than that was paid, the rest goes back to the client. */
export function creditSplit(b: Book, inv: Invoice, off: number): Array<{ part: InvoicePart; off: number; back: number }> {
  const parts = invoiceParts(b, inv), all = parts.reduce((s, p) => s + p.amount, 0)
  let rest = off
  return parts.map((part, i) => { const v = i === parts.length - 1 ? rest : r2(off * part.amount / all); rest = r2(rest - v); return { part, off: v, back: Math.max(0, r2(v - part.left)) } })
}
/** Makes a credit note for `off` before GST. Money paid back counts as minus income in `issued`'s month. */
export function addCredit(b: Book, inv: Invoice, off: number, why: string, issued: string): Promise<{ note: Invoice; money: Entry[] }> {
  return allOrNothing(async (undo) => {
    const month = issued.slice(0, 7), money: Entry[] = []
    const { id, ...f } = inv
    const note = await saveInvoice({ ...f, number: nextNumber(b, issued, 'CN'), proposal_id: null, issued, due: issued, month, monthly: 0, phases: [], phase: null, kind: 'credit', credit_of: id, pay_to: '',
      lines: [{ name: why || 'Taken off invoice ' + inv.number, text: '', amount: off, once: true, project_id: null }] })
    undo(async () => { const { id: n, ...x } = note; await saveInvoice({ ...x, status: 'Cancelled' }, n) })
    for (const s of creditSplit(b, inv, off)) {
      const gst = -taxOn(s.back, inv.tax), t = { client_id: s.part.project ? s.part.project.client_id : inv.client_id, project_id: s.part.project?.id ?? null, for_month: s.part.project ? null : inv.month }
      const e = await saveEntry({ ...blankEntry(month), ...t, type: 'client', name: inv.client, amount: r2(gst - s.back), gst, waived: s.off, agreed: s.part.project ? 0 : inv.monthly, paid_before: settledFor([...b.money, ...money], t, month) })
      undo(() => deleteEntry(e.id)); money.push(e)
    }
    return { note, money }
  })
}
const invoicesOf = (b: Book, o: Owed) => (o.project ? b.invoices.filter((i) => i.status === 'Open' && i.lines.some((l) => l.project_id === o.project!.id)) : o.clientId === null ? [] : invoicesFor(b, o.clientId, o.month))
/** The open invoice that asks for this money: for this part, or for all of it. */
export function invoiceOf(b: Book, o: Owed): Invoice | null {
  const all = invoicesOf(b, o)
  return (o.part && all.find((i) => i.phase === o.part!.i)) || all.find((i) => (i.phase ?? null) === null) || null
}
/** An invoice for another part of the same work, when this part has none yet. */
export const otherPart = (b: Book, o: Owed): Invoice | null => (o.part && !invoiceOf(b, o) && invoicesOf(b, o).find((i) => i.phases?.[o.part!.i])) || null
/** The open invoice for one part of the work on `inv`. */
export const partInvoice = (b: Book, inv: Invoice, at: number) => b.invoices.find((i) => i.status === 'Open' && i.phase === at && (inv.monthly > 0 ? i.monthly > 0 && i.client_id === inv.client_id && i.month === inv.month : i.lines.some((l) => l.project_id !== null && inv.lines.some((x) => x.project_id === l.project_id)))) || null
/** Cuts lines down to one part of the split. */
export const linesFor = (lines: InvoiceLine[], phases: Phase[], at: number): InvoiceLine[] => lines.map((l) => { const full = l.full ?? l.amount; return { ...l, full, amount: partsOf(full, phases)[at].amount } })
/** Makes the invoice for another part, dated today. A project's part is then expected from this month. */
export function invoicePart(b: Book, inv: Invoice, at: number, issued: string, due: string): Promise<{ invoice: Invoice; projects: Project[] }> {
  return allOrNothing(async (undo) => {
    const projects: Project[] = [], m = issued.slice(0, 7)
    for (const p of b.projects) {
      if (!inv.lines.some((l) => l.project_id === p.id) || !p.phases?.[at] || p.phases[at].month <= m) continue
      projects.push(await saveProject({ ...p, phases: p.phases.map((x, i) => (i === at ? { ...x, month: m } : x)) }, p.id)); undo(() => saveProject(p, p.id))
    }
    const { id: _, ...f } = inv
    return { invoice: await saveInvoice({ ...f, number: nextNumber(b, issued), issued, due, phase: at, status: 'Open', lines: linesFor(inv.lines, inv.phases || [], at) }), projects }
  })
}

// ---- saving ----
const TABLES = { pay: 'team_pay', money: 'business_money', projects: 'business_projects', invoices: 'business_invoices' } as const
type Kind = keyof typeof TABLES
interface Rows { pay: PayRate; money: Entry; projects: Project; invoices: Invoice }
const KEY: Record<Kind, string> = { pay: 'shaff-team-pay-v1', money: 'shaff-business-money-v1', projects: 'shaff-business-projects-v1', invoices: 'shaff-business-invoices-v1' }
const COLS: Record<Kind, string> = { pay: 'id, member_id, person, kind, amount, from_month, to_month', money: 'id, type, client_id, project_id, name, month, amount, gst, repeats, to_month, for_month, agreed, tds, waived', projects: 'id, client_id, client, name, service, amount, due_month, costs_to_come, status, phases', invoices: 'id, number, proposal_id, client_id, client, address, gstin, issued, due, month, lines, monthly, tax, pay_to, status, phases, phase, sac, place, kind, credit_of' }
const MONTH_COLS = ['from_month', 'to_month', 'month', 'due_month', 'for_month']
const NUM_COLS = ['amount', 'gst', 'costs_to_come', 'monthly', 'agreed', 'tds', 'waived']
let mode: 'db' | 'local' = 'db'
export const moneyMode = () => mode
/** False when an earlier version of 29_business_money.sql was run, which had no invoices. */
let hasInvoices = true
export const invoicesReady = () => hasInvoices

function readLocal<K extends Kind>(k: K): Rows[K][] {
  try { const a = JSON.parse(localStorage.getItem(KEY[k]) || '[]'); return Array.isArray(a) ? a : [] } catch { return [] }
}
const writeLocal = <K extends Kind>(k: K, rows: Rows[K][]) => localStorage.setItem(KEY[k], JSON.stringify(rows))
const missingTable = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null
  return !!x && (x.code === '42P01' || x.code === 'PGRST205' || /relation .* does not exist|could not find the table/i.test(x.message || ''))
}
/** The database keeps a month as its first day; the app uses yyyy-mm. */
const toDb = (f: object) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'id').map(([k, v]) => [k, MONTH_COLS.includes(k) && v ? v + '-01' : v]))
const fromDb = <T,>(r: T): T => Object.fromEntries(Object.entries(r as object).map(([k, v]) => [k, MONTH_COLS.includes(k) && v ? String(v).slice(0, 7) : NUM_COLS.includes(k) ? Number(v) : v])) as T

async function read<K extends Kind>(k: K): Promise<Rows[K][] | null> {
  // The database returns at most 1000 rows at a time.
  const out: Rows[K][] = []
  for (let a = 0; ; a += 1000) {
    const r = await sb.from(TABLES[k]).select(COLS[k]).order('id').range(a, a + 999)
    if (r.error) { if (missingTable(r.error)) return null; throw r.error.code === '42703' ? new Error('Run supabase/29_business_money.sql again in Supabase: the newer file adds payment phases.') : r.error }
    const part = (r.data as unknown as Rows[K][]) || []
    out.push(...part.map((x) => fromDb(x)))
    if (part.length < 1000) return out
  }
}

const KINDS: Kind[] = ['projects', 'pay', 'money', 'invoices']

/** Figures typed in before the tables existed: copied in once, if the tables are all still empty. */
const FEES = 'shaff-client-fees-v1', LOCK = 'shaff-business-closed-v1'
/** The fees after clients changed: from the database, or worked out here while figures are kept in this browser. */
export async function loadFees(clients: Client[]): Promise<Fee[]> {
  if (mode === 'local') {
    let list: Fee[] = []
    try { list = JSON.parse(localStorage.getItem(FEES) || '[]') } catch { /* start again */ }
    for (const c of clients) list = syncFee(list, c, THIS_MONTH)
    localStorage.setItem(FEES, JSON.stringify(list))
    return list
  }
  const r = await sb.from('business_fees').select('id, client_id, amount, from_month, to_month, since').order('id').limit(5000)
  if (r.error) throw missingTable(r.error) ? new Error('Run supabase/29_business_money.sql again in Supabase: the newer file adds fee history.') : r.error
  const m = (v: string | null) => (v ? v.slice(0, 7) : null)
  return ((r.data as unknown as Fee[]) || []).map((f) => ({ ...f, amount: Number(f.amount), from_month: m(f.from_month)!, to_month: m(f.to_month), since: m(f.since)! }))
}

/** The last closed month, or ''. Nothing up to it can be added, changed or deleted. */
async function loadLock(): Promise<string> {
  if (mode === 'local') return localStorage.getItem(LOCK) || ''
  const r = await sb.from('business_lock').select('through').maybeSingle()
  if (r.error) throw r.error
  return (r.data as { through: string | null } | null)?.through?.slice(0, 7) || ''
}
export async function saveLock(through: string) {
  if (mode === 'local') { localStorage.setItem(LOCK, through); return }
  const r = await sb.from('business_lock').upsert({ id: 1, through: through ? through + '-01' : null }, { onConflict: 'id' })
  if (r.error) throw r.error
}

export interface Change { id: number; source: string; item_id: number; action: 'insert' | 'update' | 'delete'; was: Record<string, unknown> | null; now_is: Record<string, unknown> | null; by_id: string | null; at: string }
/** Who changed which figure, newest first. Kept by the database, so none while figures are in this browser. */
export async function listChanges(): Promise<Change[]> {
  if (mode === 'local') return []
  const r = await sb.from('business_log').select('id, source, item_id, action, was, now_is, by_id, at').order('id', { ascending: false }).limit(100)
  if (r.error) throw r.error
  return (r.data as unknown as Change[]) || []
}

async function moveLocal(): Promise<boolean> {
  const local = { pay: readLocal('pay'), money: readLocal('money'), projects: readLocal('projects'), invoices: readLocal('invoices') }
  if (!KINDS.some((k) => local[k].length)) return false
  // The database gives projects new ids, so the payments have to follow them.
  const ids = new Map<number, number>()
  const made: Array<{ k: Kind; id: number }> = []
  const put = async (k: Kind, row: object) => {
    const r = await sb.from(TABLES[k]).insert(toDb(row)).select('id').single()
    if (r.error) throw r.error
    const id = (r.data as { id: number }).id
    made.push({ k, id })
    return id
  }
  try {
    for (const p of local.projects) ids.set(p.id, await put('projects', p))
    for (const p of local.pay) await put('pay', p)
    for (const e of local.money) await put('money', { ...e, project_id: e.project_id === null ? null : ids.get(e.project_id) ?? null })
    for (const v of local.invoices) await put('invoices', { ...v, lines: v.lines.map((l) => ({ ...l, project_id: l.project_id === null ? null : ids.get(l.project_id) ?? null })) })
  } catch (e) {
    // Take back what went in, so that the next visit can start again from the browser's copy.
    for (const x of made.reverse()) await sb.from(TABLES[x.k]).delete().eq('id', x.id)
    throw new Error('Could not copy the figures saved in this browser: ' + ((e as { message?: string })?.message || 'try again.'))
  }
  for (const k of KINDS) { localStorage.setItem(KEY[k] + '-moved', JSON.stringify(local[k])); localStorage.removeItem(KEY[k]) }
  localStorage.removeItem(FEES)
  return true
}

/** Everything but the clients and their fees (loadFees). */
export async function loadMoney(): Promise<Omit<Book, 'clients' | 'fees'>> {
  const [pay, money, projects, invoices] = await Promise.all([read('pay'), read('money'), read('projects'), read('invoices')])
  hasInvoices = true
  if (!pay || !money || !projects) { mode = 'local'; return { pay: readLocal('pay'), money: readLocal('money'), projects: readLocal('projects'), invoices: readLocal('invoices'), locked: await loadLock() } }
  mode = 'db'
  hasInvoices = !!invoices
  return invoices && !pay.length && !money.length && !projects.length && !invoices.length && (await moveLocal()) ? loadMoney() : { pay, money, projects, invoices: invoices || [], locked: invoices ? await loadLock() : '' }
}

/** Adds a row, or changes the one with this id. */
async function save<K extends Kind>(k: K, f: Omit<Rows[K], 'id'>, id: number | null): Promise<Rows[K]> {
  if (mode === 'local') {
    const rows = readLocal(k), e = f as unknown as EntryFields
    if (k === 'money' && id === null && e.type === 'client' && e.paid_before !== undefined && Math.abs(settledFor(readLocal('money'), e, e.month) - e.paid_before) > 0.01) throw new Error('Money for this was recorded a moment ago, maybe in another tab. Reload to see it')
    const { paid_before: _, ...own } = e
    const row = { ...own, id: id ?? Math.max(Date.now(), ...rows.map((x) => x.id + 1)) } as unknown as Rows[K]
    writeLocal(k, id === null ? [...rows, row] : rows.map((x) => (x.id === id ? row : x)))
    return row
  }
  const t = sb.from(TABLES[k])
  const r = id === null ? await t.insert(toDb(f)).select(COLS[k]).single() : await t.update(toDb(f)).eq('id', id).select(COLS[k]).single()
  if (r.error) throw r.error
  return fromDb(r.data as unknown as Rows[K])
}
async function remove(k: Kind, id: number) {
  if (mode === 'local') { writeLocal(k, readLocal(k).filter((x) => x.id !== id)); return }
  const r = await sb.from(TABLES[k]).delete().eq('id', id)
  if (r.error) throw r.error
}
export const savePay = (f: PayFields, id: number | null = null) => save('pay', f, id)
export const deletePay = (id: number) => remove('pay', id)
export const saveEntry = (f: EntryFields, id: number | null = null) => save('money', f, id)
export const deleteEntry = (id: number) => remove('money', id)
export const saveProject = (f: ProjectFields, id: number | null = null) => save('projects', f, id)
export const deleteProject = (id: number) => remove('projects', id)
export const saveInvoice = (f: InvoiceFields, id: number | null = null) => save('invoices', f, id)
