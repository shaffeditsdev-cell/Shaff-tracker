// Proposals (Founder and Developer): client proposals built from the Shaff Edits template.
// The side panel holds every editable part; the preview beside it is the PDF, page by page.
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import '../styles/proposals.css'
import '../styles/invoice.css'
import { listBills, type Bill } from './billData'
import { addLead, blankLead } from './leadData'
import { loadPeople, matches, noContact, personOf, sameName, type People, type Person } from './links'
import { contactFor, TwinAsk, WhoPick, type Answer } from './WhoPick'
import { SaveToDrive } from './Drive'
import { nextCode, pdfName } from './docCode'
import { toast } from './lib'
import { PAGE_H, PAGE_W, pagesPdf } from './pagePdf'
import {
  brandTotal, createProposal, DEFAULT_LOOK, deleteProposal, listProposals, logoFromFile, money, copyService, newService, OWN_IDEAS, OWN_INTRO, ownPage, ownPageIn, PAGE_MODES, PAGES, periodDate, saveProposal, servicePages, SERVICES, withBilling, storageMode, taglineFor, taglineIsAuto, template, unifiedPages, autoTagline,
  autoStrategyIntro, autoStrategyTitle, autoCoreText, autoCoreWord, coreTextFor, coreTextIsAuto, coreWordFor, coreWordIsAuto, pillarsAreAuto, pillarsFor, strategyIntroFor, strategyIntroIsAuto, strategyTitleFor, strategyTitleIsAuto,
  newBlock, newCustomPage, uid, WORDS,
  type Bg, type Billing, type OwnPage, type OwnService, type Block, type BlockType, type BrandBlock, type BrandItem, type CustomPage, type Item, type PageKey, type Plan, type PlanBlock, type PlanKey, type PageMode, type ProcessPage, type Proposal, type ProposalData, type ProposalLook, type ScopePage, type ServiceKey, type Words,
} from './proposalData'
import { useStore } from './store'
import ClientLogo from './ClientLogo'

const Invoices = lazy(() => import('./Invoices'))

const BASE = import.meta.env.BASE_URL
const LOGO_W = BASE + 'proposal/shaffedits-white.png'

function nextPeriod(): [string, string] {
  const d = new Date()
  const from = new Date(d.getFullYear(), d.getMonth() + 1, 1)
  const to = new Date(d.getFullYear(), d.getMonth() + 4, 0)
  const f = (x: Date) => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0')
  return [f(from), f(to)]
}
const CODE = 'SE-PRO'
const pdfTitle = (d: ProposalData) => pdfName('Proposal', d.client, d.ref, 'Client Name')
/** The proposal's own colours, read by the page styles. */
const lookVars = (d: ProposalData) => ({ '--pg-dark': d.look.dark, '--pg-lime': d.look.lime, '--pg-blue': d.look.blue }) as CSSProperties
const ago = (s: string) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default function Proposals() {
  const { ui, set } = useStore()
  const [list, setList] = useState<Proposal[] | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    listProposals().then(setList).catch((e) => { setErr(e?.message || 'Could not load proposals.'); setList([]) })
  }, [])

  // For the invoice buttons: which proposals already have a pro forma or final invoice. The Invoices page reports any error itself.
  const [bills, setBills] = useState<Bill[]>([])
  useEffect(() => { if (!ui.inv) listBills().then(setBills).catch(() => {}) }, [ui.inv])
  const billOf = (id: number) => bills.find((b) => b.proposal_id === id && b.status === 'open')
  const invoice = (inv: string) => { set({ inv, propId: null }, true); window.scrollTo(0, 0) }

  const open = (id: number | null) => { set({ propId: id }, true); window.scrollTo(0, 0) }

  if (!list) return <p className="note">Loading proposals…</p>
  if (ui.inv) return <Suspense fallback={<p className="note">Opening invoices…</p>}><Invoices at={ui.inv} proposals={list} onLinked={(np) => setList((l) => (l || []).map((x) => (x.id === np.id ? np : x)))} go={invoice} onProposal={(id) => { set({ inv: '', propId: id }, true); window.scrollTo(0, 0) }} /></Suspense>
  if (ui.propId !== null) {
    const p = list.find((x) => x.id === ui.propId)
    if (!p) return (
      <div className="acts"><p className="note">This proposal was not found. It may have been deleted.</p>
        <button className="btn ghost" onClick={() => open(null)}>← All proposals</button></div>
    )
    return (
      <Editor
        key={p.id}
        p={p}
        codes={list.filter((x) => x.id !== p.id).map((x) => x.data.ref)}
        used={list.filter((x) => x.id !== p.id).flatMap((x) => x.data.own)}
        bill={billOf(p.id)}
        onInvoice={invoice}
        onBack={() => open(null)}
        onSaved={(np) => setList((l) => (l || []).map((x) => (x.id === np.id ? np : x)))}
        onDeleted={() => { setList((l) => (l || []).filter((x) => x.id !== p.id)); open(null) }}
      />
    )
  }

  async function add(from?: Proposal) {
    try {
      let d: ProposalData
      if (from) d = { ...structuredClone(from.data), client: from.data.client ? from.data.client + ' (copy)' : '', who: undefined, to: undefined }
      else { d = template(); [d.periodFrom, d.periodTo] = nextPeriod() }
      // look again first: someone else may have used the next code since this page was opened
      const now = await listProposals()
      d.ref = nextCode(now.map((x) => x.data.ref), CODE)
      const p = await createProposal(d)
      setList([p, ...now])
      open(p.id)
    } catch (e) { toast('Could not create it: ' + ((e as Error)?.message || 'try again.')) }
  }

  async function remove(p: Proposal) {
    if (!confirm('Delete the proposal for ' + (p.client || 'Untitled proposal') + '?\n\nThis cannot be undone.' + (bills.some((b) => b.proposal_id === p.id) ? ' Its invoices stay under Invoices.' : ''))) return
    try {
      await deleteProposal(p.id)
      setList((l) => (l || []).filter((x) => x.id !== p.id))
      toast('Proposal deleted.')
    } catch { toast('Could not delete it. Check your connection and try again.') }
  }

  return (
    <div className="pp-list">
      <div className="iv-tabs" role="group" aria-label="Show">
        <button type="button" aria-pressed>Proposals</button>
        <button type="button" aria-pressed={false} onClick={() => invoice('list')}>Invoices</button>
      </div>
      <div className="pp-list-head">
        <div>
          <h2>Client proposals</h2>
          <p>Start from the Shaff Edits monthly proposal, change anything in the side panel and download it as a PDF.</p>
        </div>
        <button className="btn" onClick={() => add()}>+ New proposal</button>
      </div>
      {err && <p className="note" role="alert" style={{ color: 'var(--bad)' }}>{err}</p>}
      {storageMode() === 'local' && <p className="note">Saved in this browser only until supabase/12_proposals.sql is run.</p>}
      <div className="cards pp-cards">
        {list.length ? list.map((p) => (
          <div key={p.id} className="card pp-card" role="button" tabIndex={0} onClick={() => open(p.id)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(p.id) }}>
            <div className="pp-mini" aria-hidden="true"><span className="d" /><b>Monthly<br />Proposal<i>.</i></b></div>
            <div className="pp-card-b">
              <h3 className="lg-name">{p.client && <ClientLogo name={p.client} size={28} />}<span>{p.client || 'Untitled proposal'}</span></h3>
              <div className="sub">{p.data.periodFrom ? periodDate(p.data.periodFrom) + ' – ' + periodDate(p.data.periodTo) : 'No period set'}</div>
              {p.data.ref && <div className="sub pp-ref">{p.data.ref}</div>}
              <div className="sub">Edited {ago(p.updated_at)}</div>
              <div className="pp-card-acts" onClick={(e) => e.stopPropagation()}>
                <InvoiceButtons p={p} bill={billOf(p.id)} go={invoice} cls="btn ghost pp-dup iv-open" />
                <button className="btn ghost pp-dup" onClick={(e) => { e.stopPropagation(); add(p) }}>Duplicate</button>
                <button className="btn ghost pp-dup pp-card-del" aria-label={'Delete the proposal for ' + (p.client || 'Untitled proposal')} onClick={(e) => { e.stopPropagation(); remove(p) }}>Delete</button>
              </div>
            </div>
          </div>
        )) : <p className="empty" style={{ color: 'var(--mute-inv)' }}>No proposals yet. Tap + New proposal to start one from the template.</p>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- editor

/** Convert a proposal to a pro forma or final invoice, or open the one it has. */
function InvoiceButtons({ p, bill, go, before, cls = 'btn ghost' }: { p: Proposal; bill?: Bill; go: (inv: string) => void; before?: () => Promise<boolean>; cls?: string }) {
  const b = (label: string, inv: string) => <button type="button" className={cls} aria-label={label + ' for ' + (p.client || 'Untitled proposal')} onClick={async () => { if (!before || await before()) go(inv) }}>{label}</button>
  if (!bill) return <>{b('Pro forma invoice', 'proforma-' + p.id)}{b('Final invoice', 'final-' + p.id)}</>
  if (bill.stage === 'final') return b('Open ' + bill.number, String(bill.id))
  return <>{b('Open ' + bill.pf_number, String(bill.id))}{b('Make final invoice', 'convert-' + bill.id)}</>
}

function Editor({ p, codes, used, bill, onInvoice, onBack, onSaved, onDeleted }: { p: Proposal; codes: string[]; /** Services added by hand on other proposals, newest first. */ used: OwnService[]; bill?: Bill; onInvoice: (inv: string) => void; onBack: () => void; onSaved: (p: Proposal) => void; onDeleted: () => void }) {
  const [d, setD] = useState<ProposalData>(p.data)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [delArm, setDelArm] = useState(false)
  const [printing, setPrinting] = useState(false)
  const pageRefs = useRef<Record<string, HTMLDivElement | null>>({})

  const up = (patch: Partial<ProposalData>) => { setD((x) => ({ ...x, ...patch })); setDirty(true) }

  // Who it is for. A name typed by hand is added to Leads on saving, after a look for the same phone, email or name.
  const [people, setPeople] = useState<People | null>(null)
  const [custom, setCustom] = useState(false)
  const [ask, setAsk] = useState<{ twins: ReturnType<typeof matches>; done: (a: Answer) => void } | null>(null)
  useEffect(() => { let on = true; loadPeople().then((x) => { if (on) setPeople(x) }, () => { if (on) setPeople({ leads: [], clients: [] }) }); return () => { on = false } }, [])
  /** The proposal with its link; null when the person went back to change something. */
  async function withWho(x: ProposalData): Promise<ProposalData | null> {
    const name = x.client.trim(), to = { ...noContact(), ...x.to }
    if (x.who || !name || (!custom && sameName(name, p.client))) return x
    const now = await loadPeople(), twins = matches({ name, ...to }, now)
    const a: Answer = twins.length ? await new Promise<Answer>((done) => setAsk({ twins, done })) : 'new'
    setAsk(null)
    if (!a) return null
    const l = a === 'new' ? await addLead({ ...blankLead(), name, ...to, source: 'Other' }) : null
    setPeople(l ? { ...now, leads: [l, ...now.leads] } : now); setCustom(false)
    if (l) toast(name + ' added to Leads.')
    // What was typed stays; empty boxes are filled from the person chosen.
    const from = l ? null : (a as Person), n: ProposalData = { ...x, who: l ? { lead: l.id } : from!.who, to: from ? { phone: to.phone || from.phone, email: to.email || from.email, address: to.address || from.address, gstin: to.gstin || from.gstin } : to }
    setD((y) => ({ ...y, who: n.who, to: n.to }))
    return n
  }

  /** Proposals made before the official codes get theirs the first time their PDF is saved. */
  async function withCode(): Promise<ProposalData> {
    if (d.ref.trim()) return d
    const n = { ...d, ref: nextCode((await listProposals()).map((x) => x.data.ref), CODE) }
    const at = await saveProposal(p.id, n)
    setD((x) => ({ ...x, ref: n.ref }))
    onSaved({ ...p, client: n.client, data: n, updated_at: at })
    return n
  }

  async function save(): Promise<boolean> {
    if (saving) return false
    setSaving(true)
    try {
      const n = await withWho(d)
      if (!n) return false
      const at = await saveProposal(p.id, n)
      onSaved({ ...p, client: n.client, data: n, updated_at: at })
      setDirty(false)
      toast('Proposal saved.')
      return true
    } catch (e) { toast('Could not save: ' + ((e as Error)?.message || 'check your connection.')); return false } finally { setSaving(false) }
  }

  // Ctrl/Cmd+S saves; leaving with unsaved changes asks first.
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveRef.current() } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function back() {
    if (dirty && !confirm('You have unsaved changes. Leave without saving?')) return
    onBack()
  }

  async function remove() {
    if (!delArm) { setDelArm(true); setTimeout(() => setDelArm(false), 4000); return }
    try { await deleteProposal(p.id); toast('Proposal deleted.'); onDeleted() } catch { toast('Could not delete it. Try again.') }
  }

  async function pdf() {
    let named: ProposalData
    try { named = await withCode() } catch (e) { toast('Could not give it a code: ' + ((e as Error)?.message || 'check your connection.')); return }
    setPrinting(true)
    const title = document.title
    document.title = pdfTitle(named)
    // Let the print copy lay out (and fit its titles) before the print dialog opens.
    setTimeout(() => {
      const done = () => { document.title = title; setPrinting(false); window.removeEventListener('afterprint', done); window.removeEventListener('pointerdown', done) }
      window.addEventListener('afterprint', done)
      window.print()
      // Some phones never say that printing ended: the next tap on the page then frees the button.
      setTimeout(() => window.addEventListener('pointerdown', done, { once: true }), 500)
    }, 250)
  }

  // Keep the action bar and side panel just under the page's title bar while scrolling.
  useLayoutEffect(() => {
    const top = document.querySelector<HTMLElement>('header.top')
    if (!top) return
    const put = () => document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px')
    put()
    const ro = new ResizeObserver(put)
    ro.observe(top)
    return () => ro.disconnect()
  }, [])

  const jump = (k: string) => {
    const el = pageRefs.current[k]
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="pp-ed">
      <div className="pp-bar">
        <button className="btn ghost" onClick={back}>← All proposals</button>
        <span className={'pp-state' + (dirty ? ' on' : '')}>{dirty ? 'Unsaved changes' : 'All changes saved'}</span>
        <PageJump d={d} jump={jump} />
        <div className="pp-bar-r">
          <button className={'btn ghost pp-del' + (delArm ? ' armed' : '')} onClick={remove}>{delArm ? 'Tap again to delete' : 'Delete'}</button>
          <button className="btn ghost" onClick={pdf} disabled={printing}>{printing ? 'Making the PDF…' : 'Download PDF'}</button>
          <SaveToDrive client={d.client} name={pdfTitle({ ...d, ref: d.ref || nextCode(codes, CODE) })} make={async () => proposalPdf(await withCode())} />
          <InvoiceButtons p={p} bill={bill} go={onInvoice} before={async () => !dirty || save()} />
          <button className="btn" onClick={save} disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
      <div className="pp-wrap">
        <Side d={d} up={up} jump={jump} codes={codes} used={used} people={people} custom={custom} setCustom={setCustom} />
        <Preview d={d} pageRefs={pageRefs} />
      </div>
      {ask && <TwinAsk name={d.client.trim()} twins={ask.twins} onAnswer={ask.done} />}
      {printing && createPortal(<div className="pp-print" style={lookVars(d)}><Doc d={d} /></div>, document.body)}
    </div>
  )
}

