// Business > Summary, at the bottom: closing months that are done, and who changed which figure.
import { useState } from 'react'
import { Empty } from './bits'
import { ago, toast } from './lib'
import { money, why, type SetBook } from './moneyBits'
import { addMonths, listChanges, monthName, moneyMode, saveLock, THIS_MONTH, type Book, type Change } from './moneyData'
import { useStore } from './store'

const WHAT: Record<string, string> = { team_pay: 'pay', business_projects: 'one-time work', business_invoices: 'invoice', business_fees: 'monthly fee', business_lock: 'closed months' }
const DID = { insert: 'Added', update: 'Changed', delete: 'Removed' }

function line(b: Book, c: Change): { what: string; name: string; amount: string } {
  const r = c.now_is || c.was || {}, was = c.was || {}
  const v = (x: Record<string, unknown>) => (x.amount === undefined ? null : Number(x.amount) - Number(x.gst || 0) || Number(x.waived || 0))
  const off = !Number(r.amount) && Number(r.waived) > 0
  const type = c.source === 'business_money' ? (r.type === 'cost' ? 'expense' : Number(r.amount) < 0 ? 'money paid back' : off ? 'amount not coming' : 'income') : r.kind === 'credit' ? 'credit note' : WHAT[c.source]
  const now = v(r), old = v(was)
  const more = c.action !== 'update' ? '' : r.status !== was.status ? String(r.status) : r.to_month !== was.to_month ? (r.to_month ? 'until ' + monthName(String(r.to_month).slice(0, 7), 'short') : 'continues') : ''
  return {
    what: DID[c.action] + ' ' + type,
    name: c.source === 'business_lock' ? (r.through ? 'Up to ' + monthName(String(r.through).slice(0, 7)) : 'All open') : String(r.number || r.person || (c.source === 'business_projects' ? r.client + ', ' + r.name : r.name) || b.clients.find((x) => x.id === r.client_id)?.name || ''),
    amount: [now !== null && (c.action === 'update' && old !== null && old !== now ? money(old) + ' to ' + money(now) : money(now)), more].filter(Boolean).join(', '),
  }
}

export default function Records({ book, setBook, month }: { book: Book; setBook: SetBook; month: string }) {
  const { members, me } = useStore()
  const [list, setList] = useState<Change[] | null>(null)
  const [busy, setBusy] = useState(false)
  // The month on screen, if it is over. On this month, the one before.
  const upTo = month && month < THIS_MONTH ? month : addMonths(THIS_MONTH, -1)
  async function close(through: string) {
    if (!confirm(through > book.locked ? 'Close ' + monthName(through) + ' and everything before it?\n\nNothing in those months can be changed until you reopen them.' : 'Reopen ' + (through ? 'the months after ' + monthName(through) : 'all months') + '?')) return
    setBusy(true)
    try { await saveLock(through); setBook((b) => ({ ...b, locked: through })); toast(through ? 'Closed up to ' + monthName(through) + '.' : 'All months are open.') } catch (e) { toast(why(e)) } finally { setBusy(false) }
  }
  const who = (id: string | null) => (id === me.id ? 'You' : members.find((x) => x.id === id)?.full_name || 'The app')
  return (
    <section className="panel sb-rec">
      <h2>Records</h2>
      <p className="mhint">{book.locked ? 'Closed up to ' + monthName(book.locked) + '. Those figures cannot be changed.' : 'Close a month once it is done, so its figures cannot change by mistake.'}</p>
      <div className="macts">
        {upTo > book.locked && <button type="button" className="mbtn" disabled={busy} onClick={() => close(upTo)}>Close {monthName(upTo)}</button>}
        {book.locked && <button type="button" className="mbtn quiet" disabled={busy} onClick={() => close(month && month <= book.locked ? addMonths(month, -1) : '')}>Reopen {month && month <= book.locked ? monthName(month) : 'all'}</button>}
        {moneyMode() === 'db' && <button type="button" className="mbtn quiet" aria-expanded={!!list} onClick={() => (list ? setList(null) : listChanges().then(setList).catch((e) => toast(why(e))))}>{list ? 'Hide history' : 'History'}</button>}
      </div>
      {list && !list.length && <Empty>No changes yet.</Empty>}
      {list?.map((c) => { const x = line(book, c); return (
        <div key={c.id} className="mrow"><div className="mrow-n"><b>{x.name || x.what}</b><small>{x.name ? x.what + ' · ' : ''}{who(c.by_id)} · {ago(Date.parse(c.at))}</small></div><span className="mval">{x.amount}</span></div>
      ) })}
    </section>
  )
}
