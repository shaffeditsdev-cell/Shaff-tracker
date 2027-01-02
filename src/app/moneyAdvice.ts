// "Where you can save": plain rules over the same entries the totals use. Nothing is guessed: each line says the sums behind it.
import { inr } from './charts'
import type { Client } from './clientData'
import { bySource, byCategory, isPay, PAY_CATS, sum, totals, type Entry, type Person } from './salaryData'

export interface Advice { kind: 'save' | 'watch'; title: string; text: string }

/** Fixed money every month: fees of active monthly clients against salaries and bills that repeat. */
export function fixed(entries: Entry[], people: Person[], clients: Client[], month: string) {
  const coming = clients.filter((c) => !c.hidden && c.status === 'Active' && c.billing === 'Monthly').reduce((n, c) => n + (c.monthly_fee || 0), 0)
  const pay = people.filter((p) => p.active).reduce((n, p) => n + (p.monthly_pay || 0), 0)
  const bills = sum(entries.filter((e) => e.month === month && e.kind === 'expense' && e.repeats && !isPay(e)))
  return { coming, pay, bills, left: coming - pay - bills }
}

export function advice(entries: Entry[], people: Person[], clients: Client[], months: string[], before: string[], now: string): Advice[] {
  const t = totals(entries, months), out: Advice[] = []
  if (!t.income && !t.expense) return out
  const cats = byCategory(entries, months).filter((c) => !PAY_CATS.includes(c.k))
  const prev = new Map(byCategory(entries, before).map((c) => [c.k, c.v]))
  cats.map((c) => ({ ...c, was: prev.get(c.k) || 0 })).filter((c) => c.was > 0 && c.v - c.was >= 500 && c.v >= c.was * 1.15)
    .sort((a, b) => b.v - b.was - (a.v - a.was)).slice(0, 2)
    .forEach((c) => out.push({ kind: 'save', title: c.k + ' went up by ' + inr(c.v - c.was), text: inr(c.v) + ' now, ' + inr(c.was) + ' in the period before.' }))
  const tools = entries.filter((e) => e.month === now && e.repeats && e.amount > 0 && e.category === 'Software and subscriptions')
  if (tools.length) out.push({ kind: 'save', title: 'Software costs ' + inr(sum(tools) * 12) + ' a year', text: inr(sum(tools)) + ' every month for ' + tools.map((e) => e.label).slice(0, 4).join(', ') + '. Cancel anything nobody uses.' })
  // Rent cannot be trimmed month to month, and software has its own line.
  const big = cats.find((c) => c.k !== 'Office rent' && c.k !== 'Software and subscriptions')
  if (big && big.v >= 1000 && !out.some((a) => a.title.startsWith(big.k))) out.push({ kind: 'save', title: big.k + ' is the biggest cost you can trim', text: inr(big.v) + '. Spending 10% less on it keeps ' + inr(big.v * 0.1) + ' with you.' })
  const f = fixed(entries, people, clients, now)
  if (f.left < 0 && (f.pay || f.bills)) out.push({ kind: 'watch', title: 'Monthly clients do not cover fixed costs yet', text: 'Salaries and repeating bills are ' + inr(f.pay + f.bills) + ' a month and monthly fees bring ' + inr(f.coming) + '. The gap is ' + inr(-f.left) + ' every month.' })
  if (t.income && t.pay / t.income > 0.6) out.push({ kind: 'watch', title: 'Team pay takes ' + Math.round(t.pay / t.income * 100) + '% of income', text: inr(t.pay) + ' of ' + inr(t.income) + '.' })
  const from = bySource(entries, months, clients)
  if (from.length > 1 && from[0].v / t.income > 0.4) out.push({ kind: 'watch', title: from[0].k + ' brings ' + Math.round(from[0].v / t.income * 100) + '% of income', text: 'If they pause, ' + inr(from[0].v) + ' goes with them.' })
  return out.slice(0, 5)
}
