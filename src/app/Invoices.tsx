// Proposals > Invoices: turn a proposal into a pro forma invoice, take part payments on it, and make it the final invoice.
// How a bill is stored and added up: billData.ts. The paper itself: InvoiceDoc.tsx.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { sb } from '../supa'
import { DEFAULT_COMPANY, type Company } from '../docs/engine'
import { SaveToDrive } from './Drive'
import { pdfName } from './docCode'
import {
  askName, askNow, createBill, changesIn, isMonthly, lastDay, lineFor, lineTotal, listBills, makeFinal, nextAsk, NotSetUp, offerOf, paidOf, partsOf, plusMonths, r2, saveBill, servicesOf, TAXES, totals,
  type Ask, type Bill, type BillData, type Line, type Tax,
} from './billData'
import { loadAll, saveSettings } from '../docs/docData'
import { LookFields, ownLook } from '../docs/LookFields'
import { day, footName, invoicePages, paperOf, type Paper } from './InvoiceDoc'
import { iso, toast } from './lib'
import { PAGE_H, PAGE_W, pagesPdf } from './pagePdf'
import type { Proposal } from './proposalData'

const inr = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 })
const why = (e: unknown) => (e as Error)?.message || 'check your connection and try again.'
const toNum = (s: string) => r2(Math.max(0, Number(s) || 0))
const vars = (d: BillData) => ({ '--pg-dark': d.look.dark, '--pg-lime': d.look.lime, '--pg-blue': d.look.blue }) as CSSProperties
const numberOf = (b: Bill) => (b.stage === 'final' ? b.number : b.pf_number) || ''

/** A pro forma that became a final invoice. It is the same row, with the pro forma kept in pf_data, and is listed as both. */
const converted = (b: Bill) => b.stage === 'final' && !!b.pf_number

interface P { at: string; proposals: Proposal[]; go: (inv: string) => void; onProposal: (id: number) => void }

export default function Invoices({ at, proposals, go, onProposal }: P) {
  const [bills, setBills] = useState<Bill[] | null>(null)
  const [co, setCo] = useState<Company>(DEFAULT_COMPANY)
  const [err, setErr] = useState<unknown>(null)
  useEffect(() => {
    listBills().then(setBills).catch(setErr)
    // The address and GSTIN set under Documents > Settings; the usual ones when nothing was changed there.
    sb.from('hr_documents').select('data').eq('template', 'settings').limit(1).then((r) => {
      const s = (r.data as unknown as Array<{ data?: { company?: Partial<Company> } }> | null)?.[0]?.data?.company
      if (s) setCo({ ...DEFAULT_COMPANY, ...s })
    }, () => {})
  }, [])
  const put = (b: Bill) => setBills((l) => [b, ...(l || []).filter((x) => x.id !== b.id)].sort((a, z) => z.id - a.id))
  const back = <button type="button" className="btn ghost" onClick={() => go('list')}>← All invoices</button>

  if (err) return <div className="iv-stack"><Tabs onProposals={() => go('')} /><div className="iv-box"><h3>{err instanceof NotSetUp ? 'One step left' : 'Could not load the invoices'}</h3><p>{err instanceof NotSetUp ? 'Run supabase/45_proposal_invoices.sql once in Supabase (SQL Editor). Then reload this page.' : why(err)}</p></div></div>
  if (!bills) return <p className="note">Loading invoices…</p>
  if (at === 'list') return <List bills={bills} go={go} />

  const [, kind = '', id] = /^(?:(\w+)-)?(\d+)$/.exec(at) || []
  const missing = <div className="iv-stack"><p className="note">This was not found.</p><div>{back}</div></div>
  if (kind === 'proforma' || kind === 'final') {
    const p = proposals.find((x) => x.id === +id)
    return p ? <Form key={at} kind={kind} p={p} bills={bills} co={co} onCo={setCo} onCancel={() => onProposal(p.id)} onDone={(b) => { put(b); go(String(b.id)) }} /> : missing
  }
  const b = bills.find((x) => x.id === +id)
  if (!b) return missing
  const p = proposals.find((x) => x.id === b.proposal_id)
  if (kind === 'pf') return converted(b) ? <Converted key={at} b={b} co={co} go={go} back={back} /> : <One key={b.id} b={b} p={p} co={co} put={put} go={go} back={back} onProposal={onProposal} />
  if (kind && b.status === 'open' && !(kind === 'convert' && b.stage === 'final')) return <Form key={at} kind={kind as Kind} b={b} p={p} bills={bills} co={co} onCo={setCo} onCancel={() => go(String(b.id))} onDone={(x) => { put(x); go(String(x.id)) }} />
  return <One key={b.id} b={b} p={p} co={co} put={put} go={go} back={back} onProposal={onProposal} />
}