/** "Go to page" dropdown in the action bar: shows the page in view and jumps to the one picked. */
function PageJump({ d, jump }: { d: ProposalData; jump: (k: string) => void }) {
  const list = entries(d)
  const [cur, setCur] = useState('')
  useEffect(() => {
    const look = () => {
      const bar = document.querySelector('.pp-bar')
      const line = (bar?.getBoundingClientRect().bottom || 0) + 60
      let k = ''
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('.pp-prev .pp-slot'))) { if (el.getBoundingClientRect().top <= line) k = el.dataset.k || ''; else break }
      setCur(k || (document.querySelector<HTMLElement>('.pp-prev .pp-slot')?.dataset.k ?? ''))
    }
    look()
    window.addEventListener('scroll', look, { passive: true })
    window.addEventListener('resize', look)
    return () => { window.removeEventListener('scroll', look); window.removeEventListener('resize', look) }
  }, [list.length])
  if (!list.length) return null
  return (
    <label className="pp-jump" title="Go to page">
      <span>Page</span>
      <select value={list.some((e) => e.key === cur) ? cur : list[0].key} onChange={(e) => { setCur(e.target.value); jump(e.target.value) }}>
        {list.map((e, i) => <option key={e.key} value={e.key}>{i + 1} · {e.label}</option>)}
      </select>
    </label>
  )
}

// ---------------------------------------------------------------- side panel

type Up = (patch: Partial<ProposalData>) => void

const SVC_KEYS: ServiceKey[] = ["content", "smm", "combo", "ads", "seo", "gads", "web", "brand"]

/** Monthly or One-time, on every service. */
function BillingPick({ name, value, onChange }: { name: string; value: Billing; onChange: (b: Billing) => void }) {
  return <select className="pp-bill" aria-label={'Monthly or one-time: ' + name} value={value} onClick={(e) => e.stopPropagation()} onChange={(e) => onChange(e.target.value as Billing)}><option value="monthly">Monthly</option><option value="one-time">One-time</option></select>
}
const billingOf = (d: ProposalData, k: ServiceKey): Billing => d[k].billing || (k === 'brand' ? 'one-time' : 'monthly')

function Sec({ k, title, d, up, jump, children, open }: { k?: PageKey; title: string; d: ProposalData; up: Up; jump: (k: string) => void; children: ReactNode; open?: boolean }) {
  const on = k ? d.show[k] : true
  return (
    <details className={'pp-sec' + (on ? '' : ' off')} open={open} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && k) jump(k) }}>
      <summary>
        <span>{title}</span>
        {k && (SVC_KEYS as PageKey[]).includes(k) && <BillingPick name={title} value={billingOf(d, k as ServiceKey)} onChange={(b) => up({ [k]: withBilling(d[k as ServiceKey], b) })} />}
        {k && (
          <label className="pp-show" onClick={(e) => e.stopPropagation()} title="Include this page in the proposal">
            <input type="checkbox" checked={on} onChange={(e) => up({ show: { ...d.show, [k]: e.target.checked } })} />
            <span>{on ? 'Shown' : 'Hidden'}</span>
          </label>
        )}
      </summary>
      <div className="pp-sec-b">{children}</div>
    </details>
  )
}

function F({ label, value, onChange, area, placeholder, type }: { label: string; value: string; onChange: (v: string) => void; area?: boolean; placeholder?: string; type?: string }) {
  return (
    <label className="pp-f">
      <span>{label}</span>
      {area
        ? <textarea value={value} placeholder={placeholder} rows={3} onChange={(e) => onChange(e.target.value)} />
        : <input type={type || 'text'} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}
    </label>
  )
}

/** A line that follows the ticked services, shown as editable text. Left as the automatic line, it keeps following them;
 *  edited, it becomes this proposal's own line (stored; '' = automatic). Emptying the box while typing does not snap back until you leave it. */
function AutoField({ label, own, auto, onChange, rows = 2 }: { label: string; own: string; auto: string; onChange: (v: string) => void; rows?: number }) {
  const [draft, setDraft] = useState<string | null>(null)
  const isAuto = !own.trim()
  const set = (v: string) => { setDraft(v); onChange(v.trim() && v.trim() !== auto ? v : '') }
  return (
    <>
      <label className="pp-f">
        <span>{label}</span>
        <textarea rows={rows} value={draft ?? (isAuto ? auto : own)} onChange={(e) => set(e.target.value)} onBlur={() => setDraft(null)} />
      </label>
      <p className="pp-note">
        {isAuto
          ? 'Automatic: it changes with the services you tick. Edit it to use your own words instead.'
          : <>Your own words, kept whatever you tick. <button type="button" className="pp-link" onClick={() => { setDraft(null); onChange('') }}>Back to automatic</button></>}
      </p>
    </>
  )
}

function move<T>(a: T[], i: number, j: number): T[] {
  if (j < 0 || j >= a.length) return a
  const b = a.slice(); const [x] = b.splice(i, 1); b.splice(j, 0, x); return b
}

function Items({ value, onChange, what, max = 12, titleLabel = 'Title', textLabel = 'Text' }: { value: Item[]; onChange: (v: Item[]) => void; what: string; max?: number; titleLabel?: string; textLabel?: string }) {
  const set = (i: number, patch: Partial<Item>) => onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  return (
    <div className="pp-items">
      {value.map((x, i) => (
        <div key={i} className="pp-item">
          <div className="pp-item-h">
            <b>{what} {i + 1}</b>
            <span>
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => onChange(move(value, i, i - 1))}>↑</button>
              <button type="button" aria-label="Move down" disabled={i === value.length - 1} onClick={() => onChange(move(value, i, i + 1))}>↓</button>
              <button type="button" aria-label={'Remove ' + what.toLowerCase()} onClick={() => onChange(value.filter((_, j) => j !== i))}>✕</button>
            </span>
          </div>
          <F label={titleLabel} value={x.title} onChange={(v) => set(i, { title: v })} />
          <F label={textLabel} value={x.text} area onChange={(v) => set(i, { text: v })} />
        </div>
      ))}
      {value.length < max && <button type="button" className="pp-add" onClick={() => onChange([...value, { title: '', text: '' }])}>+ Add {what.toLowerCase()}</button>}
    </div>
  )
}

