'use client'
import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * Yard map on top of a real aerial photo (not 3D).
 *
 * The photo is the map. Its yellow-lined parking areas are the container zones, and every container that
 * is in your database is drawn flat on the ground inside its place, in the photo's own perspective.
 * Save the photo as  public/yard-aerial.jpg  (the 16:9 picture, 1456 x 819 or any size with the same shape).
 *
 * Each zone fills one yellow area completely (bays stretch to fill it), so no space is left unused.
 * Zone 1 (General) -> big centre area, zone 2 (Hazardous) -> long strip at the top right,
 * zone 3 (Refrigerated) -> area at the bottom centre.
 * If a zone does not sit exactly on its yellow lines, nudge the 4 corner points in QUADS below.
 *
 * Drag to pan, wheel or +/- to zoom. Hover / tap / keyboard focus on a bay opens a card with its containers.
 */
export type YItem = {
  id: string; size: string; customs: string; pickup: string; days: number
  leaveAt?: number      // used to warn when a container on top leaves later than the one below it
  consignee?: string
}
export type YZone = 'G' | 'H' | 'R'
/** items[0..1] = bottom tier, items[2..3] = top tier. `bay` must be unique (it is the stack id). */
export type YStack = { bay: string; zone: YZone; col: number; row: number; items: YItem[]; block?: string; idx?: number }

const VW = 1456, VH = 819
const BG = '/yard-aerial.jpg'
type Pt = [number, number]
/** corners in photo pixels: [far-left, far-right, near-right, near-left] of each yellow-lined area.
 *  u runs from corner 0 to corner 1 (long side), v runs from corner 0 to corner 3. */
type Quad = [Pt, Pt, Pt, Pt]
const QUADS: Quad[] = [
  [[612, 220], [1222, 430], [1002, 556], [374, 300]],   // big centre area
  [[706, 174], [1370, 354], [1300, 402], [674, 198]],   // long strip, top right
  [[654, 505], [938, 624], [854, 662], [558, 541]],     // area at the bottom centre
]
const bil = (q: Quad, u: number, v: number): Pt => [
  (1 - u) * (1 - v) * q[0][0] + u * (1 - v) * q[1][0] + u * v * q[2][0] + (1 - u) * v * q[3][0],
  (1 - u) * (1 - v) * q[0][1] + u * (1 - v) * q[1][1] + u * v * q[2][1] + (1 - u) * v * q[3][1],
]
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])
const lerp = (t: number, lo: number, hi: number) => lo + (hi - lo) * t
const fmt = (n: number) => n.toLocaleString('en-US')
const pts = (p: Pt[]) => p.map((x) => x.join(',')).join(' ')
/** affine map: local (0..W, 0..H) box -> a parallelogram on the ground (origin o, side vectors a and b) */
const mat = (o: Pt, a: Pt, b: Pt, W: number, H: number) => `matrix(${a[0] / W} ${a[1] / W} ${b[0] / H} ${b[1] / H} ${o[0]} ${o[1]})`

type Cell = { it?: YItem; k: number; o: Pt; a: Pt; b: Pt; W: number; H: number }
type BayBox = { s: YStack; quad: Pt[]; label: { o: Pt; a: Pt; b: Pt; W: number; H: number } | null; cells: Cell[]; ghostK: number }
type Region = { z: YZone; used: number; cap: number; bays: BayBox[]; pill: Pt }

