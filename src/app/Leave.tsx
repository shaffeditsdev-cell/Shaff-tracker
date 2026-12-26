// Leave: teammates apply (dates, type, reason); the Founder's owner account approves or denies.
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import * as api from '../supa'
import { LEAVE_TYPES, type LeaveRow, type LeaveType } from '../supa'
import { ymd } from './attendanceData'
import AttTabs from './AttTabs'
import { ago, burstAt, toast } from './lib'
import { useStore } from './store'

export const LEAVE_COLOR: Record<LeaveType, string> = { Planned: '#8e9cff', Unplanned: '#ffb547', Sick: '#ff7ac6' }
const TYPE_HELP: Record<LeaveType, string> = {
  Planned: 'Booked ahead: holidays, family events, appointments.',
  Unplanned: 'Something came up at short notice.',
  Sick: 'You are unwell and cannot work.',
}

/** Working days in a range (Sundays are off anyway). */
export function leaveDays(start: string, end: string): number {
  let n = 0
  for (let d = new Date(start + 'T00:00'); ymd(d) <= end; d.setDate(d.getDate() + 1)) if (d.getDay() !== 0) n++
  return n
}
export const fmtDay = (s: string) => new Date(s + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
export const fmtRange = (a: string, b: string) => (a === b ? fmtDay(a) : fmtDay(a) + ' – ' + fmtDay(b))
const errText = (e: unknown) => {
  const m = String((e as Error)?.message || '')
  if (/leave_requests|schema cache|does not exist|request_leave/i.test(m) && !/already|past|Founder|^Only/i.test(m)) return 'Leave is not switched on yet. Ask the Web Developer to run supabase/08_leave.sql.'
  if (/already have leave/i.test(m)) return (/^They/.test(m) ? 'They' : 'You') + ' already have leave on some of these dates.'
  if (/^This leave has started/.test(m)) return m + '.'
  if (/too far in the past/i.test(m)) return 'The start date is too far in the past.'
  if (/already decided/i.test(m)) return 'This request was already decided or withdrawn.'
  return 'Could not send it. Check your connection and try again.'
}

export function StatusChip({ s }: { s: LeaveRow['status'] }) {
  return <span className={'lv-chip ' + s.toLowerCase()}>{s === 'Pending' ? 'Waiting for approval' : s}</span>
}

/** Approved working days that fall in a year (leave over New Year counts in both). */
function daysInYear(rows: LeaveRow[], year: string): number {
  const a = year + '-01-01', b = year + '-12-31'
  return rows.filter((r) => r.status === 'Approved' && r.start_date <= b && r.end_date >= a)
    .reduce((n, r) => n + leaveDays(r.start_date < a ? a : r.start_date, r.end_date > b ? b : r.end_date), 0)
}
/** Leave days allowed a year, or null when the Founder has not set a number. */
function useAllowed() {
  const { leaveTick } = useStore()
  const [n, setN] = useState<number | null>(null)
  useEffect(() => { api.leaveDaysAllowed().then(setN).catch(() => {}) }, [leaveTick])
  return n
}
/** Founder: how many leave days a year. Used only to show who is over; nothing is blocked. */
function AllowedDays() {
  const { leaveChanged } = useStore()
  const now = useAllowed()
  const [v, setV] = useState<string | null>(null)
  async function save() {
    if (v === null || v === (now === null ? '' : String(now))) { setV(null); return }
    try { await api.setLeaveDaysAllowed(v === '' ? null : Math.min(365, Math.max(0, Math.round(+v)))); toast('Saved.'); leaveChanged() } catch { toast('Could not save it. The database step 30_loophole_fixes.sql may still be needed.') }
    setV(null)
  }
  return <label className="sub lv-allow">Leave days a year <input type="number" min={0} max={365} inputMode="numeric" placeholder="Not set" value={v ?? now ?? ''} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
}

function useLeave(opts: { userId?: string }) {
  const { leaveTick } = useStore()
  const [rows, setRows] = useState<LeaveRow[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    api.listLeave(opts).then((r) => { if (live) { setRows(r); setErr('') } })
      .catch((e) => { if (live) setErr(/leave_requests|schema cache|does not exist/i.test(String(e?.message)) ? 'setup' : 'load') })
    return () => { live = false }
  }, [opts.userId, leaveTick]) // eslint-disable-line react-hooks/exhaustive-deps
  return { rows, err }
}