function Plans<T extends PlanBlock>({ b, onChange, bare }: { b: T; onChange: (b: T) => void; /** The title and the line under it are edited elsewhere. */ bare?: boolean }) {
  const set = (patch: Partial<PlanBlock>) => onChange({ ...b, ...patch })
  const setPlan = (i: number, patch: Partial<Plan>) => set({ plans: b.plans.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  return (
    <>
      {!bare && <><F label="Page title" value={b.heading} onChange={(v) => set({ heading: v })} />
      <F label="Line under the title" value={b.intro} onChange={(v) => set({ intro: v })} /></>}
      <F label="Table label" value={b.label} onChange={(v) => set({ label: v })} />
      <div className="pp-two">
        <label className="pp-f"><span>Recommended</span>
          <select value={b.recommended} onChange={(e) => set({ recommended: +e.target.value })}>
            <option value={-1}>None</option>
            {b.plans.map((x, i) => <option key={i} value={i}>{x.name || 'Option ' + (i + 1)}</option>)}
          </select>
        </label>
        <label className="pp-f"><span>Client's pick (Investment)</span>
          <select value={b.selected} onChange={(e) => set({ selected: +e.target.value })}>
            <option value={-1}>Not included</option>
            {b.plans.map((x, i) => <option key={i} value={i}>{x.name || 'Option ' + (i + 1)}</option>)}
          </select>
        </label>
      </div>
      {b.plans.map((x, i) => (
        <div key={i} className="pp-item">
          <div className="pp-item-h">
            <b>{x.name || 'Option ' + (i + 1)}</b>
            <span>
              <button type="button" aria-label="Move left" disabled={i === 0} onClick={() => set({ plans: move(b.plans, i, i - 1) })}>←</button>
              <button type="button" aria-label="Move right" disabled={i === b.plans.length - 1} onClick={() => set({ plans: move(b.plans, i, i + 1) })}>→</button>
              {b.plans.length > 1 && <button type="button" aria-label="Remove option" onClick={() => set({
                plans: b.plans.filter((_, j) => j !== i),
                recommended: b.recommended === i ? -1 : b.recommended > i ? b.recommended - 1 : b.recommended,
                selected: b.selected === i ? -1 : b.selected > i ? b.selected - 1 : b.selected,
              })}>✕</button>}
            </span>
          </div>
          <div className="pp-two">
            <F label="Name" value={x.name} onChange={(v) => setPlan(i, { name: v })} />
            <label className="pp-f"><span>{b.billing === 'one-time' ? 'Price, one-time (₹)' : 'Price per month (₹)'}</span>
              <input type="number" min={0} step={500} inputMode="numeric" placeholder="Empty shows —" value={x.price ?? ''}
                onChange={(e) => setPlan(i, { price: e.target.value === '' ? null : Math.max(0, +e.target.value) })} />
            </label>
          </div>
          <label className="pp-f"><span>What's included (one per line)</span>
            <textarea rows={Math.min(10, Math.max(4, x.items.length + 1))} value={x.items.join('\n')} onChange={(e) => setPlan(i, { items: e.target.value.split('\n') })} />
          </label>
          <F label="Small print at the bottom (optional)" value={x.foot} onChange={(v) => setPlan(i, { foot: v })} />
        </div>
      ))}
      {b.plans.length < 4 && <button type="button" className="pp-add" onClick={() => set({ plans: [...b.plans, { name: 'Option ' + (b.plans.length + 1), price: null, items: [], foot: '' }] })}>+ Add option</button>}
      <p className="pp-h">Notes under the table</p>
      <Items value={b.notes} onChange={(v) => set({ notes: v })} what="Note" max={5} titleLabel="Label" />
    </>
  )
}

function Brand({ b, onChange }: { b: BrandBlock; onChange: (b: BrandBlock) => void }) {
  const set = (patch: Partial<BrandBlock>) => onChange({ ...b, ...patch })
  const setItem = (i: number, patch: Partial<BrandItem>) => set({ items: b.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  const n = b.items.filter((x) => x.on).length
  return (
    <>
      <F label="Page title" value={b.heading} onChange={(v) => set({ heading: v })} />
      <F label="Line under the title" value={b.intro} onChange={(v) => set({ intro: v })} />
      <F label="Table label" value={b.label} onChange={(v) => set({ label: v })} />
      <p className="pp-h">Designs ({n} ticked)</p>
      <p className="pp-note">Only ticked designs appear in the proposal.</p>
      {b.items.map((x, i) => (
        <div key={i} className={'pp-item pp-bi' + (x.on ? ' on' : '')}>
          <div className="pp-item-h">
            <label className="pp-tick"><input type="checkbox" checked={x.on} onChange={(e) => setItem(i, { on: e.target.checked })} /><b>{x.name || 'Design ' + (i + 1)}</b></label>
            <span>
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => set({ items: move(b.items, i, i - 1) })}>↑</button>
              <button type="button" aria-label="Move down" disabled={i === b.items.length - 1} onClick={() => set({ items: move(b.items, i, i + 1) })}>↓</button>
              <button type="button" aria-label="Remove design" onClick={() => set({ items: b.items.filter((_, j) => j !== i) })}>✕</button>
            </span>
          </div>
          {x.on && (
            <>
              <div className="pp-two">
                <F label="Name" value={x.name} onChange={(v) => setItem(i, { name: v })} />
                <label className="pp-f"><span>{b.billing === 'monthly' ? 'Price per month (₹)' : 'Price, one-time (₹)'}</span>
                  <input type="number" min={0} step={500} inputMode="numeric" placeholder="Empty shows —" value={x.price ?? ''}
                    onChange={(e) => setItem(i, { price: e.target.value === '' ? null : Math.max(0, +e.target.value) })} />
                </label>
              </div>
              <F label="Short description" value={x.text} onChange={(v) => setItem(i, { text: v })} />
            </>
          )}
        </div>
      ))}
      {b.items.length < 20 && <button type="button" className="pp-add" onClick={() => set({ items: [...b.items, { name: '', text: '', price: null, on: true }] })}>+ Add design</button>}
      <p className="pp-h">Notes under the list</p>
      <Items value={b.notes} onChange={(v) => set({ notes: v })} what="Note" max={5} titleLabel="Label" />
    </>
  )
}

function Logos({ d, up }: { d: ProposalData; up: Up }) {
  const input = useRef<HTMLInputElement>(null)
  async function add(files: FileList | null) {
    if (!files) return
    const out: string[] = []
    for (const f of Array.from(files).slice(0, 4 - d.logos.length)) {
      try { out.push(await logoFromFile(f)) } catch { toast(f.name + ' is not an image.') }
    }
    if (out.length) up({ logos: [...d.logos, ...out] })
  }
  return (
    <div className="pp-f">
      <span>Client logos (up to 4, PNG with a clear background works best)</span>
      <div className="pp-logos">
        {d.logos.map((src, i) => (
          <div key={i} className="pp-logo">
            <img src={src} alt={'Logo ' + (i + 1)} />
            <span>
              <button type="button" aria-label="Move left" disabled={i === 0} onClick={() => up({ logos: move(d.logos, i, i - 1) })}>←</button>
              <button type="button" aria-label="Remove logo" onClick={() => up({ logos: d.logos.filter((_, j) => j !== i) })}>✕</button>
            </span>
          </div>
        ))}
        {d.logos.length < 4 && <button type="button" className="pp-logo add" onClick={() => input.current?.click()}>+ Add logo</button>}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
    </div>
  )
}

/** The words at the top of every page, at the foot of the cover and at the foot of the last page. */
function HeadFoot({ d, up }: { d: ProposalData; up: Up }) {
  const w = wordsOf(d)
  const word = (k: keyof Words, label: string) => <F label={label} value={w[k]} onChange={(v) => up({ words: { ...d.words, [k]: v } })} />
  return (
    <>
      <p className="pp-h">Header, on every page</p>
      <F label="Name, top left" value={d.look.name} onChange={(v) => up({ look: { ...d.look, name: v } })} />
      <F label="Title line, next to it" value={d.header} onChange={(v) => up({ header: v })} />
      <p className="pp-note">Scope and Process pages can have their own title line: change it in those sections.</p>
      {word('section', 'Word before the page number')}
      <p className="pp-h">Footer of the cover</p>
      {word('prepFor', 'Above the client name')}
      <div className="pp-two">{word('prepBy', 'Above our logo')}{word('period', 'Above the dates')}</div>
      <p className="pp-note">The client name, code and dates come from Client &amp; details.</p>
      <p className="pp-h">Footer of the last page</p>
      <div className="pp-two">
        <F label="Email" value={d.email} onChange={(v) => up({ email: v })} />
        <F label="Website" value={d.website} onChange={(v) => up({ website: v })} />
      </div>
    </>
  )
}

/** Shaff Edits side of the proposal: logo and colours. */
function LookFields({ look, onChange }: { look: ProposalLook; onChange: (l: ProposalLook) => void }) {
  const file = useRef<HTMLInputElement>(null)
  const set = (p: Partial<ProposalLook>) => onChange({ ...look, ...p })
  return (
    <>
      <p className="pp-h">Our logo</p>
      <div className="pp-ourlogo" style={{ background: look.dark }}><img src={look.logo || LOGO_W} alt="Our logo" /></div>
      <div className="pp-cacts">
        <button type="button" className="btn ghost" onClick={() => file.current?.click()}>Upload logo</button>
        {look.logo && <button type="button" className="btn ghost" onClick={() => set({ logo: '' })}>Use the Shaff Edits logo</button>}
        <input ref={file} type="file" aria-label="Our logo file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (f) try { set({ logo: await logoFromFile(f) }) } catch { toast('Could not read that image. Use a PNG or JPG.') }
        }} />
      </div>
      <label className="pp-f"><span>Logo size: {look.logoSize || 100}%</span><input type="range" min={50} max={150} step={5} value={look.logoSize || 100} onChange={(e) => set({ logoSize: +e.target.value === 100 ? undefined : +e.target.value })} /></label>
      <p className="pp-h">Colours</p>
      {([['dark', 'Dark pages and bars'], ['lime', 'Lime: pages, dots and highlights'], ['blue', 'Blue: closing page, dots and numbers']] as const).map(([k, l]) => (
        <label key={k} className="pp-color"><input type="color" value={look[k]} onChange={(e) => set({ [k]: e.target.value })} /><span>{l}</span>
          {look[k] !== DEFAULT_LOOK[k] && <button type="button" className="pp-link" onClick={(e) => { e.preventDefault(); set({ [k]: DEFAULT_LOOK[k] }) }}>Undo</button>}</label>
      ))}
    </>
  )
}

function Side({ d, up, jump, codes, used, people, custom, setCustom }: { d: ProposalData; up: Up; jump: (k: string) => void; codes: string[]; used: OwnService[]; people: People | null; custom: boolean; setCustom: (v: boolean) => void }) {
  // The list is open by itself until somebody is chosen.
  const [pick, setPick] = useState(!d.who && !d.client.trim())
  const nameBox = useRef<HTMLDivElement>(null)
  const to = { ...noContact(), ...d.to }, linked = people ? personOf(d.who, people) : undefined
  const twin = !!d.ref.trim() && codes.some((c) => (c || '').toLowerCase() === d.ref.trim().toLowerCase())
  const free = nextCode(codes, CODE)
  const sp = { d, up, jump }
  const unified = unifiedPages(d)
  const setOwn = (id: string, patch: Partial<OwnService>) => up({ own: d.own.map((s) => (s.id === id ? { ...s, ...patch } : s)) })
  const addSvc = <AddService d={d} used={used} have={d.own} onAdd={(s) => { up({ own: [...d.own, s] }); setTimeout(() => jump('s:' + s.id), 80) }} />
  const list = (a: string[], i: number, v: string) => a.map((x, j) => (j === i ? v : x))
  return (
    <aside className="pp-side" aria-label="Customise the proposal">
      <Sec title="Services in this proposal" {...sp} open>
        <p className="pp-note">Tick what this client gets. Each service is its own page, and the Investment page adds up the ticked ones.</p>
        <div className="pp-svc">
          {SERVICES.map(([k, label]) => (
            <div key={k} className={d.show[k] ? 'on' : ''}><label>
              <input type="checkbox" checked={d.show[k]} onChange={(e) => { up({ show: { ...d.show, [k]: e.target.checked } }); if (e.target.checked) setTimeout(() => jump(k), 60) }} />
              <span>{label}</span>
            </label><BillingPick name={label} value={billingOf(d, k)} onChange={(b) => up({ [k]: withBilling(d[k], b) })} /></div>
          ))}
          {d.own.map((s) => (
            <div key={s.id} className={s.show ? 'on' : ''}><label>
              <input type="checkbox" checked={s.show} onChange={(e) => { setOwn(s.id, { show: e.target.checked }); if (e.target.checked) setTimeout(() => jump('s:' + s.id), 60) }} />
              <span>{s.heading || 'New service'}</span>
            </label><BillingPick name={s.heading} value={s.billing} onChange={(b) => setOwn(s.id, withBilling(s, b))} /></div>
          ))}
        </div>
        {addSvc}
      </Sec>
      <div className="pp-custom-h">
        <div><b>Custom pages</b><span>Build a page from scratch about anything, and place it anywhere.</span></div>
        <button type="button" className="btn" onClick={() => { const c = newCustomPage(); up({ custom: [...d.custom, c] }); setTimeout(() => jump('x:' + c.id), 80) }}>+ Add custom page</button>
      </div>
      {d.custom.map((c, i) => (
        <CustomSec key={c.id} c={c} i={i} d={d} up={up} jump={jump} />
      ))}
      <Sec title="Client & details" {...sp}>
        <WhoPick d={d} people={people} open={pick} setOpen={setPick}
          onPick={(x) => { up({ client: x.name, who: x.who, to: contactFor(x) }); setCustom(false); setPick(false) }}
          onCustom={() => { up(d.who ? { client: '', who: undefined, to: undefined } : {}); setCustom(true); setPick(false); setTimeout(() => nameBox.current?.querySelector('input')?.focus(), 30) }} />
        <div ref={nameBox}><F label="Client name on the proposal" value={d.client} placeholder="e.g. Mr. Uzayr" onChange={(v) => up({ client: v })} /></div>
        {custom && !d.who && <p className="pp-note">A new name. It is added to Leads when you save.</p>}
        <div className="pp-two">
          <F label="Phone" type="tel" value={to.phone} onChange={(v) => up({ to: { ...to, phone: v.slice(0, 40) } })} />
          <F label="Email" type="email" value={to.email} onChange={(v) => up({ to: { ...to, email: v.slice(0, 200) } })} />
        </div>
        <F label="Address" area value={to.address} onChange={(v) => up({ to: { ...to, address: v.slice(0, 300) } })} />
        <F label="GST number" value={to.gstin} onChange={(v) => up({ to: { ...to, gstin: v.toUpperCase().slice(0, 15) } })} />
        <p className="pp-note">{linked ? 'Filled in from ' + linked.name + '. Changes here are for this proposal only. ' : ''}The address and GST number go on the invoice; the proposal itself does not show them.</p>
        <F label="Proposal code" value={d.ref} placeholder={free} onChange={(v) => up({ ref: v })} />
        <p className="pp-note">{twin ? <b className="pp-over">Another proposal already has this code. </b> : 'Given automatically; you can type your own. It is on the cover and in the PDF’s file name. '}
          {(twin || !d.ref) && <button type="button" className="pp-link" onClick={() => up({ ref: free })}>Use {free}</button>}</p>
        <div className="pp-two">
          <F label="Period from" type="date" value={d.periodFrom} onChange={(v) => up({ periodFrom: v })} />
          <F label="Period to" type="date" value={d.periodTo} onChange={(v) => up({ periodTo: v })} />
        </div>
        <Logos d={d} up={up} />
      </Sec>
      <Sec title="Header, footer, logo & colours" {...sp}>
        <HeadFoot d={d} up={up} />
        <LookFields look={d.look} onChange={(look) => up({ look })} />
      </Sec>
      <Sec k="cover" title="Cover" {...sp}>
        <F label="Title (each word on its own line)" value={d.coverTitle} onChange={(v) => up({ coverTitle: v })} />
        <F label="Subtitle" value={d.coverSub} onChange={(v) => up({ coverSub: v })} />
      </Sec>
      <Sec k="hello" title="Hello" {...sp}>
        <F label="Title" value={d.helloTitle} onChange={(v) => up({ helloTitle: v })} />
        <AutoField label="Tagline" own={taglineIsAuto(d) ? '' : d.tagline} auto={autoTagline(d)} onChange={(v) => up({ tagline: v })} />
        <F label="Before the logos" value={d.planFor} onChange={(v) => up({ planFor: v })} />
      </Sec>
      <Sec k="strategy" title="Strategy" {...sp}>
        <AutoField label="Title" own={strategyTitleIsAuto(d) ? '' : d.strategyTitle} auto={autoStrategyTitle(d)} onChange={(v) => up({ strategyTitle: v })} rows={1} />
        <AutoField label="Line under the title" own={strategyIntroIsAuto(d) ? '' : d.strategyIntro} auto={autoStrategyIntro(d)} onChange={(v) => up({ strategyIntro: v })} rows={3} />
        <p className="pp-h">Lime box</p>
        <F label="Small label" value={d.coreLabel} onChange={(v) => up({ coreLabel: v })} />
        <AutoField label="Big word" own={coreWordIsAuto(d) ? '' : d.coreWord} auto={autoCoreWord(d)} onChange={(v) => up({ coreWord: v })} rows={1} />
        <AutoField label="Text" own={coreTextIsAuto(d) ? '' : d.coreText} auto={autoCoreText(d)} onChange={(v) => up({ coreText: v })} rows={3} />
        <p className="pp-h">Pillars</p>
        <p className="pp-note">
          {pillarsAreAuto(d)
            ? 'Automatic: they change with the services you tick. Edit any of them to use your own instead.'
            : <>Your own pillars, kept whatever you tick. <button type="button" className="pp-link" onClick={() => up({ pillars: [] })}>Back to automatic</button></>}
        </p>
        <Items value={pillarsFor(d)} onChange={(v) => up({ pillars: v })} what="Pillar" max={4} />
      </Sec>
      <Sec k="scope" title="Scope" {...sp}>
        <label className="pp-f"><span>Scope & Process pages</span>
          <select value={d.pageMode} onChange={(e) => up({ pageMode: e.target.value as PageMode })}>
            {PAGE_MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <p className="pp-note">{unified
          ? 'Showing one unified Scope page and one unified Process page.'
          : 'One Scope page and one Process page for each ticked service. Content Creation and Social Media Management together share one.'}</p>
        <F label="Title (all scope pages)" value={d.scopeTitle} onChange={(v) => up({ scopeTitle: v })} />
        {unified ? (
          <ScopeFields sc={d.scopeAll} onChange={(sc) => up({ scopeAll: sc })} />
        ) : (
          <>
            {!servicePages(d).length && <p className="pp-note">Tick a service above to get its Scope page.</p>}
            {servicePages(d).map(({ key: k, name, scope }, i) => (
              <div key={k} className="pp-scope-one">
                <p className="pp-h"><button type="button" className="pp-link" onClick={() => jump(i ? 'scope:' + k : 'scope')}>{name} →</button></p>
                <ScopeFields sc={scope} onChange={(sc) => (k.startsWith('s:') ? setOwn(k.slice(2), { scope: sc }) : up({ scopes: { ...d.scopes, [k]: sc } }))} />
              </div>
            ))}
          </>
        )}
      </Sec>
      <Sec k="process" title="Process" {...sp}>
        <F label="Title (all process pages)" value={d.processTitle} onChange={(v) => up({ processTitle: v })} />
        {unified ? (
          <>
            <F label="Line under the title" value={d.processIntro} onChange={(v) => up({ processIntro: v })} />
            <F label="Small caps line" value={d.processSub} onChange={(v) => up({ processSub: v })} />
            <F label="Header (top right)" value={d.processHeader} onChange={(v) => up({ processHeader: v })} />
            <p className="pp-h">Steps</p>
            <Items value={d.process} onChange={(v) => up({ process: v })} what="Step" max={6} />
          </>
        ) : (
          <>
            {!servicePages(d).length && <p className="pp-note">Tick a service above to get its Process page.</p>}
            {servicePages(d).map(({ key: k, name, process: pr }, i) => {
              const set = (patch: Partial<ProcessPage>) => (k.startsWith('s:') ? setOwn(k.slice(2), { process: { ...pr, ...patch } }) : up({ processes: { ...d.processes, [k]: { ...pr, ...patch } } }))
              return (
                <div key={k} className="pp-scope-one">
                  <p className="pp-h"><button type="button" className="pp-link" onClick={() => jump(i ? 'process:' + k : 'process')}>{name} →</button></p>
                  <F label="Header (top right)" value={pr.header} onChange={(v) => set({ header: v })} />
                  <F label="Line under the title" value={pr.intro} onChange={(v) => set({ intro: v })} />
                  <F label="Small caps line" value={pr.sub} onChange={(v) => set({ sub: v })} />
                  <Items value={pr.items} onChange={(v) => set({ items: v })} what="Step" max={6} />
                </div>
              )
            })}
          </>
        )}
      </Sec>
      <details className="pp-sec pp-group">
        <summary><span>Services</span><small>{SVC_KEYS.filter((k) => d.show[k]).length + d.own.filter((s) => s.show).length} of {SVC_KEYS.length + d.own.length} shown</small></summary>
        <div className="pp-group-b">
        <Sec k="content" title="Content Creation" {...sp}>
          <Plans b={d.content} onChange={(b) => up({ content: b })} />
        </Sec>
        <Sec k="smm" title="Social Media Management" {...sp}>
          <Plans b={d.smm} onChange={(b) => up({ smm: b })} />
        </Sec>
        <Sec k="combo" title="Content Creation & Social Media Management" {...sp}>
          <Plans b={d.combo} onChange={(b) => up({ combo: b })} />
        </Sec>
        <Sec k="ads" title="Meta Ads" {...sp}>
          <Plans b={d.ads} onChange={(b) => up({ ads: b })} />
        </Sec>
        <Sec k="seo" title="SEO" {...sp}>
          <Plans b={d.seo} onChange={(b) => up({ seo: b })} />
        </Sec>
        <Sec k="gads" title="Google Ads" {...sp}>
          <Plans b={d.gads} onChange={(b) => up({ gads: b })} />
        </Sec>
        <Sec k="web" title="Website Design & Development" {...sp}>
          <Plans b={d.web} onChange={(b) => up({ web: b })} />
        </Sec>
        <Sec k="brand" title="Branding" {...sp}>
          <Brand b={d.brand} onChange={(b) => up({ brand: b })} />
        </Sec>
        {d.own.map((s, i) => (
          <details key={s.id} className={'pp-sec' + (s.show ? '' : ' off')} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) jump('s:' + s.id) }}>
            <summary><span>{s.heading || 'New service'}</span>
              <BillingPick name={s.heading} value={s.billing} onChange={(b) => setOwn(s.id, withBilling(s, b))} />
              <label className="pp-show" onClick={(e) => e.stopPropagation()} title="Include this page in the proposal">
                <input type="checkbox" checked={s.show} onChange={(e) => setOwn(s.id, { show: e.target.checked })} /><span>{s.show ? 'Shown' : 'Hidden'}</span>
              </label></summary>
            <div className="pp-sec-b">
              <PageFields d={d} c={{ ...ownPageIn(d, s), title: s.heading, intro: s.intro }} titleLabel="Name, and title of the page"
                set={({ title, intro, ...page }) => setOwn(s.id, { ...(title !== undefined ? { heading: title } : {}), ...(intro !== undefined ? { intro } : {}), ...(Object.keys(page).length ? { page: { ...ownPageIn(d, s), ...page } } : {}) })} moved={() => jump('s:' + s.id)} />
              <p className="pp-h">Options and prices</p>
              <label className="pp-tick"><input type="checkbox" checked={ownPageIn(d, s).table} onChange={(e) => setOwn(s.id, { page: { ...ownPageIn(d, s), table: e.target.checked } })} /><span>Show them on this page</span></label>
              <p className="pp-note">The client's pick counts on the Investment page and the invoice either way.</p>
              <Plans bare b={s} onChange={(b) => setOwn(s.id, b)} />
              <p className="pp-note">Its Scope and Process pages are under Scope and Process above.</p>
              <div className="pp-cacts"><button type="button" className="btn ghost" onClick={() => { const c = { ...copyService(s), heading: s.heading + ' (copy)' }; const l = d.own.slice(); l.splice(i + 1, 0, c); up({ own: l }) }}>Duplicate service</button>
              <button type="button" className="btn ghost pp-svc-del" onClick={() => { if (confirm('Delete ' + (s.heading || 'this service') + ' from this proposal?')) up({ own: d.own.filter((x) => x.id !== s.id) }) }}>Delete this service</button></div>
            </div>
          </details>
        ))}
        {addSvc}
        </div>
      </details>
      <Sec k="investment" title="Investment" {...sp}>
        <F label="Title" value={d.investTitle} onChange={(v) => up({ investTitle: v })} />
        <F label="Line under the title" value={d.investIntro} onChange={(v) => up({ investIntro: v })} />
        <F label="Note under the table" value={d.investNote} area onChange={(v) => up({ investNote: v })} />
        <p className="pp-note">The rows come from the client's pick and price on each ticked service, split into Monthly and One-time, with a total for each.</p>
      </Sec>
      <Sec k="close" title="Let's make it" {...sp}>
        <div className="pp-two">
          <F label="Title, line 1" value={d.closeTitle1} onChange={(v) => up({ closeTitle1: v })} />
          <F label="Title, line 2" value={d.closeTitle2} onChange={(v) => up({ closeTitle2: v })} />
        </div>
        <p className="pp-h">Next steps</p>
        {d.steps.map((s, i) => <F key={i} label={'Step ' + (i + 1)} value={s} onChange={(v) => up({ steps: list(d.steps, i, v) })} />)}
        <p className="pp-h">Payment</p>
        <F label="Label" value={d.splitsLabel} onChange={(v) => up({ splitsLabel: v })} />
        {d.splits.map((s, i) => (
          <div key={i} className="pp-item">
            <div className="pp-two">
              <F label="Share" value={s.pct} onChange={(v) => up({ splits: d.splits.map((x, j) => (j === i ? { ...x, pct: v } : x)) })} />
              <F label="Name" value={s.title} onChange={(v) => up({ splits: d.splits.map((x, j) => (j === i ? { ...x, title: v } : x)) })} />
            </div>
            <F label="When it's due" value={s.text} area onChange={(v) => up({ splits: d.splits.map((x, j) => (j === i ? { ...x, text: v } : x)) })} />
          </div>
        ))}
        <F label="Note at the bottom" value={d.closeNote} area onChange={(v) => up({ closeNote: v })} />
      </Sec>
    </aside>
  )
}