function buildRegions(stacks: YStack[]): Region[] {
  const zs = (['G', 'H', 'R'] as YZone[]).filter((z) => stacks.some((s) => s.zone === z))
  return zs.map((z, zi) => {
    const q = QUADS[Math.min(zi, QUADS.length - 1)]
    const zst = stacks.filter((s) => s.zone === z)
    const ids = Array.from(new Set(zst.map((s) => s.block ?? s.bay)))
    const rows = ids.map((id) => zst.filter((s) => (s.block ?? s.bay) === id).sort((a, b) => (a.idx ?? 0) - (b.idx ?? 0)))
    const nb = rows.length
    const bays: BayBox[] = rows.flatMap((row, r) => row.map((s, i) => {
      const n = row.length
      const uA = lerp(i / n, 0.025, 0.975) + 0.006, uB = lerp((i + 1) / n, 0.025, 0.975) - 0.006
      const vA = lerp(r / nb, 0.07, 0.93) + 0.012, vB = lerp((r + 1) / nb, 0.07, 0.93) - 0.012
      const wpx = dist(bil(q, uA, (vA + vB) / 2), bil(q, uB, (vA + vB) / 2)), hpx = dist(bil(q, (uA + uB) / 2, vA), bil(q, (uA + uB) / 2, vB))
      const thin = wpx / hpx > 2.6
      const cols = thin ? 4 : 2, rws = thin ? 1 : 2
      const big = hpx >= 70 && wpx >= 90
      const pad = 0.05, cg = 0.04, rg = 0.06, tl = big ? 0.2 : pad
      const cw = (1 - 2 * pad - (cols - 1) * cg) / cols, chh = (1 - tl - pad - (rws - 1) * rg) / rws
      const P = (sx: number, ty: number) => bil(q, lerp(sx, uA, uB), lerp(ty, vA, vB))
      const cells: Cell[] = [0, 1, 2, 3].map((k) => {
        const col = thin ? k : k & 1, rw = thin ? 0 : 1 - (k >> 1)
        const s0 = pad + col * (cw + cg), t0 = tl + rw * (chh + rg)
        const o = P(s0, t0), pa = P(s0 + cw, t0), pb = P(s0, t0 + chh)
        return { it: s.items[k], k, o, a: [pa[0] - o[0], pa[1] - o[1]], b: [pb[0] - o[0], pb[1] - o[1]], W: wpx * cw, H: hpx * chh }
      })
      const lo = P(0, 0), la = P(1, 0), lb = P(0, 1)
      return {
        s, cells, ghostK: s.items.length < 4 ? s.items.length : -1,
        quad: [bil(q, uA, vA), bil(q, uB, vA), bil(q, uB, vB), bil(q, uA, vB)] as Pt[],
        label: big ? { o: lo, a: [la[0] - lo[0], la[1] - lo[1]] as Pt, b: [lb[0] - lo[0], lb[1] - lo[1]] as Pt, W: wpx, H: hpx } : null,
      }
    }))
    const top = bil(q, 0.5, 0)
    return { z, used: zst.reduce((n, s) => n + s.items.length, 0), cap: zst.length * 4, bays, pill: [top[0], top[1] - 12] as Pt }
  })
}

