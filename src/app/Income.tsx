// Business > Income: what clients still have to pay, what came in, and adding either. Longer periods show totals by client.
import { useState, type FormEvent } from 'react'
import { Empty } from './bits'
import { Panel, type PageProps } from './Business'
import { Seg } from './charts'
import { addClient, blankClient, clientKey, saveClient } from './clientData'
import { iso, toast } from './lib'
import { amountOf, dropEntry, money, PaidFields, putEntry, readPaid, why, type PaidInput, type SetBook } from './moneyBits'
import {
  addMonths, askFor, blankEntry, comingLater, deleteEntry, deleteProject, datePhases, entriesIn, invoiceOf, invoicePart, invoicesFor, loadFees, monthlyDraft, monthName, net, otherPart, partsOf, receive, recordsStart, saveEntry, saveInvoice, saveProject, statement, stillToCollect, THIS_MONTH,
  type Book, type Entry, type Owed, type Phase,
} from './moneyData'
import { Totals } from './Expenses'

export default function Income(p: PageProps) {
  const { book, setBook, period, go } = p
  const m = period.month
  const [adding, setAdding] = useState(false)
  if (!m) {
    const s = statement(book, period.months.filter((x) => x >= recordsStart(book)), 'got')
    const by = new Map<string, { name: string; v: number }>()
    for (const x of s.items) if (x.income) { const k = x.clientKey || 'other'; by.set(k, { name: x.client || 'Other income', v: (by.get(k)?.v || 0) + x.income }) }
    return <Totals title="By client" total={s.income} label="Income" rows={[...by.values()]} />
  }

  const now = m === THIS_MONTH, closed = m <= book.locked
  const owed = stillToCollect(book).filter((o) => (now ? true : !o.project && o.month === m))
  const later = now ? comingLater(book) : []
  const got = [...entriesIn(book.money, m, 'client'), ...entriesIn(book.money, m, 'income')].filter((e) => net(e) || e.waived).sort((a, b) => net(b) - net(a))
  const project = (e: Entry) => book.projects.find((x) => x.id === e.project_id)?.name

  async function undo(e: Entry) {
    const stop = e.repeats && e.month < m
    if (!confirm(stop ? 'Stop ' + e.name + ' from ' + monthName(m) + '? Earlier months stay.' : 'Remove ' + (net(e) ? money(net(e)) : 'this') + ' from ' + e.name + '?')) return
    try {
      if (stop) putEntry(setBook, await saveEntry({ ...e, to_month: addMonths(m, -1) }, e.id))
      else { await deleteEntry(e.id); dropEntry(setBook, e.id) }
    } catch (x) { toast(why(x)) }
  }

  return (
    <div className="sb-grid">
      <Panel title="Received">
        <div className="sb-sum">{money(got.reduce((s, e) => s + net(e), 0))}</div>
        {got.map((e) => (
          <div key={e.id} className="mrow">
            <div className="mrow-n"><b>{e.name}</b><small>{e.type === 'income' ? 'Other income' : project(e) || 'Monthly' + (e.for_month && e.for_month !== e.month ? ' · ' + monthName(e.for_month, 'short') : '')}{e.tds ? ' · ' + money(e.tds) + ' of it TDS' : ''}{net(e) < 0 ? ' · paid back' : e.waived ? ' · ' + money(e.waived) + ' not coming' : ''}</small></div>
            <span className="mval">{money(net(e))}</span>
            {!closed && <button type="button" className="mbtn quiet" title="Remove" aria-label={'Remove ' + e.name + ', ' + money(net(e))} onClick={() => undo(e)}>×</button>}
          </div>
        ))}
        {!got.length && <Empty>Nothing received in {monthName(m)} yet.</Empty>}
        {closed ? <p className="mhint">{monthName(m)} is closed. Reopen it on Summary to change it.</p> : adding ? <AddIncome book={book} setBook={setBook} month={m} onDone={() => setAdding(false)} />
          : <button type="button" className="mbtn main sb-add" onClick={() => setAdding(true)}>+ Add income</button>}
      </Panel>
      <Panel title="To collect">
        <div className="sb-sum">{money(owed.reduce((s, o) => s + o.amount, 0))}</div>
        {owed.map((o) => <OwedRow key={o.key} {...p} o={o} />)}
        {!owed.length && <Empty>Everyone has paid.</Empty>}
        {later.length > 0 && <><h3 className="sb-h">Later</h3>{later.map((o) => <OwedRow key={o.key} {...p} o={o} />)}</>}
        <button type="button" className="mlink" onClick={() => go('invoices')}>Invoices ›</button>
      </Panel>
      <p className="biz-note">All totals are before GST.</p>
    </div>
  )
}

