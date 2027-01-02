// A pro forma or final invoice as A4 pages, in the look of the proposals: the preview and the PDF use the same pages.
import '../styles/invoice.css'
import type { ReactNode } from 'react'
import type { Company } from '../docs/engine'
import { rupeesWords } from '../docs/money'
import { askName, askNow, gstOf, isMonthly, lastDay, lineTotal, paidOf, r2, totals, wordsFor, type Bill, type BillData, type Hideable, type InvoiceWords, type Line, type Payment } from './billData'
import { PAGE_H } from './pagePdf'

const LOGO = import.meta.env.BASE_URL + 'proposal/shaffedits-white.png'
export const day = (s: string) => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const num = (v: number) => v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const Rs = ({ v }: { v: number }) => <><span className="rs">₹</span>{num(v)}</>
const words = (v: number) => { const p = Math.round(v * 100) % 100; const s = rupeesWords(Math.floor(v + 1e-9)); return p ? s.replace(/ only$/, ' and ' + rupeesWords(p).replace(/^Rupees /, '').replace(/ only$/, '') + ' Paise only') : s }

/** One paper: the pro forma or the final invoice of a bill. */
export interface Paper { final: boolean; client: string; number: string; date: string; pfNumber: string; data: BillData; payments: Payment[] }
export function paperOf(b: Bill, final: boolean): Paper {
  const old = !final && b.stage === 'final' && b.pf_data
  return { final, client: (old && old.client) || b.client, number: (final ? b.number : b.pf_number) || '', date: (final ? b.issued : b.pf_date) || '', pfNumber: final ? b.pf_number || '' : '', data: old || b.data, payments: old ? old.payments : b.payments }
}

const wordsOf = (p: Paper) => ({ ...wordsFor(p.final), ...p.data.words })
const note = (l: Line, d: BillData) => [l.text, l.monthly ? (d.words?.monthly ?? 'Monthly') + (d.months > 1 ? ', ₹' + num(l.amount) + ' × ' + d.months + ' months' : '') : d.words?.once ?? 'One-time'].filter(Boolean).join(' · ')

/** Works out from the length of the texts whether the lines need the tight setting, and which go on which page. */
function plan(p: Paper): { tight: boolean; pages: Line[][] } {
  const d = p.data
  const wraps = (s: string, per: number) => s.split('\n').reduce((n, x) => n + Math.max(1, Math.ceil(x.length / per)), 0)
  const line = (l: Line, t: boolean) => (t ? 17 + 17 * wraps(l.name, 56) + 15 * wraps(note(l, d), 80) : 30 + 21 * wraps(l.name, 44) + 17 * wraps(note(l, d), 72))
  const sum = (a: Line[], t: boolean) => a.reduce((s, l) => s + line(l, t), 0)
  const who = 20 + Math.max(74, 20 * wraps(p.client, 28) + (d.address ? 17 * wraps(d.address, 32) : 0) + (d.gstin ? 17 : 0))
  const taxes = d.tax === 'none' ? 0 : d.tax === 'local' ? 3 : 2
  const paid = p.payments.length ? p.payments.length + 1 : 0
  const parts = d.parts.length > 0 && !d.hide?.includes('parts'), noteText = wordsOf(p).note
  // One line of note is already counted below.
  const more = noteText ? 17 * Math.max(0, wraps(noteText, 105) - (p.final ? 0 : 1)) + (p.final ? 14 : 0) : 0
  /** Everything under the lines, and everything above them on the first page. */
  const under = (t: boolean) => more + (t ? 156 + 23 * taxes + 21 * paid + (parts ? 92 : 0) + 64 + (d.payTo ? 22 + 17 * wraps(d.payTo, 70) : 0) : 178 + 32 * taxes + 29 * paid + (parts ? 114 : 0) + 84 + (d.payTo ? 30 + 19 * wraps(d.payTo, 66) : 0))
  const above = (t: boolean) => (t ? 228 + 28 : 264 + 40) + who
  for (const t of [false, true]) if (sum(d.lines, t) + above(t) + under(t) <= PAGE_H) return { tight: t, pages: [d.lines] }
  const pages: Line[][] = [], rest = [...d.lines]
  while (rest.length) {
    const top = pages.length ? 200 : above(true), list: Line[] = []
    if (pages.length && sum(rest, true) + top + under(true) <= PAGE_H) { pages.push(rest.splice(0)); break }
    // The last line is kept back, so the total never stands alone on a page.
    while (rest.length > 1 && sum(list, true) + line(rest[0], true) + top + 120 <= PAGE_H) list.push(rest.shift()!)
    if (!list.length) list.push(rest.shift()!)
    pages.push(list)
  }
  // A long note under the last line: the total and everything below it get a page of their own.
  const end = pages[pages.length - 1]
  if (end.length && sum(end, true) + (pages.length > 1 ? 200 : above(true)) + under(true) > PAGE_H) pages.push([])
  return { tight: true, pages }
}

