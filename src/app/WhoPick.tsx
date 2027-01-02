// Proposals > Client & details: choose who the proposal is for, from the leads and clients, or type a new name.
import { useEffect, useRef, useState } from 'react'
import { noContact, peopleList, personOf, type People, type Person } from './links'
import type { ProposalData } from './proposalData'

export function WhoPick({ d, people, open, setOpen, onPick, onCustom }: { d: ProposalData; people: People | null; open: boolean; setOpen: (v: boolean) => void; onPick: (p: Person) => void; onCustom: () => void }) {
  const [q, setQ] = useState('')
  const now = people ? personOf(d.who, people) : undefined, all = people ? peopleList(people) : []
  const k = q.trim().toLowerCase(), list = all.filter((p) => !k || [p.name, p.sub, p.email].join(' ').toLowerCase().includes(k))
  return (
    <div className="lk-pick" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) } }}>
      <span>Who is it for?</span>
      <button type="button" className="lk-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {now ? <><b>{now.name}</b><em className={now.kind === 'Lead' ? 'ld' : ''}>{now.kind}</em></> : <b>{d.client.trim() ? 'Not linked to a lead or client' : 'Choose a lead or client'}</b>}<i aria-hidden="true">▾</i>
      </button>
      {open && <div className="lk-list">
        {all.length > 6 && <input type="search" aria-label="Search leads and clients" placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} />}
        <div className="lk-opts">
          {!people && <p>Loading leads and clients…</p>}
          {list.map((p) => <button key={p.kind + p.id} type="button" aria-pressed={now?.kind === p.kind && now.id === p.id} onClick={() => { onPick(p); setQ('') }}><span><b>{p.name}</b>{p.sub && <small>{p.sub}</small>}</span><em className={p.kind === 'Lead' ? 'ld' : ''}>{p.kind}</em></button>)}
          {people && !list.length && <p>{all.length ? 'Nobody matches.' : 'No leads or clients yet.'}</p>}
        </div>
        <button type="button" className="lk-new" onClick={() => { onCustom(); setQ('') }}>+ Type a custom name</button>
      </div>}
    </div>
  )
}
export const contactFor = (p: Person) => ({ ...noContact(), phone: p.phone, email: p.email, address: p.address, gstin: p.gstin })

export type Answer = Person | 'new' | null
/** Before a new lead is added: someone with this phone, email or name is already there. */
export function TwinAsk({ name, twins, onAnswer }: { name: string; twins: Array<{ p: Person; why: string }>; onAnswer: (a: Answer) => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { box.current?.showModal() }, [])
  return (
    <dialog ref={box} className="lg-dlg lk-dlg" aria-label="Already in the tracker" onCancel={(e) => { e.preventDefault(); onAnswer(null) }}>
      <h3>{name} may already be here</h3>
      {twins.slice(0, 4).map(({ p, why }) => <button key={p.kind + p.id} type="button" className="btn" onClick={() => onAnswer(p)}>Use {p.name} ({p.kind.toLowerCase()}, {why})</button>)}
      <button type="button" className="btn ghost" onClick={() => onAnswer('new')}>Add as a new lead anyway</button>
      <button type="button" className="btn ghost" onClick={() => onAnswer(null)}>Go back without saving</button>
    </dialog>
  )
}
