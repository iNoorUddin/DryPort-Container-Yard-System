'use client'
import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * Isometric yard map. Each stack is a block of up to 4 containers: 2 on the ground, 2 on top of them.
 * Hover (or tap / keyboard focus) a stack -> it lifts and a card lists all 4 containers.
 * Drag to pan, wheel or +/- to zoom, the scene also drifts slightly with the pointer like a real map.
 * Colours come from the project's CSS variables (--zG/--zH/--zR, --card, --ln, --acc ...), so dark + light work.
 *
 * DATA: SAMPLE below is demo data. Pass your real yard as <YardMap stacks={...} />.
 */
export type YItem = { id: string; size: '20ft' | '40ft'; customs: 'Cleared' | 'Pending'; pickup: string; days: number }
export type YZone = 'G' | 'H' | 'R'
export type YStack = { bay: string; zone: YZone; col: number; row: number; items: YItem[] } // items[0..1] bottom tier, [2..3] top tier

const PK = ['Mon 09:00', 'Tue 11:30', 'Wed 14:00', 'Thu 10:00', 'Fri 08:30']
const mk = (n: number, k: number): YItem[] =>
  Array.from({ length: n }, (_, i) => {
    const s = k * 7 + i
    return { id: 'GMT-0' + (400 + s), size: s % 3 ? '40ft' : '20ft', customs: s % 4 === 2 ? 'Pending' : 'Cleared', pickup: PK[(s * 3) % 5], days: 1 + ((s * 5) % 8) }
  })
export const SAMPLE: YStack[] = [
  { bay: 'A1', zone: 'G', col: 0, row: 0, items: mk(4, 1) }, { bay: 'A2', zone: 'G', col: 1, row: 0, items: mk(3, 2) },
  { bay: 'A3', zone: 'G', col: 0, row: 1, items: mk(4, 3) }, { bay: 'A4', zone: 'G', col: 1, row: 1, items: mk(2, 4) },
  { bay: 'B1', zone: 'H', col: 3, row: 0, items: mk(4, 5) }, { bay: 'B2', zone: 'H', col: 3, row: 1, items: mk(1, 6) },
  { bay: 'C1', zone: 'R', col: 4, row: 0, items: mk(4, 7) }, { bay: 'C2', zone: 'R', col: 4, row: 1, items: [] },
]

/* ---- isometric geometry: world (x, y, z) -> screen ---- */
const A = 30, B = 15, ZH = 30                 // half tile width, half tile height, pixels per z unit
const L = 1.4, W = 0.66, H = 0.58, BW = W * 2 + 0.04   // container length / width / height, block width
const PX = 2.4, PY = 2.3                      // grid pitch between stacks
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const rank = (p: string) => DAYS.indexOf(p.slice(0, 3)) * 2400 + (parseInt(p.slice(4).replace(':', '')) || 0)
type P3 = [number, number, number]
const proj = (x: number, y: number, z = 0): [number, number] => [(x - y) * A, (x + y) * B - z * ZH]
const pts = (...p: P3[]) => p.map(([x, y, z]) => proj(x, y, z).join(',')).join(' ')

function Box({ x, y, z, l = L, w = W, h = H, ribs = false, style }: { x: number; y: number; z: number; l?: number; w?: number; h?: number; ribs?: boolean; style?: CSSProperties }) {
  const rib = ribs ? Array.from({ length: 5 }, (_, i) => { const xx = x + ((i + 1) * l) / 6; return `M${proj(xx, y + w, z + 0.07)}L${proj(xx, y + w, z + h - 0.07)}` }).join('') : ''
  return (
    <g style={style}>
      <polygon className="f ym3-l" points={pts([x, y + w, z], [x + l, y + w, z], [x + l, y + w, z + h], [x, y + w, z + h])} />
      <polygon className="f ym3-r" points={pts([x + l, y, z], [x + l, y + w, z], [x + l, y + w, z + h], [x + l, y, z + h])} />
      <polygon className="f ym3-t" points={pts([x, y, z + h], [x + l, y, z + h], [x + l, y + w, z + h], [x, y + w, z + h])} />
      {rib && <path className="ym3-rib" d={rib} />}
    </g>
  )
}

/** text lying flat on the ground plane */
function Flat({ x, y, cls, children }: { x: number; y: number; cls: string; children: string }) {
  const [sx, sy] = proj(x, y)
  return <text className={cls} transform={`matrix(${A / 30} ${B / 30} ${-A / 30} ${B / 30} ${sx} ${sy})`}>{children}</text>
}

const fmt = (n: number) => n.toLocaleString('en-US')

