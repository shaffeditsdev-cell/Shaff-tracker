// Every proposal, pro forma and final invoice of one lead or client, with the prices quoted,
// and the older ones that look like theirs, to link after a yes.
import { useEffect, useState } from 'react'
import { listBills, paidOf, r2, servicesOf, totals, type Bill } from './billData'
import { day } from './InvoiceDoc'
import { toast } from './lib'
import { linkBill, linkProposal, loadPeople, papersOf, peopleList, type People } from './links'
import { listProposals, periodDate, type Proposal } from './proposalData'
import { useStore } from './store'

const inr = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 })
const why = (e: unknown) => (e as Error)?.message || 'check your connection and try again.'
const per = (n: number, monthly: boolean) => inr(n) + (monthly ? '/month' : '')

/** Each service with the price of the client's pick, and the other prices that were on the page. */
function Quoted({ p }: { p: Proposal }) {
  const list = servicesOf(p.data)
  if (!list.length) return <span className="sub">No services ticked yet.</span>
  return <ul className="lk-q">{list.map((s) => {
    const o = s.options[s.picked], rest = s.options.filter((x) => x !== o && x.price !== null)
    return <li key={s.key}><span>{s.name}{o && s.key !== 'brand' && <em> · {o.name}</em>}</span><b>{o ? (o.price === null ? 'No price' : per(o.price, s.monthly)) : 'Not picked'}</b>
      {!!rest.length && <small>Also quoted: {rest.map((x) => x.name + ' ' + per(x.price!, s.monthly)).join(', ')}</small>}</li>
  })}</ul>
}
const quotedTotal = (p: Proposal) => {
  const on = servicesOf(p.data).filter((s) => s.options[s.picked]?.price), sum = (m: boolean) => r2(on.filter((s) => s.monthly === m).reduce((n, s) => n + s.options[s.picked].price!, 0))
  return [sum(true) && per(sum(true), true), sum(false) && inr(sum(false)) + ' one-time'].filter(Boolean).join(' + ')
}
const period = (p: Proposal) => (p.data.periodFrom ? periodDate(p.data.periodFrom) + ' – ' + periodDate(p.data.periodTo) : 'No period set')
const edited = (s: string) => day(s.slice(0, 10))

