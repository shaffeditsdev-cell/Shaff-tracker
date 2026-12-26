// Business > Expenses: salaries, stipends and everything else paid in a month. Longer periods show totals.
import { useState, type FormEvent } from 'react'
import { Empty } from './bits'
import { Panel, type PageProps } from './Business'
import { Seg } from './charts'
import { toast } from './lib'
import { amountOf, dropEntry, money, putEntry, why, type SetBook } from './moneyBits'
import {
  addMonths, blankEntry, deleteEntry, deletePay, entriesIn, monthName, net, payIn, payKey, recordsStart, saveEntry, savePay,
  type Entry, type PayRate,
} from './moneyData'
import { useStore } from './store'
import type { Profile } from '../types'

/** Totals over several months, biggest first. */
export function Totals({ title, label, total, rows }: { title: string; label: string; total: number; rows: Array<{ name: string; sub?: string; v: number }> }) {
  const list = rows.filter((r) => r.v > 0).sort((a, b) => b.v - a.v), top = list[0]?.v || 1
  return (
    <section className="panel sb-tot">
      <small>{label}</small><div className="sb-big">{money(total)}</div>
      <h2>{title}</h2>
      {list.map((r) => (
        <div key={r.name + r.sub} className="sb-t"><span><b>{r.name}</b>{r.sub && <small>{r.sub}</small>}</span><b>{money(r.v)}</b><i style={{ width: r.v / top * 100 + '%' }} /></div>
      ))}
      {!list.length && <Empty>Nothing recorded in this period.</Empty>}
      <p className="mhint">Pick Month to add or change anything.</p>
    </section>
  )
}

export default function Expenses({ book, setBook, period }: PageProps) {
  const { members } = useStore()
  const [open, setOpen] = useState('')
  const m = period.month, closed = !!m && m <= book.locked
  const nameOf = (r: PayRate) => members.find((x) => x.id === r.member_id)?.full_name || r.person

  if (!m) {
    const by = new Map<string, { name: string; sub: string; v: number }>()
    const add = (k: string, name: string, sub: string, v: number) => by.set(k, { name, sub, v: (by.get(k)?.v || 0) + v })
    for (const x of period.months.filter((y) => y >= recordsStart(book))) {
      payIn(book.pay, x).forEach((r) => add(payKey(r) + r.kind, nameOf(r), r.kind, r.amount))
      entriesIn(book.money, x, 'cost').forEach((e) => add('cost:' + e.name.trim().toLowerCase(), e.name, '', net(e)))
    }
    const rows = [...by.values()]
    return <Totals title="Where it went" label="Expenses" total={rows.reduce((s, r) => s + r.v, 0)} rows={rows} />
  }

  const team = payIn(book.pay, m).sort((a, b) => b.amount - a.amount)
  const costs = entriesIn(book.money, m, 'cost').sort((a, b) => net(b) - net(a))
  const teamSum = team.reduce((s, r) => s + r.amount, 0), costSum = costs.reduce((s, e) => s + net(e), 0)
  // Everyone on the team is listed, at ₹0 until an amount is filled in.
  const unset = members.filter((x) => x.status === 'approved' && !x.is_owner && !team.some((r) => r.member_id === x.id))
  const toggle = (k: string) => setOpen(open === k ? '' : k)
  const row = (k: string, name: string, sub: string, v: number, form: () => React.ReactNode) => (
    <div key={k} className="mperson">
      <button type="button" className="mrow mline" aria-expanded={open === k} onClick={() => toggle(k)}><span className="mrow-n"><b>{name}</b><small>{sub}</small></span><span className="mrow-v"><b>{money(v)}</b></span><i aria-hidden="true">{open === k ? '×' : '›'}</i></button>
      {open === k && !closed && form()}
    </div>
  )
  const done = () => setOpen('')

  return (
    <div className="sb-grid">
      <section className="panel sb-main sb-span">
        <small>Expenses</small><div className="sb-big">{money(teamSum + costSum)}</div>
        {closed ? <p className="mhint">{monthName(m)} is closed. Reopen it on Summary to change it.</p> : open === 'new' ? <AddExpense setBook={setBook} pay={book.pay} month={m} onDone={done} /> : <button type="button" className="mbtn main sb-add" onClick={() => setOpen('new')}>+ Add expense</button>}
      </section>
      <Panel title="Salaries & stipends">
        <div className="sb-sum">{money(teamSum)}</div>
        {team.map((r) => row('pay' + r.id, nameOf(r), r.kind, r.amount, () => <EditPay r={r} month={m} setBook={setBook} onDone={done} />))}
        {unset.map((x) => row('set' + x.id, x.full_name, 'Not filled in yet', 0, () => <SetPay who={x} month={m} pay={book.pay} setBook={setBook} onDone={done} />))}
        {!team.length && !unset.length && <Empty>No one is on the team yet.</Empty>}
        {!teamSum && unset.length > 0 && <p className="mhint">Tap a name to fill in their pay. Until then, profit does not take it off.</p>}
      </Panel>
      <Panel title="Everything else">
        <div className="sb-sum">{money(costSum)}</div>
        {costs.map((e) => row('cost' + e.id, e.name, e.repeats ? 'Every month' : 'One time', net(e), () => <EditCost e={e} month={m} setBook={setBook} onDone={done} />))}
        {!costs.length && <Empty>Rent, software, freelancers and so on.</Empty>}
      </Panel>
    </div>
  )
}