const Tabs = ({ onProposals }: { onProposals: () => void }) => (
  <div><div className="iv-tabs" role="group" aria-label="Show">
    <button type="button" aria-pressed={false} onClick={onProposals}>Proposals</button>
    <button type="button" aria-pressed>Invoices</button>
  </div></div>
)

// ---------------------------------------------------------------- list

function Tag({ b }: { b: Bill }) {
  if (b.status === 'cancelled') return <span className="iv-tag off">Cancelled</span>
  return <span className={'iv-tag ' + b.stage}>{b.stage === 'final' ? 'Final invoice' : 'Pro forma'}</span>
}
function standing(b: Bill): string {
  const { total } = totals(b.data), paid = paidOf(b.payments), left = r2(total - paid)
  if (b.status === 'cancelled') return inr(total)
  if (left < 0) return 'Received ' + inr(-left) + ' extra'
  if (!left) return 'Paid in full, ' + inr(total)
  return (paid ? inr(paid) + ' received, ' : '') + inr(left) + ' left' + (b.data.due < iso(0) ? ' · due date passed' : '')
}

function List({ bills, go }: { bills: Bill[]; go: (inv: string) => void }) {
  const [show, setShow] = useState<'all' | 'proforma' | 'final'>('all')
  const list = bills.flatMap((b) => [...(show === 'all' || b.stage === show ? [{ b, pf: false }] : []), ...(show !== 'final' && converted(b) ? [{ b, pf: true }] : [])])
  return (
    <div className="pp-list">
      <Tabs onProposals={() => go('')} />
      <div className="pp-list-head"><div><h2>Invoices</h2><p>Made from your proposals. Open a proposal and tap Pro forma invoice or Final invoice to add one.</p></div></div>
      {bills.length > 0 && <div className="iv-tabs" role="group" aria-label="Filter">{([['all', 'All'], ['proforma', 'Pro forma'], ['final', 'Final']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}</div>}
      <div className="iv-stack">
        {list.map(({ b, pf }) => pf ? (
          <button key={'pf' + b.id} type="button" className="iv-row" onClick={() => go('pf-' + b.id)}>
            <span><b>{b.client}</b><span className="iv-tag">Pro forma</span></span>
            <small>{b.pf_number}{b.pf_date && ' · ' + day(b.pf_date)}</small>
            <small className="iv-conv">✓ Converted to final invoice {b.number}{b.status === 'cancelled' && ' (cancelled)'}</small>
          </button>
        ) : (
          <button key={b.id} type="button" className="iv-row" onClick={() => go(String(b.id))}>
            <span><b>{b.client}</b><Tag b={b} /></span>
            <small>{numberOf(b)}{b.stage === 'proforma' ? b.pf_date && ' · ' + day(b.pf_date) : b.issued && ' · ' + day(b.issued)}</small>
            <small>{standing(b)}</small>
          </button>
        ))}
        {!list.length && <p className="empty" style={{ color: 'var(--mute-inv)' }}>{bills.length ? 'None here.' : 'No invoices yet.'}</p>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- preview

function Sheets({ paper, co }: { paper: Paper; co: Company }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.4)
  useLayoutEffect(() => {
    const el = box.current!
    const fit = () => setScale(Math.min(1, el.clientWidth / PAGE_W))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div className="pp-prev" ref={box} style={vars(paper.data)}>
      {invoicePages(paper, co).map((x, i) => <div key={i} className="pp-slot" style={{ height: PAGE_H * scale + 8 }}><div className="pp-scale" style={{ transform: `scale(${scale})` }}>{x}</div></div>)}
    </div>
  )
}

const fileName = (p: Paper) => pdfName(p.final ? 'Invoice' : 'Pro Forma Invoice', p.client, p.number, 'Client Name')
const pdfOf = (p: Paper, co: Company) => pagesPdf(<>{invoicePages(p, co).map((x, i) => <div key={i} className="pg-wrap">{x}</div>)}</>, vars(p.data))
function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name + '.pdf'
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

// ---------------------------------------------------------------- make or change one

type Kind = 'proforma' | 'final' | 'edit' | 'convert' | 'next'
type Draft = Omit<Line, 'amount'> & { amt: string }
const WORDS: Record<Kind, [string, string]> = {
  proforma: ['New pro forma invoice', 'Create pro forma invoice'], final: ['New final invoice', 'Create final invoice'], edit: ['Edit', 'Save changes'],
  convert: ['Make the final invoice', 'Create final invoice'], next: ['Bill the next month', 'Create pro forma invoice'],
}
const draft = (l: Line): Draft => { const { amount, ...x } = l; return { ...x, amt: amount ? String(amount) : '' } }

function Form({ kind, b, p, bills, co, onCo, onCancel, onDone }: { kind: Kind; b?: Bill; p?: Proposal; bills: Bill[]; co: Company; onCo: (c: Company) => void; onCancel: () => void; onDone: (b: Bill) => void }) {
  const final = kind === 'final' || kind === 'convert' || (kind === 'edit' && b?.stage === 'final')
  const services = p ? servicesOf(p.data) : []
  const [client, setClient] = useState(b?.client || p?.client || '')
  const [lines, setLines] = useState<Draft[]>(() => (b
    ? b.data.lines.filter((l) => kind !== 'next' || l.monthly)
    : services.filter((s) => s.picked >= 0 && s.options[s.picked]).map((s) => lineFor(s, s.picked))).map(draft))
  const [date, setDate] = useState((kind === 'edit' && (b!.stage === 'final' ? b!.issued : b!.pf_date)) || iso(0))
  const [d, setD] = useState<BillData>(() => {
    if (b && kind === 'next') return { ...b.data, foot: undefined, from: plusMonths(b.data.from, b.data.months), months: 1, due: iso(7), ask: b.data.parts.length ? { k: 'part', i: 0 } : { k: 'full' } }
    if (b) return { ...b.data, foot: kind === 'convert' ? undefined : b.data.foot, due: kind === 'convert' && b.data.due < iso(0) ? iso(7) : b.data.due }
    // Filled in from the client's last invoice; payment details and GST from the last one of anybody.
    const same = bills.find((x) => x.client.trim().toLowerCase() === (p?.client || '').trim().toLowerCase()), last = bills[0], parts = partsOf(p!.data)
    return {
      lines: [], from: p!.data.periodFrom || iso(0).slice(0, 8) + '01', months: 1, address: same?.data.address || '', gstin: same?.data.gstin || '', tax: (same || last)?.data.tax || 'local', sac: last?.data.sac || '',
      due: iso(7), payTo: bills.find((x) => x.data.payTo.trim())?.data.payTo || '', parts, ask: parts.length && !final ? { k: 'part', i: 0 } : { k: 'full' }, look: p!.data.look,
    }
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const up = (x: Partial<BillData>) => setD((o) => ({ ...o, ...x }))
  const setLine = (i: number, x: Partial<Draft>) => setLines((l) => l.map((o, j) => (j === i ? { ...o, ...x } : o)))
  const pick = (key: string, l: Line | null) => setLines((old) => {
    const i = old.findIndex((x) => x.key === key)
    if (!l) return old.filter((x) => x.key !== key)
    return i < 0 ? [...old, draft(l)] : old.map((x, j) => (j === i ? draft(l) : x))
  })

  const [changes, setChanges] = useState(() => (p && b && kind !== 'next' ? changesIn(p.data, b.data.seen) : []))
  function useChanges() {
    changes.forEach((c) => { if (c.key !== 'parts') pick(c.key, c.line) })
    if (changes.some((c) => c.key === 'parts')) up({ parts: partsOf(p!.data), ask: d.ask.k === 'part' ? { k: 'part', i: 0 } : d.ask })
    setChanges([])
  }

  const payments = kind === 'convert' || kind === 'edit' ? b!.payments : []
  const data: BillData = { ...d, seen: p ? offerOf(p.data) : d.seen, lines: lines.map(({ amt, ...l }) => ({ ...l, name: l.name.trim(), text: l.text.trim(), amount: toNum(amt) })) }
  data.ask = nextAsk(data, payments, payments)
  const sums = totals(data), paid = paidOf(payments)
  const paper: Paper = { final, client: client.trim() || 'Client name', number: kind === 'edit' ? numberOf(b!) : 'Number given on saving', date, pfNumber: kind === 'convert' || kind === 'edit' ? (final && b!.pf_number) || '' : '', data, payments }

  async function forAll() {
    if (!confirm('Use this header, footer, logo and these colours on every invoice and letter?\n\nInvoices already sent also show it when you download them again. Ones with their own design keep it.')) return
    setBusy(true); setErr('')
    try {
      const { settings } = await loadAll(), company = { ...settings.company, ...d.brand }
      await saveSettings({ ...settings, company })
      onCo(company); up({ brand: undefined }); toast('Every invoice and letter now uses this design.')
    } catch (e) { setErr('Not saved: ' + why(e)) }
    setBusy(false)
  }

  async function save() {
    if (busy) return
    if (!client.trim()) return setErr('Type the client name.')
    if (!data.lines.length) return setErr('Choose what the client took.')
    const bad = data.lines.find((l) => !l.name || !l.amount)
    if (bad) return setErr(bad.name ? 'Type the price for ' + bad.name + '.' : 'Every line needs a name.')
    if (!date || !d.due || d.due < date) return setErr('The pay by date must be on or after the invoice date.')
    if (isMonthly(data) && !d.from) return setErr('Choose the day the work starts.')
    setBusy(true); setErr('')
    try {
      const name = client.trim()
      const x = kind === 'convert' ? await makeFinal(b!, name, data, date)
        : kind === 'edit' ? await saveBill(b!, { client: name, data, ...(final ? { issued: date } : { pf_date: date }) })
          : await createBill({ proposal_id: p?.id ?? b?.proposal_id ?? null, client: name, stage: final ? 'final' : 'proforma', data }, date)
      toast(kind === 'edit' ? 'Saved.' : kind === 'convert' ? 'Converted to final invoice ' + x.number + '. The pro forma stays in the list.' : numberOf(x) + ' created.')
      onDone(x)
    } catch (e) { setErr('Not saved: ' + why(e)); setBusy(false) }
  }

  const text = (label: string, value: string, set: (v: string) => void, x: { area?: boolean; type?: string; hint?: string; max?: number } = {}) => (
    <label className="pp-f"><span>{label}</span>{x.area
      ? <textarea rows={3} maxLength={x.max || 600} value={value} placeholder={x.hint} onChange={(e) => set(e.target.value)} />
      : <input type={x.type || 'text'} maxLength={x.max || 160} value={value} placeholder={x.hint} onChange={(e) => set(e.target.value)} />}</label>
  )
  const typed = lines.map((l, i) => ({ l, i })).filter(({ l }) => !services.some((s) => s.key === l.key))
  const price = (i: number) => text(lines[i].monthly ? 'Price per month (₹)' : 'Price (₹)', lines[i].amt, (v) => setLine(i, { amt: v }), { type: 'number' })
  return (
    <div>
      <div className="iv-head"><button type="button" className="btn ghost" onClick={onCancel}>← Back</button><h2>{kind === 'edit' ? 'Edit ' + numberOf(b!) : WORDS[kind][0]}</h2></div>
      <div className="iv-cols">
        <form className="iv-stack" noValidate onSubmit={(e) => { e.preventDefault(); save() }}>
          {kind === 'edit' && final && <p className="note">If the client already has this invoice, send them the new copy after you save.</p>}
          {changes.length > 0 && <section className="iv-box">
            <h3>The proposal changed</h3>
            <ul className="iv-changes">{changes.map((c) => <li key={c.key}>{c.text}</li>)}</ul>
            <div className="iv-acts"><button type="button" className="btn" onClick={useChanges}>Use these changes</button><button type="button" className="btn ghost" onClick={() => setChanges([])}>Keep this invoice as it is</button></div>
          </section>}
          <section className="iv-box">
            <h3>{final ? 'Confirm the work and the price' : 'What the client took'}</h3>
            {services.map((s) => {
              const i = lines.findIndex((l) => l.key === s.key)
              return (
                <div key={s.key} className="iv-line">
                  <b>{s.name}</b>
                  <div className="iv-chips" role="group" aria-label={s.name}>
                    {s.options.map((o, k) => <button key={k} type="button" aria-pressed={i >= 0 && lines[i].text === o.name} onClick={() => pick(s.key, lineFor(s, k))}>{s.key === 'brand' ? 'Included' : o.name}{o.price !== null && ' · ' + inr(o.price)}</button>)}
                    <button type="button" aria-pressed={i < 0} onClick={() => pick(s.key, null)}>Not taken</button>
                  </div>
                  {i >= 0 && price(i)}
                </div>
              )
            })}
            {typed.map(({ l, i }) => (
              <div key={i} className="iv-line">
                {text('Work', l.name, (v) => setLine(i, { name: v }))}
                {text('Detail (optional)', l.text, (v) => setLine(i, { text: v }), { max: 300 })}
                {price(i)}
                <label className="pp-tick"><input type="checkbox" checked={l.monthly} onChange={(e) => setLine(i, { monthly: e.target.checked })} /><span>Monthly work</span></label>
                <button type="button" className="iv-link" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove this line</button>
              </div>
            ))}
            <button type="button" className="pp-add" onClick={() => setLines([...lines, { key: '', name: '', text: '', amt: '', monthly: false }])}>+ Add something else</button>
            {isMonthly(data) && <div className="pp-two">
              {text('Monthly work from', d.from, (v) => up({ from: v }), { type: 'date' })}
              <label className="pp-f"><span>Months billed</span><select value={d.months} onChange={(e) => up({ months: +e.target.value })}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
            </div>}
          </section>
          <section className="iv-box">
            <h3>Total</h3>
            <label className="pp-f"><span>GST (added on top of the price)</span><select value={d.tax} onChange={(e) => up({ tax: e.target.value as Tax })}>{TAXES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <dl className="iv-sum">
              {data.lines.map((l, i) => <div key={i}><dt>{l.name || 'New line'}</dt><dd>{inr(lineTotal(l, d.months))}</dd></div>)}
              {d.tax !== 'none' && <div><dt>GST 18%</dt><dd>{inr(sums.tax)}</dd></div>}
              <div className="big"><dt>Total</dt><dd>{inr(sums.total)}</dd></div>
              {paid > 0 && <><div><dt>Already received</dt><dd>{inr(paid)}</dd></div><div><dt>{paid > sums.total ? 'Received extra' : 'Left to pay'}</dt><dd>{inr(Math.abs(r2(sums.total - paid)))}</dd></div></>}
            </dl>
            {paid < sums.total && <AskPick d={data} bill={{ payments }} onPick={(ask) => up({ ask })} />}
          </section>
          <section className="iv-box">
            <h3>Details</h3>
            {text('Client name', client, setClient)}
            {text('Client address (optional)', d.address, (v) => up({ address: v }), { area: true, max: 300 })}
            {text('Client GSTIN (optional)', d.gstin, (v) => up({ gstin: v.toUpperCase() }), { max: 15 })}
            <div className="pp-two">{text('Invoice date', date, setDate, { type: 'date' })}{text('Pay by', d.due, (v) => up({ due: v }), { type: 'date' })}</div>
            {!d.payTo.trim() && paid < sums.total && <p className="iv-err">Add your bank account or UPI ID here. Without it, the PDF does not say where to pay.</p>}
            {text('Payment details', d.payTo, (v) => up({ payTo: v }), { area: true, max: 400, hint: 'Your bank account or UPI ID. Remembered for the next invoice.' })}
            {text('SAC code (optional)', d.sac, (v) => up({ sac: v }), { max: 12 })}
          </section>
          <section className="iv-box"><details className="iv-look">
            <summary>Header &amp; footer</summary>
            <div className="iv-stack">
              <p className="pp-note">{d.brand ? 'This invoice has its own header and footer.' : 'The logo, text and colours at the top and bottom of the page.'} Changes here are for this invoice only.</p>
              {d.brand && <div className="iv-acts"><button type="button" className="btn ghost" disabled={busy} onClick={forAll}>Use on every invoice</button><button type="button" className="btn ghost" onClick={() => up({ brand: undefined })}>Back to company design</button></div>}
              {text('Name in the footer', d.foot ?? footName(final, d), (v) => up({ foot: v === footName(final, d) ? undefined : v }), { max: 60 })}
              <LookFields page={false} look={{ ...co, ...d.brand }} base={co} onChange={(x) => up({ brand: ownLook({ ...d.brand, ...x }, co) })} />
            </div>
          </details></section>
          {err && <p className="iv-err" role="alert">{err}</p>}
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : WORDS[kind][1]}</button>
        </form>
        <Sheets paper={paper} co={co} />
      </div>
    </div>
  )
}

/** What to ask the client for now: everything left, or one part of the split in the proposal, or a typed amount. */
function AskPick({ d, bill, onPick, busy }: { d: BillData; bill: Pick<Bill, 'payments'>; onPick: (a: Ask) => void; busy?: boolean }) {
  const [own, setOwn] = useState(d.ask.k === 'amount')
  const [amt, setAmt] = useState(d.ask.k === 'amount' ? String(d.ask.v) : '')
  const now = (a: Ask) => askNow(d, bill.payments, a)
  const chip = (label: string, a: Ask, on: boolean) => <button key={label} type="button" disabled={busy} aria-pressed={on && !own} onClick={() => { setOwn(false); onPick(a) }}>{label} · {inr(now(a))}</button>
  return (
    <div className="iv-stack" style={{ gap: 8 }}>
      <div className="pp-f"><span>Ask the client to pay now</span></div>
      <div className="iv-chips" role="group" aria-label="Ask the client to pay now">
        {d.parts.map((_, i) => (i < d.parts.length - 1 && now({ k: 'part', i }) > 0 ? chip(askName({ ...d, ask: { k: 'part', i } }, bill.payments), { k: 'part', i }, d.ask.k === 'part' && d.ask.i === i) : null))}
        {chip(paidOf(bill.payments) ? 'Everything left' : 'Full amount', { k: 'full' }, d.ask.k === 'full' || (d.ask.k === 'part' && d.ask.i >= d.parts.length - 1))}
        <button type="button" aria-pressed={own} onClick={() => setOwn(true)}>Other amount</button>
      </div>
      {own && <label className="pp-f"><span>Amount to ask for (₹)</span><input type="number" inputMode="decimal" min={0} value={amt} onChange={(e) => setAmt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} onBlur={() => { if (toNum(amt)) onPick({ k: 'amount', v: toNum(amt) }) }} /></label>}
    </div>
  )
}

// ---------------------------------------------------------------- one invoice

/** Download or share the PDF of a paper. */
async function makePdf(paper: Paper, co: Company, share: boolean, setBusy: (s: string) => void) {
  setBusy(share ? 'share' : 'pdf')
  try {
    const blob = await pdfOf(paper, co), name = fileName(paper)
    const file = new File([blob], name + '.pdf', { type: 'application/pdf' })
    if (share && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
    }
    download(blob, name)
  } catch (e) { toast('Could not make the PDF: ' + why(e)) } finally { setBusy('') }
}

/** The pro forma of a final invoice, as it was when it was converted. Nothing on it changes any more. */
function Converted({ b, co, go, back }: { b: Bill; co: Company; go: (inv: string) => void; back: ReactNode }) {
  const [busy, setBusy] = useState('')
  const paper = paperOf(b, false), { total } = totals(paper.data), paid = paidOf(paper.payments)
  return (
    <div>
      <div className="iv-head">{back}<h2>{b.client}</h2><span className="iv-tag">Pro forma</span></div>
      <div className="iv-cols">
        <div className="iv-stack">
          <section className="iv-box">
            <div className="iv-done"><b>✓ Converted to final invoice</b><span>{b.number}{b.issued && ' · ' + day(b.issued)}{b.status === 'cancelled' && ' · cancelled'}</span></div>
            <h3>{b.pf_number}</h3>
            <dl className="iv-sum">
              <div className="big" style={{ border: 0, padding: 0 }}><dt>Total</dt><dd>{inr(total)}</dd></div>
              <div><dt>Received when converted</dt><dd>{inr(paid)}</dd></div>
            </dl>
            <p className="pp-note">This is the pro forma as it was. Payments and changes are made on the final invoice.</p>
            <button type="button" className="btn" onClick={() => go(String(b.id))}>Open final invoice</button>
            <div className="iv-acts">
              {typeof navigator.share === 'function' && <button type="button" className="btn ghost" disabled={!!busy} onClick={() => makePdf(paper, co, true, setBusy)}>{busy === 'share' ? 'Making the PDF…' : 'Share'}</button>}
              <button type="button" className="btn ghost" disabled={!!busy} onClick={() => makePdf(paper, co, false, setBusy)}>{busy === 'pdf' ? 'Making the PDF…' : 'Download PDF'}</button>
              <SaveToDrive client={b.client} name={fileName(paper)} make={() => pdfOf(paper, co)} />
            </div>
          </section>
        </div>
        <Sheets paper={paper} co={co} />
      </div>
    </div>
  )
}

function One({ b, p, co, put, go, back, onProposal }: { b: Bill; p?: Proposal; co: Company; put: (b: Bill) => void; go: (inv: string) => void; back: ReactNode; onProposal: (id: number) => void }) {
  const [old, setOld] = useState(false) // looking at the pro forma of a final invoice
  const [busy, setBusy] = useState('')
  const [adding, setAdding] = useState(false)
  const [amt, setAmt] = useState(''), [on, setOn] = useState(iso(0)), [note, setNote] = useState(''), [err, setErr] = useState('')
  const open = b.status === 'open', final = b.stage === 'final'
  const { total } = totals(b.data), paid = paidOf(b.payments), left = r2(total - paid)
  const paper = paperOf(b, final && !old)
  const changes = p && open ? changesIn(p.data, b.data.seen) : []

  async function write(f: Parameters<typeof saveBill>[1], done: string) {
    setBusy('save')
    try { put(await saveBill(b, f)); toast(done); return true } catch (e) { toast('Not saved: ' + why(e)); return false } finally { setBusy('') }
  }
  async function addPayment() {
    const v = toNum(amt)
    if (!v) return setErr('Type the amount you received.')
    if (v > left) return setErr('Only ' + inr(left) + ' is left. If the price went up, edit the price first.')
    if (!on) return setErr('Choose the date.')
    setErr('')
    const payments = [...b.payments, { on, amount: v, note: note.trim() }].sort((x, y) => x.on.localeCompare(y.on))
    if (await write({ payments, data: { ...b.data, ask: nextAsk(b.data, payments, b.payments) } }, inr(v) + ' received.')) { setAdding(false); setAmt(''); setNote('') }
  }
  function removePayment(i: number) {
    if (!confirm('Remove the payment of ' + inr(b.payments[i].amount) + '?')) return
    const payments = b.payments.filter((_, j) => j !== i)
    write({ payments, data: { ...b.data, ask: b.data.ask.k === 'part' ? nextAsk({ ...b.data, ask: { k: 'part', i: 0 } }, payments, payments) : b.data.ask } }, 'Payment removed.')
  }
  async function cancel() {
    if (!confirm('Cancel ' + numberOf(b) + '?\n\nIt stays in the list as cancelled and its number is not used again.' + (paid ? ' It has ' + inr(paid) + ' received: that stays on this cancelled invoice and does not move to a new one.' : ''))) return
    write({ status: 'cancelled' }, numberOf(b) + ' cancelled.')
  }
  const pdf = (share: boolean) => makePdf(paper, co, share, setBusy)

  return (
    <div>
      <div className="iv-head">{back}<h2>{b.client}</h2><Tag b={b} /></div>
      <div className="iv-cols">
        <div className="iv-stack">
          <section className="iv-box">
            <h3>{numberOf(b)}</h3>
            {converted(b) && <p className="pp-note">Converted from pro forma {b.pf_number}. <button type="button" className="iv-link" onClick={() => go('pf-' + b.id)}>Open the pro forma</button></p>}
            <dl className="iv-sum">
              <div className="big" style={{ border: 0, padding: 0 }}><dt>Total</dt><dd>{inr(total)}</dd></div>
              <div><dt>Received</dt><dd>{inr(paid)}</dd></div>
              <div><dt>{left < 0 ? 'Received extra' : 'Left to pay'}</dt><dd>{inr(Math.abs(left))}</dd></div>
            </dl>
            {open && !final && <button type="button" className="btn" disabled={!!busy} onClick={() => go('convert-' + b.id)}>Make final invoice</button>}
            {changes.length > 0 && <div className="iv-line">
              <b>The proposal changed after this was made</b>
              <ul className="iv-changes">{changes.map((c) => <li key={c.key}>{c.text}</li>)}</ul>
              <div className="iv-acts"><button type="button" className="btn ghost" onClick={() => go('edit-' + b.id)}>Review and update</button><button type="button" className="btn ghost" disabled={!!busy} onClick={() => write({ data: { ...b.data, seen: offerOf(p!.data) } }, 'Kept as it is.')}>Keep as it is</button></div>
            </div>}
            {open && left > 0 && !b.data.payTo.trim() && <p className="iv-err">This invoice does not say where to pay. Tap Edit and add your bank account or UPI ID before you send it.</p>}
            <div className="iv-acts">
              {open && <button type="button" className="btn ghost" onClick={() => go('edit-' + b.id)}>Edit {final ? 'invoice' : 'pro forma'}</button>}
              {typeof navigator.share === 'function' && <button type="button" className="btn ghost" disabled={!!busy} onClick={() => pdf(true)}>{busy === 'share' ? 'Making the PDF…' : 'Share'}</button>}
              <button type="button" className="btn ghost" disabled={!!busy} onClick={() => pdf(false)}>{busy === 'pdf' ? 'Making the PDF…' : 'Download PDF'}</button>
              <SaveToDrive client={b.client} name={fileName(paper)} make={() => pdfOf(paper, co)} />
              {open && isMonthly(b.data) && <button type="button" className="btn ghost" onClick={() => go('next-' + b.id)}>Bill the month after {day(lastDay(b.data))}</button>}
            </div>
          </section>

          <section className="iv-box">
            <h3>Payments</h3>
            {b.payments.map((x, i) => <div key={i} className="iv-pay"><b>{inr(x.amount)}</b><span>{day(x.on)}{x.note && ' · ' + x.note}</span>{open && <button type="button" disabled={!!busy} aria-label={'Remove the payment of ' + inr(x.amount)} onClick={() => removePayment(i)}>Remove</button>}</div>)}
            {!b.payments.length && <p className="pp-note">Nothing received yet.</p>}
            {open && left > 0 && !adding && <button type="button" className="btn ghost" onClick={() => { setAdding(true); setAmt(String(askNow(b.data, b.payments))) }}>+ Add a payment</button>}
            {adding && <form className="iv-line" noValidate onSubmit={(e) => { e.preventDefault(); addPayment() }}>
              <div className="pp-two">
                <label className="pp-f"><span>Amount received (₹)</span><input type="number" inputMode="decimal" min={0} step="any" value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
                <label className="pp-f"><span>Received on</span><input type="date" value={on} onChange={(e) => setOn(e.target.value)} /></label>
              </div>
              <label className="pp-f"><span>Note, shown on the invoice (optional)</span><input value={note} maxLength={60} placeholder="UPI, bank transfer, cash" onChange={(e) => setNote(e.target.value)} /></label>
              {err && <p className="iv-err" role="alert">{err}</p>}
              <div className="iv-acts"><button type="submit" className="btn" disabled={!!busy}>{busy ? 'Saving…' : 'Save payment'}</button><button type="button" className="btn ghost" onClick={() => { setAdding(false); setErr('') }}>Close</button></div>
            </form>}
            {open && left > 0 && <AskPick key={JSON.stringify(b.data.ask)} d={b.data} bill={b} busy={!!busy} onPick={(ask) => write({ data: { ...b.data, ask } }, 'The invoice now asks for ' + inr(askNow(b.data, b.payments, ask)) + '.')} />}
          </section>
          <div className="iv-acts">
            {p && <button type="button" className="btn ghost" onClick={() => onProposal(p.id)}>Open the proposal</button>}
            {open && <button type="button" className="btn ghost" disabled={!!busy} onClick={cancel}>Cancel this {final ? 'invoice' : 'pro forma'}</button>}
          </div>
        </div>
        <div className="iv-stack">
          {final && b.pf_data && <div><div className="iv-tabs" role="group" aria-label="Show" style={{ marginBottom: 0 }}>
            <button type="button" aria-pressed={!old} onClick={() => setOld(false)}>Final invoice</button>
            <button type="button" aria-pressed={old} onClick={() => setOld(true)}>Pro forma</button>
          </div></div>}
          <Sheets paper={paper} co={co} />
        </div>
      </div>
    </div>
  )
}
