// Pro forma and final invoices made from proposals. One Bill is one row: a pro forma becomes final on the same row,
// with its payments, so nothing is typed or counted twice. Saved in the database only (45_proposal_invoices.sql).
import { sb } from '../supa'
import { nextCode } from './docCode'
import type { Who } from './links'
import type { Company } from '../docs/engine'
import { DEFAULT_LOOK, type PlanKey, type ProposalData, type ProposalLook } from './proposalData'

export const GST = 18
export type Tax = 'none' | 'local' | 'other'
export const TAXES: Array<[Tax, string]> = [['local', 'CGST + SGST (client in Tamil Nadu)'], ['other', 'IGST (client in another state)'], ['none', 'No GST']]

export interface Line {
  /** The proposal service this came from, or '' when typed by hand. */
  key: string
  name: string
  text: string
  /** Before GST. For monthly work, the price of one month. */
  amount: number
  monthly: boolean
  /** The option picked in the proposal, kept when the text is changed by hand. */
  opt?: string
}
export interface Part { pct: number; title: string }
/** What the client is asked to pay now: everything left, one part of the proposal's split, or a typed amount. */
export type Ask = { k: 'full' } | { k: 'part'; i: number } | { k: 'amount'; v: number }
/** Every fixed word on the paper. An invoice keeps only the ones that were changed; an emptied one is left off the page. */
export const wordsFor = (final: boolean) => ({
  title: final ? 'Invoice' : 'Pro forma', number: final ? 'Invoice number' : 'Pro forma number', billedTo: 'Billed to', date: 'Date', proforma: 'Pro forma', period: 'Work period', gstin: 'GSTIN:',
  work: 'Work', sac: 'SAC', amount: 'Amount', monthly: 'Monthly', once: 'One-time',
  net: 'Before GST', cgst: 'CGST', sgst: 'SGST', igst: 'IGST', total: 'Total', received: 'Received', balance: 'Balance', extra: 'Received extra',
  partPaid: 'paid', now: 'To pay now', by: 'by', full: 'Paid in full', payTo: 'Pay to',
  note: final ? '' : 'This is a pro forma invoice, not a tax invoice. The price is settled on the final invoice.',
  email: 'Email', website: 'Website', phone: 'Phone / WhatsApp', address: 'Address', page: 'Page',
})
export type InvoiceWords = ReturnType<typeof wordsFor>
/** These say which kind of paper it is, so they start fresh when a pro forma becomes final or the next month is billed. */
export function carryWords(w?: Partial<InvoiceWords>): Partial<InvoiceWords> | undefined {
  const { title: _t, number: _n, note: _o, ...rest } = w || {} // eslint-disable-line @typescript-eslint/no-unused-vars
  return Object.keys(rest).length ? rest : undefined
}
/** Parts of the page that can be left off. */
export type Hideable = 'period' | 'inWords' | 'parts' | 'ask'
export interface Payment { on: string; amount: number; note: string }
export interface BillData {
  lines: Line[]
  /** First day of the work and how many months are billed (only used when there is monthly work). */
  from: string
  months: number
  address: string
  gstin: string
  tax: Tax
  sac: string
  due: string
  payTo: string
  parts: Part[]
  ask: Ask
  look: ProposalLook
  /** This invoice's own header, footer, logo and colours, over the ones set for the company. */
  brand?: Partial<Company>
  /** Its name in the footer; empty = Pro forma invoice, Invoice or Tax invoice. */
  foot?: string
  words?: Partial<InvoiceWords>
  hide?: Hideable[]
  /** GST percent; left out = 18. */
  gst?: number
  /** The lead and client it is for (links.ts); left out = the same as its proposal. */
  who?: Who
  /** What the proposal said when this was last saved, to point out later changes to it. Nothing follows the proposal by itself. */
  seen?: Offer
}
export interface Bill {
  id: number
  proposal_id: number | null
  client: string
  stage: 'proforma' | 'final'
  status: 'open' | 'cancelled'
  pf_number: string | null
  pf_date: string | null
  number: string | null
  issued: string | null
  data: BillData
  /** The pro forma as it stood when it became final, with the payments of that moment. */
  pf_data: (BillData & { payments: Payment[]; client?: string }) | null
  payments: Payment[]
  updated_at: string
}
export type BillFields = Omit<Bill, 'id' | 'updated_at'>

