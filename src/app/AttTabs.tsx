// Owner accounts: Today / Calendars / Leave requests, at the top of the Attendance card (Team > Attendance).
import { motion } from 'motion/react'
import type { AttSub } from './nav'
import { useStore } from './store'

const TABS: Array<[AttSub, string]> = [['today', 'Today'], ['calendars', 'Calendars'], ['requests', 'Leave requests']]

export default function AttTabs() {
  const { ui, set, leavePending } = useStore()
  return (
    <div className="att-tabs" role="tablist" aria-label="Attendance pages">
      {TABS.map(([k, label]) => (
        <button key={k} role="tab" aria-selected={ui.attSub === k} onClick={() => set({ attSub: k, from: null }, true)}>
          {ui.attSub === k && <motion.span layoutId="att-pill" className="att-tab-pill" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
          <span className="sub-l">{label}{k === 'requests' && leavePending > 0 && <i className="sub-b">{leavePending}</i>}</span>
        </button>
      ))}
    </div>
  )
}
