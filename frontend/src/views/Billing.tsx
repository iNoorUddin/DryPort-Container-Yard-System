'use client'
import { useEffect, useState } from 'react'
import { ChargeRow, InvoiceRow, PaymentMethod } from '../lib/api'
import { todayStr } from '../lib/logic'
import { actions, toast } from '../lib/store'
import { Pill, Table } from '../components/ui'

const money = (n: number | null) => (n === null ? '-' : 'PKR ' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const I_PILL: Record<string, string> = { Paid: 'ok', Unpaid: 'w', Cancelled: 'x' }

/** Billing Clerk: storage charges (3 free days, then the daily rate), invoices and payments. A container cannot leave until its invoice is Paid. */
export function Billing() {
  const [charges, setCharges] = useState<ChargeRow[]>([])
  const [invoices, setInvoices] = useState<InvoiceRow[]>([])
  const [sel, setSel] = useState<InvoiceRow | null>(null)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [ref, setRef] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const [c, i] = await Promise.all([actions.listCharges(), actions.listInvoices()])
    if (c) setCharges(c)
    if (i) { setInvoices(i); setSel((s) => (s ? i.find((x) => x.invoice_id === s.invoice_id) ?? null : null)) }
  }
  useEffect(() => { void load() }, [])

  const make = async (stayId: number) => { const r = await actions.createInvoice(stayId); if (r) void load() }
  const choose = (inv: InvoiceRow) => { setSel(inv); setAmount(String(inv.remaining)); setRef('') }
  const cancel = async (inv: InvoiceRow) => {
    if (!window.confirm(`Cancel invoice ${inv.invoice_no}?`)) return
    const r = await actions.cancelInvoice(inv.invoice_id)
    if (r) { if (sel?.invoice_id === inv.invoice_id) setSel(null); void load() }
  }
  const pay = async () => {
    if (!sel) return
    const n = Number(amount)
    if (!(n > 0)) return toast('Enter the payment amount.', true)
    setBusy(true)
    const r = await actions.addPayment(sel.invoice_id, { amount: n, method, payment_date: todayStr(), reference_no: ref })
    setBusy(false)
    if (r) { setSel(r.status === 'Unpaid' ? r : null); setAmount(r.status === 'Unpaid' ? String(r.remaining) : ''); setRef(''); void load() }
  }
  return (
    <>
      <h3>Storage charges today</h3>
      <p className="sub">Containers in the yard, priced as if they left today: stay days count the gate-in day as day 1, minus the free days.</p>
      <Table head={['Container', 'Customer', 'Gate-in', 'Stay days', 'Free', 'Chargeable', 'Daily rate', 'Amount', 'Invoice', '']} rows={charges.map((c) => [
        c.container_no, c.customer_name, c.gate_in_date, c.stay_days, c.free_days, c.chargeable_days, money(c.daily_rate), money(c.amount),
        c.invoice_no ? <>{c.invoice_no} <Pill k={I_PILL[c.invoice_status ?? ''] ?? ''}>{c.invoice_status}</Pill></> : 'none',
        c.invoice_no ? '' : <button className="btn p" onClick={() => make(c.stay_id)}>Generate invoice</button>,
      ])} />
      <h3>Invoices and payments</h3>
      <div className="two">
        <Table head={['Invoice', 'Container', 'Date', 'Amount', 'Paid', 'Status', '']} rows={invoices.map((i) => [
          i.invoice_no, i.container_no, i.invoice_date, money(i.amount), money(i.paid_amount), <Pill k={I_PILL[i.status] ?? ''}>{i.status}</Pill>,
          i.status === 'Unpaid' ? <><button className="btn" onClick={() => choose(i)}>Record payment</button>{' '}{i.paid_amount === 0 && <button className="btn" onClick={() => cancel(i)}>Cancel</button>}</> : '',
        ])} />
        <div className="tile" id="res">
          {sel ? (
            <>
              <p>Payment for <b>{sel.invoice_no}</b> ({sel.container_no}). Still due: <b>{money(sel.remaining)}</b>.</p>
              <label htmlFor="pa">Amount (PKR)</label>
              <input id="pa" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <label htmlFor="pm">Method</label>
              <select id="pm" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                <option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="cheque">Cheque</option>
              </select>
              <label htmlFor="pr">Reference (optional)</label>
              <input id="pr" maxLength={50} placeholder="e.g. RCPT-1003" value={ref} onChange={(e) => setRef(e.target.value)} />
              <p>
                <button className="btn p" onClick={pay} disabled={busy}>{busy ? 'Saving...' : 'Save payment'}</button>{' '}
                <button className="btn" onClick={() => setSel(null)}>Close</button>
              </p>
            </>
          ) : 'Choose an unpaid invoice to record a payment. An invoice becomes Paid when the payments equal its amount.'}
        </div>
      </div>
    </>
  )
}
