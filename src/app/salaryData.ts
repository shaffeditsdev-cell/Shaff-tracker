// Business money (hi@shaffedits.com only): who is paid what, what every client pays, and every month's income
// and expenses with each payment. One list of entries feeds every screen and download, so they always agree.
// Saved in the database only (supabase/41_salary.sql, then 44_money_in_one_place.sql), never in the browser.
import { sb } from '../supa'
import type { Client } from './clientData'

export const PERSON_KINDS = ['Full-time', 'Part-time', 'Freelancer', 'Full-time intern', 'Part-time intern'] as const
/** Expense category for each kind of person. */
const PAY_OF: Record<string, string> = {
  'Full-time': 'Salaries', 'Part-time': 'Part-time pay', Freelancer: 'Freelancers', 'Full-time intern': 'Stipends', 'Part-time intern': 'Stipends',
}
export const payCategory = (kind: string) => PAY_OF[kind] || 'Salaries'
export const PAY_CATS = ['Salaries', 'Part-time pay', 'Stipends', 'Freelancers']
/** Everything that is not team pay, with what belongs in it. Each is listed on the month page, even at ₹0. */
export const OTHER_CATS: Array<[string, string]> = [
  ['Models and talent', 'Models or anyone hired for a shoot'], ['Shoot expenses', 'Location, equipment hire, crew'], ['Shoot props', 'Props, costumes, sets'],
  ['Office rent', 'Monthly rent'], ['Office maintenance', 'Electricity, internet, cleaning, repairs'], ['Software and subscriptions', 'Editing apps, AI tools, stock, hosting'],
  ['Travel allowance', 'Fuel, cabs, tickets'], ['Food allowance', 'Team and shoot meals'], ['Equipment', 'Cameras, lights, computers'], ['Other expenses', 'Anything else'],
]
export const EXPENSE_CATS = [...PAY_CATS, ...OTHER_CATS.map(([k]) => k)]
export const INCOME_CATS = ['Client retainers', 'On and off work', 'One-off projects', 'Other income']
/** How income categories are shown. */
const CAT_NAMES: Record<string, string> = { 'Client retainers': 'Monthly clients', 'On and off work': 'On and off clients', 'One-off projects': 'One-time work' }
export const catName = (c: string) => CAT_NAMES[c] || c
/** Category of new work for a client. A monthly client's fee adds itself, so anything added by hand is extra, one-time work. */
export const workCategory = (billing: string) => (billing === 'On and off' ? INCOME_CATS[1] : INCOME_CATS[2])

export interface Person {
  id: number
  /** The team member's account, or null for someone without one. */
  profile_id: string | null
  name: string
  kind: string
  monthly_pay: number | null
  /** yyyy-mm-01 or null */
  start_month: string | null
  active: boolean
  notes: string
}
export type PersonFields = Omit<Person, 'id'>

/** Money that really moved: a full payment, a part payment or an advance. */
export interface Payment { on: string; amount: number; note: string; advance: boolean }

export interface Entry {
  id: number
  /** yyyy-mm-01 */
  month: string
  kind: 'income' | 'expense'
  category: string
  label: string
  amount: number
  person_id: number | null
  client_id: number | null
  /** What has been paid or received so far. */
  payments: Payment[]
  /** The day it was settled in full, worked out from the payments; null while anything is left. */
  paid_on: string | null
  /** Added by itself from a salary or a monthly fee, and follows it until it is settled or changed by hand. */
  auto: boolean
  repeats: boolean
  source_key: string | null
  notes: string
  /** The invoice this row is read from (invoiceIncome.ts). Such a row is not in the database and changes on the invoice only. */
  bill?: number
}
export type EntryFields = Omit<Entry, 'id' | 'bill'>

export const blankPerson = (): PersonFields => ({ profile_id: null, name: '', kind: 'Freelancer', monthly_pay: null, start_month: null, active: true, notes: '' })
export const blankEntry = (month: string, kind: Entry['kind']): EntryFields =>
  ({ month, kind, category: kind === 'income' ? INCOME_CATS[1] : 'Shoot expenses', label: '', amount: 0, person_id: null, client_id: null, payments: [], paid_on: null, auto: false, repeats: false, source_key: null, notes: '' })