// ---------------------------------------------------------------- preview + pages

/** Add a service that is not in the list. One used on another proposal comes with its options, prices and pages. */
function AddService({ d, used, have, onAdd }: { d: ProposalData; used: OwnService[]; have: OwnService[]; onAdd: (s: OwnService) => void }) {
  const [open, setOpen] = useState(false), [name, setName] = useState(''), [billing, setBilling] = useState<Billing>('one-time')
  const [intro, setIntro] = useState(OWN_INTRO), [page, setPage] = useState<OwnPage>(() => ownPage({}, have.filter((x) => x.show).length))
  const key = (s: string) => s.trim().toLowerCase(), has = (s: string) => have.some((x) => key(x.heading) === key(s))
  const before = used.filter((s, i) => s.heading.trim() && !has(s.heading) && used.findIndex((x) => key(x.heading) === key(s.heading)) === i).slice(0, 8)
  const ideas = OWN_IDEAS.filter((x) => !has(x) && !before.some((s) => key(s.heading) === key(x)))
  const close = () => { setOpen(false); setName(''); setBilling('one-time'); setIntro(OWN_INTRO) }
  const done = (s: OwnService) => { onAdd(s); close() }
  const start = () => { setPage(ownPage({}, have.filter((x) => x.show).length)); setOpen(true) }
  const cancel = () => { if (!page.blocks.length || confirm('Leave without adding this service?')) close() }
  const add = () => { if (!name.trim()) return; if (has(name)) { toast(name.trim() + ' is already in this proposal.'); return } done(newService(name.trim(), billing, intro, page)) }
  if (!open) return <button type="button" className="pp-add" onClick={start}>+ Add a service</button>
  return (
    <div className="pp-item pp-addsvc" role="group" aria-label="Add a service">
      {!!before.length && <><p className="pp-h">Used before, with its prices</p><div className="pp-ideas">{before.map((s) => <button key={s.id} type="button" onClick={() => done(copyService(s))}>{s.heading}</button>)}</div></>}
      <label className="pp-f"><span>Name of the new service</span><input autoFocus value={name} maxLength={80} placeholder="e.g. Photoshoot" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } if (e.key === 'Escape') cancel() }} /></label>
      <div className="pp-ideas">{ideas.map((x) => <button key={x} type="button" aria-pressed={name === x} onClick={() => setName(x)}>{x}</button>)}</div>
      <label className="pp-f"><span>How it is charged</span><select value={billing} onChange={(e) => setBilling(e.target.value as Billing)}><option value="monthly">Monthly</option><option value="one-time">One-time</option></select></label>
      <p className="pp-h">Its page</p>
      <PageFields d={d} c={{ ...page, title: name, intro }} set={({ intro: v, title: _t, ...x }) => { if (v !== undefined) setIntro(v); setPage((o) => ({ ...o, ...x })) }} />
      <p className="pp-note">Once added, its page shows in the preview, and you can change all of this there along with its prices, what is included, Scope and Process.</p>
      <div className="pp-cacts"><button type="button" className="btn" disabled={!name.trim()} onClick={add}>Add service</button><button type="button" className="btn ghost" onClick={cancel}>Cancel</button></div>
    </div>
  )
}

