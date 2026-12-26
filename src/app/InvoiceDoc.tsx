// The invoice as an A4 page, in the look of the proposals: used for the preview, the print copy and the PDF file.
import '../styles/invoice.css'
import type { ReactNode } from 'react'
import type { Company } from '../docs/engine'
import { rupeesWords } from '../docs/money'
import { placeName } from './gst'
import { GST, invoiceNet, isCredit, monthName, partsOf, taxOn, type Invoice, type InvoiceLine } from './moneyData'
import { PAGE_H } from './pagePdf'

const LOGO = import.meta.env.BASE_URL + 'proposal/shaffedits-white.png'
export const day = (s: string) => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
/** "Advance 50%", when the invoice bills one part of the price. */
export const partName = (i: Pick<Invoice, 'phases' | 'phase'>) => { const p = i.phases?.[i.phase ?? -1]; return p ? p.title + ' ' + p.pct + '%' : '' }

const num = (v: number) => v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const Rs = ({ v }: { v: number }) => <><span className="rs">₹</span>{num(v)}</>
const words = (v: number) => { const p = Math.round(v * 100) % 100; const s = rupeesWords(Math.floor(v + 1e-9)); return p ? s.replace(/ only$/, ' and ' + rupeesWords(p).replace(/^Rupees /, '').replace(/ only$/, '') + ' Paise only') : s }

const note = (l: InvoiceLine, part: string, credit = false) => [l.text, credit ? '' : l.once ? 'One-time' : 'Monthly', part && part + ' of ₹' + num(l.full ?? l.amount)].filter(Boolean).join(' · ')

/** Works out from the length of the texts whether the lines need the tight setting, and which go on which page. */
function plan(inv: Invoice, part: string): { tight: boolean; pages: InvoiceLine[][] } {
  const wraps = (s: string, per: number) => s.split('\n').reduce((n, x) => n + Math.max(1, Math.ceil(x.length / per)), 0)
  const line = (l: InvoiceLine, tight: boolean) => (tight ? 17 + 17 * wraps(l.name, 62) + 15 * wraps(note(l, part), 92) : 30 + 21 * wraps(l.name, 50) + 17 * wraps(note(l, part), 84))
  const sum = (a: InvoiceLine[], tight: boolean) => a.reduce((s, l) => s + line(l, tight), 0)
  const who = 20 + Math.max(90, 20 * wraps(inv.client, 24) + (inv.address ? 17 * wraps(inv.address, 32) : 0) + (inv.gstin ? 17 : 0) + (inv.place && inv.tax !== 'none' ? 34 : 0), 90 + (inv.monthly > 0 ? 42 : 0) + (inv.sac ? 42 : 0))
  const taxes = inv.tax === 'none' ? 0 : inv.tax === 'local' ? 3 : 2
  /** Everything under the lines, and everything above them on the first page. */
  const under = (tight: boolean) => (tight ? 78 + 23 * taxes + (part ? 92 : 0) + 48 + (inv.pay_to ? 22 + 17 * wraps(inv.pay_to, 80) : 0) : 86 + 32 * taxes + (part ? 114 : 0) + 62 + (inv.pay_to ? 30 + 19 * wraps(inv.pay_to, 76) : 0))
  const above = (tight: boolean) => (tight ? 285 + 28 : 372 + 44) + who
  for (const tight of [false, true]) if (sum(inv.lines, tight) + above(tight) + under(tight) <= PAGE_H) return { tight, pages: [inv.lines] }
  const pages: InvoiceLine[][] = [], rest = [...inv.lines]
  while (rest.length) {
    const top = pages.length ? 150 : above(true), list: InvoiceLine[] = []
    if (pages.length && sum(rest, true) + top + under(true) <= PAGE_H) { pages.push(rest.splice(0)); break }
    // The last line is kept back, so the total never stands alone on a page.
    while (rest.length > 1 && sum(list, true) + line(rest[0], true) + top + 70 <= PAGE_H) list.push(rest.shift()!)
    if (!list.length) list.push(rest.shift()!)
    pages.push(list)
  }
  return { tight: true, pages }
}

/** The pages of an invoice: one, unless it has very many lines. */
export function invoicePages(inv: Invoice, co: Company, /** The invoice a credit note is for. */ against?: Invoice): ReactNode[] {
  const { tight, pages } = plan(inv, partName(inv))
  return pages.map((lines, i) => <Page key={i} inv={inv} co={co} against={against} lines={lines} tight={tight} at={i} of={pages.length} />)
}

