'use client'
import { useState } from 'react'
import { GateOutResult, ReleaseCheck as Check } from '../lib/api'
import { actions, toast, useStore } from '../lib/store'
import { Pill, Table } from '../components/ui'

/** Release check (GET .../release-check) for everyone who may see it, and gate-out (POST .../gate-out) for the Gate Officer. */
export function ReleaseCheck() {
  const { role } = useStore()
  const [no, setNo] = useState('')
  const [truck, setTruck] = useState('')
  const [res, setRes] = useState<Check | null>(null)
  const [out, setOut] = useState<GateOutResult | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    const n = no.trim().toUpperCase()
    if (!n) return toast('Enter a container number.', true)
    setOut(null)
    const r = await actions.releaseCheck(n, truck.trim() || undefined)
    if (r) setRes(r)
  }
  const release = async () => {
    const n = no.trim().toUpperCase()
    if (!n) return toast('Enter a container number.', true)
    if (!truck.trim()) return toast('Enter the truck that is at the gate.', true)
    if (!window.confirm(`Release ${n} to truck ${truck.trim()}? This records the gate-out.`)) return
    setBusy(true)
    const r = await actions.gateOut(n, truck)
    setBusy(false)
    if (r) { setOut(r); setRes(null) }
  }
  return (
    <>
      <div className="tile">
        <b>Check a container before gate-out</b>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <input placeholder="Container number" aria-label="Container number" value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && run()} />
          <input placeholder="Truck at the gate" aria-label="Truck number" value={truck} onChange={(e) => setTruck(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} />
          <button className="btn" onClick={run}>Check</button>
          {role === 'G' && <button className="btn p" onClick={release} disabled={busy}>{busy ? 'Releasing...' : 'Release container (gate-out)'}</button>}
        </div>
        {role === 'G' && <p className="sub">Release needs: customs Cleared, an appointment today, the same truck, and a Paid invoice. Containers above it are moved first and recorded.</p>}
      </div>
      {out && (
        <div className="tile" style={{ marginTop: 16 }}>
          <p><b>{out.container_no}</b> is <b>{out.stay_status}</b> (gate-out {new Date(out.gate_out_at).toLocaleString()}).</p>
          <p>Truck {out.truck_number}, driver {out.driver_name}, invoice {out.invoice_no}, appointment #{out.appointment_id} completed.</p>
          <p>Extra moves needed: <b>{out.extra_moves}</b></p>
          {out.relocations.length > 0 && <Table head={['Moved container', 'From', 'To']} rows={out.relocations.map((r) => [r.container_no, r.from_slot, r.to_slot])} />}
        </div>
      )}
      {res && (
        <>
          <div className="tile" style={{ marginTop: 16 }}>
            <p><b>{res.container_no}</b> ({res.stay_status}): <Pill k={res.can_release ? 'ok' : 'x'}>{res.can_release ? 'Can be released' : 'Cannot be released yet'}</Pill></p>
            <p>Extra moves needed: <b>{res.extra_moves}</b>{res.blockers.length ? '. Containers above it: ' + res.blockers.join(', ') : ''}</p>
          </div>
          <Table head={['Rule', 'Result', 'Detail']} rows={res.checks.map((c) => [
            c.rule, <Pill k={c.ok === true ? 'ok' : c.ok === false ? 'x' : 'w'}>{c.ok === true ? 'Pass' : c.ok === false ? 'Fail' : 'Not checked'}</Pill>, c.detail,
          ])} />
        </>
      )}
    </>
  )
}
