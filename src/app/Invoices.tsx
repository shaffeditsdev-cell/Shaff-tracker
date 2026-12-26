// Proposals > Invoices: made from a proposal ("Convert to invoice") or from scratch, sent as a PDF and marked as paid.
// How an invoice counts in Profit and Expected profit without counting twice: see Invoice in moneyData.ts.
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import '../styles/proposals.css'
import { DEFAULT_COMPANY, type Company } from '../docs/engine'
import { Empty } from './bits'
import { Panel } from './Business'
import { addClient, blankClient, clientKey, deleteClient, saveClient } from './clientData'
import { SaveToDrive } from './Drive'
import { gstinOk, HOME_STATE, STATES, stateOf } from './gst'
import { iso, toast } from './lib'
import { amountOf, Head, money, PaidFields, putEntry, readPaid, why, type PaidInput, type SetBook } from './moneyBits'
import { day, invoicePages, partName } from './InvoiceDoc'
import {
  addCredit, addInvoice, credited, creditSplit, GST, invoiceDue, invoiceNet, invoicePart, invoiceParts, invoicesFor, invoicesReady, isCredit, linesFor, loadFees, monthlyDraft, monthName, nextNumber, partInvoice, partsOf, payInvoice, phasesFrom, replaceInvoice, saveInvoice, saveProject, splitOf, taxOn, THIS_MONTH,
  type Book, type Entry, type Invoice, type InvoiceFields, type InvoiceLine, type Tax,
} from './moneyData'
import { nodeToPdf, PAGE_H, PAGE_W } from './pagePdf'
import { listProposals, planLine, quoteLines, quoteServices, type Proposal, type QuoteLine, type QuoteService } from './proposalData'
import { useStore } from './store'

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const NEW_CLIENT = 'new'

interface P { book: Book; setBook: SetBook }

/** With GST: the whole invoice, and what is still owed. */
const total = (i: Pick<Invoice, 'lines' | 'tax'>) => { const n = invoiceNet(i); return n + taxOn(n, i.tax) }
const owed = invoiceDue
function state(b: Book, i: Invoice): string {
  if (i.status === 'Cancelled') return 'Cancelled'
  if (isCredit(i)) return 'Credit note'
  const left = owed(b, i)
  if (!left) return credited(b, i) >= invoiceNet(i) - 1 ? 'Credited' : 'Paid'
  const late = i.due < iso(0) ? ' · overdue' : ''
  return (left < total(i) - 1 ? 'Part paid' : 'Not paid') + late
}