// ---- months (yyyy-mm-01) ----
export const monthOf = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'
export function addMonths(m: string, n: number): string {
  const [y, mo] = m.split('-').map(Number)
  return monthOf(new Date(y, mo - 1 + n, 1))
}
export function monthLabel(m: string, short = false): string {
  const [y, mo] = m.split('-').map(Number)
  return new Date(y, mo - 1, 1).toLocaleDateString('en-IN', { month: short ? 'short' : 'long', year: 'numeric' })
}

// ---- payments ----
const round = (n: number) => Math.round(n * 100) / 100
export const paidOf = (e: Pick<Entry, 'payments'>) => round(e.payments.reduce((n, p) => n + p.amount, 0))
export const leftOf = (e: Pick<Entry, 'payments' | 'amount'>) => round(Math.max(0, e.amount - paidOf(e)))
export const advanceOf = (e: Pick<Entry, 'payments'>) => round(e.payments.reduce((n, p) => n + (p.advance ? p.amount : 0), 0))
/** Left out of a month on purpose: kept at 0 so it is not added again by itself. */
export const skipped = (e: Entry) => e.amount === 0 && !!e.source_key

// ---- totals ----
/** One month, or every month of a period. */
export type Span = string | string[]
const within = (m: Span) => { const s = new Set(typeof m === 'string' ? [m] : m); return (e: Entry) => s.has(e.month) }
export interface Totals { income: number; expense: number; profit: number; pay: number; toPay: number; toReceive: number }
export const isPay = (e: Entry) => e.kind === 'expense' && PAY_CATS.includes(e.category)
/** Money in, team pay and other expenses, biggest first. */
export function split(entries: Entry[], m: Span) {
  const list = entries.filter(within(m)).sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label))
  return { income: list.filter((e) => e.kind === 'income'), pay: list.filter(isPay), other: list.filter((e) => e.kind === 'expense' && !isPay(e)) }
}
export const sum = (list: Entry[]) => round(list.reduce((n, e) => n + e.amount, 0))
export const sumLeft = (list: Entry[]) => round(list.reduce((n, e) => n + leftOf(e), 0))
export function totals(entries: Entry[], m: Span): Totals {
  const { income, pay, other } = split(entries, m)
  const out = [...pay, ...other]
  return { income: sum(income), expense: sum(out), profit: round(sum(income) - sum(out)), pay: sum(pay), toPay: sumLeft(out), toReceive: sumLeft(income) }
}
/** Money that really came in and went out in these months, by payment date, whatever month it was for. */
export function cash(entries: Entry[], m: Span) {
  const s = new Set(typeof m === 'string' ? [m] : m)
  const t = { in: 0, out: 0 }
  for (const e of entries) for (const p of e.payments) if (s.has(p.on.slice(0, 7) + '-01')) t[e.kind === 'income' ? 'in' : 'out'] += p.amount
  return { in: round(t.in), out: round(t.out) }
}
function group(entries: Entry[], m: Span, kind: Entry['kind'], by: (e: Entry) => string): Array<{ k: string; v: number }> {
  const g = new Map<string, number>()
  entries.filter(within(m)).forEach((e) => { if (e.kind === kind) g.set(by(e), (g.get(by(e)) || 0) + e.amount) })
  return [...g].map(([k, v]) => ({ k, v: round(v) })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v)
}
/** Expenses by category, biggest first. */
export const byCategory = (entries: Entry[], m: Span) => group(entries, m, 'expense', (e) => e.category)
/** Income by client (or by name where no client is set), biggest first. */
export const bySource = (entries: Entry[], m: Span, clients: Client[]) => group(entries, m, 'income', (e) => clients.find((c) => c.id === e.client_id)?.name || e.label)
/** Up to 12 months ending with this one, newest first; months with nothing in them are left out. */
export function history(entries: Entry[], month: string) {
  return Array.from({ length: 12 }, (_, i) => addMonths(month, -i)).filter((m) => entries.some((e) => e.month === m)).map((m) => ({ month: m, ...totals(entries, m) }))
}