/** The name in the footer when none was typed. */
export const footName = (final: boolean, d: Pick<BillData, 'tax'>) => (!final ? 'Pro forma invoice' : d.tax === 'none' ? 'Invoice' : 'Tax invoice')

export function invoicePages(p: Paper, company: Company): ReactNode[] {
  const { tight, pages } = plan(p), co = { ...company, ...p.data.brand }
  return pages.map((lines, i) => <Page key={i} p={p} co={co} lines={lines} tight={tight} at={i} of={pages.length} />)
}

/** The same top and base as the official letters (frame() in docs/engine.ts), with the details set under Documents > Settings or on the invoice itself. */
function Letterhead({ co, w }: { co: Company; w: InvoiceWords }) {
  const rows: Array<[string, string]> = [[w.email, co.email], [w.website, co.website], [w.phone, co.phone], [w.address, co.addr1], ['', co.addr2]]
  return (
    <header className="ivc-lh" style={{ background: co.headBg, color: co.headText }}>
      <div><img src={co.logo || LOGO} alt={co.name} style={{ height: 41 * Math.min(1.5, Math.max(0.5, (Number(co.logoSize) || 100) / 100)) }} />{co.tagline.trim() && <span style={{ color: co.headTag }}>{co.tagline}</span>}</div>
      <div>{rows.filter(([, v]) => v).map(([k, v], i) => <p key={i}>{k && <b style={{ color: co.headLabel }}>{k}</b>}{v}</p>)}</div>
      <i style={{ background: co.bar1 }} /><i style={{ background: co.bar2 }} />
    </header>
  )
}
function LetterFoot({ co, w, name, at, of }: { co: Company; w: InvoiceWords; name: string; at: number; of: number }) {
  const two = (n: number) => String(n).padStart(2, '0')
  return (
    <footer className="ivc-lf" style={{ background: co.footBg, color: co.footText }}>
      <hr style={{ background: co.footLine }} /><i style={{ background: co.mark1 }} /><i style={{ background: co.mark2 }} />
      <div><b style={{ color: co.footName }}>{co.name}</b><p>{co.regOffice}</p><p>{co.gstin}</p></div>
      <div><span style={{ color: co.footName }}>{name}</span><p style={{ color: co.footPage }}>{w.page} {two(at + 1)} / {two(of)}</p></div>
    </footer>
  )
}