/** at: '' the list · '12' an invoice · 'new' · 'from-7' made from proposal 7 · 'fix-12' invoice 12 again, with changes */
export default function Invoices({ book, setBook, at }: P & { at: string }) {
  const { set } = useStore()
  const go = (bizAt: string) => { set({ bizSub: 'invoices', bizAt }, true); window.scrollTo(0, 0) }
  const [proposals, setProposals] = useState<Proposal[] | null>(null)
  useEffect(() => { listProposals().then(setProposals).catch(() => setProposals([])) }, [])
  const back = <button type="button" className="mback" onClick={() => go('')}>‹ Back to Invoices</button>

  if (!invoicesReady()) return <><Head a="Your" b="invoices" /><Panel title="One step left"><p className="mhint">Run supabase/29_business_money.sql again in Supabase. The newer file adds invoices and keeps everything saved so far.</p></Panel></>

  if (at === 'new' || at.startsWith('from-')) {
    if (!proposals) return <p className="sub" style={{ padding: 20 }}>Loading…</p>
    const from = proposals.find((p) => 'from-' + p.id === at)
    const made = from && book.invoices.find((i) => i.proposal_id === from.id && i.status === 'Open')
    if (at !== 'new' && !from) return <>{back}<p className="sub" style={{ padding: 20 }}>This proposal was not found.</p></>
    if (made) return <>{back}<Panel title="Already an invoice"><p className="mhint">This proposal is invoice {made.number}.</p><button type="button" className="mbtn main" onClick={() => go(String(made.id))}>Open it</button></Panel></>
    return <>{back}<InvoiceForm book={book} setBook={setBook} from={from} onDone={(id) => go(String(id))} /></>
  }
  if (at.startsWith('fix-')) {
    const old = book.invoices.find((i) => 'fix-' + i.id === at && i.status === 'Open' && !isCredit(i))
    return <>{back}{old ? <InvoiceForm book={book} setBook={setBook} fix={old} onDone={(id) => go(String(id))} /> : <p className="sub" style={{ padding: 20 }}>This invoice was not found.</p>}</>
  }
  if (at) {
    const inv = book.invoices.find((i) => String(i.id) === at)
    return <>{back}{inv ? <One key={inv.id} book={book} setBook={setBook} inv={inv} /> : <p className="sub" style={{ padding: 20 }}>This invoice was not found.</p>}</>
  }

  const list = [...book.invoices].sort((a, b) => (a.issued === b.issued ? b.id - a.id : a.issued < b.issued ? 1 : -1))
  const open = list.filter((i) => i.status === 'Open' && !isCredit(i))
  const due = book.clients.map((c) => ({ c, f: monthlyDraft(book, c.id, THIS_MONTH, iso(0), iso(7)) })).filter((x) => x.f)
  async function billMonth(f: InvoiceFields) {
    try {
      const x = await saveInvoice({ ...f, number: nextNumber(book, f.issued) })
      setBook((b) => ({ ...b, invoices: [...b.invoices, x] })); go(String(x.id))
    } catch (e) { toast(why(e)) }
  }
  const sum = (f: (i: Invoice) => number) => open.reduce((s, i) => s + f(i), 0)
  return (
    <>
      <Head a="Your" b="invoices" text="Every proposal you convert is listed here. Once marked as paid, it counts as income in Business." />
      {open.length > 0 && (
        <div className="msplit mthree">
          {([['Invoiced', sum(total)], ['Settled', sum((i) => total(i) - owed(book, i))], ['To collect', sum((i) => owed(book, i))]] as const).map(([k, v]) => <div key={k} className="mcard"><span>{k}</span><b>{money(v)}</b><small>with GST</small></div>)}
        </div>
      )}
      <div className="mstack one">
        {due.length > 0 && <Panel title={'To invoice for ' + monthName(THIS_MONTH)}>
          {due.map(({ c, f }) => <div key={c.id} className="mrow"><div className="mrow-n"><b>{c.name}</b><small>Monthly{partName(f!) && ' · ' + partName(f!)}</small></div><span className="mval">{money(total(f!))}</span>
            <button type="button" className="mbtn" aria-label={'Make the invoice for ' + c.name} onClick={() => billMonth(f!)}>Invoice</button></div>)}
        </Panel>}
        <Panel title="All invoices">
          <button type="button" className="mbtn main" onClick={() => go('new')}>+ New invoice</button>
          {!list.length && <Empty>No invoices yet. Open Proposals and tap Convert to invoice.</Empty>}
          {list.map((i) => (
            <button key={i.id} type="button" className="mrow mline" onClick={() => go(String(i.id))}>
              <span className="mrow-n"><b>{i.client}</b><small>{i.number}{partName(i) && ' · ' + partName(i)}{isCredit(i) ? '' : ' · due ' + day(i.due)}</small></span>
              <span className="mrow-v"><b>{money(isCredit(i) ? -total(i) : total(i))}</b><small className={state(book, i).includes('overdue') ? 'is-loss' : ''}>{state(book, i)}</small></span><i aria-hidden="true">›</i>
            </button>
          ))}
        </Panel>
      </div>
    </>
  )
}

// ---------------------------------------------------------------- making one

interface L { /** The service in the proposal it comes from. */ key?: string; name: string; text: string; amt: string; once: boolean; project: string; service: string }

