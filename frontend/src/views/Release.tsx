'use client'
import { useState } from 'react'
import { ReleaseCheck as Check } from '../lib/api'
import { actions, toast } from '../lib/store'
import { Pill, Table } from '../components/ui'

/** GET /containers/{no}/release-check: shows every release rule (OUT-1) and the containers that block this one (PLC-7). */
export function ReleaseCheck() {
  const [no, setNo] = useState('')
  const [truck, setTruck] = useState('')
  const [res, setRes] = useState<Check | null>(null)
  const run = async () => {
    const n = no.trim().toUpperCase()
    if (!n) return toast('Enter a container number.', true)
    const r = await actions.releaseCheck(n, truck.trim() || undefined)
    if (r) setRes(r)
  }
  return (
    <>
      <div className="tile">
        <b>Check a container before gate-out</b>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <input placeholder="Container number" aria-label="Container number" value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && run()} />
          <input placeholder="Truck at the gate (optional)" aria-label="Truck number" value={truck} onChange={(e) => setTruck(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} />
          <button className="btn p" onClick={run}>Check</button>
        </div>
      </div>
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