// ---- what adds itself ----
const clientRow = (month: string, c: Client): EntryFields => ({ ...blankEntry(month, 'income'), category: INCOME_CATS[0], label: c.name, amount: c.monthly_fee || 0, client_id: c.id, source_key: 'client:' + c.id, auto: true })
const payRow = (month: string, p: Person): EntryFields => ({ ...blankEntry(month, 'expense'), category: payCategory(p.kind), label: p.name, amount: p.monthly_pay || 0, person_id: p.id, source_key: 'pay:' + p.id, auto: true })
/** Salaries and monthly fees due in a month. */
function regular(month: string, people: Person[], clients: Client[]): EntryFields[] {
  return [
    ...clients.filter((c) => !c.hidden && c.status === 'Active' && c.billing === 'Monthly' && !!c.monthly_fee && !(c.start_date && c.start_date.slice(0, 7) > month.slice(0, 7))).map((c) => clientRow(month, c)),
    ...people.filter((p) => p.active && !!p.monthly_pay && !(p.start_month && p.start_month > month)).map((p) => payRow(month, p)),
  ]
}
const same = (a: Entry | EntryFields) => a.kind + '|' + a.category + '|' + a.label.trim().toLowerCase()
/** What a month does not have yet: salaries, monthly fees, and bills that repeat (rent, software). */
export function missing(month: string, entries: Entry[], people: Person[], clients: Client[]): EntryFields[] {
  const here = entries.filter((e) => e.month === month)
  const keys = new Set(here.map((e) => e.source_key).filter(Boolean))
  const out = regular(month, people, clients).filter((r) => !keys.has(r.source_key))
  const have = new Set(here.map(same))
  // The newest earlier one decides: still repeating, or stopped. A month that was skipped keeps the amount before it.
  const past = entries.filter((e) => e.month < month && !/^(pay|client):/.test(e.source_key || '')).sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : b.id - a.id))
  for (const e of past) {
    const k = same(e)
    if (have.has(k)) continue
    have.add(k)
    const last = past.find((x) => same(x) === k && x.amount > 0)
    if (!e.repeats || !last) continue
    out.push({ ...blankEntry(month, e.kind), category: last.category, label: last.label, amount: last.amount, person_id: last.person_id, client_id: last.client_id, repeats: true, notes: last.notes, source_key: ('repeat:' + k).slice(0, 400) })
  }
  return out
}
/** What to add, change and take out so that this month matches today's salaries, clients and repeating bills.
 *  Rows that are settled or were changed by hand are never touched. */
export function plan(month: string, entries: Entry[], people: Person[], clients: Client[]) {
  const want = new Map(regular(month, people, clients).map((r) => [r.source_key, r]))
  const change: Array<{ id: number; f: EntryFields }> = [], drop: number[] = []
  for (const e of entries) {
    if (e.month !== month || !e.auto || (e.payments.length && !leftOf(e))) continue
    const w = want.get(e.source_key)
    if (!w) { if (!e.payments.length) drop.push(e.id) }
    else if ((w.amount !== e.amount && w.amount >= paidOf(e)) || w.category !== e.category || w.label !== e.label) change.push({ id: e.id, f: { ...fields(e), amount: Math.max(w.amount, paidOf(e)), category: w.category, label: w.label } })
  }
  return { add: missing(month, entries, people, clients), change, drop }
}
const fields = (e: Entry): EntryFields => { const { id: _id, ...f } = e; return f } // eslint-disable-line @typescript-eslint/no-unused-vars

/** Put a payment on a month's salary or monthly fee and, when it is more than what is left, on the months after it.
 *  `parts` takes an advance back in that many equal parts. Returns the rows to write (with their new payments). */
export function spread(entries: Entry[], who: { person: Person } | { client: Client }, month: string, pay: Payment, parts = 1): EntryFields[] {
  const row = (m: string) => ('person' in who ? payRow(m, who.person) : clientRow(m, who.client))
  const out: EntryFields[] = []
  const each = parts > 1 ? Math.ceil(pay.amount / parts) : pay.amount
  let rest = pay.amount
  for (let i = 0; rest > 0 && i < 36; i++) {
    const m = addMonths(month, i), blank = row(m)
    const at = entries.find((e) => e.month === m && e.source_key === blank.source_key)
    const r = at ? fields(at) : blank
    const put = round(Math.min(rest, each, leftOf(r)))
    if (put <= 0) continue
    out.push({ ...r, payments: [...r.payments, { ...pay, amount: put }] })
    rest = round(rest - put)
  }
  if (rest > 0) throw new Error('That is more than three years of this amount. Check the number.')
  return out
}