const putPay = (set: SetBook, r: PayRate) => set((b) => ({ ...b, pay: [...b.pay.filter((x) => x.id !== r.id), r] }))

function EditRow({ value, repeats, month, name, zero, onSave, onStop, onDelete }: { value: number; /** ₹0 can be saved. */ zero?: boolean; repeats: boolean; month: string; name: string; onSave: (v: number) => Promise<void>; onStop: () => Promise<void>; onDelete: () => Promise<void> }) {
  const [amt, setAmt] = useState(String(value))
  const [busy, setBusy] = useState(false)
  const read = () => (zero && /^\s*0+(\.0*)?\s*$/.test(amt) ? 0 : amountOf(amt) || null)
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn() } catch (e) { toast(why(e)); setBusy(false) } }
  return (
    <form className="mform one" aria-label={'Change ' + name} onSubmit={(ev) => { ev.preventDefault(); const v = read(); if (v === null) { toast('Type the amount.'); return } run(() => onSave(v)) }}>
      <label>{repeats ? 'Amount a month, from ' + monthName(month) + ' (₹)' : 'Amount, before GST (₹)'}<input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
      <div className="macts">
        <button type="submit" className="mbtn main" disabled={busy || read() === value}>Save</button>
        {repeats && <button type="button" className="mbtn quiet" disabled={busy} onClick={() => { if (confirm('Make ' + monthName(month) + ' the last month for ' + name + '?')) run(onStop) }}>Stop</button>}
        <button type="button" className="mbtn quiet" disabled={busy} onClick={() => { if (confirm('Delete ' + name + '?' + (repeats ? '\n\nEarlier months change too. If it has only ended, use Stop.' : ''))) run(onDelete) }}>Delete</button>
      </div>
    </form>
  )
}

/** A raise is a new row, so earlier months keep the old amount. */
function EditPay({ r, month, setBook, onDone }: { r: PayRate; month: string; setBook: SetBook; onDone: () => void }) {
  const { id, ...f } = r
  return <EditRow value={r.amount} zero repeats month={month} name={r.person}
    onSave={async (amount) => { putPay(setBook, await savePay({ ...f, amount, from_month: month }, r.from_month === month ? id : null)); toast('Saved.'); onDone() }}
    onStop={async () => { putPay(setBook, await savePay({ ...f, to_month: month }, id)); onDone() }}
    onDelete={async () => { await deletePay(id); setBook((b) => ({ ...b, pay: b.pay.filter((x) => x.id !== id) })); onDone() }} />
}

/** The first amount for someone on the team. */
function SetPay({ who, month, pay, setBook, onDone }: { who: Profile; month: string; pay: PayRate[]; setBook: SetBook; onDone: () => void }) {
  const [kind, setKind] = useState<PayRate['kind']>(/intern/i.test(who.role_title || '') ? 'Stipend' : 'Salary')
  const [amt, setAmt] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(ev: FormEvent) {
    ev.preventDefault()
    const amount = amountOf(amt)
    if (!amount) { toast('Type the amount.'); return }
    setBusy(true)
    try {
      const same = pay.find((r) => r.member_id === who.id && r.from_month === month)
      putPay(setBook, await savePay({ member_id: who.id, person: who.full_name, kind, amount, from_month: month, to_month: null }, same?.id ?? null))
      toast('Saved.'); onDone()
    } catch (e) { toast(why(e)); setBusy(false) }
  }
  return (
    <form className="mform one" onSubmit={save} aria-label={'Pay for ' + who.full_name}>
      <Seg label="Kind" value={kind} options={[['Salary', 'Salary'], ['Stipend', 'Stipend']]} onChange={setKind} />
      <label>{'Amount a month, from ' + monthName(month) + ' (₹)'}<input inputMode="decimal" value={amt} placeholder="0" onChange={(e) => setAmt(e.target.value)} /></label>
      <button type="submit" className="mbtn main" disabled={busy}>Save</button>
    </form>
  )
}