// ---- sums ----
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const lineTotal = (l: Line, months: number) => r2(l.amount * (l.monthly ? months : 1))
export const isMonthly = (d: Pick<BillData, 'lines'>) => d.lines.some((l) => l.monthly)
export const gstOf = (d: Pick<BillData, 'gst'>) => d.gst ?? GST
export function totals(d: Pick<BillData, 'lines' | 'months' | 'tax' | 'gst'>) {
  const net = r2(d.lines.reduce((n, l) => n + lineTotal(l, d.months), 0))
  // Half and half first, so CGST and SGST always add up to the tax shown.
  const half = r2((net * gstOf(d)) / 200)
  const tax = d.tax === 'none' ? 0 : d.tax === 'local' ? r2(half * 2) : r2((net * gstOf(d)) / 100)
  return { net, tax, total: r2(net + tax) }
}
export const paidOf = (p: Payment[]) => r2(p.reduce((n, x) => n + x.amount, 0))
/** What the client has to have paid once parts 0 to i are settled. */
const upTo = (d: BillData, total: number, i: number) => (i >= d.parts.length - 1 ? total : r2((total * d.parts.slice(0, i + 1).reduce((n, p) => n + p.pct, 0)) / 100))
/** To pay now, after what was received. A part also takes in anything still open from the parts before it. */
export function askNow(d: BillData, payments: Payment[], ask = d.ask): number {
  const { total } = totals(d), paid = paidOf(payments), left = r2(Math.max(0, total - paid))
  if (ask.k === 'amount') return Math.min(ask.v, left)
  if (ask.k === 'part' && d.parts[ask.i]) return Math.min(left, r2(Math.max(0, upTo(d, total, ask.i) - paid)))
  return left
}
/** "Partial 25%", or "rest of Advance + Partial 25%" when the price went up after an earlier part was paid. */
export function askName(d: BillData, payments: Payment[]): string {
  if (d.ask.k !== 'part' || !d.parts[d.ask.i]) return ''
  const i = d.ask.i, open = d.parts.slice(0, i).filter((_, j) => askNow(d, payments, { k: 'part', i: j }) > 0)
  return (open.length ? (payments.length ? 'rest of ' : '') + open.map((p) => p.title).join(' + ') + ' + ' : '') + d.parts[i].title + ' ' + d.parts[i].pct + '%'
}
/** After a payment: once the part asked for is in, ask for the next one; a typed amount that is settled gives way to the rest. */
export function nextAsk(d: BillData, payments: Payment[], before: Payment[]): Ask {
  if (d.ask.k === 'amount') { const v = r2(d.ask.v - (paidOf(payments) - paidOf(before))); return v > 0 ? { k: 'amount', v } : { k: 'full' } }
  if (d.ask.k !== 'part') return d.ask
  let i = d.ask.i
  while (i < d.parts.length - 1 && askNow(d, payments, { k: 'part', i }) <= 0) i++
  return { k: 'part', i }
}
/** "50%", "25%", "25%" from the proposal; nothing when they do not add up to 100. */
export function partsOf(d: ProposalData): Part[] {
  const p = d.splits.map((s) => ({ pct: parseFloat(s.pct), title: s.title.trim() || 'Part' }))
  return p.length > 1 && p.every((x) => x.pct > 0) && Math.abs(p.reduce((n, x) => n + x.pct, 0) - 100) < 0.5 ? p : []
}

// ---- dates (yyyy-mm-dd) ----
const ymd = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
/** The same day some months later; the last day of the month when that day does not exist (31 Jan + 1 = 28 Feb). */
export function plusMonths(s: string, n: number): string {
  const [y, m, d] = s.split('-').map(Number)
  return ymd(new Date(y, m - 1 + n, Math.min(d, new Date(y, m + n, 0).getDate())))
}
export const lastDay = (d: Pick<BillData, 'from' | 'months'>) => { const [y, m, x] = plusMonths(d.from, d.months).split('-').map(Number); return ymd(new Date(y, m - 1, x - 1)) }