function OwedRow({ book, setBook, period, go, o }: PageProps & { o: Owed }) {
  const [open, setOpen] = useState(false)
  // A month of work is one row, and its next part is what comes in next.
  const later = o.month > THIS_MONTH
  // No invoice says whether GST is in it, so it is asked, starting from how this client was last billed.
  const [withGst, setWithGst] = useState(() => { const x = book.invoices.filter((i) => i.client_id !== null && i.client_id === o.clientId).pop(); return !!x && x.tax !== 'none' })
  const want = (g: boolean) => { const a = askFor(book, o, g); return Math.round((a.net + a.gst) * 100) / 100 }
  const ask = want(withGst)
  const [paid, setPaid] = useState<PaidInput>({ cash: String(ask), rest: 'later' })
  const [busy, setBusy] = useState(false)
  const inv = invoiceOf(book, o), other = otherPart(book, o)
  async function save(ev: FormEvent) {
    ev.preventDefault()
    const v = readPaid(paid, ask)
    if (!v) { toast('Type the amount received.'); return }
    const most = o.left * (ask / (o.part ? o.part.left : o.amount))
    if (v.cash > most + 1) { toast('That is more than the ' + money(most) + ' still owed.'); return }
    setBusy(true)
    try { putEntry(setBook, await receive(book, o, v, period.month, withGst)); toast(v.cash ? money(v.cash) + ' received from ' + o.client + '.' : 'Removed from To collect.') } catch (e) { toast(why(e)); setBusy(false); return }
    setBusy(false); setOpen(false)
  }
  const draft = o.project || inv || later ? null : monthlyDraft(book, o.clientId!, o.month, iso(0), iso(7))
  async function move(month: string) {
    const p = o.project!
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return
    try {
      const x = await saveProject(o.part ? { ...p, phases: p.phases!.map((y, i) => (i === o.part!.i ? { ...y, month } : y)) } : { ...p, due_month: month }, p.id)
      setBook((b) => ({ ...b, projects: b.projects.map((y) => (y.id === x.id ? x : y)) }))
      toast((o.part?.title || p.name) + ' expected in ' + monthName(month) + '.')
    } catch (e) { toast(why(e)) }
  }
  async function bill() {
    setBusy(true)
    try {
      const r = await invoicePart(book, other!, o.part!.i, iso(0), iso(7))
      setBook((b) => ({ ...b, invoices: [...b.invoices, r.invoice], projects: b.projects.map((p) => r.projects.find((x) => x.id === p.id) || p) }))
      go('invoices', String(r.invoice.id))
    } catch (e) { toast(why(e)); setBusy(false) }
  }
  async function billMonth() {
    setBusy(true)
    try {
      const x = await saveInvoice(draft!)
      setBook((b) => ({ ...b, invoices: [...b.invoices, x] }))
      go('invoices', String(x.id))
    } catch (e) { toast(why(e)); setBusy(false) }
  }
  return (
    <div className="mperson">
      <div className="mrow">
        <div className="mrow-n"><b>{o.client}</b><small>{[o.what, o.part && (o.project ? o.part.title + ' ' + o.part.pct + '%' : o.part.title + ' ' + money(o.part.left) + ' next'), (o.project ? later : o.month !== period.month) && monthName(o.month, 'short')].filter(Boolean).join(' · ')}</small></div>
        <span className="mval">{money(o.amount)}</span>
        <button type="button" className={'mbtn' + (open || !o.next ? ' quiet' : '')} aria-label={(open ? 'Close ' : o.next ? 'Received from ' : 'Change the month for ') + o.client} onClick={() => { setOpen(!open); setPaid({ cash: String(ask), rest: 'later' }) }}>{open ? 'Close' : o.next ? 'Received' : 'Change'}</button>
      </div>
      {open && (
        <form className="mform one" onSubmit={save} aria-label={'Money from ' + o.client}>
          {o.part?.text && <p className="mhint">{o.part.text}</p>}
          {o.next && <><PaidFields due={ask} value={paid} onChange={setPaid} />
            {inv ? inv.tax !== 'none' && <p className="mhint">With GST, as on invoice {inv.number}.</p>
              : <label className="mchk"><input type="checkbox" checked={withGst} onChange={(e) => { setWithGst(e.target.checked); setPaid({ cash: String(want(e.target.checked)), rest: 'later' }) }} />18% GST is in this amount</label>}
            <button type="submit" className="mbtn main" disabled={busy}>Save</button></>}
          {o.project && (o.part || later) && <label>Expected in<input type="month" value={o.month} placeholder="YYYY-MM" onChange={(e) => move(e.target.value)} /></label>}
          {other && <button type="button" className="mlink" disabled={busy} onClick={bill}>Make the invoice for {o.part!.title} ›</button>}
          {draft && <button type="button" className="mlink" disabled={busy} onClick={billMonth}>Make the invoice for {monthName(o.month)} ›</button>}
          {inv && <button type="button" className="mlink" onClick={() => go('invoices', String(inv.id))}>Invoice {inv.number} ›</button>}
        </form>
      )}
    </div>
  )
}