export function YardMapAerial({ stacks, freeDays = 3, ratePkr = 1500, zoneNames, focus, hl, mark, onSelect }: {
  stacks: YStack[]
  freeDays?: number
  ratePkr?: number
  zoneNames?: Partial<Record<YZone, string>>
  /** open the card of this stack (id = stack.bay). Change `n` to trigger it again. */
  focus?: { id: string; n: number } | null
  /** container id that is highlighted inside the card */
  hl?: string
  /** stack id that shows a ghost container in its next free place (suggested location) */
  mark?: string | null
  onSelect?: (s: YStack) => void
}) {
  const wrap = useRef<HTMLDivElement>(null), scene = useRef<SVGGElement>(null), tip = useRef<HTMLDivElement>(null)
  const view = useRef({ x: 0, y: 0, k: 1 }), drag = useRef<{ sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null), ptr = useRef({ x: 0, y: 0 })
  const [hotId, setHotId] = useState<string | null>(null)
  const [bgOk, setBgOk] = useState(true)
  const zn = (z: YZone) => zoneNames?.[z] ?? 'Zone ' + z

  useEffect(() => {
    const im = new Image()
    im.onload = () => setBgOk(true); im.onerror = () => setBgOk(false); im.src = BG
  }, [])

  const regions = useMemo(() => buildRegions(stacks), [stacks])
  const hot = hotId ? stacks.find((s) => s.bay === hotId) ?? null : null

  const apply = () => { const v = view.current; scene.current?.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.k})`) }
  const upp = () => VW / (wrap.current?.getBoundingClientRect().width || VW)
  const zoomAt = useCallback((f: number, cx?: number, cy?: number) => {
    const el = wrap.current; if (!el) return
    const r = el.getBoundingClientRect(), u = VW / r.width, v = view.current
    const px = ((cx ?? r.left + r.width / 2) - r.left) * u, py = ((cy ?? r.top + r.height / 2) - r.top) * u
    const k = Math.min(3.6, Math.max(1, v.k * f)), g = k / v.k
    view.current = { k, x: px - (px - v.x) * g, y: py - (py - v.y) * g }; apply()
  }, [])
  useEffect(() => {
    const el = wrap.current; if (!el) return
    const f = (e: WheelEvent) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY) }
    el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f)
  }, [zoomAt])

  const place = () => {
    const w = wrap.current, t = tip.current; if (!w || !t) return
    const r = w.getBoundingClientRect(), x = ptr.current.x - r.left, y = ptr.current.y - r.top
    const tw = t.offsetWidth, th = t.offsetHeight
    const left = x + 16 + tw <= r.width - 8 ? x + 16 : x - tw - 16
    const top = Math.max(8 - r.top, Math.min(y - th / 2, window.innerHeight - r.top - th - 8))
    t.style.left = Math.max(8, Math.min(left, r.width - tw - 8)) + 'px'; t.style.top = top + 'px'
  }
  useEffect(place, [hotId])

  // open a stack's card from outside (Find Container / Suggest Location)
  useEffect(() => {
    if (!focus) return
    const el = wrap.current?.querySelector(`[data-sid="${focus.id}"]`)
    if (!el) return
    const r = el.getBoundingClientRect()
    ptr.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    setHotId(focus.id)
    requestAnimationFrame(place)
  }, [focus])

  const down = (e: React.PointerEvent) => { if (!(e.target as Element).closest('.ya-bay')) setHotId(null); if (e.button === 0) drag.current = { sx: e.clientX, sy: e.clientY, x: view.current.x, y: view.current.y, moved: false } }
  const move = (e: React.PointerEvent) => {
    ptr.current = { x: e.clientX, y: e.clientY }
    const d = drag.current
    if (d) {
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy
      if (!d.moved && Math.hypot(dx, dy) > 4) { d.moved = true; wrap.current?.setPointerCapture(e.pointerId); wrap.current?.classList.add('drag'); setHotId(null) }
      if (d.moved) { view.current.x = d.x + dx * upp(); view.current.y = d.y + dy * upp(); apply() }
      return
    }
    place()
  }
  const up = (e: React.PointerEvent) => {
    if (drag.current?.moved) wrap.current?.releasePointerCapture(e.pointerId)
    drag.current = null; wrap.current?.classList.remove('drag')
  }
  const leave = (e: React.PointerEvent) => { if (e.pointerType !== 'mouse') return; if (!drag.current?.moved) setHotId(null) }

  const dues = (i: YItem) => Math.max(0, i.days - freeDays) * ratePkr
  const later = (a?: number, b?: number) => a != null && b != null && a > b

  const bayView = (b: BayBox) => {
    const s = b.s, on = hotId === s.bay, mk = mark === s.bay
    return (
      <g key={s.bay} data-sid={s.bay} className={'ya-bay' + (on ? ' hot' : '') + (mk ? ' mk' : '')} style={{ '--zc': `var(--z${s.zone})` } as CSSProperties}
        tabIndex={0} role="button" aria-label={`Stack ${s.bay}, ${zn(s.zone)} zone, ${s.items.length} of 4 places used`}
        onPointerEnter={(ev) => { if (!drag.current?.moved) { ptr.current = { x: ev.clientX, y: ev.clientY }; setHotId(s.bay) } }}
        onFocus={(ev) => { const r = (ev.currentTarget as SVGGElement).getBoundingClientRect(); ptr.current = { x: r.left + r.width / 2, y: r.top }; setHotId(s.bay) }}
        onBlur={() => setHotId(null)} onClick={() => { setHotId(s.bay); onSelect?.(s) }}>
        <polygon className="ya-bayr" points={pts(b.quad)} />
        {b.label && (
          <g transform={mat(b.label.o, b.label.a, b.label.b, b.label.W, b.label.H)} className="ya-np">
            <text className="ya-bid" x={8} y={Math.min(18, b.label.H * 0.17)} style={{ fontSize: Math.min(15, b.label.H * 0.14) }}>{s.bay}</text>
            <text className="ya-bcnt" x={b.label.W - 8} y={Math.min(18, b.label.H * 0.17)} textAnchor="end" style={{ fontSize: Math.min(13, b.label.H * 0.12) }}>{s.items.length}/4</text>
          </g>
        )}
        {b.cells.map((c) => {
          const T = mat(c.o, c.a, c.b, c.W, c.H)
          if (!c.it) return (
            <g key={c.k} transform={T} className="ya-np"><rect className={mk && c.k === b.ghostK ? 'ya-gh' : 'ya-free'} width={c.W} height={c.H} rx={3} vectorEffect="non-scaling-stroke" /></g>
          )
          const it = c.it, vert = c.H > c.W
          const rib = Array.from({ length: 5 }, (_, i) => vert ? `M3 ${(c.H * (i + 1)) / 6}H${c.W - 3}` : `M${(c.W * (i + 1)) / 6} 3V${c.H - 3}`).join('')
          const fs = Math.min(c.H * 0.36, c.W / (it.id.length * 0.62))
          return (
            <g key={c.k} className={'ya-cell' + (hl === it.id ? ' hl' : '')}>
              <g transform={`translate(5 7) ${T}`}><rect className="ya-shd" width={c.W} height={c.H} rx={3} /></g>
              <g transform={T}>
                <rect className="ya-box" width={c.W} height={c.H} rx={3} vectorEffect="non-scaling-stroke" />
                <rect className="ya-lit" x={2} y={2} width={c.W - 4} height={c.H * 0.4} rx={2} />
                <path className="ya-rib" d={rib} vectorEffect="non-scaling-stroke" />
                {fs >= 6.5 && <text className="ya-id" x={c.W / 2} y={c.H / 2 + fs * 0.34} textAnchor="middle" style={{ fontSize: fs }}>{it.id}</text>}
                <circle cx={c.W - 5} cy={5} r={Math.max(2, Math.min(4.5, c.H * 0.12))} fill={it.customs === 'Cleared' ? '#22C55E' : '#F5B83D'} stroke="#fff" strokeWidth=".8" />
              </g>
            </g>
          )
        })}
      </g>
    )
  }

  return (
    <div className="ya-root">
      <div className="ya" ref={wrap} style={{ aspectRatio: `${VW} / ${VH}` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={leave}>
        <style>{CSS}</style>
        <svg viewBox={`0 0 ${VW} ${VH}`} role="group" aria-label="Yard map">
          <g ref={scene}>
            <rect width={VW} height={VH} fill="#6b7280" />
            <image href={BG} x={0} y={0} width={VW} height={VH} preserveAspectRatio="xMidYMid slice" className="ya-np" />
            {regions.flatMap((r) => r.bays.map(bayView))}
            {regions.map((r) => {
              const label = `${zn(r.z)} · ${r.used}/${r.cap}`
              const w = label.length * 7.4 + 22
              return (
                <g key={r.z} className="ya-np" style={{ '--zc': `var(--z${r.z})` } as CSSProperties}>
                  <rect x={r.pill[0] - w / 2} y={r.pill[1] - 15} width={w} height={22} rx={11} fill="var(--zc)" stroke="#fff" strokeWidth="2" />
                  <text className="ya-zt" x={r.pill[0]} y={r.pill[1]} textAnchor="middle">{label}</text>
                </g>
              )
            })}
          </g>
        </svg>

        {!bgOk && <div className="ya-miss">Save the aerial photo as <b>public/yard-aerial.jpg</b> to see the yard picture here.</div>}
        <div className="ya-ctl">
          <button aria-label="Zoom in" onClick={() => zoomAt(1.3)}>+</button>
          <button aria-label="Zoom out" onClick={() => zoomAt(1 / 1.3)}>&minus;</button>
          <button aria-label="Reset view" onClick={() => { view.current = { x: 0, y: 0, k: 1 }; apply() }} style={{ fontSize: 13 }}>Fit</button>
        </div>
        <div className="ya-leg">
          {regions.map((r) => <span key={r.z} style={{ '--zc': `var(--z${r.z})` } as CSSProperties}><i />{zn(r.z)}</span>)}
          <span className="fr"><i />Free place</span>
          <span>Drag to move, scroll to zoom</span>
        </div>
      </div>

      {hot && (
        <div className="ya-tip" ref={tip} role="status">
          <div className="ya-th">
            <b>Stack {hot.bay}</b>
            <span className="ya-zc" style={{ '--zc': `var(--z${hot.zone})` } as CSSProperties}>{zn(hot.zone)}</span>
            <small>{hot.items.length ? `${hot.items.length} of 4 containers` : 'Empty, 4 free places'}</small>
          </div>
          <ul>
            {hot.items.map((it, k) => {
              const above = hot.items[k + 2], blocked = above && later(above.leaveAt, it.leaveAt)
              return (
                <li key={it.id} className={hl === it.id ? 'hl' : undefined}>
                  <div className="r1"><b>{it.id}</b><span className="c">{it.size}</span><span className={'c ' + (it.customs === 'Cleared' ? 'ok' : 'wn')}>Customs {it.customs.toLowerCase()}</span><em>{k < 2 ? 'Bottom' : 'Top'}</em></div>
                  {it.consignee && <p className="cn">{it.consignee}</p>}
                  <dl>
                    <div><dt>Pickup</dt><dd>{it.pickup}</dd></div>
                    <div><dt>In yard</dt><dd>{it.days} day{it.days === 1 ? '' : 's'}</dd></div>
                    <div><dt>Dues</dt><dd>{dues(it) ? 'PKR ' + fmt(dues(it)) : 'Free period'}</dd></div>
                  </dl>
                  {blocked && <p className="blk">{above.id} sits on top and leaves later: 1 extra move.</p>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
export default YardMapAerial

const CSS = `
.ym-map,.ya,.ya-tip{--zG:#2563EB;--zH:#EF4444;--zR:#16A34A}
.ya-root{position:relative}
.ya{--ln:#e1e7ef;--acc:#f5b800;position:relative;overflow:hidden;border-radius:16px;border:1px solid var(--ln);background:#6b7280;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
.ya.drag{cursor:grabbing}.ya svg{display:block;width:100%;height:100%}
.ya-np{pointer-events:none}
.ya-bay{outline:none;cursor:pointer}
.ya-bayr{fill:rgba(255,255,255,.001);stroke:transparent;stroke-width:3;stroke-linejoin:round;transition:fill .15s,stroke .15s}
.ya-bay:hover .ya-bayr,.ya-bay.hot .ya-bayr,.ya-bay:focus-visible .ya-bayr,.ya-bay.mk .ya-bayr{stroke:var(--acc);fill:rgba(245,184,0,.16)}
.ya-bay.mk .ya-bayr{animation:yapulse 1.4s ease-in-out infinite}
.ya-bid{font-family:'Inter Tight',Inter,sans-serif;font-weight:800;fill:#fff;paint-order:stroke;stroke:rgba(0,0,0,.55);stroke-width:3px}
.ya-bcnt{font-family:Inter,sans-serif;font-weight:700;fill:#fff;paint-order:stroke;stroke:rgba(0,0,0,.5);stroke-width:2.5px}
.ya-free{fill:rgba(255,255,255,.07);stroke:rgba(255,255,255,.6);stroke-width:1.2;stroke-dasharray:4 3}
.ya-gh{fill:rgba(245,184,0,.35);stroke:var(--acc);stroke-width:2.2;stroke-dasharray:5 3}
.ya-shd{fill:rgba(0,0,0,.3)}
.ya-box{fill:var(--zc);stroke:rgba(0,0,0,.45);stroke-width:1.2}
.ya-lit{fill:rgba(255,255,255,.22)}
.ya-cell{pointer-events:none}
.ya-cell.hl .ya-box{stroke:#fff;stroke-width:3}
.ya-rib{stroke:rgba(0,0,0,.25);stroke-width:1;fill:none}
.ya-id{font-family:'Inter Tight',Inter,sans-serif;font-weight:800;fill:#fff;paint-order:stroke;stroke:rgba(0,0,0,.45);stroke-width:2px}
.ya-zt{font:800 12.5px 'Inter Tight',Inter,sans-serif;fill:#fff}
@keyframes yapulse{50%{fill:rgba(245,184,0,.32)}}
.ya-miss{position:absolute;left:12px;top:12px;max-width:min(420px,70%);padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.95);color:#0B1B3A;font:600 13px Inter,sans-serif;border:1px solid var(--ln)}
.ya-ctl{position:absolute;top:10px;right:10px;display:grid;gap:6px}
.ya-ctl button{width:36px;height:36px;border-radius:10px;border:1px solid var(--ln);background:#fff;color:#0B1B3A;box-shadow:0 2px 8px rgba(15,23,42,.15);font:700 18px Inter,sans-serif;cursor:pointer}
.ya-ctl button:hover{border-color:#0B1B3A}
.ya-leg{position:absolute;left:12px;bottom:10px;display:flex;gap:14px;flex-wrap:wrap;align-items:center;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,.92);border:1px solid var(--ln);font:600 12px Inter,sans-serif;color:#5b6773}
.ya-leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;background:var(--zc)}
.ya-leg .fr i{background:rgba(255,255,255,.7);border:1px dashed #6b7280}
.ya-tip{position:absolute;z-index:5;pointer-events:none;width:min(310px,88%);padding:12px 14px;border-radius:12px;background:#fff;color:#0B1B3A;border:1px solid #e1e7ef;box-shadow:0 14px 34px rgba(15,23,42,.22);font-family:Inter,sans-serif;--acc:#f5b800;--tm:rgba(11,27,58,.64);--tl:rgba(11,27,58,.12);--ok:#15803D;--wn:#9A6500}
.ya-th{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:6px}.ya-th b{font:800 17px 'Inter Tight',sans-serif}.ya-th small{margin-left:auto;color:var(--tm);font-size:12px}
.ya-zc{font:700 11px Inter,sans-serif;padding:2px 8px;border-radius:99px;background:color-mix(in srgb,var(--zc) 22%,transparent);color:var(--zc)}
.ya-tip ul{list-style:none;margin:0;padding:0}.ya-tip li{padding:8px 0;border-top:1px solid var(--tl)}
.ya-tip li.hl{background:color-mix(in srgb,var(--acc) 22%,transparent);border-radius:8px;padding:8px 8px}
.ya-tip .r1{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.ya-tip .r1 b{font-size:13px}.ya-tip .r1 em{margin-left:auto;font-style:normal;font-size:11px;color:var(--tm)}
.ya-tip .c{font:600 10.5px Inter,sans-serif;padding:1px 7px;border-radius:99px;border:1px solid var(--tl);color:var(--tm)}
.ya-tip .c.ok{color:var(--ok);border-color:currentColor}.ya-tip .c.wn{color:var(--wn);border-color:currentColor}
.ya-tip .cn{margin:4px 0 0;font-size:11.5px;color:var(--tm)}
.ya-tip dl{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:6px 0 0}.ya-tip dl div{min-width:0}
.ya-tip dt{font-size:10.5px;color:var(--tm)}.ya-tip dd{margin:0;font-size:12.5px;font-weight:600}
.ya-tip .blk{margin:6px 0 0;font-size:11.5px;color:var(--wn)}
@media(max-width:640px){.ya-leg{display:none}.ya-ctl{left:8px;right:auto;top:8px;grid-auto-flow:column;gap:4px}.ya-ctl button{width:30px;height:30px;font-size:15px}}
@media(prefers-reduced-motion:reduce){.ya-bay.mk .ya-bayr{animation:none}}
`
