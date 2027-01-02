// Business for hi@shaffedits.com. Three pages over one list of amounts, so they always agree:
// Overview (how it is going), In & out (every amount and payment), Salaries & clients (who is paid, who pays).
// Salaries, monthly fees and repeating bills add themselves to the month; nothing is typed twice.
import { motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import '../styles/insights.css'
import '../styles/salary.css'
import type { Profile } from '../types'
import { Empty } from './bits'
import { Delta, downloadCsv, HBars, inr, inrShort, Seg } from './charts'
import { addClient, BILLING, billingMissing, blankClient, clientKey, listClients, saveClient, type Client, type ClientFields } from './clientData'
import { listLeads, OPEN_STAGES, SOURCES, type Lead } from './leadData'
import { iso, now, toast } from './lib'
import { listBills, NotSetUp as NoInvoices, type Bill } from './billData'
import { withInvoices } from './invoiceIncome'
import { advice, fixed } from './moneyAdvice'
import { AddSheet, AdvanceSheet, ClientSheet, DownloadSheet, EntrySheet, PaySheet, PersonSheet } from './MoneyForms'
import type { BizSub } from './nav'
import { brandTotal, listProposals, type PlanKey, type Proposal, type ProposalData } from './proposalData'
import {
  addEntries, addMonths, advanceOf, blankPerson, byCategory, bySource, cash, catName, leftOf, listEntries, listPeople, missing, monthLabel, monthOf, NotSetUp, paidOf, PERSON_KINDS, plan, putEntries,
  removeRow, saveEntry, savePerson, skipped, split, spread, sum, sumLeft, totals, type Entry, type EntryFields, type Payment, type Person, type PersonFields,
} from './salaryData'
import { useStore } from './store'

type Kind = 'month' | '3' | '6' | '9' | '12' | 'year'
type Show = 'all' | 'in' | 'out' | 'left'
type Open =
  | { t: 'add'; kind: Entry['kind']; clientId?: number; personId?: number } | { t: 'entry' | 'pay'; id: number } | { t: 'advance'; id: number | null }
  | { t: 'person'; id: number | null; start: PersonFields; role: string } | { t: 'download' } | { t: 'client'; id: number | null } | null
/** entries: what is shown, with the invoices in it. saved: the rows as they are in the database. */
interface Data { people: Person[]; entries: Entry[]; saved: Entry[]; clients: Client[] }

const SUBS: Array<[BizSub, string]> = [['home', 'Overview'], ['money', 'In & out'], ['people', 'Salaries & clients']]
const KINDS: Array<[Kind, string]> = [['month', 'Month'], ['3', '3M'], ['6', '6M'], ['9', '9M'], ['12', '12M'], ['year', 'Year']]
const NOW = monthOf(now)
const why = (e: unknown) => (e as Error)?.message || 'try again.'
/** April of the financial year a month is in. */
const april = (m: string) => { const y = +m.slice(0, 4) - (m.slice(5, 7) >= '04' ? 0 : 1); return y + '-04-01' }
const run = (from: string, n: number) => Array.from({ length: n }, (_, i) => addMonths(from, i))
const signed = (n: number, f = inr) => (n < 0 ? '−' : '') + f(Math.abs(n))
const guess = (role: string) => (/intern/i.test(role) ? 'Full-time intern' : 'Full-time')

/** Everything, with this month brought up to date with today's salaries, fees and repeating bills. */
async function load(): Promise<Data & { noBills: boolean }> {
  let noBills = false
  const [people, first, clients, bills] = await Promise.all([listPeople(), listEntries(), listClients(),
    listBills().catch((e): Bill[] => { noBills = !(e instanceof NoInvoices); return [] })])
  const all = (saved: Entry[]) => ({ people, saved, entries: withInvoices(saved, bills, clients), clients, noBills })
  const p = plan(NOW, first, people, clients)
  if (!p.add.length && !p.change.length && !p.drop.length) return all(first)
  await addEntries(p.add)
  for (const c of p.change) await saveEntry(c.id, c.f)
  for (const id of p.drop) await removeRow('money_entries', id)
  return all(await listEntries())
}

/** What the client's newest proposal adds up to. */
function offerOf(d: ProposalData, billing: 'monthly' | 'one-time'): number | null {
  const keys: PlanKey[] = ['content', 'smm', 'combo', 'ads', 'seo', 'gads', 'web']
  let n = keys.reduce((a, k) => a + (d.show[k] && d[k].selected >= 0 && (d[k].billing === 'one-time' ? 'one-time' : 'monthly') === billing ? d[k].plans[d[k].selected]?.price || 0 : 0), 0)
  if (billing === 'one-time' && d.show.brand) n += brandTotal(d.brand).price || 0
  return n || null
}

export default function Money() {
  const { ui, set, members } = useStore()
  const sub = ui.bizSub
  const [data, setData] = useState<(Data & { noBills: boolean }) | null>(null)
  const [props, setProps] = useState<Proposal[]>([])
  const [leads, setLeads] = useState<Lead[]>([])
  const [err, setErr] = useState('')
  const [kind, setKind] = useState<Kind>('month')
  const [at, setAt] = useState(NOW)
  const [show, setShow] = useState<Show>('all')
  const [open, setOpen] = useState<Open>(null)
  const [busy, setBusy] = useState(false)

  const fresh = async () => setData(await load())
  useEffect(() => {
    load().then(setData).catch((e) => setErr(e instanceof NotSetUp ? 'One step left: run supabase/41_salary.sql and then supabase/44_money_in_one_place.sql in the Supabase SQL Editor, and reload this page.' : 'Could not load your numbers: ' + why(e)))
    listProposals().then(setProps).catch(() => {})
    listLeads().then(setLeads).catch(() => {})
  }, [])

  const go = (s: BizSub, x: Show = 'all') => { setShow(x); set({ bizSub: s }, true); window.scrollTo(0, 0) }
  const tabs = (
    <div className="subnav sal-nav" role="tablist" aria-label="Business pages">
      {SUBS.map(([k, label]) => (
        <button key={k} role="tab" aria-selected={sub === k} onClick={() => go(k)}>
          {sub === k && <motion.span layoutId="biz-pill" className="sub-pill" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
          <span className="sub-l">{label}</span>
        </button>
      ))}
    </div>
  )
  if (err) return <>{tabs}<p className="panel" role="alert">{err}</p></>
  if (!data) return <>{tabs}<p className="note">Loading your numbers…</p></>
  const { people, entries, saved, clients } = data

  // The same months on Overview, In & out and in the downloads.
  const end = entries.reduce((m, e) => (e.month > m ? e.month : m), NOW)
  const months = kind === 'month' ? [at] : kind === 'year' ? run(april(at), 12).filter((m) => m <= NOW) : run(addMonths(NOW, 1 - +kind), +kind)
  const name = kind === 'month' ? monthLabel(at) : kind === 'year' ? 'April ' + april(at).slice(0, 4) + ' to March ' + (+april(at).slice(0, 4) + 1) : monthLabel(months[0], true) + ' to ' + monthLabel(NOW, true)
  const step = kind === 'year' ? 12 : 1
  const canLater = kind === 'month' ? at < end : addMonths(april(at), 12) <= NOW
  const period = (
    <div className="mny-period">
      <Seg label="Period" value={kind} options={KINDS} onChange={(k) => { setKind(k); setAt(NOW) }} />
      <div className="sal-month">
        {(kind === 'month' || kind === 'year') && <button type="button" className="icon-btn" aria-label="Earlier" onClick={() => setAt(addMonths(at, -step))}>‹</button>}
        <h3 aria-live="polite">{name}</h3>
        {(kind === 'month' || kind === 'year') && <button type="button" className="icon-btn" aria-label="Later" disabled={!canLater} onClick={() => setAt(addMonths(at, step) > NOW && kind === 'year' ? NOW : addMonths(at, step))}>›</button>}
      </div>
    </div>
  )
  const adders = (
    <div className="mny-add">
      <button type="button" className="in" onClick={() => setOpen({ t: 'add', kind: 'income' })}>+ Money in</button>
      <button type="button" className="out" onClick={() => setOpen({ t: 'add', kind: 'expense' })}>+ Money out</button>
    </div>
  )

  async function act(fn: () => Promise<unknown>, done: string) {
    setBusy(true)
    try { await fn(); await fresh(); toast(done) } catch (e) { toast('Not saved: ' + why(e)) } finally { setBusy(false) }
  }
  /** Payments are added to what the database holds now, not to what this screen loaded earlier. */
  async function pay(e: Entry, p: Payment) {
    if (e.bill) throw new Error('This is on an invoice. Add the payment there (Proposals & invoices) and it shows here by itself.')
    const live = await listEntries(), cur = live.find((x) => x.id === e.id)
    if (!cur) { await fresh(); throw new Error('This amount was removed on another device.') }
    const client = clients.find((c) => 'client:' + c.id === cur.source_key), person = people.find((x) => 'pay:' + x.id === cur.source_key)
    if (p.amount > leftOf(cur)) {
      if (client?.monthly_fee) await putEntries(spread(live, { client }, cur.month, p))
      else if (person?.monthly_pay) await putEntries(spread(live, { person }, cur.month, p))
      else throw new Error('Only ' + inr(leftOf(cur)) + ' is left.')
    } else { const { id, ...f } = cur; await saveEntry(id, { ...f, payments: [...cur.payments, p] }) }
    await fresh(); toast('Saved.')
  }
  const payAll = (list: Entry[]) => {
    if (!confirm('Mark ' + inr(sumLeft(list)) + ' as paid today to ' + list.length + (list.length === 1 ? ' person?' : ' people?'))) return
    act(async () => {
      const live = await listEntries()
      for (const x of list) { const c = live.find((y) => y.id === x.id); if (!c || !leftOf(c)) continue; const { id, ...f } = c; await saveEntry(id, { ...f, payments: [...c.payments, { on: iso(0), amount: leftOf(c), note: '', advance: false }] }) }
    }, 'All marked as paid.')
  }
  const splitsOf = (c?: Client): Array<[number, string]> => {
    const d = c && props.find((p) => clientKey(p.client) === clientKey(c.name))?.data
    const own = (d?.splits || []).map((x) => [parseFloat(x.pct), x.title] as [number, string]).filter(([n]) => n > 0 && n < 100)
    return own.length ? own : [[50, 'Half'], [25, 'Quarter']]
  }
  const offer = (c: Client, b: 'monthly' | 'one-time') => { const p = props.find((x) => clientKey(x.client) === clientKey(c.name)); return p ? offerOf(p.data, b) : null }
  const openPerson = (id: number | null, start: PersonFields, role = '') => setOpen({ t: 'person', id, start, role })

  const toBill = (id: number) => { set({ tab: 'proposals', propId: null, inv: String(id) }, true); window.scrollTo(0, 0) }
  /** A row that comes from an invoice opens the invoice. */
  const openRow = (t: 'entry' | 'pay', id: number) => { const e = entries.find((x) => x.id === id); if (e?.bill) toBill(e.bill); else setOpen({ t, id }) }
  const it = open && (open.t === 'entry' || open.t === 'pay') ? entries.find((e) => e.id === open.id) : undefined
  const theClient = open?.t === 'client' ? clients.find((c) => c.id === open.id) || null : null
  const close = () => setOpen(null)
  const sheet = !open ? null
    : open.t === 'add' ? <AddSheet kind={open.kind} month={sub !== 'people' && kind === 'month' ? at : NOW} people={people} clients={clients} entries={entries} clientId={open.clientId} personId={open.personId} offer={(c) => offer(c, 'one-time')} onClose={close}
      onAdvance={(p) => setOpen({ t: 'advance', id: p.id })} onPayment={pay}
      onSave={async (f, add) => {
        const c = add ? await addClient({ ...blankClient(add.name), billing: add.billing, start_date: f.month }) : null
        await saveEntry(null, c ? { ...f, client_id: c.id } : f); await fresh(); toast('Saved.')
      }} />
    : open.t === 'advance' ? <AdvanceSheet start={people.find((p) => p.id === open.id) || null} people={people} entries={entries} month={NOW} onClose={close}
      onSave={async (p, m, x, parts) => { await putEntries(spread(await listEntries(), { person: p }, m, x, parts)); await fresh(); toast('Advance saved.') }} />
    : open.t === 'person' ? <PersonSheet key={open.id} id={open.id} start={open.start} role={open.role} entries={entries} onClose={close} onPick={(e) => openRow('entry', e.id)}
      onAdvance={() => setOpen({ t: 'advance', id: open.id })} onJob={() => setOpen({ t: 'add', kind: 'expense', personId: open.id! })}
      onSave={async (f) => { await savePerson(open.id, f); await fresh(); toast('Saved.') }}
      onDelete={open.id === null ? undefined : async () => { await removeRow('salary_people', open.id!); await fresh(); toast('Removed. Past months are unchanged.') }} />
    : open.t === 'client' ? <ClientSheet key={open.id} c={theClient} start={theClient ? (({ id: _i, updated_at: _u, hidden: _h, ...f }) => f as ClientFields)(theClient) : { ...blankClient(), start_date: NOW }} // eslint-disable-line @typescript-eslint/no-unused-vars
      entries={entries} offer={theClient && offer(theClient, 'monthly')} onClose={close} onPick={(e) => openRow('entry', e.id)}
      onWork={() => setOpen({ t: 'add', kind: 'income', clientId: theClient!.id })} onOpen={() => { set({ tab: 'clientList', cliId: theClient!.id }, true); window.scrollTo(0, 0) }}
      onSave={async (f) => { if (theClient) await saveClient(theClient.id, f); else await addClient(f); await fresh(); toast('Saved.') }} />
    : open.t === 'download' ? <DownloadSheet entries={entries} clients={clients} month={at} now={NOW} onClose={close} />
    : !it ? null
    : open.t === 'pay' ? <PaySheet key={'p' + it.id} e={it} entries={entries} client={clients.find((c) => c.id === it.client_id)} person={people.find((p) => p.id === it.person_id)} splits={it.kind === 'income' ? splitsOf(clients.find((c) => c.id === it.client_id)) : []} onClose={close} onSave={pay} />
    : <EntrySheet key={it.id} e={it} clients={clients} onClose={close} onPay={() => setOpen({ t: 'pay', id: it.id })}
      onSave={async (f) => { await saveEntry(it.id, f); await fresh(); toast('Saved.') }} onDelete={async () => { await removeRow('money_entries', it.id); await fresh(); toast(skipped(it) ? 'Put back.' : 'Deleted.') }} />

  return (
    <>
      {tabs}
      {billingMissing() && <p className="panel mny-gap">Client types are not saved yet: run supabase/44_money_in_one_place.sql.</p>}
      {data.noBills && <p className="panel mny-gap" role="alert">Your invoices could not be loaded, so their payments are missing here. Reload the page to try again.</p>}
      {sub === 'home' && <>{period}<Home {...data} leads={leads} members={members} months={months} name={name} kind={kind} end={end} go={go} pickMonth={(m) => { setKind('month'); setAt(m) }}
        fillPast={(m) => act(() => addEntries(missing(m, saved, people, clients)), 'Added to ' + monthLabel(m) + '.')} adders={adders} /></>}
      {sub === 'money' && <>{period}{adders}
        <InOut entries={entries} clients={clients} months={months} name={name} show={show} setShow={setShow} busy={busy} onOpen={(id) => openRow('entry', id)} onPay={(id) => openRow('pay', id)} payAll={payAll} onAdvance={() => setOpen({ t: 'advance', id: null })}
          gap={kind === 'month' && at < NOW ? missing(at, saved, people, clients).filter((r) => !entries.some((e) => e.bill && e.month === at && e.source_key && e.source_key === r.source_key)) : []} fill={(rows) => act(() => addEntries(rows), 'Added to ' + monthLabel(at) + '.')} /></>}
      {sub === 'people' && <People {...data} members={members} onPerson={openPerson} onClient={(id) => setOpen({ t: 'client', id })} onAdvance={() => setOpen({ t: 'advance', id: null })} />}
      {sub !== 'people' && <div className="mny-dl"><button type="button" disabled={!entries.length} onClick={() => setOpen({ t: 'download' })}>↓ Download PDF or CSV</button></div>}
      {sheet}
    </>
  )
}

// ---------------------------------------------------------------- Overview

function Home({ people, entries, saved, clients, leads, members, months, name, kind, end, go, pickMonth, fillPast, adders }: Data & {
  leads: Lead[]; members: Profile[]; months: string[]; name: string; kind: Kind; end: string; go: (s: BizSub, x?: Show) => void; pickMonth: (m: string) => void; fillPast: (m: string) => void; adders: React.ReactNode
}) {
  const { set } = useStore()
  const t = totals(entries, months), c = cash(entries, months)
  const before = months.map((m) => addMonths(m, -months.length))
  const was = totals(entries, before), hadBefore = was.income > 0 || was.expense > 0
  const keep = t.income ? Math.round(t.profit / t.income * 100) : null

  // To do now: always about today, whatever period is open.
  const due = entries.filter((e) => e.month <= NOW && leftOf(e) > 0)
  const owed = due.filter((e) => e.kind === 'income'), toPay = due.filter((e) => e.kind === 'expense')
  const late = sumLeft(owed.filter((e) => e.month < NOW)), latePay = sumLeft(toPay.filter((e) => e.month < NOW))
  const noFee = clients.filter((x) => !x.hidden && x.status === 'Active' && x.billing === 'Monthly' && !x.monthly_fee).length
  const set1 = new Set(people.filter((p) => p.monthly_pay || p.kind === 'Freelancer' || !p.active).map((p) => p.profile_id))
  const noPay = members.filter((m) => m.status === 'approved' && !m.is_owner && !set1.has(m.id)).length
  const prev = addMonths(NOW, -1)
  const gap = entries.some((e) => e.month === prev) ? missing(prev, saved, people, clients).filter((r) => !entries.some((e) => e.bill && e.month === prev && e.source_key && e.source_key === r.source_key)) : []
  const toOpen = () => { pickMonth(NOW); go('money', 'left') }
  const todo: Array<[string, string, string, () => void]> = []
  if (owed.length) todo.push(['Collect ' + inr(sumLeft(owed)), owed.length + (owed.length === 1 ? ' payment' : ' payments') + ' to come in' + (late ? ' · ' + inr(late) + ' is from earlier months' : ''), 'See who', toOpen])
  if (toPay.length) todo.push(['Pay ' + inr(sumLeft(toPay)), toPay.length + (toPay.length === 1 ? ' payment' : ' payments') + ' to make' + (latePay ? ' · ' + inr(latePay) + ' is from earlier months' : ''), 'See who', toOpen])
  if (noFee) todo.push([noFee + (noFee === 1 ? ' monthly client has' : ' monthly clients have') + ' no fee', 'Add it once, or mark them one-time or on and off.', 'Set fees', () => go('people')])
  if (noPay) todo.push([noPay + (noPay === 1 ? ' person has' : ' people have') + ' no salary set', 'Set it once and it is added every month.', 'Set pay', () => go('people')])
  if (gap.length) todo.push([monthLabel(prev) + ' is missing ' + gap.length + (gap.length === 1 ? ' item' : ' items'), 'Salaries, fees or bills worth ' + inr(gap.reduce((n, e) => n + e.amount, 0)) + ", at today's amounts.", 'Add them', () => fillPast(prev)])

  const span = kind === 'month' ? run(addMonths(months[0] > NOW ? months[0] : months[0] > addMonths(NOW, -3) ? NOW : addMonths(months[0], 2), -5), 6).filter((m) => m <= end || m <= NOW) : months
  const cats = byCategory(entries, months), from = bySource(entries, months, clients)
  const tips = advice(entries, people, clients, months, before, NOW)
  const openLeads = leads.filter((l) => OPEN_STAGES.includes(l.stage))
  const won = leads.filter((l) => l.stage === 'Won').length, lost = leads.filter((l) => l.stage === 'Lost').length
  const tally = (l: string[]) => [...new Set(l)].map((k) => ({ k, v: l.filter((x) => x === k).length })).sort((a, b) => b.v - a.v)
  const exp = () => downloadCsv('shaff-business-' + iso(0) + '.csv', ['Type', 'Name', 'Contact', 'Status / stage', 'Type of client', 'Services', 'Monthly fee / budget', 'Start / follow-up', 'Source'], [
    ...clients.filter((x) => !x.hidden).map((x) => ['Client', x.name, x.contact_person, x.status, x.billing, x.services.join('; '), x.monthly_fee ?? '', x.start_date ?? '', '']),
    ...leads.map((l) => ['Lead', l.name, l.contact_person, l.stage, '', l.services.join('; '), l.budget ?? '', l.follow_up ?? '', l.source])])

  return (
    <>
      {adders}
      <section className={'panel mny-hero' + (t.profit < 0 ? ' loss' : '')}>
        <div className="mny-top"><small>{t.profit < 0 ? 'Loss' : 'Profit'}</small>{hadBefore && was.profit > 0 && <Delta cur={t.profit} prev={was.profit} />}</div>
        <div className="mny-big num">{inr(Math.abs(t.profit))}</div>
        <p className="sub">{!t.income && !t.expense ? 'Nothing recorded for this period yet.' : keep === null ? 'No income in this period yet.' : t.profit < 0 ? 'You spent ' + inr(-t.profit) + ' more than you earned.' : 'You keep ₹' + keep + ' of every ₹100 you earn.'}</p>
        <button type="button" className="mny-line in" onClick={() => go('money', 'in')}><span>Income</span><b className="num">{inr(t.income)}</b><i><u style={{ width: part(t.income - t.toReceive, t.income) }} /></i><small>{!t.income ? 'Nothing yet' : t.toReceive ? inr(t.income - t.toReceive) + ' received · ' + inr(t.toReceive) + ' to come' : 'All received'}</small></button>
        <button type="button" className="mny-line out" onClick={() => go('money', 'out')}><span>Expenses</span><b className="num">{inr(t.expense)}</b><i><u style={{ width: part(t.expense - t.toPay, t.expense) }} /></i><small>{!t.expense ? 'Nothing yet' : t.toPay ? inr(t.expense - t.toPay) + ' paid · ' + inr(t.toPay) + ' to pay' : 'All paid'}</small></button>
        <p className="mny-cash"><span>Cash in hand from {kind === 'month' ? 'this month' : 'this period'}<small>{inr(c.in)} came in, {inr(c.out)} went out. Counts advances and late payments on the day they moved.</small></span><b className="num">{signed(c.in - c.out)}</b></p>
      </section>

      <div className="sal-grid">
        {todo.length > 0 && <section className="panel"><h2>To do now</h2>{todo.map(([a, b, go1, fn]) => <div key={a} className="mny-todo"><div><b>{a}</b><small>{b}</small></div><button type="button" onClick={fn}>{go1}</button></div>)}</section>}
        <section className="panel"><h2>Month by month</h2><Bars entries={entries} months={span} on={kind === 'month' ? months[0] : ''} onPick={pickMonth} /></section>
        <section className="panel"><h2>Where the money goes</h2>
          <HBars rows={cats.map((x) => ({ ...x, sub: Math.round(x.v / t.expense * 100) + '%' }))} fmt={inr} empty={<Empty>No expenses in {name} yet.</Empty>} /></section>
        <section className="panel"><h2>Where it comes from</h2>
          <HBars rows={from.slice(0, 8).map((x) => ({ ...x, sub: Math.round(x.v / t.income * 100) + '%' }))} fmt={inr} empty={<Empty>No income in {name} yet.</Empty>} /></section>
        <section className="panel"><h2>Where you can save</h2>
          {tips.map((a) => <div key={a.title} className={'mny-tip ' + a.kind}><i>{a.kind === 'save' ? 'Save' : 'Watch'}</i><div><b>{a.title}</b><small>{a.text}</small></div></div>)}
          {!tips.length && <Empty>Ideas appear here once income and expenses are in.</Empty>}</section>
        <section className="panel"><details className="ovf"><summary><h2>New business</h2></summary><div className="ovf-b">
          <p className="sub">{openLeads.length} open {openLeads.length === 1 ? 'lead' : 'leads'} worth {inr(openLeads.reduce((n, l) => n + (l.budget || 0), 0))} a month. {won + lost ? won + ' won, ' + lost + ' lost (' + Math.round(won / (won + lost) * 100) + '% won).' : 'None won or lost yet.'}</p>
          <h3>Where leads come from</h3><HBars rows={tally(leads.map((l) => l.source)).filter((x) => SOURCES.includes(x.k as typeof SOURCES[number]) || x.k)} empty={<Empty>No leads yet.</Empty>} />
          <h3>What active clients take</h3><HBars rows={tally(clients.filter((x) => !x.hidden && x.status === 'Active').flatMap((x) => x.services))} empty={<Empty>No services saved yet.</Empty>} />
          <div className="mny-acts"><button type="button" onClick={() => { set({ tab: 'leads', leadId: null }, true); window.scrollTo(0, 0) }}>Open Leads →</button><button type="button" onClick={exp}>Download clients and leads</button></div>
        </div></details></section>
      </div>
    </>
  )
}
const part = (n: number, of: number) => (of > 0 ? Math.round(n / of * 100) : 0) + '%'

/** Income and expenses side by side for each month; the profit is written under them. Tap a month to open it. */
function Bars({ entries, months, on, onPick }: { entries: Entry[]; months: string[]; on: string; onPick: (m: string) => void }) {
  const rows = months.map((m) => ({ m, ...totals(entries, m) }))
  const max = Math.max(1, ...rows.flatMap((r) => [r.income, r.expense]))
  const few = months.length <= 6
  return (
    <>
      <div className="mny-leg" aria-hidden="true"><span><i className="in" />Income</span><span><i className="out" />Expenses</span><span>Number = profit</span></div>
      <div className={'mny-bars' + (few ? '' : ' many')}>
        {rows.map((r) => (
          <button key={r.m} type="button" aria-pressed={on === r.m} onClick={() => onPick(r.m)} title={monthLabel(r.m)} aria-label={monthLabel(r.m) + ': income ' + inr(r.income) + ', expenses ' + inr(r.expense) + ', ' + (r.profit < 0 ? 'loss ' : 'profit ') + inr(Math.abs(r.profit))}>
            <span className="b"><i className="in" style={{ height: r.income / max * 100 + '%' }} /><i className="out" style={{ height: r.expense / max * 100 + '%' }} /></span>
            <small>{monthLabel(r.m, true).slice(0, 3)}</small>
            <b className={'num' + (r.profit < 0 ? ' late' : '')}>{r.income || r.expense ? signed(r.profit, inrShort).replace('₹', few ? '₹' : '') : '–'}</b>
          </button>
        ))}
      </div>
    </>
  )
}

// ---------------------------------------------------------------- In & out

function InOut({ entries, clients, months, name, show, setShow, busy, onOpen, onPay, payAll, onAdvance, gap, fill }: {
  entries: Entry[]; clients: Client[]; months: string[]; name: string; show: Show; setShow: (s: Show) => void; busy: boolean; onOpen: (id: number) => void; onPay: (id: number) => void; payAll: (l: Entry[]) => void; onAdvance: () => void; gap: EntryFields[]; fill: (rows: EntryFields[]) => void
}) {
  // Unpaid shows older months too: money still owed from before must not be missed.
  const older = show === 'left' ? [...new Set(entries.filter((e) => e.month < months[0] && leftOf(e) > 0).map((e) => e.month))] : []
  const all = split(entries, [...months, ...older])
  const pick = (l: Entry[]) => (show === 'left' ? l.filter((e) => leftOf(e) > 0) : l)
  const many = months.length + older.length > 1
  const t = totals(entries, months)
  const val = show === 'left' ? sumLeft : sum
  const line = (e: Entry) => {
    const left = leftOf(e), paid = paidOf(e), inc = e.kind === 'income', adv = advanceOf(e)
    return (
      <div key={e.id} className={'sal-row' + (skipped(e) ? ' off' : '')}>
        <button type="button" className="sal-main" onClick={() => onOpen(e.id)}>
          <span><b>{e.label}</b><small>{[many ? monthLabel(e.month, true) : '', !inc && e.client_id ? 'for ' + (clients.find((c) => c.id === e.client_id)?.name || 'a client') : '', catName(e.category) === e.label ? '' : catName(e.category), e.repeats ? 'every month' : '', e.bill ? 'from invoice, without GST' : '', paid && left ? inr(paid) + (inc ? ' received' : ' paid') + (adv ? adv === paid ? ' as advance' : ', some as advance' : '') : ''].filter(Boolean).join(' · ')}</small></span>
          <span className="num">{inr(show === 'left' ? left : e.amount)}</span>
        </button>
        {skipped(e) ? <span className="sal-paid off">Left out</span>
          : <button type="button" className="sal-paid" data-s={!left ? 'done' : paid ? 'part' : ''} onClick={() => (left ? onPay(e.id) : onOpen(e.id))} aria-label={e.label + ': ' + (left ? inr(left) + ' left, record a payment' : inc ? 'received' : 'paid')}>
            {!left ? (inc ? '✓ Received' : '✓ Paid') : paid ? inrShort(left) + ' left' : inc ? 'Received?' : 'Pay'}</button>}
      </div>
    )
  }
  const block = (title: string, list: Entry[], extra?: React.ReactNode) => list.length > 0 && <section className="panel sal-list"><div className="sal-h"><h2>{title}</h2><b className="num">{inr(val(list))}</b></div>{list.map(line)}{extra}</section>
  const inc = show === 'out' ? [] : pick(all.income), team = show === 'in' ? [] : pick(all.pay), other = show === 'in' ? [] : pick(all.other)
  const unpaid = all.pay.filter((e) => leftOf(e) > 0)
  return (
    <>
      <div className="mny-filter"><Seg label="Show" value={show} options={[['all', 'All'], ['in', 'In ' + inrShort(t.income)], ['out', 'Out ' + inrShort(t.expense)], ['left', 'Not settled']] as Array<[Show, string]>} onChange={setShow} /></div>
      {gap.length > 0 && <div className="callout sal-fill"><div><b>{gap.length} regular {gap.length === 1 ? 'item is' : 'items are'} not in {name}</b><div className="sub">Salaries, monthly fees or bills worth {inr(gap.reduce((n, e) => n + e.amount, 0))}, at today's amounts.</div></div><button type="button" className="btn" disabled={busy} onClick={() => fill(gap)}>Add them</button></div>}
      <div className="sal-grid">
        {block('Money in', inc)}
        {block('Team pay', team, <div className="mny-acts">{unpaid.length > 1 && <button type="button" disabled={busy} onClick={() => payAll(unpaid)}>Mark all as paid today</button>}<button type="button" onClick={onAdvance}>Give a salary advance</button></div>)}
        {block('Other expenses', other)}
      </div>
      {!inc.length && !team.length && !other.length && <section className="panel"><Empty>{show === 'left' ? 'Everything is received and paid.' : 'Nothing in ' + name + ' yet. Use the two buttons above to add the first amount.'}</Empty></section>}
    </>
  )
}

// ---------------------------------------------------------------- Salaries & clients

function People({ people, entries, clients, members, onPerson, onClient, onAdvance }: Data & { members: Profile[]; onPerson: (id: number | null, start: PersonFields, role?: string) => void; onClient: (id: number | null) => void; onAdvance: () => void }) {
  const [view, setView] = useState<'team' | 'clients'>('team')
  const f = useMemo(() => fixed(entries, people, clients, NOW), [entries, people, clients])
  const linked = new Set(people.map((p) => p.profile_id).filter(Boolean))
  const role = (p: Person) => members.find((m) => m.id === p.profile_id)?.role_title || ''
  const unset = members.filter((m) => m.status === 'approved' && !linked.has(m.id))
  const byName = <T extends { name: string }>(l: T[]) => [...l].sort((a, b) => a.name.localeCompare(b.name))
  const person = (p: Person) => {
    const mine = entries.filter((e) => e.person_id === p.id && e.month === NOW), adv = mine.reduce((n, e) => n + advanceOf(e), 0), jobs = sum(mine.filter((e) => e.source_key !== 'pay:' + p.id))
    return (
      <div key={p.id} className="sal-row"><button type="button" className="sal-main" onClick={() => onPerson(p.id, (({ id: _i, ...x }) => x)(p), role(p))}>{/* eslint-disable-line @typescript-eslint/no-unused-vars */}
        <span><b>{p.name}</b><small>{[role(p), adv ? inr(adv) + ' advance taken this month' : '', jobs ? inr(jobs) + (p.monthly_pay ? ' extra' : ' in jobs') + ' this month' : ''].filter(Boolean).join(' · ') || (p.kind === 'Freelancer' ? 'No jobs this month' : '')}</small></span>
        {p.monthly_pay ? <span className="num">{inr(p.monthly_pay)}</span> : <span className="sal-none">{p.kind === 'Freelancer' ? 'Per job' : 'Set pay'}</span>}</button></div>
    )
  }
  const last6 = run(addMonths(NOW, -5), 6)
  const client = (c: Client) => {
    const mine = entries.filter((e) => e.kind === 'income' && e.client_id === c.id && e.amount > 0), left = sumLeft(mine.filter((e) => e.month <= NOW)), newest = mine.reduce((m, e) => (e.month > m ? e.month : m), '')
    return (
      <div key={c.id} className={'sal-row' + (c.status === 'Ended' || c.status === 'Paused' ? ' off' : '')}><button type="button" className="sal-main" onClick={() => onClient(c.id)}>
        <span><b>{c.name}</b><small>{[c.status === 'Active' ? '' : c.status, left ? inr(left) + ' to receive' : mine.length ? 'All received' : c.billing === 'Monthly' ? '' : 'Nothing billed yet', c.billing !== 'Monthly' && newest ? 'last in ' + monthLabel(newest, true) : ''].filter(Boolean).join(' · ')}</small>
          {mine.length > 0 && <span className="mny-dots">{last6.map((m) => { const l = mine.filter((e) => e.month === m), s = !l.length ? 'nothing due' : !sumLeft(l) ? 'received' : l.some((e) => e.payments.length) ? 'part received' : 'not received'; return <i key={m} data-s={s} title={monthLabel(m) + ': ' + s} aria-label={monthLabel(m) + ': ' + s}>{monthLabel(m).slice(0, 1)}</i> })}</span>}</span>
        {c.billing === 'Monthly' ? c.monthly_fee ? <span className="num">{inr(c.monthly_fee)}</span> : <span className="sal-none">Set fee</span> : <span className="num">{mine.length ? inr(sum(mine)) : ''}{mine.length ? <small>in all</small> : ''}</span>}</button></div>
    )
  }
  const saved = clients.filter((c) => !c.hidden && c.status !== 'Lead')
  const rank = (c: Client) => (c.status === 'Ended' ? 2 : c.status === 'Paused' ? 1 : 0)
  return (
    <>
      <section className="panel mny-fixed"><small>Every month, before one-time work</small>
        <div><span>Monthly fees<b className="num">{inr(f.coming)}</b></span><em>−</em><span>Salaries<b className="num">{inr(f.pay)}</b></span><em>−</em><span>Bills<b className="num">{inr(f.bills)}</b></span></div>
        <p>{f.left < 0 ? 'Short by ' : 'Leaves '}<b className={'num' + (f.left < 0 ? ' late' : '')}>{inr(Math.abs(f.left))}</b> a month</p></section>
      <div className="mny-filter"><Seg label="Show" value={view} options={[['team', 'Team (' + (people.filter((p) => p.active).length + unset.length) + ')'], ['clients', 'Clients (' + saved.filter((c) => c.status !== 'Ended').length + ')']] as Array<['team' | 'clients', string]>} onChange={setView} /></div>
      {view === 'team' ? <>
        <div className="mny-add one"><button type="button" className="in" onClick={onAdvance}>Give a salary advance</button><button type="button" className="out" onClick={() => onPerson(null, blankPerson())}>+ Add person</button></div>
        <div className="sal-grid">
          {unset.length > 0 && <section className="panel sal-list"><div className="sal-h"><h2>Not set up yet</h2></div>{byName(unset.map((m) => ({ name: m.full_name || m.email, m }))).map(({ name, m }) => (
            <div key={m.id} className="sal-row"><button type="button" className="sal-main" onClick={() => onPerson(null, { ...blankPerson(), profile_id: m.id, name, kind: guess(m.role_title) }, m.role_title)}><span><b>{name}</b><small>{m.role_title}</small></span><span className="sal-none">Set pay</span></button></div>))}</section>}
          {PERSON_KINDS.map((k) => { const l = byName(people.filter((p) => p.active && p.kind === k)); return l.length > 0 && <section key={k} className="panel sal-list"><div className="sal-h"><h2>{k}{k === 'Freelancer' || /intern/.test(k) ? 's' : ''}</h2><b className="num">{inr(l.reduce((n, p) => n + (p.monthly_pay || 0), 0))}</b></div>{l.map(person)}</section> })}
          {people.some((p) => !p.active) && <section className="panel sal-list"><div className="sal-h"><h2>Left</h2></div>{byName(people.filter((p) => !p.active)).map(person)}</section>}
        </div>
      </> : <>
        <div className="mny-add one"><button type="button" className="out" onClick={() => onClient(null)}>+ Add client</button></div>
        <div className="sal-grid">
          {BILLING.map((b) => { const l = byName(saved.filter((c) => c.billing === b)).sort((x, y) => rank(x) - rank(y)); return <section key={b} className="panel sal-list"><div className="sal-h"><h2>{b}</h2>{b === 'Monthly' && <b className="num">{inr(f.coming)}</b>}</div>{l.map(client)}{!l.length && <Empty>{b === 'Monthly' ? 'No monthly clients yet.' : b === 'On and off' ? 'Clients who come back now and then. Tap a client to move them here.' : 'Clients who came for one job. Tap a client to move them here.'}</Empty>}</section> })}
        </div>
        <p className="mny-key">Last six months: <i data-s="received" /> received <i data-s="part received" /> part <i data-s="not received" /> not yet</p>
      </>}
    </>
  )
}
