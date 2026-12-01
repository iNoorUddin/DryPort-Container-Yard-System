'use client'
import { useEffect, useState } from 'react'
import { YARD_BLOCKS, CustomsStatus } from '../lib/data'
import { ApiRole, CustomsResult, InvoiceRow, UserRow } from '../lib/api'
import { dwell, perWeekday, stackAt, todayStr } from '../lib/logic'
import { actions, toast, useStore } from '../lib/store'
import { Bars, Pill, Table } from '../components/ui'

const CUS_PILL: Record<string, string> = { Cleared: 'ok', Pending: 'w', 'On Hold': 'x' }
const fmt = (t: string) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Documentation Clerk: POST /stays/{id}/customs. Every change is added to the history, nothing is overwritten (CUS-4). */
export function Customs() {
  const { C } = useStore()
  const live = C.filter((c) => c.st !== 'Released')
  const [stay, setStay] = useState('')
  const [status, setStatus] = useState<CustomsStatus>('Cleared')
  const [date, setDate] = useState(todayStr())
  const [ref, setRef] = useState('')
  const [reason, setReason] = useState('')
  const [res, setRes] = useState<CustomsResult | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!stay) return toast('Choose a container.', true)
    if (status === 'Cleared' && (!date || !ref.trim())) return toast('Cleared needs a clearance date and a reference number.', true)
    setBusy(true)
    const r = await actions.updateCustoms(Number(stay), { status, clearance_date: status === 'Cleared' ? date : undefined, clearance_ref_no: status === 'Cleared' ? ref : undefined, reason })
    setBusy(false)
    if (r) { setRes(r); setRef(''); setReason('') }
  }
  return (
    <>
      <div className="two">
        <div>
          <label htmlFor="cs">Container</label>
          <select id="cs" value={stay} onChange={(e) => setStay(e.target.value)}>
            <option value="">Choose a container</option>
            {live.map((c) => <option key={c.stayId} value={c.stayId}>{c.id} (customs {c.cus})</option>)}
          </select>
          <label htmlFor="cst">New customs status</label>
          <select id="cst" value={status} onChange={(e) => setStatus(e.target.value as CustomsStatus)}>{['Pending', 'Cleared', 'On Hold'].map((s) => <option key={s}>{s}</option>)}</select>
          {status === 'Cleared' && (
            <>
              <label htmlFor="cd">Clearance date</label>
              <input id="cd" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              <label htmlFor="cr">Clearance reference number</label>
              <input id="cr" placeholder="e.g. CUS-2611-0010" maxLength={30} value={ref} onChange={(e) => setRef(e.target.value)} />
            </>
          )}
          <label htmlFor="rs">Reason (needed when Cleared goes back to On Hold)</label>
          <input id="rs" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          <p><button className="btn p" onClick={submit} disabled={busy}>{busy ? 'Saving...' : 'Save customs status'}</button></p>
        </div>
        <div className="tile" id="res">
          {res ? (
            <>
              <p><b>{res.container_no}</b>: customs is now <b>{res.current_status}</b>. History:</p>
              <Table head={['Status', 'When', 'By user', 'Ref', 'Reason']} rows={res.history.map((h) => [h.status, fmt(h.changed_at), h.changed_by, h.clearance_ref_no || '-', h.reason || '-'])} />
            </>
          ) : 'The customs history of the container appears here after you save.'}
        </div>
      </div>
      <h3>Open containers</h3>
      <Table head={['Container', 'Customs', 'Dwell', '']} rows={live.map((c) => [
        c.id, <Pill k={CUS_PILL[c.cus] ?? ''}>{c.cus}</Pill>, dwell(c) + ' d',
        <button className="btn" onClick={() => setStay(String(c.stayId))}>Select</button>,
      ])} />
    </>
  )
}

export function Reports() {
  const { C } = useStore()
  const [tab, setTab] = useState(0)
  const [inv, setInv] = useState<InvoiceRow[]>([])
  useEffect(() => { if (tab === 2) void actions.listInvoices().then((r) => r && setInv(r)) }, [tab])
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  const inn = perWeekday(C.map((c) => c.at)), out = perWeekday(C.filter((c) => c.rel).map((c) => c.rel as number))
  // Blockers: containers stacked above one that leaves earlier (each one is an extra move later).
  const extra = YARD_BLOCKS.map((b): [string, number] => {
    let n = 0
    for (let bay = 0; bay < b.stacks; bay++) {
      const st = stackAt(C, b.id, bay)
      st.forEach((c, i) => { if (c.leave) n += st.slice(i + 1).filter((x) => (x.leave ?? Infinity) > (c.leave as number)).length })
    }
    return [b.id, n]
  })
  return (
    <>
      <div className="tabs" role="tablist">
        {['Placement', 'Gate activity', 'Revenue'].map((n, i) => (
          <button key={n} role="tab" aria-selected={tab === i} className={tab === i ? 'on' : ''} onClick={() => setTab(i)}>{n}</button>
        ))}
      </div>
      {tab === 0 && (
        <div className="tile">
          <b>Blockers (extra moves) in the current stacks</b>
          <p className="sub">Counts containers sitting on top of one that leaves earlier. Needs expected pick-up dates on containers.</p>
          <Bars max={Math.max(1, ...extra.map((e) => e[1]))} rows={extra.map(([k, v]) => [k, v, v === 0])} />
        </div>
      )}
      {tab === 1 && <Table head={['Day (this week)', 'In', 'Out']} rows={days.map((d, i) => [d, inn[i], out[i]])} />}
      {tab === 2 && (() => {
        const m = new Map<string, { n: number; paid: number; due: number }>()
        inv.filter((i) => i.status !== 'Cancelled').forEach((i) => {
          const k = i.invoice_date.slice(0, 7), v = m.get(k) ?? { n: 0, paid: 0, due: 0 }
          m.set(k, { n: v.n + 1, paid: v.paid + i.paid_amount, due: v.due + i.remaining })
        })
        const fm = (n: number) => 'PKR ' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        return <Table head={['Month', 'Invoices', 'Paid', 'Still unpaid']} rows={[...m.entries()].sort().reverse().map(([k, v]) => [k, v.n, fm(v.paid), fm(v.due)])} />
      })()}
    </>
  )
}

