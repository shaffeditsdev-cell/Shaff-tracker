// Business: income, expenses and profit, by month and year. Three pages (Summary, Income, Expenses) that share one period.
// Invoices are under Proposals; Income links to them. Shafeeq and Adhi only (supa.canSeeBusiness).
import { motion, MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'
import '../styles/insights.css'
import '../styles/money.css'
import '../styles/simple.css'
import { rise, Seg } from './charts'
import Expenses from './Expenses'
import Income from './Income'
import type { SetBook } from './moneyBits'
import { moneyMode, THIS_MONTH, type Book } from './moneyData'
import type { BizSub } from './nav'
import { fyOf, periodOf, step, type Period, type PeriodKind } from './period'
import { useStore } from './store'
import Summary from './Summary'
import { useBook } from './useBook'

const SUBS: Array<[BizSub, string]> = [['home', 'Summary'], ['income', 'Income'], ['expenses', 'Expenses']]
const KINDS: Array<[PeriodKind, string]> = [['month', 'Month'], ['3', '3M'], ['6', '6M'], ['9', '9M'], ['12', '12M'], ['year', 'Year']]

export function Panel({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return <motion.section {...rise.item} className={'panel' + (wide ? ' wide' : '')}><h2>{title}</h2>{children}</motion.section>
}

export interface PageProps { book: Book; setBook: SetBook; period: Period; go: (sub: BizSub, at?: string) => void }

export default function Business() {
  const { ui, set } = useStore()
  const { book, setBook, err } = useBook()
  const period = periodOf(ui.bizAt)
  const go = (bizSub: BizSub, bizAt = '') => { set({ tab: bizSub === 'invoices' ? 'proposals' : 'business', bizSub, bizAt, propId: null }, true); window.scrollTo(0, 0) }
  const p: PageProps = { book: book!, setBook, period, go }

  return (
    <MotionConfig reducedMotion="user">
      <div className="subnav biz-nav" role="tablist" aria-label="Business pages">
        {SUBS.map(([k, label]) => {
          const on = ui.bizSub === k
          return (
            <button key={k} role="tab" aria-selected={on} onClick={() => go(k, period.at)}>
              {on && <motion.span layoutId="biz-pill" className="sub-pill" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
              <span className="sub-l">{label}</span>
            </button>
          )
        })}
      </div>
      {/* No figures at all is better than a profit worked out from half of them. */}
      {err ? <p className="sub" role="alert" style={{ padding: 20 }}>{err} Reload to try again.</p>
        : !book ? <p className="sub" style={{ padding: 20 }}>Loading…</p>
          : (
              <div className="sb">
                <PeriodBar period={period} onPick={(at) => set({ bizAt: at }, true)} />
                {ui.bizSub === 'income' ? <Income key={period.at} {...p} /> : ui.bizSub === 'expenses' ? <Expenses key={period.at} {...p} /> : <Summary {...p} />}
              </div>
            )}
      {book && moneyMode() === 'local' && <p className="biz-note" role="note">Saved in this browser only until supabase/29_business_money.sql is run.</p>}
    </MotionConfig>
  )
}

function PeriodBar({ period, onPick }: { period: Period; onPick: (at: string) => void }) {
  const before = step(period, -1), after = step(period, 1)
  const moves = period.kind === 'month' || period.kind === 'year'
  return (
    <div className="sb-period">
      <Seg<PeriodKind> label="Period" value={period.kind} options={KINDS} onChange={(k) => onPick(k === 'month' ? '' : k === 'year' ? 'y' + fyOf(THIS_MONTH) : k)} />
      <div className="sb-step">
        {moves && <button type="button" aria-label="Earlier" onClick={() => onPick(before!)}>‹</button>}
        <span aria-live="polite">{period.name}</span>
        {moves && <button type="button" aria-label="Later" disabled={after === null} onClick={() => onPick(after!)}>›</button>}
      </div>
    </div>
  )
}