// ---- database ----
/** The tables or columns are not there yet: 41_salary.sql or 44_money_in_one_place.sql has not been run. */
export class NotSetUp extends Error {}
const fail = (e: unknown): never => {
  const x = e as { code?: string; message?: string }
  if (x.code === '42P01' || x.code === 'PGRST205' || x.code === '42703' || x.code === 'PGRST204' || /relation .* does not exist|could not find the table/i.test(x.message || '')) throw new NotSetUp('Business money is not set up yet.')
  throw new Error(x.message || 'Something went wrong.')
}
const PF: string = 'id, profile_id, name, kind, monthly_pay, start_month, active, notes'
const EF: string = 'id, month, kind, category, label, amount, person_id, client_id, payments, paid_on, auto, repeats, source_key, notes'
const fixP = (p: Person): Person => ({ ...p, monthly_pay: p.monthly_pay === null || p.monthly_pay === undefined ? null : Number(p.monthly_pay) })
const fixE = (e: Entry): Entry => {
  const amount = Number(e.amount)
  const payments = (Array.isArray(e.payments) ? e.payments : []).map((p) => ({ on: String(p.on), amount: Number(p.amount) || 0, note: p.note || '', advance: !!p.advance }))
  // Marked paid before payments were kept one by one.
  if (!payments.length && e.paid_on && amount) payments.push({ on: e.paid_on, amount, note: '', advance: false })
  return { ...e, amount, auto: !!e.auto, payments }
}
/** The row as it is written: paid_on always follows the payments. */
const toRow = (f: EntryFields): EntryFields => {
  const payments = [...f.payments].sort((a, b) => a.on.localeCompare(b.on))
  return { ...pick(f, blankEntry(f.month, f.kind)), label: f.label.trim(), payments, paid_on: payments.length && !leftOf(f) ? payments[payments.length - 1].on : null }
}

export async function listPeople(): Promise<Person[]> {
  const r = await sb.from('salary_people').select(PF).order('name')
  if (r.error) fail(r.error)
  return ((r.data as unknown as Person[]) || []).map(fixP)
}
/** Every entry; read in pages because the database returns at most 1000 rows at a time. */
export async function listEntries(): Promise<Entry[]> {
  const out: Entry[] = []
  for (let at = 0; ; at += 1000) {
    const r = await sb.from('money_entries').select(EF).order('id').range(at, at + 999)
    if (r.error) fail(r.error)
    const rows = (r.data as unknown as Entry[]) || []
    out.push(...rows.map(fixE))
    if (rows.length < 1000) return out
  }
}
const pick = <T extends object>(f: T, like: T) => Object.fromEntries(Object.keys(like).map((k) => [k, f[k as keyof T]])) as T

export async function savePerson(id: number | null, f: PersonFields): Promise<Person> {
  const row = { ...pick(f, blankPerson()), name: f.name.trim() }
  const r = id === null ? await sb.from('salary_people').insert(row).select(PF).single() : await sb.from('salary_people').update(row).eq('id', id).select(PF).single()
  if (r.error) fail(r.error)
  if (!r.data) throw new Error('Not allowed')
  return fixP(r.data as unknown as Person)
}
export async function saveEntry(id: number | null, f: EntryFields): Promise<Entry> {
  const row = toRow(f)
  const r = id === null ? await sb.from('money_entries').insert(row).select(EF).single() : await sb.from('money_entries').update(row).eq('id', id).select(EF).single()
  if (r.error) fail(r.error)
  if (!r.data) throw new Error('Not allowed')
  return fixE(r.data as unknown as Entry)
}
/** Add rows that come from a salary, a fee or a repeating bill; one that is already there is left alone. */
export async function addEntries(rows: EntryFields[]): Promise<void> {
  if (!rows.length) return
  const r = await sb.from('money_entries').upsert(rows.map(toRow), { onConflict: 'month,source_key', ignoreDuplicates: true })
  if (r.error) fail(r.error)
}
/** Write salary or fee rows with their payments, all of them or none. */
export async function putEntries(rows: EntryFields[]): Promise<void> {
  const r = await sb.from('money_entries').upsert(rows.map(toRow), { onConflict: 'month,source_key' })
  if (r.error) fail(r.error)
}
export async function removeRow(table: 'salary_people' | 'money_entries', id: number): Promise<void> {
  const r = await sb.from(table).delete().eq('id', id)
  if (r.error) fail(r.error)
}
/** Months of a period that have something in them. */
export const filled = (entries: Entry[], months: string[]) => months.filter((m) => entries.some((e) => e.month === m || e.payments.some((x) => x.on.slice(0, 7) === m.slice(0, 7))))
