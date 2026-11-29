'use client'
import { useState } from 'react'
import Link from 'next/link'
import { CAPACITY, Container, FREE_DAYS, MAX_TIER, YARD_BLOCKS, ZONES, Zone } from '../lib/data'
import { ago, day, dwell, inYard, perWeekday, stackAt } from '../lib/logic'
import { actions, useStore } from '../lib/store'
import { Icon, Pill, Table } from '../components/ui'

const PATHS = {
  box: 'M21 8l-9-5-9 5v8l9 5 9-5V8zM3.3 7.5L12 12.5l8.7-5M12 22V12.5',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  truck: 'M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14M19 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  warn: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
}
const STATUS_PILL: Record<string, string> = { 'Awaiting Location': 'w', 'In Yard': '', Released: 'ok' }
const CUS_PILL: Record<string, string> = { Cleared: 'ok', Pending: 'w', 'On Hold': 'x' }

/* ---------- shared yard grid ---------- */
export function YardGrid({ C, compact, sel, onPick }: {
  C: Container[]; compact?: boolean; sel?: { block: string; bay: number } | null
  onPick?: (block: string, bay: number) => void
}) {
  return (
    <div className={`yg ${compact ? 'sm' : ''}`} role="group" aria-label="Yard blocks">
      {YARD_BLOCKS.map((b) => (
        <div className="yb" key={b.id}>
          <span className="ybl">{b.id}</span>
          <div className="ybr" style={{ ["--n" as string]: b.stacks }}>
            {Array.from({ length: b.stacks }, (_, bay) => {
              const s = stackAt(C, b.id, bay)
              const on = sel?.block === b.id && sel.bay === bay
              const cls = `yc z${b.zone[0]} ${s.length ? 'f' : ''} ${on ? 'on' : ''}`
              const inner = Array.from({ length: MAX_TIER }, (_, t) => <i key={t} className={t < s.length ? 'o' : ''} />)
              if (compact || !onPick) return <div key={bay} className={cls}>{inner}</div>
              return (
                <button key={bay} className={cls} aria-label={`${b.id} stack ${bay + 1}: ${s.length} of ${MAX_TIER} containers`} onClick={() => onPick(b.id, bay)}>
                  {inner}
                  {on && (
                    <span className="ytt" role="status">
                      {s.length ? <><b>{b.id} &bull; stack {bay + 1} ({s.length} of {MAX_TIER})</b>{[...s].reverse().map((c) => <small key={c.stayId} style={{ whiteSpace: 'nowrap' }}>Tier {c.tier! + 1}: {c.id}, {c.size}, pick-up {c.leave ? day(c.leave) : 'not set'}</small>)}</> : <><b>{b.id} &bull; stack {bay + 1}</b><small>Empty stack</small></>}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

/* ---------- Dashboard ---------- */
function TrackBox() {
  const { C } = useStore()
  const [q, setQ] = useState('')
  const [res, setRes] = useState<'idle' | 'none' | number>('idle')
  const track = () => {
    const i = C.findIndex((x) => x.id === q.trim().toUpperCase())
    setRes(i < 0 ? 'none' : i)
  }
  const c = typeof res === 'number' ? C[res] : null
  const done = c ? (c.st === 'Released' ? 4 : c.st === 'In Yard' ? 3 : c.cus === 'Cleared' ? 2 : 1) : 0
  return (
    <div className="tile">
      <b>Track a container</b>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <input id="tk" placeholder="Container number" aria-label="Container number" style={{ flex: 1 }} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && track()} />
        <button className="btn p" onClick={track}>Track</button>
      </div>
      <div id="tkr">
        {res === 'none' && <p className="sub">No container found with that number.</p>}
        {c && (
          <>
            <ol className="stp">
              {['Gate-in', 'Customs', 'Yard', 'Released'].map((n, i) => <li key={n} className={i < done ? 'd' : i === done ? 'n' : ''}>{n}</li>)}
            </ol>
            <p className="sub">{c.id}: {c.size}, {c.zone} zone, slot {c.slot}, customs {c.cus}, dwell {dwell(c)} days.</p>
          </>
        )}
      </div>
    </div>
  )
}

function Donut({ pct }: { pct: number }) {
  const r = 52, len = 2 * Math.PI * r
  return (
    <svg className="dn" viewBox="0 0 130 130" role="img" aria-label={`Yard occupancy ${pct}%`}>
      <circle cx="65" cy="65" r={r} className="dn-t" />
      {pct > 0 && <circle cx="65" cy="65" r={r} className="dn-v" strokeDasharray={`${(len * Math.min(100, pct)) / 100} ${len}`} transform="rotate(-90 65 65)" />}
      <text x="65" y="72" textAnchor="middle" className="dn-x">{pct}%</text>
    </svg>
  )
}

export function Dashboard() {
  const { C, role } = useStore()
  const live = C.filter((c) => c.st !== 'Released')
  const yard = inYard(C)
  const now = Date.now()
  const pct = Math.round((yard.length / CAPACITY) * 100)
  const overdue = live.filter((c) => dwell(c, now) > FREE_DAYS).length
  const todayIn = C.filter((c) => new Date(c.at).toDateString() === new Date(now).toDateString()).length
  const pending = live.filter((c) => c.cus !== 'Cleared').length
  const share = (z: Zone) => (yard.length ? Math.round((yard.filter((c) => c.zone === z).length / yard.length) * 100) : 0)
  const wk = perWeekday(C.map((c) => c.at), now), wmax = Math.max(1, ...wk)
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  const recent = [...C].sort((a, b) => b.at - a.at).slice(0, 5)
  const kp: [string, number | string, string, string][] = [
    ['k1', live.length, 'Containers in terminal', PATHS.box], ['k2', overdue, 'Past free days', PATHS.clock],
    ['k3', todayIn, 'Gate-ins today', PATHS.truck], ['k4', pending, 'Customs pending', PATHS.warn],
  ]
  return (
    <>
      {!C.length && (
        <div className="tile empty">
          <b>No data yet</b>
          <p className="sub">Everything on this page comes from the database. Load <code>seed.sql</code>, or gate in your first container.</p>
          {role === 'G' && <Link className="btn p" href="/app/gate-in">Gate-In a truck</Link>}
        </div>
      )}
      <div className="kp kpi">
        {kp.map(([c, v, l, d]) => (
          <div className={`tile ${c}`} key={l}><span className="ki"><Icon d={d} cls="ic" /></span><div><b>{v}</b><span>{l}</span></div></div>
        ))}
      </div>
      <div className="dg">
        <div className="tile">
          <b>Yard Occupancy</b>
          <div className="occ">
            <Donut pct={pct} />
            <ul className="lg">
              {ZONES.map((z) => <li key={z}><i className={`z${z[0]}`} />{z}<span>{share(z)}%</span></li>)}
              <li className="cap">{yard.length} of {CAPACITY} slots used</li>
            </ul>
          </div>
        </div>
        <div className="tile">
          <b>Recent Gate-Ins</b>
          <div className="mv">
            {recent.length ? recent.map((c) => (
              <div key={c.stayId}><span>{c.id}</span><small>{ago(c.at, now)}</small><Pill k={STATUS_PILL[c.st] ?? ''}>{c.st}</Pill></div>
            )) : <p className="sub">No containers yet.</p>}
          </div>
        </div>
        <div className="tile">
          <div className="th"><b>Yard Map</b><Link href="/app/yard-map" className="lnk">View Full Map &rarr;</Link></div>
          <YardGrid C={C} compact />
        </div>
      </div>
      <div className="dg2">
        <div className="tile">
          <b>Gate Activity</b><small className="sub"> gate-ins this week</small>
          <div className="ga">
            {wk.map((n, i) => (
              <div key={i}><em>{n || ''}</em><i style={{ height: `${Math.max(n ? 8 : 3, (n / wmax) * 100)}%` }} className={n ? 'on' : ''} /><span>{days[i]}</span></div>
            ))}
          </div>
        </div>
        <TrackBox />
      </div>
    </>
  )
}

/* ---------- Yard map ---------- */
export function YardMap() {
  const { C } = useStore()
  const [sel, setSel] = useState<{ block: string; bay: number } | null>(null)
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState('')
  const blk = YARD_BLOCKS.find((b) => b.id === sel?.block) ?? YARD_BLOCKS[0]
  const zb = YARD_BLOCKS.filter((b) => b.zone === blk.zone)
  const nStacks = zb.reduce((n, b) => n + b.stacks, 0)
  const used = zb.reduce((n, b) => n + Array.from({ length: b.stacks }, (_, i) => stackAt(C, b.id, i).length).reduce((a, c) => a + c, 0), 0)
  const cap = Math.round((used / (nStacks * MAX_TIER)) * 100)
  const find = () => {
    const c = C.find((x) => x.id === q.trim().toUpperCase() && x.st === 'In Yard')
    if (!c) { setMsg('Not in the yard: ' + (q.trim() || 'enter a number')); return }
    setSel({ block: c.block!, bay: c.bay! }); setMsg(c.id + ' is at ' + c.slot + ' (block-stack-tier)')
  }
  return (
    <div className="ym">
      <div className="tile ym-map">
        <div className="th">
          <b>Block layout</b>
          <ul className="lg row">{ZONES.map((z) => <li key={z}><i className={`z${z[0]}`} />{z}</li>)}</ul>
        </div>
        <YardGrid C={C} sel={sel} onPick={(block, bay) => { setSel({ block, bay }); setMsg('') }} />
        {!inYard(C).length && <p className="sub">The yard is empty. A placed container appears here.</p>}
      </div>
      <div className="ym-side">
        <div className="tile">
          <b><Icon d={PATHS.box} cls="ic in" /> {blk.zone} Zone</b>
          <dl className="zi">
            <dt>Blocks</dt><dd>{zb.map((b) => b.id).join(', ')}</dd>
            <dt>Stacks</dt><dd>{nStacks}</dd>
            <dt>Capacity</dt><dd>{cap}%</dd>
          </dl>
          <div className="pb"><i style={{ width: cap + '%' }} /></div>
        </div>
        <div className="tile">
          <b>Quick Actions</b>
          <div className="qa">
            <input placeholder="Container number" aria-label="Find container" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && find()} />
            <button className="btn" onClick={find}>Find Container</button>
          </div>
          {msg && <p className="sub" role="status">{msg}</p>}
        </div>
      </div>
    </div>
  )
}

/* ---------- Containers ---------- */
export function Containers() {
  const { C } = useStore()
  const [q, setQ] = useState('')
  const [st, setSt] = useState('')
  const rows = C.map((c, i) => ({ c, i })).filter(({ c }) => {
    const text = [c.id, c.size, c.zone, c.slot, c.st, c.cus, c.consignee || ''].join(' ').toLowerCase()
    return text.includes(q.toLowerCase()) && (!st || c.st === st)
  })
  return (
    <>
      <input id="flt" placeholder="Filter by number, cargo, customs or status" aria-label="Filter containers" style={{ marginBottom: 12, width: 'min(360px,100%)' }} value={q} onChange={(e) => setQ(e.target.value)} />{' '}
      <select aria-label="Status" value={st} onChange={(e) => setSt(e.target.value)}>
        <option value="">All statuses</option>
        {['Awaiting Location', 'In Yard', 'Released'].map((s) => <option key={s}>{s}</option>)}
      </select>
      <Table id="ct" head={['Container', 'Type', 'Cargo', 'Slot', 'Dwell', 'Pick-up date', 'Status', 'Customs', '']}
        rows={rows.map(({ c, i }) => [
          c.id, c.size, c.zone, c.slot, dwell(c) + ' d',
          c.rel ? 'Left ' + day(c.rel) : c.leave ? day(c.leave) : '-',
          <Pill k={STATUS_PILL[c.st] ?? ''}>{c.st}</Pill>, <Pill k={CUS_PILL[c.cus] ?? ''}>{c.cus}</Pill>,
          <button className="btn" onClick={() => actions.openDrawer({ kind: 'detail', i })}>Details</button>,
        ])} />
    </>
  )
}