const ROLES: [ApiRole, string][] = [
  ['admin', 'Admin'], ['gate_officer', 'Gate Officer'], ['yard_supervisor', 'Yard Supervisor'],
  ['documentation_clerk', 'Documentation Clerk'], ['billing_clerk', 'Billing Clerk'],
]

/** Admin: add users, deactivate / activate them and set a password. Accounts are never deleted (USR-4). */
export function Users() {
  const { user } = useStore()
  const [rows, setRows] = useState<UserRow[]>([])
  const empty = { login: '', name: '', role: 'gate_officer' as ApiRole, pw: '' }
  const [f, setF] = useState(empty)
  const [target, setTarget] = useState<UserRow | null>(null)
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const load = async () => { const r = await actions.listUsers(); if (r) setRows(r) }
  useEffect(() => { void load() }, [])   // eslint-disable-line react-hooks/exhaustive-deps

  const add = async () => {
    if (f.login.trim().length < 3 || !/^[A-Za-z0-9_.-]+$/.test(f.login.trim())) return toast('Login name: at least 3 characters, only letters, digits and _ . -', true)
    if (!f.name.trim()) return toast('Enter the full name.', true)
    if (f.pw.length < 6) return toast('Password must have at least 6 characters.', true)
    setBusy(true)
    const r = await actions.createUser({ login_name: f.login.trim(), full_name: f.name.trim(), role: f.role, password: f.pw })
    setBusy(false)
    if (r) { setF(empty); void load() }
  }
  const toggle = async (u: UserRow) => { const r = await actions.setUserActive(u.user_id, !u.is_active); if (r) void load() }
  const savePw = async () => {
    if (!target) return
    if (pw.length < 6) return toast('Password must have at least 6 characters.', true)
    setBusy(true)
    const r = await actions.setUserPassword(target.user_id, pw)
    setBusy(false)
    if (r) { setTarget(null); setPw('') }
  }
  return (
    <>
      <div className="two">
        <div>
          <b>Add a user</b>
          <label htmlFor="ul">Login name</label>
          <input id="ul" placeholder="e.g. gate_ahmed" maxLength={50} value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} />
          <label htmlFor="un">Full name</label>
          <input id="un" maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <label htmlFor="ur">Role</label>
          <select id="ur" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as ApiRole })}>{ROLES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <label htmlFor="up">Password (at least 6 characters)</label>
          <input id="up" type="text" autoComplete="off" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} />
          <p><button className="btn p" onClick={add} disabled={busy}>Add user</button></p>
        </div>
        <div className="tile" id="res">
          {target ? (
            <>
              <p>Set a new password for <b>{target.login_name}</b> ({target.full_name}).</p>
              <input type="text" autoComplete="off" placeholder="New password" aria-label="New password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && savePw()} />
              <p>
                <button className="btn p" onClick={savePw} disabled={busy}>Save password</button>{' '}
                <button className="btn" onClick={() => { setTarget(null); setPw('') }}>Cancel</button>
              </p>
            </>
          ) : 'To change a password, click Set password in the table.'}
        </div>
      </div>
      <h3>All users</h3>
      <Table head={['Login name', 'Full name', 'Role', 'Status', '']} rows={rows.map((u) => [
        u.login_name, u.full_name, ROLES.find(([k]) => k === u.role)?.[1] ?? u.role,
        <Pill k={u.is_active ? 'ok' : 'x'}>{u.is_active ? 'Active' : 'Deactivated'}</Pill>,
        <>
          <button className="btn" disabled={u.user_id === user?.id} title={u.user_id === user?.id ? 'You cannot deactivate yourself' : ''} onClick={() => toggle(u)}>{u.is_active ? 'Deactivate' : 'Activate'}</button>{' '}
          <button className="btn" onClick={() => { setTarget(u); setPw('') }}>Set password</button>
        </>,
      ])} />
    </>
  )
}
