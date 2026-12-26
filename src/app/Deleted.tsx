// Team > Activity: things that were deleted, and a button to put them back (30_loophole_fixes.sql).
import { useEffect, useState } from 'react'
import * as api from '../supa'
import { ago, toast } from './lib'
import { useStore } from './store'

const KIND: Record<string, string> = {
  tasks: 'Task', content_entries: 'Idea or copy', proposals: 'Proposal', clients: 'Client', leads: 'Lead', hr_documents: 'HR letter',
  team_pay: 'Pay', business_money: 'Payment or expense', business_projects: 'Project', business_invoices: 'Invoice',
}

export default function Deleted() {
  const { members, loadTasks, loadContent } = useStore()
  const [rows, setRows] = useState<api.DeletedItem[] | null>(null)
  const [busy, setBusy] = useState(0)
  useEffect(() => { api.listDeleted().then(setRows).catch(() => {}) }, [])
  if (!rows) return null
  async function back(d: api.DeletedItem) {
    setBusy(d.id)
    try {
      await api.restoreDeleted(d.id)
      setRows((l) => (l || []).filter((x) => x.id !== d.id))
      toast((d.title || KIND[d.source] || 'It') + ' is back.')
      if (d.source === 'tasks') loadTasks()
      if (d.source === 'content_entries') loadContent()
    } catch (e) {
      const m = String((e as Error)?.message || '')
      toast(/duplicate key/i.test(m) ? 'Something with the same name or number exists now, so it was not put back.' : 'Could not put it back. Try again.')
    } finally { setBusy(0) }
  }
  return (
    <section className="panel members">
      <h2>Recently deleted</h2>
      {!rows.length ? <p className="empty">Nothing deleted. Anything the team deletes is kept here.</p> : rows.map((d) => (
        <div className="mem" key={d.id}>
          <div className="mi">
            <div className="t">{d.title || 'Untitled'}</div>
            <div className="sub">{KIND[d.source] || d.source} · deleted by {members.find((m) => m.id === d.deleted_by)?.full_name || 'someone'} {ago(Date.parse(d.deleted_at))}</div>
          </div>
          <div className="ma"><button className="btn ghost" disabled={busy === d.id} onClick={() => back(d)}>Put back</button></div>
        </div>
      ))}
    </section>
  )
}
