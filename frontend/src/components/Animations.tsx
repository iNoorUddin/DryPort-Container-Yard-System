'use client'
import { useEffect } from 'react'

/**
 * Scroll-reveal with a different animation per kind of element.
 * Adds data-an="<variant>" to matching elements, reveals them when they scroll into view,
 * then removes the attribute again so the element's own hover/transform styles are untouched.
 * The hero (.ph) and the feature belt are never touched. Skipped for prefers-reduced-motion.
 */
type Rule = [selector: string, variant: string, stagger?: number]

const RULES: Rule[] = [
  ['.sec .k', 'left'],                    // small eyebrow labels slide in from the left
  ['.sec h2', 'rise'],                    // headings rise up out of a blur
  ['.sec p.sub', 'rise', 120],            // sub-lines follow the heading
  ['.gr > .tile', 'card', 140],           // stat tiles: 3D card entrance + hover tilt
  ['.sx-win', 'tilt'],                    // dashboard window tilts into place
  ['.sx-tabs > button', 'left', 110],      // feature list: each row slides in on an arc, one after another
  ['#how li, #how article', 'pop', 120],
  ['.sx-steps > *', 'flip', 130],          // How it works: 01 02 03 04 flip up one by one
  ['.sx-kpi', 'pop', 110],                // dashboard KPI blocks
  ['.sx-p', 'flip', 160],                 // dashboard panels (chart, gates, activity)
  ['#roles .rl > li', 'left', 90],        // client feature list slides in
  ['.rl2 > .rv', 'card', 160],            // video cards: 3D card entrance + hover tilt
  ['.fqs > .fq', 'alt', 90],              // FAQ rows come in from alternating sides
  ['.lc h2', 'wipe'],
  ['.lcl', 'wipe'],                       // thin divider lines draw across
  ['.lcm', 'rise'],                       // module marquee                     // modules heading is revealed with a wipe
  ['.cta h2', 'zoom'],                    // CTA heading zooms in
  ['.cta p', 'pop', 150],                 // CTA buttons pop
  ['.fcols > div', 'rise', 120],          // footer columns
  ['.ft2 > p', 'rise'],
]

/** counts a stat like "68%" up from 0 and gives it a little pop when it arrives */
function countUp(el: HTMLElement, delay: number) {
  const full = el.textContent || '', m = full.match(/^(\d+)(.*)$/)
  if (!m) return
  const to = +m[1], suf = m[2], t0 = performance.now() + delay
  el.textContent = '0' + suf
  const step = (now: number) => {
    if (now < t0) return void requestAnimationFrame(step)
    const p = Math.min(1, (now - t0) / 1200)
    el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))) + suf
    if (p < 1) requestAnimationFrame(step)
    else { el.textContent = full; el.classList.add('pop'); window.setTimeout(() => el.classList.remove('pop'), 700) }
  }
  requestAnimationFrame(step)
}

export function Animations() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const seen = new Set<HTMLElement>()
    RULES.forEach(([sel, variant, stagger = 0]) => {
      document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        if (el.closest('.ph, .belt, .rdlg')) return
        const sibs = el.parentElement ? Array.from(el.parentElement.children) : []
        const i = Math.max(0, sibs.indexOf(el))
        const v = variant === 'alt' ? (i % 2 === 0 ? 'left' : 'right') : variant
        el.dataset.an = v
        if (v === 'card') { el.style.setProperty('--ry0', (i % 2 === 0 ? -16 : 16) + 'deg'); el.style.setProperty('--ax', (i % 2 === 0 ? -130 : 130) + 'px') }
        el.style.setProperty('--d', Math.min(i * stagger, 600) + 'ms')
        seen.add(el)
      })
    })
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return
      const el = e.target as HTMLElement
      io.unobserve(el)
      el.classList.add('an-in')
      const big = el.matches('.gr > .tile') ? el.querySelector<HTMLElement>('.big') : null
      if (big) countUp(big, (parseInt(el.style.getPropertyValue('--d')) || 0) + 450)
      const d = parseInt(el.style.getPropertyValue('--d')) || 0
      const isCard = el.dataset.an === 'card'
      window.setTimeout(() => {
        delete el.dataset.an; el.classList.remove('an-in'); el.style.removeProperty('--d'); el.style.removeProperty('--ry0'); el.style.removeProperty('--ax')
        if (isCard) el.classList.add('cardtilt')
      }, d + (isCard ? 1500 : 1300))
    }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' })
    seen.forEach((el) => io.observe(el))

    // hover: cards tilt towards the pointer and catch a soft light (mouse / pen only)
    const cleanups: (() => void)[] = []
    if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
      seen.forEach((el) => {
        if (!el.matches('.rv, .gr > .tile')) return
        const move = (e: PointerEvent) => {
          if (!el.classList.contains('cardtilt')) return
          const r = el.getBoundingClientRect()
          const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
          el.style.setProperty('--rx', ((0.5 - y) * 9).toFixed(2) + 'deg')
          el.style.setProperty('--ry', ((x - 0.5) * 11).toFixed(2) + 'deg')
          el.style.setProperty('--mx', (x * 100).toFixed(1) + '%')
          el.style.setProperty('--my', (y * 100).toFixed(1) + '%')
        }
        const leave = () => { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg') }
        el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave)
        cleanups.push(() => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave) })
      })
    }
    // 10 exaggerated feedback: a lime ripple grows out of the exact point of every button press
    const press = (e: PointerEvent) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.btn,.sx-btn')
      if (!b || (b as HTMLButtonElement).disabled) return
      const r = b.getBoundingClientRect(), s = document.createElement('span')
      s.className = 'mo-rip'; s.style.setProperty('--rpx', e.clientX - r.left + 'px'); s.style.setProperty('--rpy', e.clientY - r.top + 'px')
      b.appendChild(s); s.addEventListener('animationend', () => s.remove())
    }
    document.addEventListener('pointerdown', press)
    cleanups.push(() => document.removeEventListener('pointerdown', press))
    return () => { io.disconnect(); cleanups.forEach((f) => f()); seen.forEach((el) => { delete el.dataset.an; el.classList.remove('an-in', 'cardtilt') }) }
  }, [])
  return null
}
