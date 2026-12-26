// Proposals and the invoices made from them, as one page with a switch. Only the business accounts see Invoices.
import { motion, MotionConfig } from 'motion/react'
import { lazy, Suspense } from 'react'
import { canSeeBusiness } from '../supa'
import Proposals from './Proposals'
import { useStore } from './store'

const InvoicesPage = lazy(() => import('./InvoicesPage'))

export default function ProposalsHub() {
  const { ui, set, me } = useStore()
  if (!canSeeBusiness(me)) return <Proposals />
  const at = ui.bizSub === 'invoices' ? 'invoices' : 'proposals'
  const go = (k: string) => { set({ bizSub: k === 'invoices' ? 'invoices' : 'home', bizAt: '', propId: null }, true); window.scrollTo(0, 0) }
  return (
    <MotionConfig reducedMotion="user">
      {ui.propId === null && (
        <div className="subnav" role="tablist" aria-label="Proposals and invoices" style={{ margin: 0, padding: '0 0 16px' }}>
          {([['proposals', 'Proposals'], ['invoices', 'Invoices']] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={at === k} onClick={() => go(k)}>
              {at === k && <motion.span layoutId="pi-pill" className="sub-pill" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
              <span className="sub-l">{label}</span>
            </button>
          ))}
        </div>
      )}
      {at === 'invoices' ? <Suspense fallback={<p className="sub" style={{ padding: 20 }}>Loading…</p>}><InvoicesPage /></Suspense> : <Proposals />}
    </MotionConfig>
  )
}