function InvoiceForm({ book, setBook, from, fix, onDone }: P & { from?: Proposal; /** The invoice this one replaces. */ fix?: Invoice; onDone: (id: number) => void }) {
  const clients = book.clients.filter((c) => !c.hidden)
  const match = from && clients.find((c) => clientKey(c.name) === clientKey(from.client))
  const real = book.invoices.filter((i) => !isCredit(i))
  const last = [...real].sort((a, b) => b.id - a.id)[0]
  const before = [...real].filter((i) => match && i.client_id === match.id).sort((a, b) => b.id - a.id)[0]
  const [f, setF] = useState(() => fix ? {
    number: nextNumber(book, iso(0)), client: fix.client_id === null ? NEW_CLIENT : String(fix.client_id), who: fix.client_id === null ? fix.client : '', address: fix.address, gstin: fix.gstin,
    issued: iso(0), due: fix.due > iso(0) ? fix.due : iso(7), month: fix.month, tax: fix.tax, pay_to: fix.pay_to, sac: fix.sac || '', place: fix.place || (fix.tax === 'local' ? HOME_STATE : ''),
  } : ({
    number: nextNumber(book, iso(0)), client: match ? String(match.id) : from?.client ? NEW_CLIENT : '', who: match ? '' : from?.client.trim() || '',
    address: before?.address || match?.location || '', gstin: before?.gstin || '', issued: iso(0), due: iso(7), month: THIS_MONTH,
    tax: before?.tax || (last?.tax === 'none' ? 'none' : 'local' as Tax), pay_to: last?.pay_to || '', sac: last?.sac || '', place: before ? before.place || (before.tax === 'local' ? HOME_STATE : '') : HOME_STATE,
  }))
  // A project already running for the same work is billed, not made again.
  const guess = (service: string) => String(match ? book.projects.find((p) => p.client_id === match.id && p.service === service && p.status === 'Running')?.id ?? '' : '')
  const fill = (q: QuoteLine, key?: string): L => ({ key, name: q.name, text: q.text, amt: q.price === null ? '' : String(q.price), once: q.once, project: q.once ? guess(q.service) : '', service: q.service })
  const [services] = useState<QuoteService[]>(() => (from ? quoteServices(from.data) : []))
  /** The option chosen for each service: null = not picked yet, -1 = the client did not take it. */
  const [picks, setPicks] = useState<Record<string, number | null>>(() => Object.fromEntries(services.map((s) => [s.key, s.pick])))
  const [lines, setLines] = useState<L[]>(() => fix ? fix.lines.map((l) => ({ name: l.name, text: l.text, amt: String(l.full ?? l.amount), once: l.once, project: l.project_id === null ? '' : String(l.project_id), service: '' })) : from
    ? quoteLines(from.data).map((q) => fill(q, services.find((s) => s.name === q.name && s.service === q.service)?.key))
    : [{ name: '', text: '', amt: '', once: true, project: '', service: '' }])
  /** The part of the split it bills, or 'all'. */
  const [bills, setBills] = useState(fix ? (fix.phase ?? 'all') + '' : '0')
  const [setFee, setSetFee] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const up = (x: Partial<typeof f>) => setF((y) => ({ ...y, ...x }))
  const line = (i: number, x: Partial<L>) => setLines((a) => a.map((l, j) => (j === i ? { ...l, ...x } : l)))

  function choose(s: QuoteService, i: number) {
    setPicks((x) => ({ ...x, [s.key]: i }))
    setLines((a) => {
      if (i < 0) return a.filter((l) => l.key !== s.key)
      const l = fill(planLine(s, i), s.key)
      return a.some((x) => x.key === s.key) ? a.map((x) => (x.key === s.key ? { ...l, project: x.project } : x)) : [...a, l]
    })
  }

  const typed = f.client === NEW_CLIENT ? f.who.trim() : ''
  const client = clients.find((c) => String(c.id) === f.client) || (typed ? clients.find((c) => clientKey(c.name) === clientKey(typed)) : undefined)
  const monthly = Math.round(lines.filter((l) => !l.once).reduce((s, l) => s + (amountOf(l.amt) || 0), 0) * 100) / 100
  // The split comes from the proposal, or from how this client already pays.
  const typedSplit = from ? phasesFrom(from.data.splits) : null
  const split = fix ? fix.phases || [] : from ? typedSplit || [] : monthly && client && MONTH.test(f.month) ? splitOf(book, client, f.month) : []
  const at = !split.length || bills === 'all' ? null : Math.min(+bills, split.length - 1)
  const cut = (list: InvoiceLine[]) => (at === null ? list : linesFor(list, split, at))
  const full = lines.map((l): InvoiceLine => ({ name: l.name.trim(), text: l.text.trim(), amount: amountOf(l.amt) || 0, once: l.once, project_id: l.once && l.project ? +l.project : null }))
  const net = invoiceNet({ lines: cut(full) })
  const open0 = real.filter((i) => i.status === 'Open')
  const sameFee = client?.status === 'Active' && client.monthly_fee === monthly
  // By default the fee follows only when there is none to overwrite.
  const feeOn = fix ? false : setFee ?? !(client?.status === 'Active' && client.monthly_fee)
  const projects = book.projects.filter((p) => p.status === 'Running' && client && p.client_id === client.id)
  // GST follows the client's state.
  const place = (state: string) => up({ place: state, ...(f.tax === 'none' ? {} : { tax: state === HOME_STATE ? 'local' as Tax : 'other' as Tax }) })

  async function save(ev: FormEvent) {
    ev.preventDefault()
    const open = services.find((s) => picks[s.key] === null)
    if (open) { toast('Tap the option the client chose for ' + open.name + '.'); return }
    const name = client?.name || typed
    if (!name) { toast('Pick the client, or type their name.'); return }
    if (!f.number.trim()) { toast('Type the invoice number.'); return }
    if (book.invoices.some((i) => i.number === f.number.trim())) { toast('Invoice ' + f.number.trim() + ' already exists. Use another number.'); return }
    if (!lines.length || lines.some((l) => !l.name.trim() || !amountOf(l.amt))) { toast('Every line needs a name and an amount. Remove the lines you don’t need.'); return }
    const gstin = f.gstin.trim().toUpperCase()
    if (gstin && !gstinOk(gstin)) { toast('Check the client’s GSTIN. It does not add up, so a letter or number is wrong.'); return }
    if (gstin && f.tax !== 'none' && stateOf(gstin) && stateOf(gstin) !== f.place && !confirm('The GSTIN is from ' + stateOf(gstin) + ', but the client’s state is ' + (f.place || 'not set') + '. Create it anyway?')) return
    if (f.tax !== 'none' && !f.place) { toast('Pick the client’s state. It decides the kind of GST.'); return }
    if (f.issued.slice(0, 7) <= book.locked) { toast(monthName(book.locked) + ' is closed. Use a later invoice date.'); return }
    // The same job quoted twice, e.g. on a copy of a proposal.
    const twin = !fix && open0.find((i) => (client ? i.client_id === client.id : clientKey(i.client) === clientKey(name)) && i.lines.some((l) => l.once && lines.some((x) => x.once && !x.project && clientKey(x.name) === clientKey(l.name))))
    if (twin && !confirm(name + ' already has invoice ' + twin.number + ' for ' + twin.lines.filter((l) => l.once).map((l) => l.name).join(', ') + '. Is this new work, not the same job again?')) return
    if (!f.issued || !f.due || f.due < f.issued) { toast('The due date must be on or after the invoice date.'); return }
    if (monthly && !MONTH.test(f.month)) { toast('Pick the month the monthly work is for, as YYYY-MM.'); return }
    if (monthly && client) {
      const other = invoicesFor(book, client.id, f.month).find((i) => i.id !== fix?.id && (!fix?.phases?.length || !i.phases?.length))
      if (other) { toast(client.name + ' already has invoice ' + other.number + ' for ' + monthName(f.month) + '.' + (other.phases?.length ? ' Open it to make the invoice for its next part.' : '')); return }
    }
    setBusy(true)
    let added: number | null = null
    try {
      let c = client || null
      if (!c && monthly) {
        // A retainer belongs to a client, so a new one is added to Clients.
        const services = [...new Set(lines.map((l) => l.service).filter(Boolean))].filter((s) => s !== 'Branding')
        const gone = book.clients.find((x) => clientKey(x.name) === clientKey(name)) // deleted earlier: it comes back
        c = gone ? await saveClient(gone.id, { ...gone, status: 'Active', monthly_fee: feeOn ? monthly : gone.monthly_fee }) : await addClient({ ...blankClient(name), services, start_date: f.month + '-01', monthly_fee: feeOn ? monthly : null })
        if (!gone) added = c.id
      }
      const row: InvoiceFields = {
        number: f.number.trim(), proposal_id: fix ? fix.proposal_id : from?.id ?? null, client_id: c?.id ?? null, client: name, address: f.address.trim(), gstin, issued: f.issued, due: f.due,
        month: monthly ? f.month : f.issued.slice(0, 7), monthly, tax: f.tax, pay_to: f.pay_to.trim(), sac: f.sac.trim(), place: f.place, status: 'Open',
        lines: cut(full), phases: at === null ? [] : split, phase: at,
      }
      const r = fix ? await replaceInvoice(book, fix, row, lines.map((l) => l.service)) : await addInvoice(book, row, lines.map((l) => l.service))
      const old = 'old' in r ? r.old as Invoice : null
      if (client && monthly && feeOn && !sameFee) {
        try { c = await saveClient(client.id, { ...client, status: 'Active', monthly_fee: monthly, start_date: client.start_date || f.month + '-01' }) } catch { toast('The invoice is saved, but not the monthly fee. Set it on the Clients page.') }
      }
      const saved = c, all = saved ? [...book.clients.filter((x) => x.id !== saved.id), saved] : book.clients, fees = await loadFees(all).catch(() => book.fees)
      setBook((b) => ({
        ...b, fees, invoices: [...b.invoices.map((i) => (i.id === old?.id ? old : i)), r.invoice], projects: [...b.projects.filter((p) => !r.projects.some((x) => x.id === p.id)), ...r.projects],
        clients: all,
      }))
      toast('Invoice ' + r.invoice.number + ' created.')
      onDone(r.invoice.id)
    } catch (e) {
      if (added !== null) await deleteClient(added).catch(() => { /* it stays in Clients */ })
      toast((e as { code?: string })?.code === '23505' ? 'Could not save: this number, proposal or month already has an invoice. Reload to see it.' : why(e)); setBusy(false)
    }
  }

  return (
    <>
      <Head a={fix ? 'Correct' : from ? 'Convert to' : 'New'} b={fix ? fix.number : 'invoice'} text={fix ? 'This makes a new invoice and cancels ' + fix.number + '. Payments already recorded stay.' : from ? 'Filled in from the proposal for ' + (from.client || 'this client') + '. Convert it only once the client has said yes. Later changes to the proposal do not change the invoice.' : undefined} />
      <form className="mstack" onSubmit={save} aria-label="New invoice">
        {services.some((s) => s.plans.length > 1 || s.pick === null) && (
          <section className="panel">
            <h2>What did the client choose?</h2>
            {services.map((s) => (
              <div key={s.key} className="sb-opts" role="radiogroup" aria-label={s.name}>
                <h3>{s.name}</h3>
                {s.plans.map((p, i) => (
                  <button key={i} type="button" role="radio" aria-checked={picks[s.key] === i} className="sb-opt" onClick={() => choose(s, i)}>
                    <span>{p.name}</span><b>{p.price === null ? 'No price' : money(p.price)}</b></button>
                ))}
                {services.length > 1 && <button type="button" role="radio" aria-checked={picks[s.key] === -1} className="sb-opt" onClick={() => choose(s, -1)}><span>Not taken</span></button>}
              </div>
            ))}
          </section>
        )}
        <section className="panel">
          <h2>Details</h2>
          <div className="mform bare">
            <label>Client<select value={f.client} onChange={(e) => { up({ client: e.target.value }); setLines((a) => a.map((l) => ({ ...l, project: '' }))) }}><option value="">Pick a client</option><option value={NEW_CLIENT}>Someone not in Clients</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            {f.client === NEW_CLIENT && <label>Client name<input value={f.who} maxLength={160} onChange={(e) => up({ who: e.target.value })} /></label>}
            <label>Invoice number<input value={f.number} maxLength={40} onChange={(e) => up({ number: e.target.value })} /></label>
            <label>Invoice date<input type="date" value={f.issued} onChange={(e) => up({ issued: e.target.value })} /></label>
            <label>Due date<input type="date" value={f.due} onChange={(e) => up({ due: e.target.value })} /></label>
            {monthly > 0 && <label>Monthly work for<input type="month" value={f.month} placeholder="YYYY-MM" onChange={(e) => up({ month: e.target.value })} /></label>}
            <label>GST<select value={f.tax} onChange={(e) => { const tax = e.target.value as Tax; up({ tax, ...(tax === 'local' ? { place: HOME_STATE } : tax === 'other' && f.place === HOME_STATE ? { place: '' } : {}) }) }}><option value="local">CGST + SGST, client in Tamil Nadu</option><option value="other">IGST, client in another state</option><option value="none">No GST</option></select></label>
            <label>Client’s state<select value={f.place} onChange={(e) => place(e.target.value)}><option value="">Pick a state</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></label>
            {f.tax !== 'none' && <label>SAC code<input value={f.sac} maxLength={20} inputMode="numeric" placeholder="Ask your accountant. Remembered." onChange={(e) => up({ sac: e.target.value })} /></label>}
            <label>Client’s GSTIN<input value={f.gstin} maxLength={20} placeholder="Optional" onChange={(e) => { const v = e.target.value, s = v.trim().length === 15 ? stateOf(v.trim()) : ''; if (s && f.tax !== 'none') place(s); up({ gstin: v }) }} /></label>
            <label className="wide">Client’s address<textarea rows={2} maxLength={600} value={f.address} placeholder="Optional" onChange={(e) => up({ address: e.target.value })} /></label>
            <label className="wide">Payment details<textarea rows={3} maxLength={600} value={f.pay_to} placeholder="Your bank account or UPI ID. Remembered for the next invoice." onChange={(e) => up({ pay_to: e.target.value })} /></label>
          </div>
        </section>
        <section className="panel">
          <h2>What it is for</h2>
          {lines.map((l, i) => (
            <div key={i} className="mform mline-f" role="group" aria-label={'Line ' + (i + 1)}>
              <label className="wide">Work<input value={l.name} maxLength={160} placeholder="e.g. New website" onChange={(e) => line(i, { name: e.target.value })} /></label>
              <label className="wide">Details<input value={l.text} maxLength={400} placeholder="Optional" onChange={(e) => line(i, { text: e.target.value })} /></label>
              <label>Amount, before GST (₹)<input inputMode="decimal" value={l.amt} placeholder="0" onChange={(e) => line(i, { amt: e.target.value })} /></label>
              <label>Paid<select value={l.once ? 'once' : 'month'} onChange={(e) => line(i, { once: e.target.value === 'once', project: '' })}><option value="once">One time</option><option value="month">Every month</option></select></label>
              {l.once && projects.length > 0 && <label className="wide">Counts under<select value={l.project} onChange={(e) => line(i, { project: e.target.value })}><option value="">A new project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}, agreed {money(p.amount)}</option>)}</select></label>}
              {lines.length > 1 && <button type="button" className="mbtn quiet" onClick={() => { setLines((a) => a.filter((_, j) => j !== i)); if (l.key) setPicks((x) => ({ ...x, [l.key!]: -1 })) }}>Remove</button>}
            </div>
          ))}
          <button type="button" className="mlink" onClick={() => setLines((a) => [...a, { name: '', text: '', amt: '', once: true, project: '', service: '' }])}>+ Add a line</button>
          {split.length > 0 && <div className="mform bare"><label className="wide">This invoice is for<select value={bills} onChange={(e) => setBills(e.target.value)}>
            {split.map((p, i) => <option key={i} value={i}>{p.title}, {p.pct}%</option>)}<option value="all">The full amount, in one payment</option></select></label></div>}
          {from && !typedSplit && from.data.splits.length > 0 && <p className="mhint">The payment split in this proposal does not add up to 100%, so this bills the full amount.</p>}
          <dl className="msum">
            {at !== null && <div><dt>Full price</dt><dd>{money(invoiceNet({ lines: full }))}</dd></div>}
            <div className="sub-t"><dt>Before GST</dt><dd>{money(net)}</dd></div>
            {f.tax !== 'none' && <div><dt>GST {GST}%</dt><dd>{money(taxOn(net, f.tax))}</dd></div>}
            <div className="tot"><dt>Total</dt><dd>{money(net + taxOn(net, f.tax))}</dd></div>
          </dl>
          {monthly > 0 && !sameFee && !fix && <label className="mchk mfee"><input type="checkbox" checked={feeOn} onChange={(e) => setSetFee(e.target.checked)} />Expect {money(monthly)} from them every month{client?.monthly_fee ? ' (their monthly fee is now ' + money(client.monthly_fee) + ')' : ''}</label>}
          <button type="submit" className="mbtn main mfull" disabled={busy}>{busy ? 'Saving…' : 'Create invoice'}</button>
        </section>
      </form>
    </>
  )
}

