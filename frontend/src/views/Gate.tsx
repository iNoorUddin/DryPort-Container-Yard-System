'use client'
import { useState } from 'react'
import { TRANSPORT } from '../lib/data'
import { todayStr } from '../lib/logic'
import { CargoType, GateInResult, PlaceResult } from '../lib/api'
import { actions, toast, useStore } from '../lib/store'
import { Table } from '../components/ui'

const NO = /^[A-Z]{4}[0-9]{7}$/   // CNT-1: four letters then seven digits
const first = (co: string) => String(TRANSPORT.find((c) => String(c.id) === co)?.drivers[0].id ?? '')

/** Transport company + driver dropdowns. The driver list follows the chosen company (the backend checks this too). */
function CompanyDriver({ co, dr, onChange }: { co: string; dr: string; onChange: (co: string, dr: string) => void }) {
  const drivers = TRANSPORT.find((c) => String(c.id) === co)?.drivers ?? []
  return (
    <>
      <label htmlFor="tc">Transport company</label>
      <select id="tc" value={co} onChange={(e) => onChange(e.target.value, first(e.target.value))}>{TRANSPORT.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <label htmlFor="dv">Driver</label>
      <select id="dv" value={dr} onChange={(e) => onChange(co, e.target.value)}>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
    </>
  )
}

export function GateIn() {
  const empty = { no: '', size: '40', cargo: 'general', hz: '', temp: '', wt: '', bl: '', truck: '', pickup: '' }
  const [f, setF] = useState(empty)
  const [co, setCo] = useState('1')
  const [dr, setDr] = useState('1')
  const [res, setRes] = useState<GateInResult | null>(null)
  const [busy, setBusy] = useState(false)
  const on = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const submit = async () => {
    const no = f.no.trim().toUpperCase()
    if (!NO.test(no)) return toast('Container number: 4 letters then 7 digits, e.g. MSCU1234567.', true)
    if (!(Number(f.wt) > 0)) return toast('Enter the loaded weight in kg (above zero).', true)
    if (!f.bl.trim()) return toast('Enter the bill of lading number.', true)
    if (!f.truck.trim()) return toast('Enter the truck number.', true)
    if (f.cargo === 'hazardous' && !f.hz.trim()) return toast('Hazardous containers need a hazard class.', true)
    if (f.cargo === 'refrigerated' && f.temp === '') return toast('Refrigerated containers need a required temperature.', true)
    setBusy(true)
    const r = await actions.gateIn({
      container_no: no, size_ft: Number(f.size) as 20 | 40, cargo_type: f.cargo as CargoType, hazard_class: f.hz.trim(),
      required_temp_c: f.temp === '' ? undefined : Number(f.temp), loaded_weight_kg: Number(f.wt), bill_of_lading_no: f.bl,
      transport_company_id: Number(co), driver_id: Number(dr), truck_number: f.truck, expected_pickup_date: f.pickup || undefined,
    })
    setBusy(false)
    if (r) { setRes(r); setF({ ...empty, bl: f.bl }) }
  }
  const s = res?.suggestion
  return (
    <div className="two">
      <div>
        <label htmlFor="cn">Container number</label>
        <input id="cn" placeholder="e.g. MSCU1234567" maxLength={11} value={f.no} onChange={(e) => setF({ ...f, no: e.target.value.toUpperCase() })} />
        <label htmlFor="ty">Size</label>
        <select id="ty" value={f.size} onChange={on('size')}><option value="20">20 ft</option><option value="40">40 ft</option></select>
        <label htmlFor="zn">Cargo type</label>
        <select id="zn" value={f.cargo} onChange={on('cargo')}><option value="general">General</option><option value="hazardous">Hazardous</option><option value="refrigerated">Refrigerated</option></select>
        {f.cargo === 'hazardous' && <><label htmlFor="hz">Hazard class</label><input id="hz" placeholder="e.g. 3" maxLength={10} value={f.hz} onChange={on('hz')} /></>}
        {f.cargo === 'refrigerated' && <><label htmlFor="rt">Required temperature (°C)</label><input id="rt" type="number" step="0.1" placeholder="e.g. -18" value={f.temp} onChange={on('temp')} /></>}
        <label htmlFor="gw">Loaded weight in kg</label>
        <input id="gw" type="number" min="1" placeholder="e.g. 18000" value={f.wt} onChange={on('wt')} />
        <label htmlFor="bl">Bill of lading number</label>
        <input id="bl" placeholder="must already exist, e.g. FFT-2611-004" value={f.bl} onChange={on('bl')} />
        <CompanyDriver co={co} dr={dr} onChange={(c, d) => { setCo(c); setDr(d) }} />
        <label htmlFor="tn">Truck number</label>
        <input id="tn" placeholder="e.g. KHI-1111" maxLength={20} value={f.truck} onChange={on('truck')} />
        <label htmlFor="gl">Expected pick-up date (optional)</label>
        <input id="gl" type="date" min={todayStr()} value={f.pickup} onChange={on('pickup')} />
        <p><button className="btn p" onClick={submit} disabled={busy}>{busy ? 'Saving...' : 'Record gate-in'}</button></p>
      </div>
      <div className="tile" id="res">
        {!res ? 'After gate-in, the system shows its suggested yard location here.' : (
          <>
            <p><b>{res.container_no}</b> is now <b>{res.stay_status}</b>. Customs: {res.customs_status}. Leaving date used for placement: {res.leaving_date}.</p>
            {s ? <p>Suggested location: <b>Block {s.block_code}, stack {s.stack_no}, tier {s.tier_no}</b> ({s.zone_name}).</p> : <p>No valid stack is free for this container right now.</p>}
            <p className="sub">{res.message}</p>
            <button className="btn" onClick={() => setRes(null)}>Clear</button>
          </>
        )}
      </div>
    </div>
  )
}

export function Placement() {
  const { C, suggestions } = useStore()
  const pend = C.filter((c) => c.st === 'Awaiting Location')
  const [res, setRes] = useState<PlaceResult | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const place = async (stayId: number) => {
    setBusy(stayId)
    const r = await actions.placeStay(stayId)
    setBusy(null)
    if (r) setRes(r)
  }
  const sg = (id: number) => { const s = suggestions[id]; return s ? `${s.block_code}-${s.stack_no}-${s.tier_no}` : '-' }
  return (
    <div className="two">
      <div>
        <Table head={['Awaiting location', 'Cargo', 'Size', 'Suggested at gate-in', 'Action']} rows={pend.map((c) => [
          c.id, c.zone, c.size, sg(c.stayId),
          <button className="btn p" disabled={busy === c.stayId} onClick={() => place(c.stayId)}>{busy === c.stayId ? 'Placing...' : 'Place at suggestion'}</button>,
        ])} />
      </div>
      <div className="tile" id="res">
        {res ? (
          <>
            <p><b>{res.container_no}</b> is now <b>{res.stay_status}</b>.</p>
            <p>Location: <b>Block {res.location.block_code}, stack {res.location.stack_no}, tier {res.location.tier_no}</b> ({res.location.zone_name}).</p>
            <p className="sub">{res.overridden ? 'This is not the location suggested earlier (the yard changed).' : 'This is the system-suggested location.'}</p>
          </>
        ) : pend.length ? 'The system re-checks the yard and places the container at the best valid location.' : 'No containers are waiting. The Gate Officer records new arrivals in Gate-In.'}
      </div>
    </div>
  )
}

const SLOTS = ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00']   // APT-2: one-hour slots, 08:00 to 18:00

export function Appointments() {
  const { C, bookings } = useStore()
  const inYard = C.filter((c) => c.st === 'In Yard')
  const [stay, setStay] = useState('')
  const [date, setDate] = useState(todayStr())
  const [time, setTime] = useState('10:00')
  const [co, setCo] = useState('1')
  const [dr, setDr] = useState('1')
  const [truck, setTruck] = useState('')
  const [last, setLast] = useState<typeof bookings[number] | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!stay) return toast('Choose a container.', true)
    if (!date) return toast('Choose a date.', true)
    if (!truck.trim()) return toast('Enter the truck number.', true)
    setBusy(true)
    const r = await actions.bookAppointment({ stay_id: Number(stay), slot_date: date, start_time: time + ':00', transport_company_id: Number(co), driver_id: Number(dr), truck_number: truck.trim() })
    setBusy(false)
    if (r) { setLast(r); setTruck('') }
  }
  return (
    <>
      <div className="two">
        <div>
          <label htmlFor="ap">Container (must be In Yard)</label>
          <select id="ap" value={stay} onChange={(e) => setStay(e.target.value)}>
            <option value="">Choose a container</option>
            {inYard.map((c) => <option key={c.stayId} value={c.stayId}>{c.id} ({c.size}, {c.slot})</option>)}
          </select>
          <label htmlFor="ad">Date</label>
          <input id="ad" type="date" min={todayStr()} value={date} onChange={(e) => setDate(e.target.value)} />
          <label htmlFor="at">Time slot (one hour)</label>
          <select id="at" value={time} onChange={(e) => setTime(e.target.value)}>{SLOTS.map((t) => <option key={t}>{t}</option>)}</select>
          <CompanyDriver co={co} dr={dr} onChange={(c, d) => { setCo(c); setDr(d) }} />
          <label htmlFor="atr">Truck number</label>
          <input id="atr" placeholder="e.g. KHI-5510" maxLength={20} value={truck} onChange={(e) => setTruck(e.target.value)} />
          <p><button className="btn p" onClick={submit} disabled={busy}>{busy ? 'Booking...' : 'Book slot'}</button></p>
        </div>
        <div className="tile" id="res">
          {last ? (
            <>
              <p><b>{last.container_no}</b>: {last.status} on {last.slot_date}, {last.start_time.slice(0, 5)} to {last.end_time.slice(0, 5)}.</p>
              <p>{last.trucks_booked} of {last.max_trucks} trucks booked in this slot.</p>
            </>
          ) : 'The booking result and how full the slot is appear here.'}
        </div>
      </div>
      <div className="tile" style={{ marginTop: 16 }}>
        <b>Booked in this session</b>
        <p className="sub">The server has no list of appointments yet, so only bookings made since you signed in are shown.</p>
        {bookings.length ? (
          <Table head={['#', 'Date', 'Time', 'Container', 'Status', 'Slot load', '']} rows={bookings.map((a, i) => [
            a.appointment_id, a.slot_date, a.start_time.slice(0, 5), a.container_no, a.status, `${a.trucks_booked} of ${a.max_trucks}`,
            <button className="btn" onClick={() => actions.openDrawer({ kind: 'ticket', i })}>Ticket</button>,
          ])} />
        ) : <p>No bookings yet.</p>}
      </div>
    </>
  )
}