interface Entry { key: string; label: string; node: (n: number) => ReactNode; /** Pages in one group share a section number. */ grp?: string; n?: number }

/** The pages in order: standard pages that are switched on, with custom pages slotted in after the page they follow. */
function entries(d: ProposalData): Entry[] {
  const out: Entry[] = []
  const add = (after: PageKey | 'start') => {
    d.own.forEach((s) => { const pg = ownPageIn(d, s); if (s.show && pg.after === after) out.push({ key: 's:' + s.id, label: s.heading || 'New service', node: (n) => <OwnPg s={s} pg={pg} d={d} n={n} /> }) })
    d.custom.filter((c) => c.show && c.after === after).forEach((c) =>
    out.push({ key: 'x:' + c.id, label: c.title || 'Custom page', node: (n) => <CustomPg c={c} d={d} n={n} /> }))
  }
  add('start')
  for (const [k, label] of PAGES) {
    const uni = unifiedPages(d)
    if (k === 'scope') {
      // Unified: one Scope page. Otherwise one per ticked service (Content + Social Media share one).
      if (d.show.scope) {
        if (uni) out.push({ key: 'scope', label: 'Scope', grp: 'scope', node: (n) => <ScopePg s={d.scopeAll} d={d} n={n} /> })
        else servicePages(d).forEach((s, i) => out.push({ key: i ? 'scope:' + s.key : 'scope', label: 'Scope · ' + s.name, grp: 'scope', node: (n) => <ScopePg s={s.scope} d={d} n={n} /> }))
      }
    } else if (k === 'process') {
      if (d.show.process) {
        if (uni) out.push({ key: 'process', label, grp: 'process', node: (n) => <Page k={k} d={d} n={n} /> })
        else servicePages(d).forEach((s, i) => out.push({ key: i ? 'process:' + s.key : 'process', label: 'Process · ' + s.name, grp: 'process', node: (n) => <ProcessPg p={s.process} d={d} n={n} /> }))
      }
    } else if (d.show[k]) out.push({ key: k, label, node: (n) => <Page k={k} d={d} n={n} /> })
    add(k)
  }
  // section numbers: every page counts once, except that all Scope pages share one number, and all Process pages another
  let sec = 0
  out.forEach((e, i) => { if (!(e.grp && out[i - 1]?.grp === e.grp)) sec++; e.n = sec })
  return out
}

