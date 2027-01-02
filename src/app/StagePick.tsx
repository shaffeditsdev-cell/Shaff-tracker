// A Content task is ideation, copywriting, or other content work. Picked in a new task; once added it stays what it is
// (ideation becomes copywriting with its own button, see Content.tsx).
import { useState, type RefObject } from 'react'
import type { ContentKind } from '../types'
import { toast } from './lib'
import { useStore } from './store'

type What = 'task' | ContentKind
type Settle = RefObject<(() => Promise<boolean>) | null>

/** Changes what the open draft is. settle: first saves a link that was typed but not added yet. */
export function useSwitch(settle?: Settle): [boolean, (to: What, service?: string) => Promise<void>] {
  const { switchNew } = useStore()
  const [busy, setBusy] = useState(false)
  return [busy, async (to, service) => {
    if (busy) return
    setBusy(true)
    try {
      if (settle?.current && !(await settle.current())) return // a link or image still needs attention
      await switchNew(to, service)
    } catch (e) {
      const m = (e as Error)?.message || ''
      toast(m.startsWith('Remove the files') ? m : 'Could not change it. Check your connection and try again.')
    } finally { setBusy(false) }
  }]
}

export default function StagePick({ now, fixed, settle }: { now: What; fixed?: boolean; settle?: Settle }) {
  const [busy, switchTo] = useSwitch(settle)
  return (
    <label>Content stage<select value={now} disabled={fixed || busy} onChange={(e) => switchTo(e.target.value as What)}>
      {!fixed && <option value="task">Other content work</option>}
      <option value="ideation">Ideation</option><option value="copy">Copywriting</option>
    </select></label>
  )
}
