// Business > Summary: profit for the period, what came in and went out, and how that moves over months and years.
import { useState } from 'react'
import type { PageProps } from './Business'
import { inrShort, Seg } from './charts'
import { money } from './moneyBits'
import { addMonths, monthName, monthsBetween, monthsTo, recordsStart, statement, stillToCollect, THIS_MONTH } from './moneyData'
import Records from './Records'
import { fyMonths, fyName, fyOf } from './period'

interface Bar { at: string; name: string; short: string; income: number; out: number; profit: number }

export default function Summary({ book, setBook, period, go }: PageProps) {
  const [by, setBy] = useState<'months' | 'years'>(period.kind === 'year' ? 'years' : 'months')
  const [all, setAll] = useState(false)
  const first = recordsStart(book)
  const sum = (months: string[]) => statement(book, months.filter((m) => m >= first), 'got')
  const s = sum(period.months)
  const none = period.months[period.months.length - 1] < first

  // Compared with the same number of months before, when there are records for all of them.
  const n = period.months.length, before = monthsTo(addMonths(period.months[0], -1), n)
  const diff = period.kind !== 'year' && before[0] >= first ? s.profit - sum(before).profit : null
  const owed = period.months.includes(THIS_MONTH) ? stillToCollect(book).reduce((t, o) => t + o.amount, 0) : 0

  const bars: Bar[] = by === 'months'
    ? monthsTo(THIS_MONTH, 12).filter((m) => m >= first).map((m) => { const x = sum([m]); return { at: m === THIS_MONTH ? '' : m, name: monthName(m), short: monthName(m, 'short').slice(0, 3), income: x.income, out: x.out, profit: x.profit } })
    : Array.from({ length: fyOf(THIS_MONTH) - fyOf(first) + 1 }, (_, i) => fyOf(first) + i).map((y) => { const x = sum(fyMonths(y)); return { at: 'y' + y, name: fyName(y), short: fyName(y), income: x.income, out: x.out, profit: x.profit } })
  const rows = [...bars].reverse()

  return (
    <div className="sb-grid">
      <section className="panel sb-main">
        <small>{s.profit < 0 ? 'Loss' : 'Profit'}</small>
        <div className={'sb-big' + (s.profit < 0 ? ' is-loss' : '')}>{money(Math.abs(s.profit))}</div>
        <p className="sb-note">{none ? 'Nothing recorded for this period.' : diff === null ? (period.months[0] < first && period.kind !== 'month' ? 'Counted from ' + monthName(first) + ', your first records.' : 'Before tax.')
          : Math.abs(diff) < 1 ? 'Same as ' + (n === 1 ? monthName(before[0]) : 'the ' + n + ' months before')
            : <><b className={diff > 0 ? 'up' : 'down'}>{diff > 0 ? '▲' : '▼'} {money(Math.abs(diff))}</b> {diff > 0 ? 'more' : 'less'} than {n === 1 ? monthName(before[0]) : 'the ' + n + ' months before'}</>}</p>
        <div className="sb-two">
          <button type="button" onClick={() => go('income', period.at)}><span><i className="in" />Income</span><b>{money(s.income)}</b></button>
          <button type="button" onClick={() => go('expenses', period.at)}><span><i className="out" />Expenses</span><b>{money(s.out)}</b></button>
        </div>
        {owed > 0 && <button type="button" className="sb-owed" onClick={() => go('income')}><span><b>{money(owed)}</b> still to collect<small>Expected profit {money(s.profit + owed)} once it is in</small></span><i aria-hidden="true">›</i></button>}
      </section>

      <section className="panel">
        <div className="mby"><h2>Over time</h2><Seg label="Show" value={by} options={[['months', 'Months'], ['years', 'Years']]} onChange={setBy} /></div>
        <Bars bars={bars} on={period.at} pick={(at) => go('home', at)} />
        {(all || by === 'years' ? rows : rows.slice(0, 3)).map((r) => (
          <button key={r.at} type="button" className="mrow mline" onClick={() => go('home', r.at)}>
            <span className="mrow-n"><b>{r.name}</b><small>{inrShort(r.income)} in, {inrShort(r.out)} out</small></span>
            <span className="mrow-v"><b className={r.profit < 0 ? 'is-loss' : ''}>{money(r.profit)}</b></span><i aria-hidden="true">›</i>
          </button>
        ))}
        {by === 'months' && rows.length > 3 && <button type="button" className="mlink" onClick={() => setAll(!all)}>{all ? 'Show less' : 'Show all ' + rows.length + ' months'}</button>}
        {by === 'years' && <p className="mhint">Financial years, April to March.{monthsBetween(fyOf(first) + '-04', first).length > 1 ? ' Records start in ' + monthName(first) + '.' : ''}</p>}
      </section>
      <Records book={book} setBook={setBook} month={period.month} />
    </div>
  )
}

/** Income and expenses side by side. The rows under it carry the exact figures. */
function Bars({ bars, on, pick }: { bars: Bar[]; on: string; pick: (at: string) => void }) {
  const top = Math.max(1, ...bars.flatMap((b) => [b.income, b.out]))
  return (
    <>
      <div className="sb-leg" aria-hidden="true"><span><i className="in" />Income</span><span><i className="out" />Expenses</span></div>
      <div className="sb-bars" style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
        {bars.map((b) => (
          <button key={b.at} type="button" aria-pressed={b.at === on} aria-label={`${b.name}: ${money(b.income)} in, ${money(b.out)} out, profit ${money(b.profit)}`} title={`${b.name}\nIncome ${money(b.income)}\nExpenses ${money(b.out)}\nProfit ${money(b.profit)}`} onClick={() => pick(b.at)}>
            <span className="sb-pair"><i className="in" style={{ height: b.income / top * 100 + '%' }} /><i className="out" style={{ height: b.out / top * 100 + '%' }} /></span>
            <span className="sb-x">{b.short}</span>
          </button>
        ))}
      </div>
    </>
  )
}