function Preview({ d, pageRefs }: { d: ProposalData; pageRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>> }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.6)
  const [over, setOver] = useState('')
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setScale(Math.min(1, el.clientWidth / PAGE_W))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Custom pages whose content runs past the bottom of the page.
  useLayoutEffect(() => {
    const t = setTimeout(() => {
      const el = box.current
      if (!el) return
      const keys = Array.from(el.querySelectorAll<HTMLElement>('.pg-cbody')).filter((b) => b.scrollHeight > b.clientHeight + 2).map((b) => b.dataset.key || '')
      const v = keys.join(',')
      setOver((o) => (o === v ? o : v))
    }, 120)
    return () => clearTimeout(t)
  })
  const list = entries(d)
  const overSet = new Set(over.split(','))
  return (
    <div className="pp-prev" ref={box} style={lookVars(d)}>
      {!list.length && <p className="note">Every page is hidden. Switch one on in the side panel.</p>}
      {list.map((e, i) => (
        <div key={e.key} data-k={e.key} className="pp-slot" ref={(el) => { pageRefs.current[e.key] = el }} style={{ height: PAGE_H * scale + 22 }}>
          <span className="pp-slot-l">{i + 1} · {e.label}{overSet.has(e.key) && <b className="pp-over"> · Too much for one page: the bottom is cut off</b>}</span>
          <div className="pp-scale" style={{ transform: `scale(${scale})` }}>{e.node(e.n!)}</div>
        </div>
      ))}
    </div>
  )
}

/** The proposal as a real PDF file (for Save to Drive): each page drawn to an image, like the calendar PDF. */
const proposalPdf = (d: ProposalData): Promise<Blob> => pagesPdf(<Doc d={d} />, lookVars(d))

function Doc({ d }: { d: ProposalData }) {
  return <>{entries(d).map((e) => <div key={e.key} className="pg-wrap">{e.node(e.n!)}</div>)}</>
}

/** One line of display type, shrunk until it fits the page width. */
function Fit({ max, children, className, dep, lines = 1 }: { max: number; children: ReactNode; className?: string; dep: string; lines?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const run = () => {
      el.style.fontSize = max + 'px'
      const w = el.clientWidth, sw = el.scrollWidth
      if (lines === 1) {
        // 0.97: small safety margin so the shrunk text never touches the next column
        if (w && sw > w) el.style.fontSize = Math.floor((max * w * 0.97) / sw) + 'px'
        return
      }
      // Wrapping title: keep it on one line if that stays big; otherwise shrink until it fits in `lines` lines.
      if (!w) return
      el.style.whiteSpace = 'nowrap'
      const one = Math.floor((max * w) / el.scrollWidth)
      el.style.whiteSpace = ''
      if (one >= max * 0.62) { el.style.whiteSpace = 'nowrap'; el.style.fontSize = Math.min(max, one) + 'px'; return }
      for (let f = max; f >= 36; f -= 3) {
        el.style.fontSize = f + 'px'
        const lh = parseFloat(getComputedStyle(el).lineHeight) || f
        if (el.scrollWidth <= w && el.scrollHeight <= lh * lines + f * 0.25) break
      }
    }
    run()
    document.fonts?.ready.then(run)
  }, [max, dep, lines])
  return <div ref={ref} className={'pp-fit ' + (lines > 1 ? 'wrap ' : '') + (className || '')} style={{ fontSize: max }}>{children}</div>
}

const Dot = ({ c }: { c: 'lime' | 'blue' }) => <span className={'pp-dot ' + c} />
const wordsOf = (d: ProposalData) => ({ ...WORDS, ...d.words })
const logoScale = (d: ProposalData) => Math.min(1.5, Math.max(0.5, (d.look.logoSize || 100) / 100))
const nn = (i: number) => String(i).padStart(2, '0')

function Head({ d, n, header }: { d: ProposalData; n: number; header?: string }) {
  return (
    <>
      <div className="pg-head"><span>{d.look.name}</span><span>{header ?? d.header}</span></div>
      <div className="pg-sec">{wordsOf(d).section} {nn(n)}</div>
    </>
  )
}

/** A service's Scope page, laid out like Shaff Edits Scope Pages.pdf. */
function ScopePg({ s, d, n }: { s: ScopePage; d: ProposalData; n: number }) {
  return (
    <section className="pg white">
      <Head d={d} n={n} header={s.header} />
      <Fit max={160} dep={d.scopeTitle} className="pg-title">{d.scopeTitle}<Dot c="blue" /></Fit>
      <h2 className="pg-scope-lead">{s.lead}</h2>
      <p className="pg-scope-text">{s.text}</p>
      <div className={'pg-grid scope2' + (s.items.length > 6 ? ' many' : '')}>
        {s.items.map((x, i) => <div key={i}><h3>{x.title}</h3><p>{x.text}</p></div>)}
      </div>
    </section>
  )
}

/** A service's Process page, laid out like Shaff Edits Process Pages by Service.pdf. */
function ProcessPg({ p, d, n }: { p: ProcessPage; d: ProposalData; n: number }) {
  return (
    <section className="pg white">
      <Head d={d} n={n} header={p.header} />
      <Fit max={168} dep={d.processTitle} className="pg-title">{d.processTitle}<Dot c="blue" /></Fit>
      <p className="pg-intro blue">{p.intro}</p>
      <p className="pg-caps">{p.sub}</p>
      <Rows items={p.items} cls="steps" />
    </section>
  )
}

/** Scope page fields (per service or unified). */
function ScopeFields({ sc, onChange }: { sc: ScopePage; onChange: (sc: ScopePage) => void }) {
  const set = (patch: Partial<ScopePage>) => onChange({ ...sc, ...patch })
  return (
    <>
      <F label="Header (top right)" value={sc.header} onChange={(v) => set({ header: v })} />
      <F label="Bold line" value={sc.lead} onChange={(v) => set({ lead: v })} />
      <F label="Text" value={sc.text} area onChange={(v) => set({ text: v })} />
      <Items value={sc.items} onChange={(v) => set({ items: v })} what="Service" max={8} />
    </>
  )
}

function Page({ k, d, n }: { k: PageKey; d: ProposalData; n: number }) {
  if (k === 'cover') return <Cover d={d} />
  if (k === 'hello') return (
    <section className="pg white">
      <Head d={d} n={n} />
      <Fit max={190} dep={d.helloTitle} className="pg-hello">{d.helloTitle}<Dot c="blue" /></Fit>
      <Fit key={taglineFor(d)} max={32} dep={taglineFor(d)} className="pg-tag">{taglineFor(d)}</Fit>
      <div className="pg-for">
        <span>{d.planFor}</span>
        {d.logos.length ? d.logos.map((s, i) => <img key={i} src={s} alt="" />) : <em>{d.client || 'Client logo'}</em>}
      </div>
      <div className="pg-rule" />
    </section>
  )
  if (k === 'strategy') return (
    <section className="pg black">
      <Head d={d} n={n} />
      <Fit key={strategyTitleFor(d)} max={168} lines={2} dep={strategyTitleFor(d)} className="pg-title pg-fade">{strategyTitleFor(d)}<Dot c="lime" /></Fit>
      <p key={strategyIntroFor(d)} className="pg-intro pg-fade">{strategyIntroFor(d)}</p>
      <div className="pg-core">
        <div><small>{d.coreLabel}</small><Fit key={coreWordFor(d)} max={84} dep={coreWordFor(d)} className="pg-core-w pg-fade">{coreWordFor(d)}</Fit></div>
        <p key={coreTextFor(d)} className="pg-fade">{coreTextFor(d)}</p>
      </div>
      <Rows key={pillarsFor(d).map((p) => p.title).join('|')} items={pillarsFor(d)} cls="pillars pg-fade-rows" />
    </section>
  )
  if (k === 'scope') return (
    <section className="pg white">
      <Head d={d} n={n} />
      <div className="pg-scope-top">
        <Fit max={160} dep={d.scopeTitle} className="pg-title">{d.scopeTitle}<Dot c="blue" /></Fit>
        <p><b>{d.scopeLead}</b> {d.scopeText}</p>
      </div>
      <div className="pg-grid">
        {d.scope.map((x, i) => <div key={i}><h3>{x.title}</h3><p>{x.text}</p></div>)}
      </div>
    </section>
  )
  if (k === 'process') return (
    <section className="pg white">
      <Head d={d} n={n} header={d.processHeader || d.header} />
      <Fit max={168} dep={d.processTitle} className="pg-title">{d.processTitle}<Dot c="blue" /></Fit>
      <p className="pg-intro blue">{d.processIntro}</p>
      <p className="pg-caps">{d.processSub}</p>
      <Rows items={d.process} cls="steps" />
    </section>
  )
  if (k === 'content') return <PlansPage b={d.content} d={d} n={n} bg="lime" />
  if (k === 'smm') return <PlansPage b={d.smm} d={d} n={n} bg="white" />
  if (k === 'combo') return <PlansPage b={d.combo} d={d} n={n} bg="lime" />
  if (k === 'ads') return <PlansPage b={d.ads} d={d} n={n} bg="lime" />
  if (k === 'seo') return <PlansPage b={d.seo} d={d} n={n} bg="white" />
  if (k === 'gads') return <PlansPage b={d.gads} d={d} n={n} bg="lime" />
  if (k === 'web') return <PlansPage b={d.web} d={d} n={n} bg="white" />
  if (k === 'brand') return <BrandPage b={d.brand} d={d} n={n} />
  if (k === 'investment') return <Invest d={d} n={n} />
  return <Close d={d} n={n} />
}

function Rows({ items, cls }: { items: Item[]; cls: string }) {
  return (
    <div className={'pg-rows ' + cls}>
      {items.map((x, i) => (
        <div key={i} className="pg-row">
          <b className="pg-num">{nn(i + 1)}</b>
          <Fit max={50} dep={x.title} className="pg-row-t">{x.title}</Fit>
          <p>{x.text}</p>
        </div>
      ))}
    </div>
  )
}

function Cover({ d }: { d: ProposalData }) {
  const w = wordsOf(d)
  const words = d.coverTitle.trim().split(/\s+/).filter(Boolean)
  return (
    <section className="pg black cover">
      <span className="pg-ball" />
      <Fit max={150} dep={d.coverTitle} className="pg-cover-t">
        {words.map((w, i) => <span key={i}>{w}{i === words.length - 1 && <Dot c="lime" />}{i < words.length - 1 && <br />}</span>)}
      </Fit>
      <p className="pg-cover-s">{d.coverSub}</p>
      <div className="pg-foot">
        <div><small>{w.prepFor}</small><b>{d.client || '—'}</b>{d.ref && <small className="ref">{d.ref}</small>}</div>
        <div className="mid"><small>{w.prepBy}</small><img src={d.look.logo || LOGO_W} alt={d.look.name} style={{ width: 78 * logoScale(d) }} /></div>
        <div className="r"><small>{w.period}</small><b>{d.periodFrom ? periodDate(d.periodFrom) + ' – ' + periodDate(d.periodTo) : '—'}</b></div>
      </div>
    </section>
  )
}