// ---- from the proposal ----
const PLANS: PlanKey[] = ['content', 'smm', 'combo', 'ads', 'seo', 'gads', 'web']
export interface Service { key: string; name: string; monthly: boolean; options: Array<{ name: string; price: number | null }>; picked: number }
/** What this proposal offers, with the option marked as the client's pick. */
export function servicesOf(d: ProposalData): Service[] {
  const out: Service[] = PLANS.filter((k) => d.show[k]).map((k) => ({ key: k, name: d[k].heading, monthly: d[k].billing !== 'one-time', options: d[k].plans.map((p, i) => ({ name: p.name || 'Option ' + (i + 1), price: p.price })), picked: d[k].selected }))
  const on = d.brand.items.filter((x) => x.on && x.name.trim())
  if (d.show.brand && on.length) out.push({
    key: 'brand', name: d.brand.heading, monthly: d.brand.billing === 'monthly', picked: 0,
    options: [{ name: on.map((x) => x.name.trim()).join(', '), price: on.every((x) => x.price !== null) ? on.reduce((n, x) => n + (x.price || 0), 0) : null }],
  })
  d.own.filter((s) => s.show).forEach((s) => out.push({ key: 's:' + s.id, name: s.heading || 'Service', monthly: s.billing !== 'one-time', options: s.plans.map((p, i) => ({ name: p.name || 'Option ' + (i + 1), price: p.price })), picked: s.selected }))
  // Price tables built out of blocks: nothing says the client took them, so they start unticked.
  const pages = [...d.own.filter((s) => s.show && s.page).map((s) => ({ title: s.heading, blocks: s.page!.blocks })), ...d.custom.filter((c) => c.show)]
  pages.forEach((c) => c.blocks.filter((b) => b.type === 'table').forEach((b) => (b.rows || []).filter((r) => r.name.trim() && r.price !== null).forEach((r, i) =>
    out.push({ key: 'x:' + b.id + ':' + i, name: r.name.trim(), monthly: false, options: [{ name: r.sub.trim() || c.title || 'Add', price: r.price }], picked: -1 }))))
  return out
}
export const lineFor = (s: Service, i: number): Line => ({ key: s.key, name: s.name, text: s.options[i].name, opt: s.options[i].name, amount: s.options[i].price || 0, monthly: s.monthly })

/** The client's picks, their prices and the payment split, as the proposal has them now. */
export interface Offer { lines: Line[]; parts: Part[] }
export const offerOf = (d: ProposalData): Offer => ({ lines: servicesOf(d).filter((s) => s.picked >= 0 && s.options[s.picked]).map((s) => lineFor(s, s.picked)), parts: partsOf(d) })
export interface Change { key: string; text: string; line: Line | null }
const say = (l: Line) => l.name + (l.key === 'brand' ? '' : ', ' + l.text) + (l.amount ? ' at ₹' + l.amount.toLocaleString('en-IN') : '')
/** What changed in the proposal since the invoice was last saved. key 'parts' is the payment split. */
export function changesIn(d: ProposalData, seen: Offer | undefined): Change[] {
  if (!seen) return []
  const now = offerOf(d), out: Change[] = []
  for (const l of now.lines) {
    const o = seen.lines.find((x) => x.key === l.key)
    if (!o) out.push({ key: l.key, line: l, text: 'Added: ' + say(l) })
    else if (o.text !== l.text || o.amount !== l.amount || o.monthly !== l.monthly || o.name !== l.name) out.push({ key: l.key, line: l, text: 'Now: ' + say(l) + ' (was ' + (o.text !== l.text && l.key !== 'brand' ? o.text + ', ' : '') + '₹' + o.amount.toLocaleString('en-IN') + ')' })
  }
  for (const o of seen.lines) if (!now.lines.some((l) => l.key === o.key)) out.push({ key: o.key, line: null, text: 'Taken out: ' + o.name })
  const split = (p: Part[]) => p.map((x) => x.title + ' ' + x.pct + '%').join(', ')
  if (split(now.parts) !== split(seen.parts)) out.push({ key: 'parts', line: null, text: 'Payment split: ' + (split(now.parts) || 'none') })
  return out
}