function Page({ p, co, lines, tight, at, of }: { p: Paper; co: Company; lines: Line[]; tight: boolean; at: number; of: number }) {
  const d = p.data, { net, tax, total } = totals(d), w = wordsOf(p), rate = gstOf(d)
  const shows = (k: Hideable) => !d.hide?.includes(k)
  // A long title or number shrinks the title, so the two always fit next to each other.
  const size = Math.max(30, Math.min(tight ? 68 : 96, (607 - Math.max(9.2 * p.number.length, 7.5 * w.number.length)) / (.5 * (w.title.length + 1))))
  const paid = paidOf(p.payments), left = r2(total - paid), now = askNow(d, p.payments)
  const first = !at, last = at === of - 1, part = askName(d, p.payments)
  return (
    <section className={'pg white ivc' + (tight ? ' tight' : '') + (first ? '' : ' more')}>
      <Letterhead co={co} w={w} />
      {first ? <div className="ivc-title"><h1 style={{ fontSize: size }}>{w.title}<span className="pp-dot blue" /></h1><div><small>{w.number}</small><b>{p.number}</b></div></div>
        : <p className="ivc-more"><b>{p.number}</b> continued</p>}
      {first && <div className="ivc-who">
        <div><small>{w.billedTo}</small><b>{p.client}</b>{d.address && <p className="pre">{d.address}</p>}{d.gstin && <p>{w.gstin} {d.gstin}</p>}</div>
        <div><small>{w.date}</small><p>{day(p.date)}</p>{p.pfNumber && <><small>{w.proforma}</small><p>{p.pfNumber}</p></>}</div>
        {isMonthly(d) && shows('period') && <div><small>{w.period}</small><p>{day(d.from)} to<br />{day(lastDay(d))}</p></div>}
      </div>}
      <div className="ivc-table">
        <div className="ivc-h"><span>{w.work}{d.sac && ' · ' + w.sac + ' ' + d.sac}</span><span>{w.amount}</span></div>
        {lines.map((l, i) => (
          <div key={i} className="ivc-r">
            <div><b>{l.name}</b><p>{note(l, d)}</p></div>
            <strong><Rs v={lineTotal(l, d.months)} /></strong>
          </div>
        ))}
        {last && <>{d.tax !== 'none' && <div className="ivc-s"><span>{w.net}</span><span><Rs v={net} /></span></div>}
        {d.tax === 'local' && [w.cgst, w.sgst].map((k, i) => <div key={i} className="ivc-s"><span>{k} {rate / 2}%</span><span><Rs v={tax / 2} /></span></div>)}
        {d.tax === 'other' && <div className="ivc-s"><span>{w.igst} {rate}%</span><span><Rs v={tax} /></span></div>}
        <div className="ivc-t"><b>{w.total}</b><strong><Rs v={total} /></strong></div>
        {p.payments.map((x, i) => <div key={i} className="ivc-s got"><span>{w.received} {day(x.on)}{x.note && ' · ' + x.note}</span><span>− <Rs v={x.amount} /></span></div>)}
        {p.payments.length > 0 && <div className="ivc-s left"><b>{left < 0 ? w.extra : w.balance}</b><b><Rs v={Math.abs(left)} /></b></div>}</>}
      </div>
      <p className="ivc-w">{last ? shows('inWords') && words(total) : 'Continued on the next page'}</p>
      {last && d.parts.length > 0 && shows('parts') && (
        <div className="ivc-parts" style={{ gridTemplateColumns: `repeat(${Math.min(d.parts.length, 4)}, 1fr)` }}>
          {d.parts.map((x, i) => {
            // Shares of the total; the last one takes the rounding.
            const v = i < d.parts.length - 1 ? r2((total * x.pct) / 100) : r2(total - d.parts.slice(0, -1).reduce((n, y) => n + r2((total * y.pct) / 100), 0))
            const done = askNow(d, p.payments, { k: 'part', i }) <= 0
            return <div key={i} className={done ? 'done' : d.ask.k === 'part' && d.ask.i === i ? 'on' : ''}><b>{x.pct}%</b><span>{x.title}{done && w.partPaid && ' · ' + w.partPaid}</span><small><Rs v={v} /></small></div>
          })}
        </div>
      )}
      {last && shows('ask') && <p className="ivc-ask">{left <= 0 ? <b>{w.full}</b> : <><span>{w.now + (part ? ' · ' + part : '')}</span><span><b><Rs v={now} /></b> {w.by} {day(d.due)}</span></>}</p>}
      <div className="ivc-end">
        {last && d.payTo && <div className="ivc-pay"><b>{w.payTo}</b><p className="pre">{d.payTo}</p></div>}
        {last && w.note && <p className="ivc-note pre">{w.note}</p>}
      </div>
      <LetterFoot co={co} w={w} name={d.foot?.trim() || footName(p.final, d)} at={at} of={of} />
    </section>
  )
}