const COLS = ['c-white', 'c-black', 'c-blue', 'c-white']

function PlansPage({ b, d, n, bg }: { b: PlanBlock; d: ProposalData; n: number; bg: 'lime' | 'white' }) {
  return (
    <section className={'pg ' + bg}>
      <Head d={d} n={n} />
      <Fit max={132} lines={2} dep={b.heading} className="pg-title">{b.heading}<Dot c="blue" /></Fit>
      <p className="pg-intro">{b.intro}</p>
      <PlanTable b={b} />
    </section>
  )
}

/** The options side by side with their prices, and the notes under them. */
function PlanTable({ b, short }: { b: PlanBlock; /** Only as tall as its text, to leave room for more below. */ short?: boolean }) {
  return (
    <>
      <div className={'pg-plans' + (short ? ' short' : '')}>
        <div className="pg-plans-h"><span>{b.label}</span><span>{b.billing === 'one-time' ? 'One-time' : 'Monthly'}</span></div>
        <div className="pg-plans-b" style={{ gridTemplateColumns: `repeat(${b.plans.length}, 1fr)` }}>
          {b.plans.map((x, i) => (
            <div key={i} className={'pg-plan ' + COLS[i]}>
              <h4>{x.name}</h4>
              <div className="pg-badge-slot">{b.recommended === i && <span className="pg-badge">Recommended</span>}</div>
              <div className="pg-price"><span className="rs">₹</span>{money(x.price)}</div>
              <small>{b.billing === 'one-time' ? 'one-time' : 'per month'}</small>
              <ul>{x.items.filter((s) => s.trim()).map((s, j) => <li key={j}>{s}</li>)}</ul>
              {x.foot && <p className="pg-plan-f">{x.foot}</p>}
            </div>
          ))}
        </div>
      </div>
      {!!b.notes.length && (
        <div className="pg-notes">
          {b.notes.map((x, i) => <div key={i}><b>{x.title}</b><span>{x.text}</span></div>)}
        </div>
      )}
    </>
  )
}

function BrandPage({ b, d, n }: { b: BrandBlock; d: ProposalData; n: number }) {
  const on = b.items.filter((x) => x.on && x.name.trim())
  const t = brandTotal(b)
  return (
    <section className="pg white">
      <Head d={d} n={n} />
      <Fit max={150} lines={2} dep={b.heading} className="pg-title">{b.heading}<Dot c="blue" /></Fit>
      <p className="pg-intro">{b.intro}</p>
      <div className={'pg-brand' + (on.length > 9 ? ' tight' : '')}>
        <div className="pg-plans-h"><span>{b.label}</span><span>{b.billing === 'monthly' ? 'Monthly' : 'One-time'}</span></div>
        {on.map((x, i) => (
          <div key={i} className="pg-brand-r">
            <b className="pg-brand-n">{nn(i + 1)}</b>
            <div><h4>{x.name}</h4>{x.text && <p>{x.text}</p>}</div>
            <strong><span className="rs">₹</span>{money(x.price)}</strong>
          </div>
        ))}
        {!on.length && <div className="pg-brand-r"><span /><p>Tick the designs this client needs in the side panel.</p></div>}
        <div className="pg-inv-t"><b>Branding total</b><strong><span className="rs">₹</span>{money(t.price)}</strong></div>
      </div>
      {!!b.notes.length && (
        <div className="pg-notes">
          {b.notes.map((x, i) => <div key={i}><b>{x.title}</b><span>{x.text}</span></div>)}
        </div>
      )}
    </section>
  )
}

interface InvRow { name: string; sub: string; price: number | null }
const sum = (rows: InvRow[]) => (rows.length && rows.every((r) => r.price !== null) ? rows.reduce((t, r) => t + (r.price || 0), 0) : null)

function Invest({ d, n }: { d: ProposalData; n: number }) {
  const mRows: InvRow[] = [], oRows: InvRow[] = []
  const put = (billing: Billing | undefined, r: InvRow) => (billing === 'one-time' ? oRows : mRows).push(r)
  const plan = (b: PlanBlock) => { const p = b.plans[b.selected]; if (p) put(b.billing, { name: b.heading, sub: p.name, price: p.price }) }
  for (const k of ['content', 'smm', 'combo', 'ads', 'seo', 'gads', 'web'] as PlanKey[]) if (d.show[k]) plan(d[k])
  if (d.show.brand) {
    const t = brandTotal(d.brand)
    if (t.n) put(d.brand.billing || 'one-time', { name: d.brand.heading, sub: t.n + (t.n === 1 ? ' design' : ' designs'), price: t.price })
  }
  d.own.filter((s) => s.show).forEach(plan)
  const table = (label: string, rows: InvRow[], total: string) => (
    <div className="pg-inv">
      <div className="pg-inv-h">{label}</div>
      {rows.map((r, i) => (
        <div key={i} className="pg-inv-r"><b>{r.name}</b><span>{r.sub}</span><strong><span className="rs">₹</span>{money(r.price)}</strong></div>
      ))}
      <div className="pg-inv-t"><b>{total}</b><strong><span className="rs">₹</span>{money(sum(rows))}</strong></div>
    </div>
  )
  return (
    <section className="pg lime">
      <Head d={d} n={n} />
      <Fit max={160} dep={d.investTitle} className="pg-title">{d.investTitle}<Dot c="blue" /></Fit>
      <p className="pg-intro">{d.investIntro}</p>
      {!!mRows.length && table('Monthly', mRows, 'Monthly total')}
      {!!oRows.length && table('One-time', oRows, 'One-time total')}
      {!mRows.length && !oRows.length && (
        <div className="pg-inv"><div className="pg-inv-h">Monthly</div><div className="pg-inv-r"><span>Pick the client's option on each service in the side panel.</span></div></div>
      )}
      <p className="pg-small">{d.investNote}</p>
    </section>
  )
}

// ---------------------------------------------------------------- custom pages

/** The page of a service added by hand: title, its options, then the blocks. */
function OwnPg({ s, pg, d, n }: { s: OwnService; pg: OwnPage; d: ProposalData; n: number }) {
  const dark = pg.bg === 'black' || pg.bg === 'blue'
  return (
    <section className={'pg ' + pg.bg + ' custom'}>
      {pg.head ? <Head d={d} n={n} /> : <div style={{ height: 44 }} />}
      {s.heading && <Fit max={pg.titleSize === 'big' ? 132 : TSIZE[pg.titleSize]} lines={2} dep={s.heading + pg.titleSize} className="pg-title">{s.heading}{pg.dot && <Dot c={dark ? 'lime' : 'blue'} />}</Fit>}
      {s.intro && <p className="pg-intro">{s.intro}</p>}
      {pg.table && <PlanTable b={s} short={pg.blocks.length > 0} />}
      {(pg.blocks.length > 0 || !pg.table) && <div className="pg-cbody" data-key={'s:' + s.id}>{pg.blocks.map((b) => <BlockView key={b.id} b={b} dark={dark} />)}</div>}
    </section>
  )
}

const TSIZE = { big: 150, medium: 96, small: 60 }

function CustomPg({ c, d, n }: { c: CustomPage; d: ProposalData; n: number }) {
  const dark = c.bg === 'black' || c.bg === 'blue'
  return (
    <section className={'pg ' + c.bg + ' custom'}>
      {c.head ? <Head d={d} n={n} /> : <div style={{ height: 44 }} />}
      {c.title && <Fit max={TSIZE[c.titleSize] || 150} lines={2} dep={c.title + c.titleSize} className="pg-title">{c.title}{c.dot && <Dot c={dark ? 'lime' : 'blue'} />}</Fit>}
      {c.intro && <p className="pg-intro">{c.intro}</p>}
      <div className="pg-cbody" data-key={'x:' + c.id}>
        {c.blocks.map((b) => <BlockView key={b.id} b={b} dark={dark} />)}
      </div>
    </section>
  )
}

function BlockView({ b, dark }: { b: Block; dark: boolean }) {
  switch (b.type) {
    case 'heading': return <h3 className="pg-c-h">{b.text}</h3>
    case 'text': return <p className="pg-c-t">{b.text}</p>
    case 'list': return <ul className="pg-c-l">{(b.lines || []).filter((x) => x.trim()).map((x, i) => <li key={i}>{x}</li>)}</ul>
    case 'rows': return <Rows items={b.items || []} cls={dark ? 'pillars' : 'steps'} />
    case 'grid': return <div className="pg-grid">{(b.items || []).map((x, i) => <div key={i}><h3>{x.title}</h3><p>{x.text}</p></div>)}</div>
    case 'notes': return <div className="pg-notes">{(b.items || []).map((x, i) => <div key={i}><b>{x.title}</b><span>{x.text}</span></div>)}</div>
    case 'space': return <div style={{ height: b.height || 40 }} />
    case 'image': return b.src
      ? <figure className="pg-c-img"><img src={b.src} alt="" style={{ height: b.height || 340, objectFit: b.fit || 'cover' }} />{b.caption && <figcaption>{b.caption}</figcaption>}</figure>
      : <div className="pg-c-noimg" style={{ height: b.height || 340 }}>Image</div>
    case 'table': {
      const rows = (b.rows || []).filter((r) => r.name.trim())
      const tot = rows.length && rows.every((r) => r.price !== null) ? rows.reduce((t, r) => t + (r.price || 0), 0) : null
      return (
        <div className="pg-inv">
          {b.label && <div className="pg-inv-h">{b.label}</div>}
          {rows.map((r, i) => <div key={i} className="pg-inv-r"><b>{r.name}</b><span>{r.sub}</span><strong><span className="rs">₹</span>{money(r.price)}</strong></div>)}
          {b.total && <div className="pg-inv-t"><b>{b.totalLabel || 'Total'}</b><strong><span className="rs">₹</span>{money(tot)}</strong></div>}
        </div>
      )
    }
  }
  return null
}

const BLOCKS: Array<[BlockType, string]> = [
  ['heading', 'Heading'], ['text', 'Paragraph'], ['list', 'Bullet list'], ['rows', 'Numbered steps'],
  ['grid', 'Boxes'], ['table', 'Price table'], ['image', 'Image'], ['notes', 'Notes box'], ['space', 'Space'],
]
const BG: Array<[Bg, string]> = [['white', 'White'], ['black', 'Black'], ['lime', 'Lime'], ['blue', 'Blue']]

