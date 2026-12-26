// The period shown in Business, kept in the address (ui.bizAt):
//   '' this month · '2026-11' a month · '3' '6' '9' '12' the last so many months · 'y2026' the financial year from April 2026
import { addMonths, monthName, monthsBetween, monthsTo, THIS_MONTH } from './moneyData'

export type PeriodKind = 'month' | '3' | '6' | '9' | '12' | 'year'
export interface Period { kind: PeriodKind; at: string; months: string[]; name: string; /** The month, when it is a single one. */ month: string }

/** The financial year a month falls in: April to March. */
export const fyOf = (m: string) => +m.slice(0, 4) - (m.slice(5) >= '04' ? 0 : 1)
export const fyName = (y: number) => y + '-' + String(y + 1).slice(2)
export const fyMonths = (y: number) => monthsBetween(y + '-04', y + 1 + '-03' < THIS_MONTH ? y + 1 + '-03' : THIS_MONTH)

export function periodOf(at: string): Period {
  if (/^(3|6|9|12)$/.test(at)) {
    const months = monthsTo(THIS_MONTH, +at)
    return { kind: at as PeriodKind, at, months, name: monthName(months[0], 'short') + ' to ' + monthName(THIS_MONTH, 'short'), month: '' }
  }
  const y = /^y(\d{4})$/.exec(at)
  if (y && +y[1] <= fyOf(THIS_MONTH)) return { kind: 'year', at, months: fyMonths(+y[1]), name: 'April ' + y[1] + ' to March ' + (+y[1] + 1), month: '' }
  const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(at) && at <= THIS_MONTH ? at : THIS_MONTH
  return { kind: 'month', at: m === THIS_MONTH ? '' : m, months: [m], name: monthName(m), month: m }
}

/** The period before or after a month or year. '' for one that cannot move there. */
export function step(p: Period, by: 1 | -1): string | null {
  if (p.kind === 'month') { const m = addMonths(p.month, by); return m > THIS_MONTH ? null : m === THIS_MONTH ? '' : m }
  if (p.kind === 'year') { const y = +p.at.slice(1) + by; return y > fyOf(THIS_MONTH) ? null : 'y' + y }
  return null
}
