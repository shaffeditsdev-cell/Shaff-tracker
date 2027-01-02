// Business money: the small windows where amounts are typed. Each one asks only what it needs.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { inr } from './charts'
import { BILLING, CLIENT_STATUS, clientKey, type Client, type ClientFields } from './clientData'
import { iso } from './lib'
import { filled,
  addMonths, blankEntry, catName, INCOME_CATS, leftOf, monthLabel, OTHER_CATS, paidOf, payCategory, PERSON_KINDS, skipped, spread, sum, workCategory,
  type Entry, type EntryFields, type Payment, type Person, type PersonFields,
} from './salaryData'

const num = (v: string) => Math.max(0, Math.round((Number(v) || 0) * 100) / 100)
const why = (e: unknown) => (e as Error)?.message || 'Try again.'
export const dayText = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const TODAY = iso(0)

/** A window over the page: slides up on phones, sits in the middle on computers. */
export function Sheet({ title, sub, onClose, onSave, save, busy, err, more, children }: {
  title: string; sub?: ReactNode; onClose: () => void; onSave?: () => void; save?: string; busy: boolean; err: string; more?: ReactNode; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); return () => d?.close() }, [])
  return (
    <dialog ref={ref} className="mny-sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <form className="editor" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) onSave?.() }}>
        <div className="mny-sh"><div><h2>{title}</h2>{sub && <p className="sub">{sub}</p>}</div>
          <button type="button" className="mny-x" aria-label="Close" onClick={onClose}>✕</button></div>
        {children}
        {err && <p className="mny-err" role="alert">{err}</p>}
        {onSave && <button type="submit" className="btn mny-go" disabled={busy}>{busy ? 'Saving…' : save}</button>}
        {more}
      </form>
    </dialog>
  )
}

function useSave(done: () => void) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr('')
    try { await fn(); done() } catch (e) { setErr('Not saved. ' + why(e)); setBusy(false) }
  }
  return { busy, err, setErr, run }
}

function Chips<T extends string | number>({ label, value, options, onPick }: { label: string; value: T | null; options: Array<[T, string]>; onPick: (v: T) => void }) {
  return <div className="mny-f"><span>{label}</span><div className="mny-chips" role="group" aria-label={label}>{options.map(([v, t]) => <button key={String(v)} type="button" aria-pressed={v === value} onClick={() => onPick(v)}>{t}</button>)}</div></div>
}
const Amount = ({ label = 'Amount', value, onChange, auto = true }: { label?: string; value: number; onChange: (n: number) => void; auto?: boolean }) => (
  <label className="mny-amt">{label}<span><i>₹</i><input type="number" min={0} step="any" inputMode="decimal" autoFocus={auto} value={value || ''} placeholder="0" onChange={(e) => onChange(num(e.target.value))} /></span></label>
)