type PageLook = Pick<CustomPage, 'after' | 'bg' | 'title' | 'titleSize' | 'dot' | 'head' | 'intro' | 'blocks'>
/** Where a page goes, its look and its content blocks: for custom pages and for services added by hand. */
function PageFields({ d, c, set, titleLabel, moved }: { d: ProposalData; c: PageLook; set: (patch: Partial<PageLook>) => void; /** Left out = the title is typed elsewhere. */ titleLabel?: string; moved?: () => void }) {
  return (
    <>
      <div className="pp-two">
        <label className="pp-f"><span>Where it goes</span>
          <select value={c.after} onChange={(e) => { set({ after: e.target.value as CustomPage['after'] }); if (moved) setTimeout(moved, 80) }}>
            <option value="start">At the very start</option>
            {PAGES.map(([k, label]) => <option key={k} value={k}>After {label}{d.show[k] ? '' : ' (hidden)'}</option>)}
          </select>
        </label>
        <label className="pp-f"><span>Background</span>
          <select value={c.bg} onChange={(e) => set({ bg: e.target.value as Bg })}>{BG.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
      </div>
      {titleLabel && <F label={titleLabel} value={c.title} onChange={(v) => set({ title: v })} />}
      <div className="pp-two">
        <label className="pp-f"><span>Title size</span>
          <select value={c.titleSize} onChange={(e) => set({ titleSize: e.target.value as CustomPage['titleSize'] })}>
            <option value="big">Big</option><option value="medium">Medium</option><option value="small">Small</option>
          </select>
        </label>
        <div className="pp-checks">
          <label className="pp-tick"><input type="checkbox" checked={c.dot} onChange={(e) => set({ dot: e.target.checked })} /><span>Dot after title</span></label>
          <label className="pp-tick"><input type="checkbox" checked={c.head} onChange={(e) => set({ head: e.target.checked })} /><span>Header & section no.</span></label>
        </div>
      </div>
      <F label="Line under the title (optional)" value={c.intro} area onChange={(v) => set({ intro: v })} />
      <p className="pp-h">Content blocks</p>
      {c.blocks.map((b, j) => (
        <div key={b.id} className="pp-item">
          <div className="pp-item-h">
            <b>{BLOCKS.find(([t]) => t === b.type)?.[1]}</b>
            <span>
              <button type="button" aria-label="Move up" disabled={j === 0} onClick={() => set({ blocks: move(c.blocks, j, j - 1) })}>↑</button>
              <button type="button" aria-label="Move down" disabled={j === c.blocks.length - 1} onClick={() => set({ blocks: move(c.blocks, j, j + 1) })}>↓</button>
              <button type="button" aria-label="Remove block" onClick={() => set({ blocks: c.blocks.filter((x) => x.id !== b.id) })}>✕</button>
            </span>
          </div>
          <BlockEdit b={b} set={(patch) => set({ blocks: c.blocks.map((x) => (x.id === b.id ? { ...x, ...patch } : x)) })} />
        </div>
      ))}
      <div className="pp-addblocks">
        <span>Add a block</span>
        <div>{BLOCKS.map(([t, l]) => <button key={t} type="button" onClick={() => set({ blocks: [...c.blocks, newBlock(t)] })}>+ {l}</button>)}</div>
      </div>
    </>
  )
}

function CustomSec({ c, i, d, up, jump }: { c: CustomPage; i: number; d: ProposalData; up: Up; jump: (k: string) => void }) {
  const [delArm, setDelArm] = useState(false)
  const set = (patch: Partial<CustomPage>) => up({ custom: d.custom.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) })
  const key = 'x:' + c.id
  function remove() {
    if (!delArm) { setDelArm(true); setTimeout(() => setDelArm(false), 4000); return }
    up({ custom: d.custom.filter((x) => x.id !== c.id) })
  }
  function duplicate() {
    const copy: CustomPage = { ...structuredClone(c), id: uid(), title: c.title + ' (copy)' }
    copy.blocks = copy.blocks.map((b) => ({ ...b, id: uid() }))
    const list = d.custom.slice(); list.splice(i + 1, 0, copy); up({ custom: list })
  }
  return (
    <details className={'pp-sec pp-csec' + (c.show ? '' : ' off')} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) jump(key) }}>
      <summary>
        <span>{c.title || 'Custom page'}</span>
        <label className="pp-show" onClick={(e) => e.stopPropagation()} title="Include this page in the proposal">
          <input type="checkbox" checked={c.show} onChange={(e) => set({ show: e.target.checked })} />
          <span>{c.show ? 'Shown' : 'Hidden'}</span>
        </label>
      </summary>
      <div className="pp-sec-b">
        <PageFields d={d} c={c} set={set} titleLabel="Title (leave empty for none)" moved={() => jump(key)} />
        <div className="pp-cacts">
          <button type="button" className="btn ghost" onClick={duplicate}>Duplicate page</button>
          <button type="button" className={'btn ghost pp-del' + (delArm ? ' armed' : '')} onClick={remove}>{delArm ? 'Tap again to delete' : 'Delete page'}</button>
        </div>
      </div>
    </details>
  )
}

function BlockEdit({ b, set }: { b: Block; set: (patch: Partial<Block>) => void }) {
  const file = useRef<HTMLInputElement>(null)
  switch (b.type) {
    case 'heading': return <F label="Heading" value={b.text || ''} onChange={(v) => set({ text: v })} />
    case 'text': return <F label="Text" area value={b.text || ''} onChange={(v) => set({ text: v })} />
    case 'list': return (
      <label className="pp-f"><span>Points (one per line)</span>
        <textarea rows={Math.min(10, Math.max(3, (b.lines || []).length + 1))} value={(b.lines || []).join('\n')} onChange={(e) => set({ lines: e.target.value.split('\n') })} />
      </label>
    )
    case 'rows': return <Items value={b.items || []} onChange={(v) => set({ items: v })} what="Step" max={8} />
    case 'grid': return <Items value={b.items || []} onChange={(v) => set({ items: v })} what="Box" max={8} />
    case 'notes': return <Items value={b.items || []} onChange={(v) => set({ items: v })} what="Note" max={6} titleLabel="Label" />
    case 'space': return (
      <label className="pp-f"><span>Height</span>
        <select value={b.height || 40} onChange={(e) => set({ height: +e.target.value })}>
          {[20, 40, 80, 140, 220].map((h) => <option key={h} value={h}>{h}px</option>)}
        </select>
      </label>
    )
    case 'image': return (
      <>
        <div className="pp-logos">
          <div className="pp-logo" style={{ gridColumn: '1 / -1', height: 110 }}>
            {b.src ? <img src={b.src} alt="" style={{ maxHeight: 90 }} /> : <span style={{ position: 'static', color: 'var(--muted)', fontSize: 13 }}>No image yet</span>}
          </div>
        </div>
        <div className="pp-two">
          <button type="button" className="pp-add" onClick={() => file.current?.click()}>{b.src ? 'Change image' : '+ Upload image'}</button>
          {b.src && <button type="button" className="pp-add" onClick={() => set({ src: '' })}>Remove image</button>}
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (!f) return
          try { set({ src: await logoFromFile(f, 1400) }) } catch { toast(f.name + ' is not an image.') }
        }} />
        <div className="pp-two">
          <label className="pp-f"><span>Height</span>
            <select value={b.height || 340} onChange={(e) => set({ height: +e.target.value })}>
              <option value={200}>Small</option><option value={340}>Medium</option><option value={520}>Large</option><option value={760}>Most of the page</option>
            </select>
          </label>
          <label className="pp-f"><span>Fit</span>
            <select value={b.fit || 'cover'} onChange={(e) => set({ fit: e.target.value as Block['fit'] })}>
              <option value="cover">Fill the box (crop)</option><option value="contain">Show whole image</option>
            </select>
          </label>
        </div>
        <F label="Caption (optional)" value={b.caption || ''} onChange={(v) => set({ caption: v })} />
      </>
    )
    case 'table': {
      const rows = b.rows || []
      const setRow = (i: number, patch: Partial<NonNullable<Block['rows']>[number]>) => set({ rows: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) })
      return (
        <>
          <F label="Table label" value={b.label || ''} onChange={(v) => set({ label: v })} />
          {rows.map((r, i) => (
            <div key={i} className="pp-trow">
              <input aria-label="Name" placeholder="Name" value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} />
              <input aria-label="Detail" placeholder="Detail" value={r.sub} onChange={(e) => setRow(i, { sub: e.target.value })} />
              <input aria-label="Price" type="number" min={0} placeholder="₹" value={r.price ?? ''} onChange={(e) => setRow(i, { price: e.target.value === '' ? null : Math.max(0, +e.target.value) })} />
              <button type="button" aria-label="Remove row" onClick={() => set({ rows: rows.filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
          <button type="button" className="pp-add" onClick={() => set({ rows: [...rows, { name: '', sub: '', price: null }] })}>+ Add row</button>
          <div className="pp-two">
            <label className="pp-tick"><input type="checkbox" checked={!!b.total} onChange={(e) => set({ total: e.target.checked })} /><span>Show total</span></label>
            {b.total && <F label="Total label" value={b.totalLabel || ''} onChange={(v) => set({ totalLabel: v })} />}
          </div>
        </>
      )
    }
  }
  return null
}

// An image, not inline drawing: inline icons are left out of the Save to Drive copy.
const SHAKE = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="288" height="288" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/></svg>')
const Shake = () => <img src={SHAKE} alt="" />

function Close({ d, n }: { d: ProposalData; n: number }) {
  return (
    <section className="pg blue close">
      <Head d={d} n={n} />
      <Fit max={150} dep={d.closeTitle1 + d.closeTitle2} className="pg-close-t"><span>{d.closeTitle1}</span><br /><span className="l">{d.closeTitle2}</span></Fit>
      <div className="pg-hands">
        <span className="box"><img src={d.look.logo || LOGO_W} alt={d.look.name} style={d.look.logoSize ? { transform: `scale(${Math.min(1.15, logoScale(d))})` } : undefined} /></span>
        <span className="shake"><Shake /></span>
        {d.logos.map((s, i) => <span key={i} className="box"><img className="wht" src={s} alt="" /></span>)}
        {!d.logos.length && <span className="box"><em>{d.client || 'Client'}</em></span>}
      </div>
      <div className="pg-steps">
        {d.steps.map((s, i) => <div key={i}><b>{nn(i + 1)}</b><span>{s}</span></div>)}
      </div>
      <div className="pg-split-l">{d.splitsLabel}</div>
      <div className="pg-splits">
        {d.splits.map((s, i) => <div key={i}><b>{s.pct}</b><span>{s.title}</span><p>{s.text}</p></div>)}
      </div>
      <div className="pg-close-f">
        <p>{d.closeNote}</p>
        <div><span>{d.email}</span><span>{d.website}</span></div>
      </div>
    </section>
  )
}