/** Work without a proposal has no split to read, so it is picked here. */
const part = (title: string, pct: number): Phase => ({ title, pct, text: '', month: '' })
const SPLITS: Record<string, Phase[]> = {
  '50% + 25% + 25%': [part('Advance', 50), part('Partial', 25), part('Balance', 25)],
  '50% + 50%': [part('Advance', 50), part('Balance', 50)],
}

function AddIncome({ book, setBook, month, onDone }: { book: Book; setBook: SetBook; month: string; onDone: () => void }) {
  const clients = book.clients.filter((c) => !c.hidden)
  const [f, setF] = useState({ every: 'once' as 'once' | 'month', name: '', what: '', amt: '', got: 'yes' as 'yes' | 'no', split: '' })
  const [busy, setBusy] = useState(false)
  const up = (x: Partial<typeof f>) => setF((y) => ({ ...y, ...x }))
  async function save(ev: FormEvent) {
    ev.preventDefault()
    const amount = amountOf(f.amt), name = f.name.trim(), what = f.what.trim()
    if (!name) { toast('Type who it is from.'); return }
    if (!amount) { toast('Type the amount.'); return }
    const c = clients.find((x) => clientKey(x.name) === clientKey(name))
    if (f.every === 'month') {
      if (c && c.monthly_fee && c.monthly_fee !== amount && !confirm(c.name + ' pays ' + money(c.monthly_fee) + ' a month now. Change it to ' + money(amount) + '?')) return
      const inv = c && invoicesFor(book, c.id, month)[0]
      setBusy(true)
      try {
        // A client deleted earlier comes back with this fee.
        const old = c || book.clients.find((x) => clientKey(x.name) === clientKey(name))
        const x = old ? await saveClient(old.id, { ...old, status: 'Active', monthly_fee: amount, start_date: old.start_date || month + '-01' }) : await addClient({ ...blankClient(name), monthly_fee: amount, start_date: month + '-01' })
        const all = [...book.clients.filter((y) => y.id !== x.id), x], fees = await loadFees(all)
        setBook((b) => ({ ...b, clients: all, fees }))
        toast(money(amount) + ' expected from ' + x.name + ' every month.' + (inv ? ' Invoice ' + inv.number + ' still sets ' + monthName(month) + '.' : ''))
        onDone()
      } catch (e) { toast(why(e)); setBusy(false) }
      return
    }
    const phases = datePhases(SPLITS[f.split] || [], month), first = phases.length ? partsOf(amount, phases)[0].amount : amount
    setBusy(true)
    try {
      if (!c && f.got === 'yes' && !phases.length) putEntry(setBook, await saveEntry({ ...blankEntry(month), type: 'income', name: name + (what ? ', ' + what : ''), amount }))
      else {
        const pr = await saveProject({ client_id: c?.id ?? null, client: c?.name || name, name: what || 'One-time work', service: '', amount, due_month: month, costs_to_come: 0, status: f.got === 'yes' && !phases.length ? 'Finished' : 'Running', phases })
        if (f.got === 'yes') {
          try { putEntry(setBook, await saveEntry({ ...blankEntry(month), type: 'client', client_id: pr.client_id, project_id: pr.id, name: pr.client, amount: first })) } catch (e) { await deleteProject(pr.id).catch(() => { /* shown as still to collect then */ }); throw e }
        }
        setBook((b) => ({ ...b, projects: [...b.projects, pr] }))
      }
      toast('Saved.'); onDone()
    } catch (e) { toast(why(e)); setBusy(false) }
  }
  return (
    <form className="mform one" onSubmit={save} aria-label="Add income">
      <Seg label="How often" value={f.every} options={[['once', 'One time'], ['month', 'Every month']]} onChange={(every) => up({ every })} />
      <label>From<input list="sb-clients" value={f.name} maxLength={160} placeholder="Client or name" autoComplete="off" onChange={(e) => up({ name: e.target.value })} /></label>
      <datalist id="sb-clients">{clients.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      {f.every === 'once' && <label>What for<input value={f.what} maxLength={100} placeholder="e.g. Website, branding" onChange={(e) => up({ what: e.target.value })} /></label>}
      <label>Amount, before GST (₹)<input inputMode="decimal" value={f.amt} placeholder="0" onChange={(e) => up({ amt: e.target.value })} /></label>
      {f.every === 'once' && <label>Paid in<select value={f.split} onChange={(e) => up({ split: e.target.value })}><option value="">One payment</option>{Object.keys(SPLITS).map((k) => <option key={k} value={k}>{k}</option>)}</select></label>}
      {f.every === 'once' && <Seg label="Received" value={f.got} options={[['yes', f.split ? 'Advance received' : 'Received'], ['no', 'Not yet']]} onChange={(got) => up({ got })} />}
      <div className="macts"><button type="submit" className="mbtn main" disabled={busy}>Save</button><button type="button" className="mbtn quiet" onClick={onDone}>Cancel</button></div>
    </form>
  )
}