export function YardMap({ stacks = SAMPLE, freeDays = 3, ratePkr = 1500 }: { stacks?: YStack[]; freeDays?: number; ratePkr?: number }) {
  const wrap = useRef<HTMLDivElement>(null), scene = useRef<SVGGElement>(null), par = useRef<SVGGElement>(null), tip = useRef<HTMLDivElement>(null)
  const view = useRef({ x: 0, y: 0, k: 1 }), drag = useRef<{ sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null), ptr = useRef({ x: 0, y: 0 })
  const [hot, setHot] = useState<YStack | null>(null)

  const lay = useMemo(() => {
    const st = stacks.map((s) => ({ ...s, x: s.col * PX, y: s.row * PY })).sort((a, b) => a.row - b.row || a.col - b.col)
    const zones = (['G', 'H', 'R'] as YZone[]).flatMap((z) => {
      const a = st.filter((s) => s.zone === z)
      if (!a.length) return []
      return [{ z, x0: Math.min(...a.map((s) => s.x)) - 0.45, x1: Math.max(...a.map((s) => s.x)) + L + 0.45, y0: Math.min(...a.map((s) => s.y)) - 0.45, y1: Math.max(...a.map((s) => s.y)) + BW + 1.55 }]
    })
    const gx0 = Math.min(...zones.map((z) => z.x0)) - 1.2, gx1 = Math.max(...zones.map((z) => z.x1)) + 1.2, gy0 = Math.min(...zones.map((z) => z.y0)) - 1
    const ry0 = Math.max(...zones.map((z) => z.y1)) + 0.5, ry1 = ry0 + 1.5, gy1 = ry1 + 0.8
    const corners = [proj(gx0, gy0, -0.3), proj(gx1, gy0, -0.3), proj(gx1, gy1, -0.3), proj(gx0, gy1, -0.3)]
    const tops = st.map((s) => proj(s.x, s.y, 2 * H + 0.4)[1])
    const minX = Math.min(...corners.map((c) => c[0])), maxX = Math.max(...corners.map((c) => c[0]))
    const minY = Math.min(...corners.map((c) => c[1]), ...tops, proj(gx0, gy0, 0.4)[1]), maxY = Math.max(...corners.map((c) => c[1]))
    return { st, zones, gx0, gx1, gy0, gy1, ry0, ry1, vb: { x: minX - 20, y: minY - 20, w: maxX - minX + 40, h: maxY - minY + 40 } }
  }, [stacks])
  const { st, zones, gx0, gx1, gy0, gy1, ry0, ry1, vb } = lay

  const apply = () => { const v = view.current; scene.current?.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.k})`) }
  const upp = () => vb.w / (wrap.current?.getBoundingClientRect().width || vb.w)
  const zoomAt = useCallback((f: number, cx?: number, cy?: number) => {
    const el = wrap.current; if (!el) return
    const r = el.getBoundingClientRect(), u = vb.w / r.width, v = view.current
    const px = vb.x + ((cx ?? r.left + r.width / 2) - r.left) * u, py = vb.y + ((cy ?? r.top + r.height / 2) - r.top) * u
    const k = Math.min(3.2, Math.max(0.8, v.k * f)), g = k / v.k
    view.current = { k, x: px - (px - v.x) * g, y: py - (py - v.y) * g }; apply()
  }, [vb])
  useEffect(() => {
    const el = wrap.current; if (!el) return
    const f = (e: WheelEvent) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY) }
    el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f)
  }, [zoomAt])

  const place = () => {
    const w = wrap.current, t = tip.current; if (!w || !t) return
    const r = w.getBoundingClientRect(), x = ptr.current.x - r.left, y = ptr.current.y - r.top
    t.style.left = x + 'px'; t.style.top = y + 'px'
    t.style.transform = `translate(${x > r.width * 0.55 ? 'calc(-100% - 16px)' : '16px'},${y > r.height * 0.5 ? 'calc(-100% - 16px)' : '16px'})`
  }
  useEffect(place, [hot])

  const down = (e: React.PointerEvent) => { if (e.button === 0) drag.current = { sx: e.clientX, sy: e.clientY, x: view.current.x, y: view.current.y, moved: false } }
  const move = (e: React.PointerEvent) => {
    ptr.current = { x: e.clientX, y: e.clientY }
    const d = drag.current
    if (d) {
      const dx = e.clientX - d.sx, dy = e.clientY - d.sy
      if (!d.moved && Math.hypot(dx, dy) > 4) { d.moved = true; wrap.current?.setPointerCapture(e.pointerId); wrap.current?.classList.add('drag'); setHot(null) }
      if (d.moved) { view.current.x = d.x + dx * upp(); view.current.y = d.y + dy * upp(); apply() }
      return
    }
    place()
    if (par.current && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const r = wrap.current!.getBoundingClientRect()
      par.current.style.transform = `translate(${-((e.clientX - r.left) / r.width - 0.5) * 14}px,${-((e.clientY - r.top) / r.height - 0.5) * 8}px)`
    }
  }
  const up = (e: React.PointerEvent) => {
    if (drag.current?.moved) wrap.current?.releasePointerCapture(e.pointerId)
    drag.current = null; wrap.current?.classList.remove('drag')
  }
  const leave = () => { if (par.current) par.current.style.transform = 'translate(0,0)'; if (!drag.current?.moved) setHot(null) }

  const dues = (i: YItem) => Math.max(0, i.days - freeDays) * ratePkr

  return (
    <div className="ym3" ref={wrap} style={{ aspectRatio: `${vb.w} / ${vb.h}` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={leave}>
      <style>{CSS}</style>
      <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} role="group" aria-label="Yard map">
        <g ref={par} className="ym3-par"><g ref={scene}>
          {/* ground slab, walls, road */}
          <polygon className="ym3-edge" points={pts([gx0, gy1, 0], [gx1, gy1, 0], [gx1, gy1, -0.3], [gx0, gy1, -0.3])} />
          <polygon className="ym3-edge" points={pts([gx1, gy0, 0], [gx1, gy1, 0], [gx1, gy1, -0.3], [gx1, gy0, -0.3])} />
          <polygon className="ym3-ground" points={pts([gx0, gy0, 0], [gx1, gy0, 0], [gx1, gy1, 0], [gx0, gy1, 0])} />
          <polygon className="ym3-wall" points={pts([gx0, gy0, 0], [gx1, gy0, 0], [gx1, gy0, 0.32], [gx0, gy0, 0.32])} />
          <polygon className="ym3-wall" points={pts([gx0, gy0, 0], [gx0, ry0, 0], [gx0, ry0, 0.32], [gx0, gy0, 0.32])} />
          <polygon className="ym3-road" points={pts([gx0, ry0, 0], [gx1, ry0, 0], [gx1, ry1, 0], [gx0, ry1, 0])} />
          <path className="ym3-dash" d={`M${proj(gx0 + 1, (ry0 + ry1) / 2)}L${proj(gx1 - 0.4, (ry0 + ry1) / 2)}`} />
          {zones.map((z) => (
            <g key={z.z} style={{ '--zc': `var(--z${z.z})` } as CSSProperties}>
              <polygon className="ym3-pad" points={pts([z.x0, z.y0, 0], [z.x1, z.y0, 0], [z.x1, z.y1, 0], [z.x0, z.y1, 0])} />
              <Flat x={z.x0 + 0.3} y={z.y1 - 0.2} cls="ym3-zl">{'Zone ' + z.z}</Flat>
            </g>
          ))}
          {/* stacks, back to front */}
          {st.map((s, n) => {
            const on = hot?.bay === s.bay, zt = 2 * H + 0.1, e = s.items.length === 0
            const hz = e ? 0.3 : zt
            return (
              <g key={s.bay} className={'ym3-st' + (on ? ' hot' : '')} style={{ '--zc': `var(--z${s.zone})`, '--i': n } as CSSProperties} tabIndex={0} role="button"
                aria-label={`Bay ${s.bay}, zone ${s.zone}, ${s.items.length} containers`}
                onPointerEnter={(ev) => { if (!drag.current?.moved) { ptr.current = { x: ev.clientX, y: ev.clientY }; setHot(s) } }}
                onFocus={(ev) => { const r = (ev.currentTarget as SVGGElement).getBoundingClientRect(); ptr.current = { x: r.left + r.width / 2, y: r.top }; setHot(s) }}
                onBlur={() => setHot(null)}>
                <polygon className="ym3-slot" points={pts([s.x - 0.12, s.y - 0.12, 0], [s.x + L + 0.12, s.y - 0.12, 0], [s.x + L + 0.12, s.y + BW + 0.12, 0], [s.x - 0.12, s.y + BW + 0.12, 0])} />
                <Flat x={s.x + 0.1} y={s.y + BW + 0.7} cls="ym3-lbl">{s.bay}</Flat>
                {e && <polygon className="ym3-empty" points={pts([s.x, s.y, 0], [s.x + L, s.y, 0], [s.x + L, s.y + BW, 0], [s.x, s.y + BW, 0])} />}
                <g className="ym3-lift">
                  {[0, 1].flatMap((side) => [0, 1].map((tier) => ({ side, tier, k: tier * 2 + side }))).filter((c) => c.k < s.items.length).map((c) => (
                    <Box key={c.k} ribs x={s.x} y={s.y + c.side * (W + 0.04)} z={c.tier * H} />
                  ))}
                </g>
                <polygon fill="transparent" points={pts([s.x, s.y, hz], [s.x + L, s.y, hz], [s.x + L, s.y, 0], [s.x + L, s.y + BW, 0], [s.x, s.y + BW, 0], [s.x, s.y + BW, hz])} />
              </g>
            )
          })}
          {/* gate + truck */}
          <Box x={gx0 + 0.15} y={ry0 - 1.05} z={0} l={0.9} w={0.8} h={0.8} style={{ '--zc': '#9AA5A0' } as CSSProperties} />
          <Flat x={gx0 + 0.2} y={ry0 - 0.1} cls="ym3-lbl">Gate</Flat>
          <Box x={gx0 + 0.9} y={ry0} z={0} l={0.14} w={0.14} h={0.8} style={{ '--zc': '#9AA5A0' } as CSSProperties} />
          <Box x={gx0 + 0.9} y={ry0 + 0.1} z={0.62} l={0.1} w={1.4} h={0.1} style={{ '--zc': 'var(--bad)' } as CSSProperties} />
          <Box x={gx0 + 3.4} y={ry0 + 0.4} z={0} l={2.3} w={0.62} h={0.72} ribs style={{ '--zc': '#AEB8B3' } as CSSProperties} />
          <Box x={gx0 + 5.72} y={ry0 + 0.4} z={0} l={0.7} w={0.62} h={0.58} style={{ '--zc': 'var(--acc)' } as CSSProperties} />
        </g></g>
      </svg>

      <div className="ym3-ctl">
        <button aria-label="Zoom in" onClick={() => zoomAt(1.3)}>+</button>
        <button aria-label="Zoom out" onClick={() => zoomAt(1 / 1.3)}>&minus;</button>
        <button aria-label="Reset view" onClick={() => { view.current = { x: 0, y: 0, k: 1 }; apply() }} style={{ fontSize: 13 }}>Fit</button>
      </div>
      <div className="ym3-leg">
        {zones.map((z) => <span key={z.z} style={{ '--zc': `var(--z${z.z})` } as CSSProperties}><i />Zone {z.z}</span>)}
        <span>Drag to move, scroll to zoom</span>
      </div>

      {hot && (
        <div className="ym3-tip" ref={tip} role="status">
          <div className="ym3-th">
            <b>Bay {hot.bay}</b>
            <span className="ym3-zc" style={{ '--zc': `var(--z${hot.zone})` } as CSSProperties}>Zone {hot.zone}</span>
            <small>{hot.items.length ? `${hot.items.length} of 4 containers` : 'Empty, 4 free places'}</small>
          </div>
          <ul>
            {hot.items.map((it, k) => {
              const above = hot.items[k + 2], blocked = above && rank(above.pickup) > rank(it.pickup)
              return (
                <li key={it.id}>
                  <div className="r1"><b>{it.id}</b><span className="c">{it.size}</span><span className={'c ' + (it.customs === 'Cleared' ? 'ok' : 'wn')}>Customs {it.customs.toLowerCase()}</span><em>{k < 2 ? 'Bottom' : 'Top'}</em></div>
                  <dl>
                    <div><dt>Pickup</dt><dd>{it.pickup}</dd></div>
                    <div><dt>In yard</dt><dd>{it.days} day{it.days > 1 ? 's' : ''}</dd></div>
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
export default YardMap

const CSS = `
.ym3{position:relative;overflow:hidden;border-radius:16px;border:1px solid var(--ln);background:color-mix(in srgb,var(--fg) 3%,var(--card));cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
.ym3.drag{cursor:grabbing}.ym3 svg{display:block;width:100%;height:100%}
.ym3-par{transition:transform .35s ease-out}
.ym3-ground{fill:color-mix(in srgb,var(--fg) 6%,var(--card));stroke:var(--ln)}
.ym3-edge{fill:color-mix(in srgb,var(--fg) 15%,var(--card));stroke:var(--ln)}
.ym3-wall{fill:color-mix(in srgb,var(--fg) 10%,var(--card));stroke:var(--ln)}
.ym3-road{fill:color-mix(in srgb,var(--fg) 12%,var(--card))}
.ym3-dash{fill:none;stroke:var(--mut);stroke-width:1.5;stroke-dasharray:8 9;opacity:.55}
.ym3-pad{fill:color-mix(in srgb,var(--zc) 13%,transparent);stroke:var(--zc);stroke-opacity:.6;stroke-dasharray:5 4}
.ym3-slot{fill:color-mix(in srgb,var(--zc) 10%,transparent);stroke:var(--ln);transition:fill .15s,stroke .15s}
.ym3-st{outline:none;cursor:pointer}
.ym3-st:hover .ym3-slot,.ym3-st.hot .ym3-slot,.ym3-st:focus-visible .ym3-slot{stroke:var(--acc);stroke-width:2;fill:color-mix(in srgb,var(--acc) 24%,transparent)}
.ym3-lift{transition:transform .18s ease-out,filter .18s;animation:ym3in .55s cubic-bezier(.3,1.35,.5,1) backwards;animation-delay:calc(var(--i,0)*70ms)}
.ym3-st:hover .ym3-lift,.ym3-st.hot .ym3-lift,.ym3-st:focus-visible .ym3-lift{transform:translateY(-6px);filter:brightness(1.1)}
.ym3 polygon.f{fill:var(--zc);stroke:rgba(0,0,0,.3);stroke-width:.7;stroke-linejoin:round}
.ym3-t{filter:brightness(1.18)}.ym3-l{filter:brightness(.88)}.ym3-r{filter:brightness(.66)}
.ym3-rib{stroke:rgba(0,0,0,.22);stroke-width:.8;fill:none}
.ym3-empty{fill:none;stroke:var(--mut);stroke-dasharray:4 4;stroke-opacity:.7}
.ym3-lbl{font:700 15px 'Inter Tight',Inter,sans-serif;fill:var(--mut)}
.ym3-zl{font:800 17px 'Inter Tight',Inter,sans-serif;fill:var(--zc)}
@keyframes ym3in{from{transform:translateY(-18px);opacity:0}}
.ym3-ctl{position:absolute;top:10px;right:10px;display:grid;gap:6px}
.ym3-ctl button{width:36px;height:36px;border-radius:10px;border:1px solid var(--ln);background:var(--card);color:var(--fg);font:700 18px Inter,sans-serif;cursor:pointer}
.ym3-ctl button:hover{border-color:var(--fg)}
.ym3-leg{position:absolute;left:12px;bottom:10px;display:flex;gap:14px;flex-wrap:wrap;align-items:center;padding:8px 12px;border-radius:10px;background:color-mix(in srgb,var(--card) 88%,transparent);border:1px solid var(--ln);font:600 12px Inter,sans-serif;color:var(--mut)}
.ym3-leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;background:var(--zc)}
.ym3-tip{position:absolute;z-index:5;pointer-events:none;width:min(310px,88%);padding:12px 14px;border-radius:12px;background:#0E100F;color:#F2F4F3;border:1px solid rgba(255,255,255,.18);box-shadow:0 14px 34px rgba(0,0,0,.4);font-family:Inter,sans-serif;--tm:rgba(242,244,243,.68);--tl:rgba(255,255,255,.12);--ok:#22C55E;--wn:#F5B83D}
:root[data-theme=light] .ym3-tip{background:#fff;color:#0B1B3A;border-color:var(--ln);--tm:rgba(11,27,58,.64);--tl:rgba(11,27,58,.12);--ok:#15803D;--wn:#9A6500}
.ym3-th{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:6px}.ym3-th b{font:800 17px 'Inter Tight',sans-serif}.ym3-th small{margin-left:auto;color:var(--tm);font-size:12px}
.ym3-zc{font:700 11px Inter,sans-serif;padding:2px 8px;border-radius:99px;background:color-mix(in srgb,var(--zc) 22%,transparent);color:var(--zc)}
.ym3-tip ul{list-style:none;margin:0;padding:0}.ym3-tip li{padding:8px 0;border-top:1px solid var(--tl)}
.r1{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.r1 b{font-size:13px}.r1 em{margin-left:auto;font-style:normal;font-size:11px;color:var(--tm)}
.ym3-tip .c{font:600 10.5px Inter,sans-serif;padding:1px 7px;border-radius:99px;border:1px solid var(--tl);color:var(--tm)}
.ym3-tip .c.ok{color:var(--ok);border-color:currentColor}.ym3-tip .c.wn{color:var(--wn);border-color:currentColor}
.ym3-tip dl{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:6px 0 0}.ym3-tip dl div{min-width:0}
.ym3-tip dt{font-size:10.5px;color:var(--tm)}.ym3-tip dd{margin:0;font-size:12.5px;font-weight:600}
.blk{margin:6px 0 0;font-size:11.5px;color:var(--wn)}
@media(prefers-reduced-motion:reduce){.ym3-lift{animation:none;transition:none}.ym3-par{transition:none}}
`
