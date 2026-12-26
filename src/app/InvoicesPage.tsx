// Proposals > Invoices. Shafeeq and Adhi only (supa.canSeeBusiness), checked in ProposalsHub.
import '../styles/insights.css'
import '../styles/money.css'
import '../styles/simple.css'
import Invoices from './Invoices'
import { moneyMode } from './moneyData'
import { useStore } from './store'
import { useBook } from './useBook'

export default function InvoicesPage() {
  const { ui } = useStore()
  const { book, setBook, err } = useBook()
  if (err) return <p className="sub" role="alert" style={{ padding: 20 }}>{err} Reload to try again.</p>
  if (!book) return <p className="sub" style={{ padding: 20 }}>Loading…</p>
  return (
    <>
      <Invoices key={ui.bizAt} book={book} setBook={setBook} at={ui.bizAt} />
      {moneyMode() === 'local' && <p className="biz-note" role="note">Saved in this browser only until supabase/29_business_money.sql is run.</p>}
    </>
  )
}
