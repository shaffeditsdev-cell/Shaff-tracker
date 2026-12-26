// Loads everything the money pages work from. Used by Business and by Proposals > Invoices.
import { useEffect, useState } from 'react'
import { clientKey, listClients } from './clientData'
import type { SetBook } from './moneyBits'
import { loadFees, loadMoney, phasesFrom, type Book, type Phase } from './moneyData'
import { listProposals, quoteServices } from './proposalData'

/** How each client pays for monthly work, from their newest proposal with a monthly price. */
async function loadSplits(): Promise<Record<string, Phase[]>> {
  const out: Record<string, Phase[]> = {}
  for (const { client, data } of await listProposals().catch(() => [])) {
    const k = clientKey(client)
    if (k && !(k in out) && quoteServices(data).some((s) => !s.once && s.plans.some((p) => p.price))) out[k] = phasesFrom(data.splits) || []
  }
  return out
}

export function useBook(): { book: Book | null; setBook: SetBook; err: string } {
  const [book, setB] = useState<Book | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    Promise.all([listClients(), loadMoney(), loadSplits()]).then(async ([clients, m, splits]) => setB({ clients, fees: await loadFees(clients), ...m, splits })).catch((e) => setErr(e?.message || 'Could not load the figures.'))
  }, [])
  return { book, setBook: (fn) => setB((b) => b && fn(b)), err }
}