function EditCost({ e, month, setBook, onDone }: { e: Entry; month: string; setBook: SetBook; onDone: () => void }) {
  const { id, ...f } = e
  return <EditRow value={net(e)} repeats={e.repeats} month={month} name={e.name}
    onSave={async (amount) => {
      if (!e.repeats || e.month === month) putEntry(setBook, await saveEntry({ ...f, amount, gst: 0 }, id))
      else {
        // The old amount ends the month before, and the new one starts here.
        const n = await saveEntry({ ...f, month, amount, gst: 0 })
        try { putEntry(setBook, await saveEntry({ ...f, to_month: addMonths(month, -1) }, id)) } catch (x) { await deleteEntry(n.id).catch(() => { /* both show then */ }); throw x }
        putEntry(setBook, n)
      }
      toast('Saved.'); onDone()
    }}
    onStop={async () => { putEntry(setBook, await saveEntry({ ...f, to_month: month }, id)); onDone() }}
    onDelete={async () => { await deleteEntry(id); dropEntry(setBook, id); onDone() }} />
}

function AddExpense({ setBook, pay, month, onDone }: { setBook: SetBook; pay: PayRate[]; month: string; onDone: () => void }) {
  const { members } = useStore()
  const [f, setF] = useState({ kind: 'Other' as 'Other' | 'Salary' | 'Stipend', name: '', amt: '', every: 'once' as 'once' | 'month' })
  const [busy, setBusy] = useState(false)
  const up = (x: Partial<typeof f>) => setF((y) => ({ ...y, ...x }))
  const team = members.filter((m) => m.status === 'approved' && !m.is_owner)
  const person = f.kind !== 'Other'
  async function save(ev: FormEvent) {
    ev.preventDefault()
    const amount = amountOf(f.amt), name = f.name.trim(), low = name.toLowerCase()
    if (!name) { toast(person ? 'Type their name.' : 'Type what it is for.'); return }
    if (!amount) { toast('Type the amount.'); return }
    setBusy(true)
    try {
      if (person) {
        const m = team.find((x) => x.full_name.trim().toLowerCase() === low)
        const mine = { member_id: m?.id || null, person: m?.full_name || name }
        if (payIn(pay, month).some((r) => r.amount > 0 && payKey(r) === payKey(mine))) { toast(mine.person + ' is already paid this month. Tap their name to change it.'); setBusy(false); return }
        const same = pay.find((r) => payKey(r) === payKey(mine) && r.from_month === month)
        putPay(setBook, await savePay({ ...mine, kind: f.kind as 'Salary' | 'Stipend', amount, from_month: month, to_month: null }, same?.id ?? null))
      } else putEntry(setBook, await saveEntry({ ...blankEntry(month), type: 'cost', name, amount, repeats: f.every === 'month' }))
      toast('Saved.'); onDone()
    } catch (e) { toast(why(e)); setBusy(false) }
  }
  return (
    <form className="mform one" onSubmit={save} aria-label="Add an expense">
      <Seg label="Kind" value={f.kind} options={[['Other', 'Expense'], ['Salary', 'Salary'], ['Stipend', 'Stipend']]} onChange={(kind) => up({ kind })} />
      <label>{person ? 'Who' : 'What for'}<input list={person ? 'sb-team' : undefined} value={f.name} maxLength={120} placeholder={person ? 'Name' : 'e.g. Office rent'} autoComplete="off" onChange={(e) => up({ name: e.target.value })} /></label>
      <datalist id="sb-team">{team.map((x) => <option key={x.id} value={x.full_name} />)}</datalist>
      <label>{person ? 'Amount a month (₹)' : 'Amount, before GST (₹)'}<input inputMode="decimal" value={f.amt} placeholder="0" onChange={(e) => up({ amt: e.target.value })} /></label>
      {!person && <p className="mhint">Leave out GST you claim back. If the bill has none, type the full amount.</p>}
      {!person && <Seg label="How often" value={f.every} options={[['once', 'One time'], ['month', 'Every month']]} onChange={(every) => up({ every })} />}
      <div className="macts"><button type="submit" className="mbtn main" disabled={busy}>Save</button><button type="button" className="mbtn quiet" onClick={onDone}>Cancel</button></div>
    </form>
  )
}
