// Small pieces shared by the Business money pages.
import type { ReactNode } from 'react'
import { Seg, Words } from './charts'
import type { Book, Entry, Paid } from './moneyData'

export type SetBook = (fn: (b: Book) => Book) => void

const NF = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
/** To the paisa, so that rows always add up to their total. */
export const money = (v: number) => { const r = Math.round(v * 100) / 100; return (r < 0 ? '−' : '') + '₹' + NF.format(Math.abs(r)) }
export const plural = (n: number, w: string) => (w === 'person' ? n + (n === 1 ? ' person' : ' people') : n + ' ' + w + (n === 1 ? '' : 's'))
/** A typed amount, or null if it is not a number of 0 or more. */
export const amountOf = (s: string) => { const n = Number(s.replace(/[₹,\s]/g, '')); return s.trim() && isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null }
export const why = (e: unknown) => 'Could not save: ' + ((e as { message?: string })?.message || 'check your connection and try again.')

export const putEntry = (set: SetBook, e: Entry) => set((b) => ({ ...b, money: [...b.money.filter((x) => x.id !== e.id), e] }))
export const dropEntry = (set: SetBook, id: number) => set((b) => ({ ...b, money: b.money.filter((x) => x.id !== id) }))

type Rest = 'later' | 'tds' | 'none'
export interface PaidInput { cash: string; rest: Rest }
/** What was typed, against what was asked for. Null when it does not say enough. */
export function readPaid(x: PaidInput, due: number): Paid | null {
  const cash = amountOf(x.cash)
  if (cash === null) return null
  const short = Math.round((due - cash) * 100) / 100
  if (short <= 0) return cash ? { cash } : null
  return x.rest === 'tds' ? { cash, tds: short } : x.rest === 'none' ? { cash, waive: true } : cash ? { cash } : null
}
/** Amount received, and what happens to the rest when it is less than was asked for. */
export function PaidFields({ due, value, onChange }: { due: number; value: PaidInput; onChange: (x: PaidInput) => void }) {
  const cash = amountOf(value.cash), short = cash === null ? 0 : Math.round((due - cash) * 100) / 100
  return (
    <>
      <label>Amount in your bank (₹)<input inputMode="decimal" value={value.cash} onChange={(e) => onChange({ ...value, cash: e.target.value })} /></label>
      {short > 0 && <div className="wide mrest"><span>The other {money(short)}</span>
        <Seg label="The rest" value={value.rest} options={[['later', 'Still to come'], ['tds', 'TDS'], ['none', 'Not coming']]} onChange={(rest) => onChange({ ...value, rest })} />
        {value.rest === 'tds' && <p className="mhint">Tax they paid for you. It counts as income, and you claim it back in your tax return.</p>}</div>}
    </>
  )
}

export function Head({ a, b, text, children }: { a: string; b: string; text?: string; children?: ReactNode }) {
  return (
    <section className="ovh">
      <div className="ovh-l"><h2><Words text={a} /> <span><Words text={b} /></span></h2>{text && <p className="ovh-d">{text}</p>}</div>
      {children && <div className="ovh-r">{children}</div>}
    </section>
  )
}