function Page({ inv, co, against, lines, tight, at, of }: { inv: Invoice; co: Company; against?: Invoice; lines: InvoiceLine[]; tight: boolean; at: number; of: number }) {
  const net = invoiceNet(inv), tax = taxOn(net, inv.tax), all = net + tax
  const part = partName(inv), credit = isCredit(inv)
  const parts = part ? partsOf(invoiceNet({ lines: inv.lines.map((l) => ({ ...l, amount: l.full ?? l.amount })) }), inv.phases!) : []
  const first = !at, last = at === of - 1
  return (
    <section className={'pg white ivc' + (tight ? ' tight' : '') + (first ? '' : ' more')}>
      <header>
        <div className="ivc-top"><img src={LOGO} alt="Shaff Edits" /><span>{credit ? 'Credit note' : inv.tax === 'none' ? 'Invoice' : 'Tax invoice'}<b>{inv.number}</b>{of > 1 && 'Page ' + (at + 1) + ' of ' + of}</span></div>
        {first && <h1>{credit ? 'Credit note' : 'Invoice'}<span className="pp-dot lime" /></h1>}
      </header>
      {first && <><div className="ivc-due">
        <div><small>{credit ? 'Taken off' : part || 'Total due'}</small><strong><Rs v={all} /></strong></div>
        {credit ? <div><small>For invoice</small><b>{against ? against.number + ', ' + day(against.issued) : ''}</b></div> : <div><small>Pay by</small><b>{day(inv.due)}</b></div>}
      </div>
      <div className="ivc-who">
        <div><small>Billed to</small><b>{inv.client}</b>{inv.address && <p className="pre">{inv.address}</p>}{inv.gstin && <p>GSTIN: {inv.gstin}</p>}{inv.tax !== 'none' && inv.place && <p>Place of supply: {placeName(inv.place)}</p>}</div>
        <div><small>From</small><b>Shaff Edits</b><p>{co.addr1}<br />{co.addr2}</p><p>{co.gstin}</p></div>
        <div><small>{credit ? 'Date' : 'Invoice date'}</small><p>{day(inv.issued)}</p>{inv.monthly > 0 && <><small>Work for</small><p>{monthName(inv.month)}</p></>}{inv.tax !== 'none' && inv.sac && <><small>SAC</small><p>{inv.sac}</p></>}</div>
      </div></>}
      <div className="ivc-table">
        <div className="ivc-h"><span>Work</span><span>Amount</span></div>
        {lines.map((l, i) => (
          <div key={i} className="ivc-r">
            <div><b>{l.name}</b><p>{note(l, part, credit)}</p></div>
            <strong><Rs v={l.amount} /></strong>
          </div>
        ))}
        {last && <>{inv.tax !== 'none' && <div className="ivc-s"><span>Before GST</span><span><Rs v={net} /></span></div>}
        {inv.tax === 'local' && ['CGST', 'SGST'].map((k) => <div key={k} className="ivc-s"><span>{k} {GST / 2}%</span><span><Rs v={tax / 2} /></span></div>)}
        {inv.tax === 'other' && <div className="ivc-s"><span>IGST {GST}%</span><span><Rs v={tax} /></span></div>}
        <div className="ivc-t"><b>Total</b><strong><Rs v={all} /></strong></div></>}
      </div>
      <p className="ivc-w">{last ? words(all) : 'Continued on the next page'}</p>
      {last && parts.length > 0 && (
        <div className="ivc-parts" style={{ gridTemplateColumns: `repeat(${Math.min(parts.length, 4)}, 1fr)` }}>
          {parts.map((p) => <div key={p.i} className={p.i === inv.phase ? 'on' : ''}><b>{p.pct}%</b><span>{p.title}{p.i === inv.phase && ', this invoice'}</span><small><Rs v={p.amount} />{inv.tax !== 'none' && ' + GST'}</small></div>)}
        </div>
      )}
      <footer>
        {last && inv.pay_to && <div className="ivc-pay"><b>Pay to</b><p className="pre">{inv.pay_to}</p></div>}
        <div className="ivc-foot"><span>{co.email}</span><span>{co.website}</span><span>{co.phone}</span></div>
      </footer>
    </section>
  )
}