const Setup = () => <section className="panel"><h2>Leave is not switched on yet</h2><p className="sub">Run <b>supabase/08_leave.sql</b> in the Supabase SQL Editor.</p></section>

/** Teammates: apply for leave and see your requests. */
export function ApplyLeave() {
  const { me, leaveChanged } = useStore()
  const { rows, err } = useLeave({ userId: me.id })
  const today = ymd(new Date())
  const [type, setType] = useState<LeaveType>('Planned')
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState(today)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)
  const days = end >= start ? leaveDays(start, end) : 0
  const short = reason.trim().length < 10
  // Planned leave is asked for ahead; sick and unplanned leave can be entered up to a week later.
  const earliest = type === 'Planned' ? today : ymd(new Date(Date.now() - 7 * 864e5))
  const allowed = useAllowed()
  if (err === 'setup') return <Setup />

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setTried(true)
    if (short || end < start || busy) return
    if (start < earliest) { toast(type === 'Planned' ? 'Planned leave has to start today or later. For a day already taken, pick Unplanned or Sick.' : 'Leave can be entered up to 7 days after it starts. Ask the Founder about older days.'); return }
    setBusy(true)
    const btn = (e.currentTarget.querySelector('button[type=submit]') as HTMLElement) || undefined
    try {
      await api.requestLeave(type, start, end, reason)
      toast('Leave request sent to the Founder for approval.')
      if (btn) burstAt(btn)
      setReason(''); setTried(false); setStart(today); setEnd(today)
      leaveChanged()
    } catch (x) { toast(errText(x)) } finally { setBusy(false) }
  }

  async function cancel(r: LeaveRow) {
    try { await api.cancelLeave(r.id); toast('Request withdrawn.'); leaveChanged() } catch (x) { toast(errText(x)) }
  }

  const mine = rows || []
  const upcoming = mine.filter((r) => r.status === 'Approved' && r.end_date >= today)
  const takenThisYear = daysInYear(mine, today.slice(0, 4))

  return (
    <>
      <section className="panel leave-form">
        <h2>Apply for leave</h2>
        <p className="sub">The Founder approves every request. You will see the decision here.</p>
        <form onSubmit={submit} noValidate>
          <div className="lv-types" role="radiogroup" aria-label="Type of leave">
            {LEAVE_TYPES.map((t) => (
              <button type="button" key={t} role="radio" aria-checked={type === t} className={'lv-type' + (type === t ? ' on' : '')} style={{ ['--lc' as string]: LEAVE_COLOR[t] }} onClick={() => setType(t)}>
                {type === t && <motion.span layoutId="lv-type" className="lv-type-bg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                <b>{t} leave</b><span>{TYPE_HELP[t]}</span>
              </button>
            ))}
          </div>
          <label className="lv-sel">Type of leave
            <select value={type} onChange={(e) => setType(e.target.value as LeaveType)}>{LEAVE_TYPES.map((t) => <option key={t} value={t}>{t} leave</option>)}</select>
          </label>
          <div className="lv-dates">
            <label>From<input type="date" value={start} min={earliest} onChange={(e) => { setStart(e.target.value); if (e.target.value > end) setEnd(e.target.value) }} required /></label>
            <label>To<input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} required /></label>
            <div className="lv-count"><b className="num">{days}</b> working day{days === 1 ? '' : 's'}<span className="sub">{end >= start ? fmtRange(start, end) : 'Check the dates'}</span></div>
          </div>
          <label>Reason
            <textarea value={reason} maxLength={2000} placeholder={type === 'Sick' ? 'e.g. Fever since last night, doctor advised two days of rest.' : type === 'Planned' ? 'e.g. Sister’s wedding in Kochi. I will finish the festive reels before I leave.' : 'e.g. Family emergency, I need to travel home today.'}
              onChange={(e) => setReason(e.target.value)} aria-invalid={tried && short} />
            <span className={'sub' + (tried && short ? ' bad' : '')}>{tried && short ? 'Please explain a little more (at least 10 characters).' : 'Explain why, and anything the team should know while you are away.'}</span>
          </label>
          <button type="submit" className="btn lv-submit" disabled={busy}>{busy ? 'Sending…' : 'Send for approval'}</button>
        </form>
      </section>

      <section className="panel">
        <div className="cal-head"><h2>My requests</h2><span className="sub"><b className="num">{takenThisYear}</b>{allowed !== null ? ' of ' + allowed : ''} day{(allowed ?? takenThisYear) === 1 ? '' : 's'} of approved leave this year{upcoming.length ? ' · next: ' + fmtDay(upcoming[upcoming.length - 1].start_date) : ''}</span></div>
        {!rows && !err ? <p className="empty">Loading…</p> : err ? <p className="empty">Could not load your requests. Check your connection.</p> : !mine.length ? <p className="empty">No leave requests yet.</p> : (
          <div className="lv-list">
            <AnimatePresence initial={false}>
              {mine.map((r) => (
                <motion.div layout key={r.id} className="lv-item" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ ['--lc' as string]: LEAVE_COLOR[r.leave_type] }}>
                  <div className="lv-top"><b>{r.leave_type} leave</b><StatusChip s={r.status} /></div>
                  <div className="lv-when">{fmtRange(r.start_date, r.end_date)} · <span className="num">{leaveDays(r.start_date, r.end_date)}</span> day{leaveDays(r.start_date, r.end_date) === 1 ? '' : 's'}</div>
                  <p className="lv-reason">{r.reason}</p>
                  {r.decision_note && <p className="lv-note"><b>Founder:</b> {r.decision_note}</p>}
                  <div className="lv-foot"><span className="sub">Sent {ago(Date.parse(r.created_at))}{r.decided_at ? ' · decided ' + ago(Date.parse(r.decided_at)) : ''}</span>
                    {(r.status === 'Pending' || (r.status === 'Approved' && r.start_date > today)) && <button className="go" onClick={() => cancel(r)}>Withdraw</button>}</div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </section>
    </>
  )
}

/** Founder (owner accounts): approve or deny requests. */
export function LeaveRequests() {
  const { members, leaveChanged, syncSoon } = useStore()
  const { rows, err } = useLeave({})
  const [tab, setTab] = useState<'Pending' | 'Approved' | 'Denied' | 'all'>('Pending')
  const [note, setNote] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(0)
  const [denyOpen, setDenyOpen] = useState(0)
  const [change, setChange] = useState(0) // a decided request being changed
  const allowed = useAllowed()
  const nameOf = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
  if (err === 'setup') return <Setup />
  const all = (rows || []).filter((r) => r.status !== 'Cancelled')
  const list = (tab === 'all' ? all : all.filter((r) => r.status === tab))
    .sort((a, b) => (tab === 'Pending' ? a.start_date.localeCompare(b.start_date) : b.start_date.localeCompare(a.start_date)))
  const count = (s: string) => all.filter((r) => r.status === s).length

  async function decide(r: LeaveRow, ok: boolean, el?: HTMLElement) {
    setBusy(r.id)
    try {
      await api.decideLeave(r.id, ok, note[r.id] || '')
      syncSoon('leave', r.id, 0)
      toast(ok ? 'Leave approved. It now shows on their calendar.' : 'Leave denied.')
      if (ok && el) burstAt(el)
      setDenyOpen(0); setChange(0)
      leaveChanged()
    } catch (x) { toast(errText(x)) } finally { setBusy(0) }
  }
  /** Others already off on any of these dates. */
  const overlap = (r: LeaveRow) => all.filter((o) => o.id !== r.id && o.status === 'Approved' && o.start_date <= r.end_date && o.end_date >= r.start_date)
    .map((o) => nameOf.get(o.user_id)?.full_name).filter(Boolean)

  return (
    <section className="panel">
      <AttTabs />
      <div className="cal-head">
        <h2>Leave requests</h2>
        <div className="seg2" role="group" aria-label="Show">
          {([['Pending', 'Waiting'], ['Approved', 'Approved'], ['Denied', 'Denied'], ['all', 'All']] as const).map(([k, l]) => (
            <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{tab === k && <motion.span layoutId="lr-tab" className="seg2-pill" />}<span>{l}{k !== 'all' && count(k) ? ' ' + count(k) : ''}</span></button>
          ))}
        </div>
      </div>
      <AllowedDays />
      {!rows && !err ? <p className="empty">Loading…</p> : err ? <p className="empty">Could not load requests. Check your connection.</p> : !list.length ? (
        <p className="empty">{tab === 'Pending' ? 'No requests waiting. All caught up.' : 'Nothing here yet.'}</p>
      ) : (
        <div className="lv-list">
          <AnimatePresence initial={false}>
            {list.map((r) => {
              const p = nameOf.get(r.user_id)
              const n = leaveDays(r.start_date, r.end_date)
              const also = overlap(r)
              const year = r.start_date.slice(0, 4)
              const taken = daysInYear(all.filter((o) => o.user_id === r.user_id && o.id !== r.id), year)
              const over = allowed !== null && taken + n > allowed
              return (
                <motion.div layout key={r.id} className="lv-item req" style={{ ['--lc' as string]: LEAVE_COLOR[r.leave_type] }}
                  initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40 }}>
                  <div className="lv-top">
                    <span className="lv-who"><span className="act-av">{(p?.full_name || '?').charAt(0).toUpperCase()}</span><span><b>{p?.full_name || 'Former member'}</b><span className="sub">{p?.role_title}</span></span></span>
                    <StatusChip s={r.status} />
                  </div>
                  <div className="lv-when"><span className="lv-tag">{r.leave_type}</span> {fmtRange(r.start_date, r.end_date)} · <b className="num">{n}</b> day{n === 1 ? '' : 's'}</div>
                  <p className="lv-reason">{r.reason}</p>
                  {r.status === 'Pending' && <p className={over ? 'lv-warn' : 'sub'}>{taken}{allowed !== null ? ' of ' + allowed : ''} days already taken in {year}{over ? '. This goes over the yearly limit.' : '.'}</p>}
                  {also.length > 0 && r.status === 'Pending' && <p className="lv-warn">Also off on these dates: {also.join(', ')}</p>}
                  {r.decision_note && r.status !== 'Pending' && <p className="lv-note"><b>Your note:</b> {r.decision_note}</p>}
                  <div className="lv-foot"><span className="sub">Sent {ago(Date.parse(r.created_at))}</span>{r.status !== 'Pending' && change !== r.id && <button className="go" onClick={() => { setChange(r.id); setDenyOpen(0) }}>Change</button>}</div>
                  {(r.status === 'Pending' || change === r.id) && (
                    <>
                      <AnimatePresence>
                        {denyOpen === r.id && (
                          <motion.label initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="lv-notein">
                            Note for {p?.full_name?.split(' ')[0] || 'them'} (optional)
                            <input value={note[r.id] || ''} maxLength={500} placeholder="e.g. We have a shoot that week, can you move it?" onChange={(e) => setNote({ ...note, [r.id]: e.target.value })} />
                          </motion.label>
                        )}
                      </AnimatePresence>
                      <div className="lv-acts">
                        {r.status === 'Denied' ? <button className="btn ghost" onClick={() => setChange(0)}>Keep denied</button> : denyOpen === r.id
                          ? <button className="btn ghost danger" disabled={busy === r.id} onClick={() => decide(r, false)}>Confirm deny</button>
                          : <button className="btn ghost danger" disabled={busy === r.id} onClick={() => setDenyOpen(r.id)}>Deny</button>}
                        {r.status === 'Approved' ? <button className="btn" onClick={() => setChange(0)}>Keep approved</button>
                          : <button className="btn" disabled={busy === r.id} onClick={(e) => decide(r, true, e.currentTarget)}>Approve</button>}
                      </div>
                    </>
                  )}
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
      )}
    </section>
  )
}
