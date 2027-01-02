// Tasks > Archive: every completed task, idea and copy the person can see, newest first, grouped by the month it was finished.
// Nothing is moved or deleted: completed work only leaves the boards, so opening it here shows everything it had.
import { useLayoutEffect, useMemo, useState } from 'react'
import ClientLogo from './ClientLogo'
import { clientKey } from './clientData'
import { useItems, type Item } from './items'
import { joinNames } from './lib'
import { NO_CLIENT } from './nav'
import { useStore } from './store'

const NONE = { q: '', client: '', person: '', type: '', time: '' }
const PAGE = 60
/** Kept while a task is open, so Back returns to the same list. */
let kept = { ...NONE, shown: PAGE, y: 0 }
/** Open the archive on one client's work (from that client's board). */
export const archiveFor = (client: string) => { kept = { ...NONE, client, shown: PAGE, y: 0 } }

const TIMES: Array<[string, string]> = [['30', 'Last 30 days'], ['90', 'Last 3 months'], ['365', 'Last 12 months'], ['old', 'Older than a year']]
const inTime = (end: number | null, time: string) => !time || (end !== null && (time === 'old' ? Date.now() - end > 365 * 864e5 : Date.now() - end <= +time * 864e5))
const monthOf = (end: number | null) => (end === null ? 'Date not known' : new Date(end).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }))
const dayOf = (end: number) => new Date(end).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export default function Archive() {
  const { tasks, set, assigner } = useStore()
  const items = useItems(false, true)
  const [f, setF] = useState(kept)
  useLayoutEffect(() => { if (kept.y) window.scrollTo(0, kept.y) }, []) // back from a task: where the list was
  const change = (p: Partial<typeof kept>) => { kept = { ...f, shown: PAGE, ...p }; setF(kept) }

  const done = useMemo(() => items.filter((x) => x.done && x.label !== 'To be uploaded').sort((a, b) => (b.end ?? 0) - (a.end ?? 0) || b.id - a.id), [items])
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])
  /** Deleted before the archive existed: only the name, client, people and dates are left. */
  const lost = (x: Item) => x.kind === 'task' && !byId.has(x.id)

  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const list = done.filter((x) => {
    if ((f.client && clientKey(x.client) !== (f.client === NO_CLIENT ? '' : clientKey(f.client))) || (f.person && !x.people.includes(f.person)) || (f.type && x.type !== f.type) || !inTime(x.end, f.time)) return false
    if (!words.length) return true
    const t = x.kind === 'task' ? byId.get(x.id) : undefined
    const text = [x.title, x.client, x.type, ...x.people, ...x.roles, t?.notes, ...(t?.comments.map((c) => c.text) || [])].join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  })
  const names = (l: string[]) => [...new Set(l.filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const clients = [...new Map(done.filter((x) => x.client.trim()).map((x) => [clientKey(x.client), x.client.trim()])).values()].sort((a, b) => a.localeCompare(b))
  if (f.client && f.client !== NO_CLIENT && !clients.some((c) => clientKey(c) === clientKey(f.client))) clients.push(f.client)
  const filtering = !!(f.q || f.client || f.person || f.type || f.time)

  function open(x: Item) {
    kept = { ...f, y: window.scrollY }
    if (x.kind === 'task') set({ taskEdit: x.id, delArm: false, from: null }, true)
    else set({ tab: 'content', editId: x.id, cDiv: x.kind, cClient: x.client || NO_CLIENT, delArm: false, from: 'tasks' }, true)
    window.scrollTo(0, 0)
  }
  const pick = (k: 'client' | 'person' | 'type' | 'time', name: string, first: string, opts: Array<[string, string]>) => (
    <select aria-label={name} value={f[k]} className={f[k] ? 'set' : undefined} onChange={(e) => change({ [k]: e.target.value })}>
      <option value="">{first}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  )
  const same = (l: string[]): Array<[string, string]> => l.map((x) => [x, x])

  const shown = list.slice(0, f.shown)
  const months: Array<[string, Item[]]> = []
  for (const x of shown) { const m = monthOf(x.end); if (months.at(-1)?.[0] === m) months.at(-1)![1].push(x); else months.push([m, [x]]) }
  const total = new Map<string, number>()
  for (const x of list) total.set(monthOf(x.end), (total.get(monthOf(x.end)) || 0) + 1)

  return (
    <div className="tb ar">
      <p className="ar-intro">Completed work is kept here with its notes, comments and files. Open a task to see it or to reopen it.</p>
      <div className="tb-row"><input id="arq" type="search" className="tb-q" placeholder="Search names, notes and comments" aria-label="Search the archive" value={f.q} onChange={(e) => change({ q: e.target.value })} /></div>
      <div className={'tb-filters' + (assigner ? '' : ' three')}>
        {pick('client', 'Client', 'All clients', [...same(clients), ...(done.some((x) => !x.client.trim()) ? [[NO_CLIENT, 'No client'] as [string, string]] : [])])}
        {assigner && pick('person', 'Person', 'Everyone', same(names(done.flatMap((x) => x.people))))}
        {pick('type', 'Type of work', 'All work', same(names(done.map((x) => x.type))))}
        {pick('time', 'When it was completed', 'Any time', TIMES)}
      </div>
      <div className="tb-row">
        <span className="tb-n" role="status">{list.length} completed</span>
        {filtering && <button type="button" className="btn ghost" onClick={() => change(NONE)}>Clear filters</button>}
      </div>
      {months.map(([m, l]) => (
        <section key={m} className="ar-m">
          <h2>{m}<small>{total.get(m)}</small></h2>
          <ul>{l.map((x) => {
            const body = <>
              <ClientLogo name={x.client || 'No client'} />
              <span className="ar-t"><b>{x.title}</b><small>{[x.client || 'No client', x.type, joinNames(x.people)].filter(Boolean).join(' · ')}</small>{lost(x) && <small>Notes and comments were deleted before the archive existed.</small>}</span>
              <span className="ar-d">{x.end !== null && dayOf(x.end)}</span>
            </>
            return <li key={x.key}>{lost(x) ? <div className="ar-row">{body}</div> : <button type="button" className="ar-row" onClick={() => open(x)}>{body}</button>}</li>
          })}</ul>
        </section>
      ))}
      {list.length > shown.length && <button type="button" className="btn ghost" onClick={() => change({ shown: f.shown + PAGE })}>Show {Math.min(PAGE, list.length - shown.length)} more</button>}
      {!list.length && <p className="tb-none">{filtering ? 'Nothing matches. Try another word or clear the filters.' : 'Nothing here yet. Tasks appear here as soon as they are completed.'}</p>}
    </div>
  )
}