// ---------------------------------------------------------------- one invoice

function One({ book, setBook, inv }: P & { inv: Invoice }) {
  const { set } = useStore()
  const left = owed(book, inv), st = state(book, inv)
  const [amt, setAmt] = useState<PaidInput>({ cash: String(left), rest: 'later' })
  const [month, setMonth] = useState(THIS_MONTH)
  const [busy, setBusy] = useState(false)
  /** Which small form is open under the invoice. */
  const [doing, setDoing] = useState<'' | 'cancel' | 'credit'>('')
  const [co, setCo] = useState<Company>(DEFAULT_COMPANY)
  const [printing, setPrinting] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => { import('../docs/docData').then((m) => m.loadAll()).then((d) => setCo(d.settings.company)).catch(() => { /* the usual details */ }) }, [])
  const parts = invoiceParts(book, inv)
  const canCredit = Math.round((invoiceNet(inv) - credited(book, inv)) * 100) / 100
  const notes = book.invoices.filter((i) => (isCredit(inv) ? i.id === inv.credit_of : i.credit_of === inv.id))
  const name = 'Shaff Edits ' + (isCredit(inv) ? 'Credit Note ' : 'Invoice ') + inv.number.replace(/[\\/:*?"<>|]/g, '-')
  const pages = invoicePages(inv, co, isCredit(inv) ? notes[0] : undefined)
  const wrapped = pages.map((p, i) => <div key={i} className="pg-wrap">{p}</div>)
  const make = () => nodeToPdf(<>{wrapped}</>)
  const canShare = typeof navigator.share === 'function' && typeof navigator.canShare === 'function'

  async function pay(ev: FormEvent) {
    ev.preventDefault()
    const paid = readPaid(amt, left)
    if (!paid) { toast('Type the amount they paid.'); return }
    if (paid.cash > left + 0.01) { toast('That is more than the ' + money(left) + ' still owed.'); return }
    if (!MONTH.test(month) || month > THIS_MONTH) { toast('Pick the month they paid, as YYYY-MM. It cannot be a later month.'); return }
    setBusy(true)
    try { const rows = await payInvoice(book, inv, paid, month); rows.forEach((e) => putEntry(setBook, e)); setAmt({ cash: '', rest: 'later' }); toast(paid.cash ? 'Payment saved. It now counts as income.' : 'Nothing more is expected for it.') } catch (e) { toast(why(e)) } finally { setBusy(false) }
  }
  const open = (id: number) => { set({ bizSub: 'invoices', bizAt: String(id) }, true); window.scrollTo(0, 0) }
  async function bill(at: number) {
    setBusy(true)
    try {
      const r = await invoicePart(book, inv, at, iso(0), iso(7))
      setBook((b) => ({ ...b, invoices: [...b.invoices, r.invoice], projects: b.projects.map((p) => r.projects.find((x) => x.id === p.id) || p) }))
      toast('Invoice ' + r.invoice.number + ' created.'); open(r.invoice.id)
    } catch (e) { toast(why(e)); setBusy(false) }
  }
  /** coming: the money will still be paid, on another invoice or without one. */
  async function cancel(coming: boolean) {
    // Projects made for this invoice alone, with nothing paid or spent on them, go with it.
    const mine = inv.lines.map((l) => book.projects.find((p) => p.id === l.project_id)).filter((p) => p && p.status === 'Running' && p.amount === (({ full, amount }) => full ?? amount)(inv.lines.find((l) => l.project_id === p.id)!)
      && !book.money.some((e) => e.project_id === p.id) && !book.invoices.some((i) => i.id !== inv.id && i.status === 'Open' && i.lines.some((l) => l.project_id === p.id))) as Book['projects']
    setBusy(true)
    try {
      if (!coming) {
        for (const p of mine) { const y = await saveProject({ ...p, status: 'Cancelled' }, p.id); setBook((b) => ({ ...b, projects: b.projects.map((z) => (z.id === y.id ? y : z)) })) }
        const rows = await payInvoice(book, inv, { cash: 0, waive: true }, THIS_MONTH, (p) => !mine.some((x) => x.id === p.project?.id))
        rows.forEach((e) => putEntry(setBook, e))
      }
      const { id, ...f } = inv
      const x = await saveInvoice({ ...f, status: 'Cancelled' }, id)
      setBook((b) => ({ ...b, invoices: b.invoices.map((i) => (i.id === id ? x : i)) }))
      setDoing(''); toast('Invoice cancelled.' + (coming && left > 0 ? ' The money stays in To collect.' : ''))
    } catch (e) { toast(why(e)) } finally { setBusy(false) }
  }
  function pdf() {
    setPrinting(true)
    const title = document.title
    document.title = name
    setTimeout(() => {
      const done = () => { document.title = title; setPrinting(false); window.removeEventListener('afterprint', done) }
      window.addEventListener('afterprint', done)
      window.print()
    }, 250)
  }
  async function share() {
    setBusy(true)
    try {
      const f = file || new File([await make()], name + '.pdf', { type: 'application/pdf' })
      setFile(f)
      if (!navigator.canShare({ files: [f] })) { toast('This device cannot share a PDF. Use Download PDF.'); return }
      await navigator.share({ files: [f], title: name })
    } catch (e) {
      const n = (e as { name?: string })?.name
      // Making the PDF took longer than the phone allows after a tap. It is ready now.
      if (n === 'NotAllowedError') toast('The PDF is ready. Tap Share again.')
      else if (n !== 'AbortError') toast('Could not share it: ' + ((e as Error)?.message || 'try again.'))
    } finally { setBusy(false) }
  }

  /** The latest month a payment for it is listed under. */
  const paidIn = book.money.filter((e) => e.type === 'client' && (e.project_id === null ? inv.monthly > 0 && e.client_id === inv.client_id && (e.for_month || e.month) === inv.month : inv.lines.some((l) => l.project_id === e.project_id))).map((e) => e.month).sort().pop() || THIS_MONTH
  return (
    <>
      <Head a={isCredit(inv) ? 'Credit note' : 'Invoice'} b={inv.number} text={inv.client + (partName(inv) && ' · ' + partName(inv)) + (isCredit(inv) ? '' : ' · ' + st + ' · due ' + day(inv.due))} />
      <div className="mstack">
        <div className="mstack one">
          <section className="panel">
            <h2>{isCredit(inv) ? money(total(inv)) + ' taken off' : inv.status === 'Cancelled' ? 'Cancelled' : left ? money(left) + ' to collect' : 'Paid in full'}</h2>
            <dl className="msum">
              {parts.map((p, i) => <div key={i}><dt>{p.project ? p.project.name : 'Monthly work, ' + monthName(inv.month)}</dt><dd>{money(p.amount)}</dd></div>)}
              {inv.tax !== 'none' && <div><dt>GST {GST}%</dt><dd>{money(taxOn(invoiceNet(inv), inv.tax))}</dd></div>}
              <div className="tot"><dt>Total</dt><dd>{money(total(inv))}</dd></div>
              {inv.status === 'Open' && !isCredit(inv) && <div><dt>Settled so far</dt><dd>{money(total(inv) - left)}</dd></div>}
            </dl>
            {inv.status === 'Open' && !isCredit(inv) && left > 0 && (
              <form className="mform mpay" onSubmit={pay} aria-label="Record a payment">
                <PaidFields due={left} value={amt} onChange={setAmt} />
                <label>Received in<input type="month" value={month} max={THIS_MONTH} placeholder="YYYY-MM" onChange={(e) => setMonth(e.target.value)} /></label>
                <button type="submit" className="mbtn main" disabled={busy}>Save payment</button>
              </form>
            )}
            {inv.status === 'Open' && !isCredit(inv) && left < total(inv) && <p className="mhint">Marked by mistake? <button type="button" className="mlink inline" onClick={() => { set({ tab: 'business', bizSub: 'income', bizAt: paidIn }, true); window.scrollTo(0, 0) }}>Undo it on Income</button></p>}
          </section>
          {inv.status === 'Open' && inv.phase != null && !!inv.phases?.length && (
            <section className="panel">
              <h2>Payment parts</h2>
              {partsOf(invoiceNet({ lines: inv.lines.map((l) => ({ ...l, amount: l.full ?? l.amount })) }), inv.phases).map((p) => {
                const x = partInvoice(book, inv, p.i)
                return (
                  <div key={p.i} className="mrow">
                    <div className="mrow-n"><b>{p.title} {p.pct}%</b><small>{x ? x.number + ' · ' + state(book, x) : p.text}</small></div>
                    <span className="mval">{money(p.amount)}</span>
                    {!x ? <button type="button" className="mbtn" disabled={busy} aria-label={'Make the invoice for ' + p.title} onClick={() => bill(p.i)}>Invoice</button>
                      : x.id !== inv.id && <button type="button" className="mbtn quiet" aria-label={'Open the invoice for ' + p.title} onClick={() => open(x.id)}>Open</button>}
                  </div>
                )
              })}
            </section>
          )}
          <section className="panel">
            <h2>Send it</h2>
            <div className="macts mwrap">
              {canShare && <button type="button" className="mbtn main" disabled={busy} onClick={share}>{busy ? 'Working…' : 'Share PDF'}</button>}
              <button type="button" className={'mbtn' + (canShare ? ' quiet' : ' main')} disabled={printing} onClick={pdf}>Download PDF</button>
              <SaveToDrive client={inv.client} name={name} make={make} />
            </div>
            {!inv.pay_to && !isCredit(inv) && <p className="mhint">It has no payment details. Add them on the next invoice and they are remembered.</p>}
          </section>
          {inv.status === 'Open' && !isCredit(inv) && (
            <section className="panel">
              <h2>Something wrong?</h2>
              <div className="macts mwrap">
                <button type="button" className="mbtn quiet" onClick={() => { set({ bizSub: 'invoices', bizAt: 'fix-' + inv.id }, true); window.scrollTo(0, 0) }}>Correct it</button>
                {canCredit > 0 && <button type="button" className="mbtn quiet" aria-expanded={doing === 'credit'} onClick={() => setDoing(doing === 'credit' ? '' : 'credit')}>Credit note</button>}
                <button type="button" className="mbtn quiet" aria-expanded={doing === 'cancel'} onClick={() => setDoing(doing === 'cancel' ? '' : 'cancel')}>Cancel it</button>
              </div>
              {doing === 'cancel' && <div className="mform one"><p className="mhint">It stays in the list as Cancelled, and payments already recorded stay.{left > 0 && ' Is the other ' + money(left) + ' still coming?'}</p>
                {left > 0 ? <div className="macts"><button type="button" className="mbtn" disabled={busy} onClick={() => cancel(true)}>Yes, another way</button><button type="button" className="mbtn quiet" disabled={busy} onClick={() => cancel(false)}>No, not coming</button></div>
                  : <button type="button" className="mbtn" disabled={busy} onClick={() => cancel(true)}>Cancel the invoice</button>}</div>}
              {doing === 'credit' && <CreditForm book={book} inv={inv} most={canCredit} onDone={(note, rows) => { setBook((b) => ({ ...b, invoices: [...b.invoices, note], money: [...b.money, ...rows] })); toast('Credit note ' + note.number + ' created.'); open(note.id) }} />}
              <p className="mhint">After the GST return for that month is filed, use a credit note instead of correcting or cancelling.</p>
            </section>
          )}
          {notes.length > 0 && <section className="panel"><h2>{isCredit(inv) ? 'For invoice' : 'Credit notes'}</h2>
            {notes.map((i) => <button key={i.id} type="button" className="mrow mline" onClick={() => open(i.id)}><span className="mrow-n"><b>{i.number}</b><small>{day(i.issued)}</small></span><span className="mrow-v"><b>{money(total(i))}</b></span><i aria-hidden="true">›</i></button>)}</section>}
        </div>
        <div className="mstack one">{pages.map((p, i) => <Sheet key={i}>{p}</Sheet>)}</div>
      </div>
      {printing && createPortal(<div className="pp-print">{wrapped}</div>, document.body)}
    </>
  )
}

function CreditForm({ book, inv, most, onDone }: { book: Book; inv: Invoice; most: number; onDone: (note: Invoice, rows: Entry[]) => void }) {
  const [amt, setAmt] = useState(String(most))
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const v = amountOf(amt) || 0, back = v && v <= most ? creditSplit(book, inv, v).reduce((s, p) => s + p.back + taxOn(p.back, inv.tax), 0) : 0
  async function save(ev: FormEvent) {
    ev.preventDefault()
    if (!v || v > most + 0.01) { toast('Type an amount up to ' + money(most) + '.'); return }
    if (!text.trim()) { toast('Type the reason. It is printed on the credit note.'); return }
    if (back > 1 && !confirm('They have paid for this already, so ' + money(back) + ' counts as paid back to them this month. Create the credit note?')) return
    setBusy(true)
    try { const r = await addCredit(book, inv, v, text.trim(), iso(0)); onDone(r.note, r.money) } catch (e) { toast(why(e)); setBusy(false) }
  }
  return (
    <form className="mform one" onSubmit={save} aria-label="Credit note">
      <label>Take off, before GST (₹)<input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
      <label>Reason<input value={text} maxLength={160} placeholder="e.g. 2 reels not delivered" onChange={(e) => setText(e.target.value)} /></label>
      <p className="mhint">{money(v + taxOn(v, inv.tax))}{inv.tax !== 'none' && ' with GST'} comes off the invoice.{back > 1 && ' ' + money(back) + ' of it goes back to the client.'}</p>
      <button type="submit" className="mbtn main" disabled={busy}>Create credit note</button>
    </form>
  )
}

/** The A4 page, scaled to the space there is. */
function Sheet({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(0.4)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setK(Math.min(1, el.clientWidth / PAGE_W)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return <div ref={ref} style={{ height: PAGE_H * k, overflow: 'hidden', minWidth: 0 }}><div className="pp-scale" style={{ transform: `scale(${k})` }}>{children}</div></div>
}