// ---- database ----
/** 45_proposal_invoices.sql has not been run yet. */
export class NotSetUp extends Error {}
type DbError = { code?: string; message?: string }
export const TAKEN = 'that number is already used on another invoice.'
const fail = (x: DbError): never => {
  if (x.code === '23505') throw new Error(TAKEN)
  if (x.code === '42P01' || x.code === 'PGRST205' || /relation .* does not exist|could not find the table/i.test(x.message || '')) throw new NotSetUp('Run supabase/45_proposal_invoices.sql first.')
  throw new Error(x.message || 'Something went wrong.')
}
const COLS = 'id, proposal_id, client, stage, status, pf_number, pf_date, number, issued, data, pf_data, payments, updated_at'
const BLANK: BillData = { lines: [], from: '', months: 1, address: '', gstin: '', tax: 'local', sac: '', due: '', payTo: '', parts: [], ask: { k: 'full' }, look: DEFAULT_LOOK }
const fix = (b: Bill): Bill => ({ ...b, data: { ...BLANK, ...b.data }, pf_data: b.pf_data && { ...BLANK, ...b.pf_data, payments: b.pf_data.payments || [] }, payments: b.payments || [] })

/** Every bill, newest first. */
export async function listBills(): Promise<Bill[]> {
  const out: Bill[] = []
  for (let at = 0; ; at += 1000) {
    const r = await sb.from('proposal_invoices').select(COLS).order('id', { ascending: false }).range(at, at + 999)
    if (r.error) fail(r.error)
    const rows = (r.data as unknown as Bill[]) || []
    out.push(...rows.map(fix))
    if (rows.length < 1000) return out
  }
}

const PF = 'SE-PI', INV = 'SE-INV'
export const nextNumber = (bills: Bill[], stage: Bill['stage']) => nextCode(bills.map((b) => (stage === 'final' ? b.number : b.pf_number) || ''), stage === 'final' ? INV : PF)
/** Try again with a fresh number when someone else just used it. */
async function numbered(stage: Bill['stage'], write: (no: string) => PromiseLike<{ data: unknown; error: DbError | null }>, typed = ''): Promise<Bill> {
  for (let i = 0; ; i++) {
    const r = await write(typed || nextNumber(await listBills(), stage))
    if (r.error && r.error.code === '23505' && !typed && i < 3) continue
    if (r.error) fail(r.error)
    const row = (Array.isArray(r.data) ? r.data[0] : r.data) as Bill | undefined
    if (!row) throw new Error(CHANGED)
    return fix(row)
  }
}
const CHANGED = 'this invoice was changed somewhere else. Reload the page and try again.'

export const createBill = (f: Pick<Bill, 'proposal_id' | 'client' | 'stage' | 'data'>, date: string, typed = ''): Promise<Bill> =>
  numbered(f.stage, (no) => sb.from('proposal_invoices').insert({ ...f, payments: [], ...(f.stage === 'final' ? { number: no, issued: date } : { pf_number: no, pf_date: date }) }).select(COLS).single(), typed)

/** Only saves over the version that was on screen, so two people never undo each other's payments. */
export async function saveBill(b: Bill, f: Partial<BillFields>): Promise<Bill> {
  const r = await sb.from('proposal_invoices').update(f).eq('id', b.id).eq('updated_at', b.updated_at).select(COLS)
  if (r.error) fail(r.error)
  const row = (r.data as unknown as Bill[] | null)?.[0]
  if (!row) throw new Error(CHANGED)
  return fix(row)
}
/** Gone for good, with its payments. Only the version that was on screen, so a payment someone just added is never lost unseen. */
export async function deleteBill(b: Bill): Promise<void> {
  const r = await sb.from('proposal_invoices').delete().eq('id', b.id).eq('updated_at', b.updated_at).select('id')
  if (r.error) { if ((r.error as DbError).code === '42501') throw new Error('run supabase/48_delete_invoices.sql in Supabase first.'); fail(r.error) }
  if (!(r.data as unknown as unknown[] | null)?.length) throw new Error(CHANGED)
}
/** Pro forma to final: same row, same payments, a new number. The pro forma is kept as it was. */
export const makeFinal = (b: Bill, client: string, data: BillData, date: string, typed = ''): Promise<Bill> =>
  numbered('final', (no) => sb.from('proposal_invoices').update({ stage: 'final', number: no, issued: date, client, data, pf_data: { ...b.data, payments: b.payments, client: b.client } }).eq('id', b.id).eq('updated_at', b.updated_at).select(COLS), typed)
