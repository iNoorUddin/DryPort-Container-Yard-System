'use client'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { rnd } from '../lib/data'
import { AppointmentRow } from '../lib/api'
import { day, dwell } from '../lib/logic'
import { actions, useStore } from '../lib/store'

/** Right-hand drawer: container details and the gate ticket. */
export function Drawers() {
  const { drawer, C, appointments } = useStore()
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && actions.closeDrawer()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])
  if (!drawer) return null
  return createPortal(
    <div id="ov" onClick={(e) => e.target === e.currentTarget && actions.closeDrawer()}>
      <div className="dr" role="dialog" aria-modal="true" aria-label="Details">
        <button className="btn x" onClick={actions.closeDrawer}>Close</button>
        <div id="ovc" className={drawer.kind === 'detail' ? '' : 'md'}>
          {drawer.kind === 'detail' && C[drawer.i] && <Detail c={C[drawer.i]} />}
          {drawer.kind === 'ticket' && <TicketFor id={drawer.id} list={appointments} />}
        </div>
      </div>
    </div>,
    document.body,
  )
}

function Detail({ c }: { c: ReturnType<typeof useStore>['C'][number] }) {
  const fmt = (t: number) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const ev: [string, string][] = [['Gate-in recorded', fmt(c.at)], ['Expected pick-up date', c.leave ? day(c.leave) : 'Not set'], ['Customs: ' + c.cus, c.cus]]
  ev.push([c.st === 'Awaiting Location' ? 'Waiting for placement' : 'Placed at ' + c.slot, c.st === 'Awaiting Location' ? 'Pending' : 'Done'])
  if (c.rel) ev.push(['Released', fmt(c.rel)])
  return (
    <>
      <svg viewBox="0 0 240 100" width="100%" aria-hidden="true">
        <rect x="6" y="10" width="228" height="76" rx="4" fill="currentColor" opacity=".22" />
        {Array.from({ length: 19 }, (_, k) => <line key={k} x1={18 + k * 11} y1="14" x2={18 + k * 11} y2="82" stroke="currentColor" opacity=".25" />)}
        <rect x="6" y="40" width="228" height="14" fill="var(--lime)" />
        <text x="120" y="51" textAnchor="middle" fontSize="11" fontWeight="800" fill="#0A0B0A">{c.id}</text>
        <rect x="24" y="86" width="20" height="6" fill="currentColor" /><rect x="196" y="86" width="20" height="6" fill="currentColor" />
      </svg>
      <h3>{c.id}</h3>
      <p className="sub">{c.size}, {c.zone} cargo, {dwell(c)} days in yard{c.consignee ? ', customer ' + c.consignee : ''}</p>
      <ol className="tl">{ev.map((x) => <li key={x[0]}><b>{x[0]}</b><span>{x[1]}</span></li>)}</ol>
    </>
  )
}

function TicketFor({ id, list }: { id: number; list: AppointmentRow[] }) {
  const b = list.find((a) => a.appointment_id === id)
  return b ? <Ticket b={b} /> : <p>Appointment not found.</p>
}

function Ticket({ b }: { b: AppointmentRow }) {
  const [bits] = useState(() => Array.from({ length: 49 }, () => (rnd() > 0.5 ? 1 : 0.1)))
  return (
    <div id="tick">
      <h3>Gate ticket</h3>
      <p><b>{b.container_no}</b></p>
      <p>{b.slot_date}, {b.start_time.slice(0, 5)} to {b.end_time.slice(0, 5)}</p>
      <p>Truck {b.truck_number}, driver {b.driver_name}</p>
      <p>Ticket AP-{b.appointment_id}</p>
      <div className="qr">{bits.map((o, i) => <i key={i} style={{ opacity: o }} />)}</div>
      <button className="btn p x" onClick={() => print()}>Print ticket</button>
    </div>
  )
}