export default function Papers({ kind, id }: { kind: 'Lead' | 'Client'; id: number }) {
  const { set } = useStore()
  const [all, setAll] = useState<{ people: People; proposals: Proposal[]; bills: Bill[] } | null>(null)
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => {
    let on = true
    // Without 45_proposal_invoices.sql there are no invoices; the proposals still show.
    Promise.all([loadPeople(), listProposals(), listBills().catch(() => [] as Bill[])]).then(([people, proposals, bills]) => { if (on) setAll({ people, proposals, bills }) }, (e) => { if (on) setErr(why(e)) })
    return () => { on = false }
  }, [])
  if (err) return <section className="panel lk-sec"><h2>Proposals and invoices</h2><p className="empty" role="alert">Could not load them: {err}</p></section>
  if (!all) return <section className="panel lk-sec"><h2>Proposals and invoices</h2><p className="empty">Loading…</p></section>

  // A converted lead shows the same papers as the client it became.
  const list = peopleList(all.people), lead = all.people.leads.find((l) => l.id === id)
  const me = list.find((x) => x.kind === kind && x.id === id) || (kind === 'Lead' ? list.find((x) => x.kind === 'Client' && x.id === lead?.client_id) : undefined)
  if (!me) return null
  const { proposals, bills, maybeProposals, maybeBills } = papersOf(me, all.people, all.proposals, all.bills)
  const maybe = maybeProposals.length + maybeBills.length

  const go = (x: { propId: number | null; inv: string }) => { set({ tab: 'proposals', cliId: null, leadId: null, ...x }, true); window.scrollTo(0, 0) }
  async function link(ps: Proposal[], bs: Bill[]) {
    setBusy(true)
    let n = 0
    try {
      for (const p of ps) { const x = await linkProposal(p.id, me!.who); n++; if (x) setAll((a) => a && { ...a, proposals: a.proposals.map((y) => (y.id === x.id ? x : y)) }) }
      for (const b of bs) { const x = await linkBill(b, me!.who); n++; setAll((a) => a && { ...a, bills: a.bills.map((y) => (y.id === x.id ? x : y)) }) }
      toast(n === 1 ? 'Linked to ' + me!.name + '.' : n + ' linked to ' + me!.name + '.')
    } catch (e) { toast((n ? n + ' linked, the rest not: ' : 'Not linked: ') + why(e)) } finally { setBusy(false) }
  }

  const row = (b: Bill, pf: boolean) => {
    const was = pf && b.stage === 'final', data = was && b.pf_data ? b.pf_data : b.data, { total } = totals(data), paid = paidOf(b.payments), left = r2(total - paid)
    const note = was ? 'Converted to final invoice ' + b.number : b.status === 'cancelled' ? 'Cancelled' : left <= 0 ? 'Paid in full' : (paid ? inr(paid) + ' received, ' : '') + inr(left) + ' left'
    return <button key={(pf ? 'pf' : '') + b.id} type="button" className="cl-row" onClick={() => go({ propId: null, inv: was ? 'pf-' + b.id : String(b.id) })}>
      <span className="cl-row-t"><b>{pf ? b.pf_number : b.number}</b><span className="sub">{[(pf ? b.pf_date : b.issued) && day((pf ? b.pf_date : b.issued)!), note].filter(Boolean).join(' · ')}</span></span><b className="num">{inr(total)}</b></button>
  }
  const pfs = bills.filter((b) => b.pf_number), finals = bills.filter((b) => b.stage === 'final')
  return (
    <section className="panel lk-sec">
      <h2>Proposals and invoices</h2>
      {maybe > 0 && <div className="lk-maybe">
        <b>{maybe === 1 ? 'This looks like theirs' : 'These look like theirs'}</b>
        <p className="sub">Nothing is linked until you say so.</p>
        {maybeProposals.map(({ x, why: y }) => <div key={'p' + x.id}><span><b>{x.data.ref || 'Proposal'}</b> {x.client} <span className="sub">· {y}{quotedTotal(x) && ' · ' + quotedTotal(x)}</span></span><button type="button" className="btn ghost" disabled={busy} aria-label={'Link proposal ' + (x.data.ref || x.client)} onClick={() => link([x], [])}>Link</button></div>)}
        {maybeBills.map(({ x, why: y }) => <div key={'b' + x.id}><span><b>{x.number || x.pf_number}</b> {x.client} <span className="sub">· {y}</span></span><button type="button" className="btn ghost" disabled={busy} aria-label={'Link invoice ' + (x.number || x.pf_number)} onClick={() => link([], [x])}>Link</button></div>)}
        {maybe > 1 && <button type="button" className="btn" disabled={busy} onClick={() => link(maybeProposals.map((m) => m.x), maybeBills.map((m) => m.x))}>{busy ? 'Linking…' : 'Link all ' + maybe}</button>}
      </div>}
      <h3>Proposals <span className="sub">{proposals.length}</span></h3>
      {proposals.length ? <div className="cl-rows">{proposals.map((p) => (
        <button key={p.id} type="button" className="cl-row lk-p" onClick={() => go({ propId: p.id, inv: '' })}>
          <span className="lk-h"><span className="cl-row-t"><b>{p.data.ref || p.client}</b><span className="sub">{period(p)} · edited {edited(p.updated_at)}</span></span><b className="num">{quotedTotal(p)}</b></span>
          <Quoted p={p} />
        </button>))}</div> : <p className="empty">No proposals yet.</p>}
      {(kind === 'Client' || pfs.length > 0) && <><h3>Pro forma invoices <span className="sub">{pfs.length}</span></h3>
        {pfs.length ? <div className="cl-rows">{pfs.map((b) => row(b, true))}</div> : <p className="empty">None yet.</p>}</>}
      {(kind === 'Client' || finals.length > 0) && <><h3>Final invoices <span className="sub">{finals.length}</span></h3>
        {finals.length ? <div className="cl-rows">{finals.map((b) => row(b, false))}</div> : <p className="empty">None yet.</p>}</>}
      {proposals.length > 0 && <p className="sub">Prices are before GST on proposals, and with GST on invoices.</p>}
    </section>
  )
}