/** Every client by type, to pick from. */
function ClientPick({ label, none, value, clients, onPick, more }: { label: string; none: string; value: string; clients: Client[]; onPick: (v: string) => void; more?: ReactNode }) {
  const shown = clients.filter((c) => !c.hidden && (c.status !== 'Ended' || String(c.id) === value)).sort((a, b) => a.name.localeCompare(b.name))
  return <label>{label}<select value={value} onChange={(e) => onPick(e.target.value)}><option value="">{none}</option>
    {BILLING.map((b) => { const l = shown.filter((c) => c.billing === b); return l.length > 0 && <optgroup key={b} label={b}>{l.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup> })}{more}</select></label>
}

/** Who a payment came from or went to, and how much is in so far. */
function Payments({ e, onRemove }: { e: Pick<Entry, 'payments' | 'kind' | 'amount'>; onRemove?: (i: number) => void }) {
  if (!e.payments.length) return null
  return (
    <div className="mny-pays"><span>{e.kind === 'income' ? 'Received' : 'Paid'} {inr(paidOf(e))} of {inr(e.amount)}</span>
      {e.payments.map((p, i) => (
        <div key={i}><b className="num">{inr(p.amount)}</b><span>{dayText(p.on)}{p.advance ? ' · Advance' : ''}{p.note ? ' · ' + p.note : ''}</span>
          {onRemove && <button type="button" aria-label={'Remove the payment of ' + inr(p.amount)} onClick={() => onRemove(i)}>Remove</button>}</div>
      ))}
    </div>
  )
}

type Paid = 'all' | 'part' | 'none'
const Settled = ({ income, paid, set, part, setPart, on, setOn, advance, setAdvance }: { income: boolean; paid: Paid; set: (p: Paid) => void; part: number; setPart: (n: number) => void; on: string; setOn: (d: string) => void; advance: boolean; setAdvance: (y: boolean) => void }) => (
  <>
    <Chips label={income ? 'Received?' : 'Paid?'} value={paid} options={[['all', 'All of it'], ['part', 'Part or advance'], ['none', 'Not yet']]} onPick={set} />
    {paid !== 'none' && <div className="fields">
      {paid === 'part' && <Amount label={income ? 'Received so far' : 'Paid so far'} auto={false} value={part} onChange={setPart} />}
      <label>{income ? 'Received on' : 'Paid on'}<input type="date" value={on} onChange={(e) => setOn(e.target.value || TODAY)} /></label>
    </div>}
    {paid === 'part' && <label className="sal-check"><input type="checkbox" checked={advance} onChange={(e) => setAdvance(e.target.checked)} /> This is an advance</label>}
  </>
)

// ---------------------------------------------------------------- new money in or out

export type NewClient = { name: string; billing: string }
export function AddSheet({ kind, month, people, clients, entries, clientId, personId, offer, onClose, onSave, onPayment, onAdvance }: {
  kind: Entry['kind']; month: string; people: Person[]; clients: Client[]; entries: Entry[]; clientId?: number; personId?: number; offer: (c: Client) => number | null
  onClose: () => void; onSave: (f: EntryFields, add: NewClient | null) => Promise<void>; onPayment: (e: Entry, p: Payment) => Promise<void>; onAdvance: (p: Person) => void
}) {
  const income = kind === 'income'
  const [amount, setAmount] = useState(0)
  const [cat, setCat] = useState(personId ? 'team' : '')
  const [who, setWho] = useState(String(clientId ?? personId ?? ''))
  const [spentOn, setSpentOn] = useState('')
  const [early, setEarly] = useState(false)
  const [against, setAgainst] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [type, setType] = useState('One-time')
  const [label, setLabel] = useState('')
  const [paid, setPaid] = useState<Paid>('all')
  const [part, setPart] = useState(0)
  const [on, setOn] = useState(TODAY)
  const [advance, setAdvance] = useState(true)
  const [repeats, setRepeats] = useState(false)
  const [m, setM] = useState(month)
  const [notes, setNotes] = useState('')
  const s = useSave(onClose)
  const client = income ? clients.find((c) => String(c.id) === who) : undefined
  const person = !income && cat === 'team' ? people.find((p) => String(p.id) === who) : undefined
  const counted = entries.find((e) => e.month === m && e.amount > 0 && (client ? e.source_key === 'client:' + client.id : person ? e.source_key === 'pay:' + person.id : false))

  // What this client still has to pay. Money from them goes there first, so a fee or job is never added twice.
  const owed = client ? entries.filter((e) => e.kind === 'income' && e.client_id === client.id && leftOf(e) > 0).sort((a, b) => a.month.localeCompare(b.month) || a.id - b.id) : []
  const job = against === 0 ? undefined : owed.find((e) => e.id === against) || owed[0]
  const save = () => {
    if (income && !who) return s.setErr('Choose who it came from.')
    if (!amount) return s.setErr('Type the amount.')
    if (job) {
      if (amount > leftOf(job) && !job.source_key?.startsWith('client:')) return s.setErr('Only ' + inr(leftOf(job)) + ' is left on this. Choose New work for anything extra.')
      return s.run(() => onPayment(job, { on, amount, note: notes.trim().slice(0, 200), advance: early }))
    }
    if (income && !who) return s.setErr('Choose who it came from.')
    if (income && who === 'new' && !name.trim()) return s.setErr('Type the name.')
    if (!income && !cat) return s.setErr('Choose what it was for.')
    if (cat === 'team' && !person) return s.setErr('Choose the person.')
    if (paid === 'part' && !part) return s.setErr('Type how much was ' + (income ? 'received' : 'paid') + ' so far.')
    if (paid === 'part' && part > amount) return s.setErr('The part is more than the whole amount.')
    const known = client || (who === 'new' ? clients.find((c) => !c.hidden && clientKey(c.name) === clientKey(name)) : undefined)
    const from = known?.name || name.trim()
    const category = income ? (known ? workCategory(known.billing) : type === 'Other' ? INCOME_CATS[3] : workCategory(type)) : person ? payCategory(person.kind) : cat
    const payments: Payment[] = paid === 'none' ? [] : [{ on, amount: paid === 'all' ? amount : part, note: '', advance: paid === 'part' && advance }]
    const text = label.trim()
    s.run(() => onSave({
      ...blankEntry(m, kind), category, amount, payments, notes, repeats: !income && !person && repeats,
      label: income ? from + (text ? ': ' + text : '') : person ? person.name + (text ? ': ' + text : '') : text || cat, client_id: income ? known?.id ?? null : spentOn ? Number(spentOn) : null, person_id: person?.id ?? null,
    }, income && who === 'new' && !known && type !== 'Other' ? { name: from, billing: type } : null))
  }
  return (
    <Sheet title={income ? 'Money in' : 'Money out'} sub={monthLabel(m)} onClose={onClose} onSave={save} save="Save" busy={s.busy} err={s.err}>
      {income && <>
        <ClientPick label="Client" none="Choose a client" value={who} clients={clients} onPick={(v) => { setWho(v); setAgainst(null); s.setErr('') }} more={<option value="new">+ Someone new</option>} />
        {owed.length > 0 && <Chips label="This is for" value={job?.id ?? 0} options={[...owed.slice(0, 6).map((e) => [e.id, (e.source_key?.startsWith('client:') ? 'Monthly fee' : e.label.replace(/^[^:]*: /, '')) + ', ' + monthLabel(e.month, true) + ' · ' + inr(leftOf(e)) + ' left'] as [number, string]), [0, 'New work']]} onPick={setAgainst} />}
      </>}
      <Amount label={job ? 'Received now' : income ? 'Full amount agreed' : 'Amount'} auto={!income || !!who} value={amount} onChange={setAmount} />
      {job && leftOf(job) !== amount && <div className="mny-chips"><button type="button" onClick={() => setAmount(leftOf(job))}>All {inr(leftOf(job))}</button></div>}
      {income ? <>
        {client && !job && !!offer(client) && offer(client) !== amount && <div className="mny-chips"><button type="button" onClick={() => setAmount(offer(client)!)}>Use {inr(offer(client)!)} from their proposal</button></div>}
        {who === 'new' && <><label>Name<input value={name} maxLength={160} placeholder="Client or company" onChange={(e) => setName(e.target.value)} /></label>
          <Chips label="They are" value={type} options={[['One-time', 'One-time client'], ['On and off', 'On and off'], ['Other', 'Not a client']]} onPick={setType} /></>}
      </> : <>
        <Chips label="For" value={cat} options={[['team', 'Team member or freelancer'], ...OTHER_CATS.map(([k]) => [k, k] as [string, string])]} onPick={(c) => { setCat(c); if (c !== 'team') setWho('') }} />
        {cat === 'team' && <label>Who<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose a person</option>
          {PERSON_KINDS.map((k) => { const l = people.filter((p) => p.active && p.kind === k); return l.length > 0 && <optgroup key={k} label={k}>{l.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup> })}</select></label>}
      </>}
      {counted && !job && <p className="mny-hint">{counted.label}'s {income ? 'monthly fee' : 'monthly pay'} of {inr(counted.amount)} is already counted in {monthLabel(m)}. This adds {income ? 'extra work' : 'something extra, such as a bonus'} on top.
        {person && <> <button type="button" onClick={() => onAdvance(person)}>Give a salary advance instead</button></>}</p>}
      {!income && cat !== 'team' && <ClientPick label="For a client (optional)" none="No client, it is our own cost" value={spentOn} clients={clients} onPick={setSpentOn} />}
      {job ? <>
        <label>Received on<input type="date" value={on} onChange={(e) => setOn(e.target.value || TODAY)} /></label>
        <label className="sal-check"><input type="checkbox" checked={early} onChange={(e) => setEarly(e.target.checked)} /> This is an advance</label>
        <label>Note (optional)<input value={notes} maxLength={200} placeholder="e.g. UPI, cash" onChange={(e) => setNotes(e.target.value)} /></label>
      </> : <>
      <label>{income ? 'What work (optional)' : 'What exactly (optional)'}<input value={label} maxLength={120} placeholder={income ? 'e.g. Brand film' : cat === 'team' ? 'e.g. Reel edit, bonus' : 'e.g. Saturday shoot'} onChange={(e) => setLabel(e.target.value)} /></label>
      <Settled income={income} paid={paid} set={setPaid} part={part} setPart={setPart} on={on} setOn={setOn} advance={advance} setAdvance={setAdvance} />
      {!income && cat !== 'team' && <label className="sal-check"><input type="checkbox" checked={repeats} onChange={(e) => setRepeats(e.target.checked)} /> Same every month (rent, subscriptions)</label>}
      <details className="mny-more"><summary>Month and notes</summary>
        <label>Counts in<input type="month" value={m.slice(0, 7)} onChange={(e) => { if (e.target.value) setM(e.target.value + '-01') }} /></label>
        <label>Notes<textarea value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} /></label></details>
      </>}
    </Sheet>
  )
}

// ---------------------------------------------------------------- record a payment

/** Money received or paid on one amount. More than what is left of a monthly fee or salary goes to the next months. */
export function PaySheet({ e, client, person, entries, splits, onClose, onSave }: {
  e: Entry; client?: Client; person?: Person; entries: Entry[]; splits: Array<[number, string]>; onClose: () => void; onSave: (e: Entry, p: Payment) => Promise<void>
}) {
  const income = e.kind === 'income', left = leftOf(e)
  const [amount, setAmount] = useState(left)
  const [on, setOn] = useState(TODAY)
  const [note, setNote] = useState('')
  const [advance, setAdvance] = useState(false)
  const s = useSave(onClose)
  const rolls = (income && e.source_key?.startsWith('client:') && client?.monthly_fee) || (!income && e.source_key?.startsWith('pay:') && person?.monthly_pay)
  const extra = Math.round((amount - left) * 100) / 100
  const parts = splits.map(([pct, t]) => [Math.round(e.amount * pct) / 100, t + ' ' + pct + '%'] as [number, string]).filter(([n]) => n > 0 && n < left)
  const chips: Array<[number, string]> = [[left, (paidOf(e) ? 'All that is left ' : 'All ') + inr(left)], ...parts.filter(([n], i) => parts.findIndex(([x]) => x === n) === i).map(([n, t]) => [n, t + ' · ' + inr(n)] as [number, string])]
  const save = () => {
    if (!amount) return s.setErr('Type the amount.')
    if (extra > 0 && !rolls) return s.setErr('Only ' + inr(left) + ' is left. To record more, first raise the full amount.')
    s.run(() => onSave(e, { on, amount, note: note.trim(), advance }))
  }
  const rows = (() => { if (extra <= 0 || !rolls) return []; try { return spread(entries, client && income ? { client } : { person: person! }, e.month, { on, amount, note: '', advance }) } catch { return [] } })()
  return (
    <Sheet title={income ? 'Payment received' : 'Payment made'} sub={e.label + ' · ' + monthLabel(e.month)} onClose={onClose} onSave={save} save={income ? 'Save payment received' : 'Save payment'} busy={s.busy} err={s.err}>
      <Payments e={e} />
      <Amount label={income ? 'Received now' : 'Paid now'} value={amount} onChange={setAmount} />
      {chips.length > 1 && <Chips label="Quick amounts" value={amount} options={chips} onPick={setAmount} />}
      <p className="mny-hint">{extra > 0 && rolls ? 'More than this month. It goes to ' + rows.map((r) => monthLabel(r.month, true) + ' ' + inr(r.payments[r.payments.length - 1].amount)).join(', ') + '.' : extra < 0 ? inr(-extra) + ' will still be left to ' + (income ? 'receive.' : 'pay.') : extra === 0 ? 'This settles it in full.' : 'Only ' + inr(left) + ' is left.'}</p>
      <div className="fields"><label>Date<input type="date" value={on} onChange={(x) => setOn(x.target.value || TODAY)} /></label>
        <label>Note (optional)<input value={note} maxLength={200} placeholder="e.g. UPI, cash" onChange={(x) => setNote(x.target.value)} /></label></div>
      <label className="sal-check"><input type="checkbox" checked={advance} onChange={(x) => setAdvance(x.target.checked)} /> This is an advance</label>
    </Sheet>
  )
}

/** Money given to someone before payday: taken off this month's pay, or off several months in equal parts. */
export function AdvanceSheet({ start, people, entries, month, onClose, onSave }: { start: Person | null; people: Person[]; entries: Entry[]; month: string; onClose: () => void; onSave: (p: Person, month: string, pay: Payment, parts: number) => Promise<void> }) {
  const paidMonthly = people.filter((p) => p.active && p.monthly_pay)
  const [who, setWho] = useState(start?.monthly_pay ? String(start.id) : '')
  const [amount, setAmount] = useState(0)
  const [on, setOn] = useState(TODAY)
  const [from, setFrom] = useState(month)
  const [parts, setParts] = useState(1)
  const s = useSave(onClose)
  const p = paidMonthly.find((x) => String(x.id) === who)
  const pay: Payment = { on, amount, note: '', advance: true }
  let rows: EntryFields[] = [], bad = ''
  if (p && amount) try { rows = spread(entries, { person: p }, from, pay, parts) } catch (e) { bad = why(e) }
  return (
    <Sheet title="Salary advance" sub="Money given before payday. It comes off their pay, so it is never counted twice." onClose={onClose} busy={s.busy} err={s.err || bad} save="Save advance"
      onSave={() => { if (!p) return s.setErr('Choose the person.'); if (!amount) return s.setErr('Type the amount.'); if (bad) return; s.run(() => onSave(p, from, pay, parts)) }}>
      {paidMonthly.length ? <>
        <label>Who<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose a person</option>{paidMonthly.map((x) => <option key={x.id} value={x.id}>{x.name} · {inr(x.monthly_pay!)}</option>)}</select></label>
        <Amount label="Advance given" auto={!!p} value={amount} onChange={setAmount} />
        <div className="fields"><label>Given on<input type="date" value={on} onChange={(e) => setOn(e.target.value || TODAY)} /></label>
          <label>Take it from<select value={from} onChange={(e) => setFrom(e.target.value)}>{[0, 1, 2].map((i) => addMonths(month, i)).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label></div>
        <Chips label="Take it back in" value={parts} options={[[1, 'One go'], [2, '2 months'], [3, '3 months'], [6, '6 months']]} onPick={setParts} />
        {rows.length > 0 && <div className="mny-pays"><span>What they get on payday</span>{rows.map((r) => <div key={r.month}><b className="num">{inr(leftOf(r))}</b><span>{monthLabel(r.month)} · {inr(r.payments[r.payments.length - 1].amount)} taken off</span></div>)}</div>}
      </> : <p className="mny-hint">Set someone's monthly pay first. Then an advance can come off it.</p>}
    </Sheet>
  )
}

// ---------------------------------------------------------------- change an amount

export function EntrySheet({ e, clients, onClose, onSave, onPay, onDelete }: { e: Entry; clients: Client[]; onClose: () => void; onSave: (f: EntryFields) => Promise<void>; onPay: () => void; onDelete: () => Promise<void> }) {
  const [f, setF] = useState<Entry>(e)
  const s = useSave(onClose)
  const income = e.kind === 'income', keyed = !!e.source_key, regular = /^(pay|client):/.test(e.source_key || '')
  const up = (p: Partial<Entry>) => setF((x) => ({ ...x, ...p }))
  const changed = JSON.stringify(f) !== JSON.stringify(e)
  const save = () => {
    if (!f.label.trim()) return s.setErr('Type a name.')
    if (!f.amount) return s.setErr('Type the amount.')
    if (paidOf(f) > f.amount) return s.setErr('More is already ' + (income ? 'received' : 'paid') + ' than this amount.')
    const { id: _id, ...row } = f // eslint-disable-line @typescript-eslint/no-unused-vars
    s.run(() => onSave({ ...row, auto: e.auto && f.amount === e.amount && f.label === e.label }))
  }
  const zero = (repeats: boolean) => {
    if (e.payments.length) return s.setErr('Remove its payments first.')
    const { id: _id, ...row } = e // eslint-disable-line @typescript-eslint/no-unused-vars
    s.run(() => onSave({ ...row, amount: 0, auto: false, repeats }))
  }
  if (skipped(e)) return <Sheet title={e.label} sub={'Left out of ' + monthLabel(e.month)} onClose={onClose} busy={s.busy} err={s.err} save="Put it back" onSave={() => s.run(onDelete)}><p className="mny-hint">Putting it back adds the usual amount again.</p></Sheet>
  return (
    <Sheet title={e.label} sub={catName(e.category) + ' · ' + monthLabel(e.month)} onClose={onClose} busy={s.busy} err={s.err} onSave={changed ? save : undefined} save="Save changes" more={
      <div className="mny-acts">
        {regular ? <button type="button" disabled={s.busy} onClick={() => zero(false)}>Leave out of {monthLabel(e.month)}</button>
          : keyed ? <><button type="button" disabled={s.busy} onClick={() => zero(true)}>Skip this month</button><button type="button" disabled={s.busy} onClick={() => zero(false)}>Stop from this month</button></>
            : <button type="button" disabled={s.busy} onClick={() => { if (confirm('Delete "' + e.label + '" from ' + monthLabel(e.month) + (e.payments.length ? ', with its payments' : '') + '?')) s.run(onDelete) }}>Delete</button>}
      </div>}>
      <Payments e={f} onRemove={(i) => up({ payments: f.payments.filter((_, x) => x !== i) })} />
      {!changed && leftOf(e) > 0 && <button type="button" className="btn mny-go" onClick={onPay}>{income ? 'Record payment received' : 'Record payment made'}</button>}
      <div className="fields">
        <label>Full amount (₹)<input type="number" min={0} step="any" inputMode="decimal" value={f.amount || ''} onChange={(x) => up({ amount: num(x.target.value) })} /></label>
        <label>Counts in<input type="month" value={f.month.slice(0, 7)} disabled={keyed} onChange={(x) => { if (x.target.value) up({ month: x.target.value + '-01' }) }} /></label>
      </div>
      {!regular && <><label>Name<input value={f.label} maxLength={200} onChange={(x) => up({ label: x.target.value })} /></label>
        {!e.person_id && !keyed && <label>Category<select value={f.category} onChange={(x) => up({ category: x.target.value })}>{(income ? INCOME_CATS : [...new Set([...OTHER_CATS.map(([k]) => k), e.category])]).map((c) => <option key={c} value={c}>{catName(c)}</option>)}</select></label>}
        {!e.person_id && <ClientPick label={income ? 'Client' : 'For a client (optional)'} none="No client" value={String(f.client_id ?? '')} clients={clients} onPick={(v) => up({ client_id: v ? Number(v) : null })} />}
        {!income && !e.person_id && <label className="sal-check"><input type="checkbox" checked={f.repeats} onChange={(x) => up({ repeats: x.target.checked })} /> Same every month</label>}</>}
      <label>Notes<textarea value={f.notes} maxLength={2000} onChange={(x) => up({ notes: x.target.value })} /></label>
      {regular && <p className="sub">This changes {monthLabel(e.month)} only. For every month, change {income ? "the client's fee" : 'their pay'} in Salaries &amp; clients.</p>}
    </Sheet>
  )
}

// ---------------------------------------------------------------- downloads

type Span = 'one' | '3' | '6' | '9' | '12' | 'year' | 'own'
/** PDF or spreadsheet of any month, the last 3 to 12, a financial year, or any months picked by hand. */
export function DownloadSheet({ entries, clients, month, now, onClose }: { entries: Entry[]; clients: Client[]; month: string; now: string; onClose: () => void }) {
  const april = (m: string) => +m.slice(0, 4) - (m.slice(5, 7) >= '04' ? 0 : 1)
  const [span, setSpan] = useState<Span>('one')
  const [one, setOne] = useState(month)
  const [year, setYear] = useState(april(now))
  const [from, setFrom] = useState(addMonths(now, -2))
  const [to, setTo] = useState(now)
  const [format, setFormat] = useState<'pdf' | 'csv' | 'ods'>('pdf')
  const [each, setEach] = useState(false)
  const s = useSave(onClose)
  const first = entries.reduce((m, e) => (e.month < m ? e.month : m), now)
  const run = (a: string, n: number) => Array.from({ length: n }, (_, i) => addMonths(a, i))
  const begin = [first, month, from].sort()[0]
  const [lo, hi] = from < to ? [from, to] : [to, from]
  const months = span === 'one' ? [one] : span === 'year' ? run(year + '-04-01', 12).filter((m) => m <= now) : span === 'own' ? run(lo, 120).filter((m) => m <= hi) : run(addMonths(now, 1 - +span), +span)
  const name = months.length === 1 ? monthLabel(months[0]) : span === 'year' ? 'April ' + year + ' to March ' + (year + 1) : monthLabel(months[0], true) + ' to ' + monthLabel(months[months.length - 1], true)
  const used = filled(entries, months).length
  // A plain list, because Safari and Firefox on a computer have no month picker.
  const end = entries.reduce((m, e) => (e.month > m ? e.month : m), now)
  const pick = (label: string, v: string, set: (m: string) => void) => <label>{label}<select value={v} onChange={(e) => set(e.target.value)}>{run(begin, 120).filter((m) => m <= end).reverse().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
  return (
    <Sheet title="Download" sub={name + (months.length > 1 ? ' · ' + used + (used === 1 ? ' month' : ' months') + ' with entries' : '')} onClose={onClose} busy={s.busy} err={s.err.replace('Not saved. ', '')} save={'Download ' + (format === 'pdf' ? 'PDF' : format === 'csv' ? 'CSV' : 'ODS') + (each && used > 1 ? 's' : '')}
      onSave={() => s.run(async () => (await import('./salaryExport')).toFile({ entries, clients }, { months, name }, format, each && months.length > 1))}>
      <Chips label="Which months" value={span} options={[['one', 'One month'], ['3', 'Last 3'], ['6', 'Last 6'], ['9', 'Last 9'], ['12', 'Last 12'], ['year', 'Full year'], ['own', 'Choose months']]} onPick={setSpan} />
      {span === 'one' && pick('Month', one, setOne)}
      {span === 'year' && <label>Financial year<select value={year} onChange={(e) => setYear(+e.target.value)}>{Array.from({ length: april(now) - april(first) + 1 }, (_, i) => april(now) - i).map((y) => <option key={y} value={y}>April {y} to March {y + 1}</option>)}</select></label>}
      {span === 'own' && <div className="fields">{pick('From', from, setFrom)}{pick('To', to, setTo)}</div>}
      <Chips label="File" value={format} options={[['pdf', 'PDF report'], ['csv', 'CSV for Excel'], ['ods', 'ODS']]} onPick={setFormat} />
      {months.length > 1 && <Chips label="As" value={each ? 1 : 0} options={[[0, 'One file for all'], [1, 'A file for each month']]} onPick={(v) => setEach(v === 1)} />}
      <p className="mny-hint">{each && months.length > 1 ? 'The files come together in one zip folder. Months with nothing in them are left out. ' : ''}{format === 'pdf' ? 'Has the totals, every client and what they paid, every person with advances, all expenses, and each payment with its date.' : format === 'csv' ? 'One line for every amount, with client, type, paid, left, advances and payment dates, then the totals.' : 'A spreadsheet with a summary, income, team pay and other expenses on separate pages.'}</p>
    </Sheet>
  )
}

// ---------------------------------------------------------------- a person, a client

/** Every month for one person or client: what was due, each payment, and what is left. */
function Months({ list, onPick }: { list: Entry[]; onPick: (e: Entry) => void }) {
  if (!list.length) return null
  return (
    <div className="mny-hist"><span>Month by month</span>
      {[...list].sort((a, b) => b.month.localeCompare(a.month) || b.id - a.id).slice(0, 24).map((e) => {
        const l = leftOf(e), p = paidOf(e)
        return <button key={e.id} type="button" onClick={() => onPick(e)}><span><b>{monthLabel(e.month, true)}{e.source_key ? '' : ' · ' + e.label.replace(/^[^:]*: /, '')}</b>
          <small>{skipped(e) ? 'Left out' : e.payments.length ? e.payments.map((x) => inr(x.amount) + ' on ' + dayText(x.on).replace(/ \d{4}$/, '') + (x.advance ? ' (advance)' : '')).join(', ') : e.kind === 'income' ? 'Nothing received yet' : 'Not paid yet'}</small></span>
          <span className="num">{inr(e.amount)}<small className={l && p ? 'late' : ''}>{!e.amount ? '' : !l ? '✓ Settled' : inr(l) + ' left'}</small></span></button>
      })}
    </div>
  )
}

export function PersonSheet({ id, start, entries, role, onClose, onSave, onDelete, onPick, onAdvance, onJob }: {
  id: number | null; start: PersonFields; entries: Entry[]; role: string; onClose: () => void; onSave: (f: PersonFields) => Promise<void>; onDelete?: () => Promise<void>; onPick: (e: Entry) => void; onAdvance: () => void; onJob: () => void
}) {
  const [f, setF] = useState<PersonFields>(start)
  const s = useSave(onClose)
  const up = (p: Partial<PersonFields>) => setF((x) => ({ ...x, ...p }))
  const pay = f.kind === 'Freelancer' ? 'Fixed amount every month (leave empty if paid per job)' : /intern/.test(f.kind) ? 'Monthly stipend' : 'Monthly salary'
  const dirty = id === null || JSON.stringify(f) !== JSON.stringify(start)
  const mine = entries.filter((e) => id !== null && e.person_id === id)
  return (
    <Sheet title={start.name || 'New person'} sub={role || (start.name ? '' : 'For freelancers and anyone without an account')} onClose={onClose} busy={s.busy} err={s.err} save="Save"
      onSave={dirty ? () => { if (!f.name.trim()) return s.setErr('Type a name.'); s.run(() => onSave(f)) } : undefined}
      more={onDelete && <div className="mny-acts"><button type="button" disabled={s.busy} onClick={() => { if (confirm('Remove ' + start.name + ' from team pay? Past months stay as they are.')) s.run(onDelete) }}>Remove from team pay</button></div>}>
      {id !== null && !dirty && <div className="mny-two">{start.monthly_pay ? <button type="button" className="btn" onClick={onAdvance}>Give advance</button> : null}<button type="button" className="btn ghost" onClick={onJob}>{start.kind === 'Freelancer' ? '+ Add a job' : '+ Bonus or extra'}</button></div>}
      {!start.profile_id && <label>Name<input value={f.name} maxLength={160} placeholder="Full name" onChange={(e) => up({ name: e.target.value })} /></label>}
      <Chips label="Works as" value={f.kind} options={PERSON_KINDS.map((k) => [k, k])} onPick={(k) => up({ kind: k })} />
      <Amount label={pay} auto={!start.monthly_pay && !!start.name} value={f.monthly_pay || 0} onChange={(n) => up({ monthly_pay: n || null })} />
      <Months list={mine} onPick={onPick} />
      <details className="mny-more"><summary>Start month, leaving and notes</summary>
        <label>Paid from<input type="month" value={f.start_month?.slice(0, 7) || ''} onChange={(e) => up({ start_month: e.target.value ? e.target.value + '-01' : null })} /></label>
        <label className="sal-check"><input type="checkbox" checked={f.active} onChange={(e) => up({ active: e.target.checked })} /> Still working with us (untick when they leave)</label>
        <label>Notes<textarea value={f.notes} maxLength={2000} onChange={(e) => up({ notes: e.target.value })} /></label></details>
    </Sheet>
  )
}

export function ClientSheet({ c, start, entries, offer, onClose, onSave, onPick, onWork, onOpen }: {
  c: Client | null; start: ClientFields; entries: Entry[]; offer: number | null; onClose: () => void; onSave: (f: ClientFields) => Promise<void>; onPick: (e: Entry) => void; onWork: () => void; onOpen: () => void
}) {
  const [f, setF] = useState<ClientFields>(start)
  const s = useSave(onClose)
  const up = (p: Partial<ClientFields>) => setF((x) => ({ ...x, ...p }))
  const dirty = !c || JSON.stringify(f) !== JSON.stringify(start)
  const all = entries.filter((e) => c && e.client_id === c.id), mine = all.filter((e) => e.kind === 'income'), costs = all.filter((e) => e.kind === 'expense' && e.amount > 0)
  return (
    <Sheet title={start.name || 'New client'} sub={c ? 'How they pay' : 'You can add phone, services and the rest later in Clients'} onClose={onClose} busy={s.busy} err={s.err} save="Save"
      onSave={dirty ? () => { if (!f.name.trim()) return s.setErr('Type a name.'); s.run(() => onSave(f)) } : undefined}
      more={c && <div className="mny-acts"><button type="button" onClick={onOpen}>Open their full details →</button></div>}>
      {c && !dirty && <button type="button" className="btn mny-go" onClick={onWork}>{f.billing === 'Monthly' ? '+ Add extra work' : '+ Add work or a payment'}</button>}
      {costs.length > 0 && <p className="mny-hint">Brought in {inr(sum(mine))}, and {inr(sum(costs))} was spent on their work. That leaves {(sum(mine) < sum(costs) ? '−' : '') + inr(Math.abs(sum(mine) - sum(costs)))}, before team pay.</p>}
      {!c && <label>Name<input value={f.name} maxLength={160} placeholder="Client or company" onChange={(e) => up({ name: e.target.value })} /></label>}
      <Chips label="Type of client" value={f.billing} options={BILLING.map((b) => [b, b])} onPick={(b) => up({ billing: b })} />
      <p className="sub">{f.billing === 'Monthly' ? 'Their fee is added every month by itself while they are Active.' : f.billing === 'On and off' ? 'Nothing is added by itself. Add work in the months they come back.' : 'One job. Add the full amount once, then record each part as it comes in.'}</p>
      {f.billing === 'Monthly' && <Amount label="Monthly fee" auto={!!c && !start.monthly_fee} value={f.monthly_fee || 0} onChange={(n) => up({ monthly_fee: n || null })} />}
      {f.billing === 'Monthly' && !!offer && offer !== f.monthly_fee && <div className="mny-chips"><button type="button" onClick={() => up({ monthly_fee: offer })}>Use {inr(offer)} from their proposal</button></div>}
      <Months list={mine} onPick={onPick} />
      <div className="fields"><label>Status<select value={f.status} onChange={(e) => up({ status: e.target.value })}>{CLIENT_STATUS.map((x) => <option key={x}>{x}</option>)}</select></label>
        {f.billing === 'Monthly' && <label>Fee starts<input type="date" value={f.start_date || ''} onChange={(e) => up({ start_date: e.target.value || null })} /></label>}</div>
    </Sheet>
  )
}
