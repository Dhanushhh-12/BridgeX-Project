import { useEffect, useRef, useState, type RefObject } from 'react'

export const INTRO_SESSION_KEY = 'bridgex_nav_intro_seen_v1'

export type SidebarIntroStage = 'hidden' | 'unrolling' | 'visible'
export type TopbarIntroStage = 'hidden' | 'revealing' | 'visible'

interface Point {
  x: number
  y: number
}

interface RippleItem {
  id: number
  x: number
  y: number
}

export interface CursorIntroProps {
  runKey: number
  active: boolean
  sidebarRef: RefObject<HTMLElement | null>
  logoButtonRef: RefObject<HTMLButtonElement | null>
  mobileMenuBtnRef: RefObject<HTMLButtonElement | null>
  searchPillRef: RefObject<HTMLDivElement | null>
  onSidebarStageChange: (stage: SidebarIntroStage) => void
  onTopbarStageChange: (stage: TopbarIntroStage) => void
  onMainVisibleChange: (visible: boolean) => void
  onComplete: () => void
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function quadBezierPoint(p0: Point, pc: Point, p1: Point, t: number): Point {
  const u = 1 - t
  return {
    x: u * u * p0.x + 2 * u * t * pc.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * pc.y + t * t * p1.y,
  }
}

export function CursorIntro({
  runKey,
  active,
  sidebarRef,
  logoButtonRef,
  mobileMenuBtnRef,
  searchPillRef,
  onSidebarStageChange,
  onTopbarStageChange,
  onMainVisibleChange,
  onComplete,
}: CursorIntroProps) {
  const cursorRef = useRef<HTMLDivElement | null>(null)
  const [ripples, setRipples] = useState<RippleItem[]>([])

  useEffect(() => {
    if (!active) return

    const sidebarEl = sidebarRef.current

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (sidebarEl) sidebarEl.style.clipPath = ''
      onSidebarStageChange('visible')
      onTopbarStageChange('visible')
      onMainVisibleChange(true)
      window.sessionStorage.setItem(INTRO_SESSION_KEY, '1')
      onComplete()
      return
    }

    let cancelled = false
    const rafIds: number[] = []
    const timeoutIds: number[] = []

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(resolve, ms)
        timeoutIds.push(id)
      })

    const animateFrame = (durationMs: number, onTick: (progress: number) => void) =>
      new Promise<void>((resolve) => {
        const start = performance.now()
        const step = (now: number) => {
          if (cancelled) {
            resolve()
            return
          }
          const raw = Math.min(1, (now - start) / durationMs)
          onTick(raw)
          if (raw < 1) {
            const rafId = window.requestAnimationFrame(step)
            rafIds.push(rafId)
          } else {
            resolve()
          }
        }
        const rafId = window.requestAnimationFrame(step)
        rafIds.push(rafId)
      })

    const setCursorTransform = (x: number, y: number, scale = 1, opacity = 1) => {
      const el = cursorRef.current
      if (!el) return
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale})`
      el.style.opacity = String(opacity)
    }

    const spawnRipple = (x: number, y: number) => {
      if (cancelled) return
      const id = Date.now() + Math.random()
      setRipples((prev) => [...prev.slice(-3), { id, x, y }])
      const cleanId = window.setTimeout(() => {
        if (!cancelled) {
          setRipples((prev) => prev.filter((item) => item.id !== id))
        }
      }, 600)
      timeoutIds.push(cleanId)
    }

    async function playClick(x: number, y: number) {
      spawnRipple(x, y)
      setCursorTransform(x, y, 0.8, 1)
      await sleep(140)
      if (!cancelled) setCursorTransform(x, y, 1, 1)
      await sleep(90)
    }

    async function runSequence() {
      const isMobile = window.matchMedia('(max-width: 820px)').matches
      const startPt: Point = {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      }

      onSidebarStageChange('hidden')
      onTopbarStageChange('hidden')
      onMainVisibleChange(false)
      if (!isMobile && sidebarRef.current) {
        sidebarRef.current.style.clipPath = 'inset(0 0 100% 0 round 28px)'
      }
      setCursorTransform(startPt.x, startPt.y, 1, 1)

      // a) Initial calm pause (~0.8s)
      await sleep(800)
      if (cancelled) return

      // b) Quadratic Bezier glide to sidebar logo (desktop) or menu button (mobile) (~1.1s)
      const firstTarget: Point = (() => {
        if (isMobile) {
          const rect = mobileMenuBtnRef.current?.getBoundingClientRect()
          if (rect && rect.width > 0) {
            return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
          }
          return { x: 36, y: 34 }
        }
        const logoRect = logoButtonRef.current?.getBoundingClientRect()
        if (logoRect && logoRect.width > 0) {
          return { x: logoRect.left + logoRect.width / 2, y: logoRect.top + logoRect.height / 2 }
        }
        return { x: 40, y: 40 }
      })()

      const controlPt1: Point = {
        x: (startPt.x + firstTarget.x) * 0.45,
        y: Math.max(24, Math.min(startPt.y, firstTarget.y) - 64),
      }

      await animateFrame(1100, (raw) => {
        const pt = quadBezierPoint(startPt, controlPt1, firstTarget, easeInOutCubic(raw))
        setCursorTransform(pt.x, pt.y, 1, 1)
      })
      if (cancelled) return

      await playClick(firstTarget.x, firstTarget.y)
      if (cancelled) return

      // c) Desktop only: unroll floating sidebar top -> bottom while cursor glides along it (~1s)
      let currentPt = firstTarget
      if (!isMobile) {
        onSidebarStageChange('unrolling')
        const sRect = sidebarRef.current?.getBoundingClientRect()
        const bottomTargetY = sRect && sRect.height > 80 ? sRect.bottom - 38 : window.innerHeight - 48
        const endSidebarPt: Point = { x: firstTarget.x, y: bottomTargetY }

        await animateFrame(1000, (raw) => {
          const eased = easeInOutCubic(raw)
          if (sidebarRef.current) {
            const bottomInset = ((1 - eased) * 100).toFixed(2)
            sidebarRef.current.style.clipPath = `inset(0 0 ${bottomInset}% 0 round 28px)`
          }
          const y = firstTarget.y + (endSidebarPt.y - firstTarget.y) * eased
          setCursorTransform(endSidebarPt.x, y, 1, 1)
        })
        if (cancelled) return

        if (sidebarRef.current) {
          sidebarRef.current.style.clipPath = ''
        }
        currentPt = endSidebarPt
      }

      // d) Glide smoothly to topbar search box/icon (~1s), click with ripple & reveal topbar
      const searchTarget: Point = (() => {
        const sRect = searchPillRef.current?.getBoundingClientRect()
        if (sRect && sRect.width > 0) {
          return {
            x: sRect.left + sRect.width / 2,
            y: sRect.top + sRect.height / 2,
          }
        }
        return {
          x: Math.max(80, window.innerWidth - (isMobile ? 160 : 210)),
          y: 34,
        }
      })()

      const controlPt2: Point = {
        x: (currentPt.x + searchTarget.x) * 0.52,
        y: Math.max(24, Math.min(currentPt.y, searchTarget.y) - 48),
      }

      await animateFrame(1000, (raw) => {
        const pt = quadBezierPoint(currentPt, controlPt2, searchTarget, easeInOutCubic(raw))
        setCursorTransform(pt.x, pt.y, 1, 1)
      })
      if (cancelled) return

      await playClick(searchTarget.x, searchTarget.y)
      if (cancelled) return

      onSidebarStageChange('visible')
      onTopbarStageChange('revealing')
      onMainVisibleChange(true)

      await sleep(540)
      if (cancelled) return

      // e) Cursor fades out smoothly & remove clip-path
      await animateFrame(320, (raw) => {
        setCursorTransform(searchTarget.x, searchTarget.y, 1, 1 - easeInOutCubic(raw))
      })
      if (cancelled) return

      if (sidebarRef.current) {
        sidebarRef.current.style.clipPath = ''
      }
      window.sessionStorage.setItem(INTRO_SESSION_KEY, '1')
      onTopbarStageChange('visible')
      onComplete()
    }

    void runSequence()

    return () => {
      cancelled = true
      rafIds.forEach((id) => window.cancelAnimationFrame(id))
      timeoutIds.forEach((id) => window.clearTimeout(id))
      if (sidebarEl) {
        sidebarEl.style.clipPath = ''
      }
    }
  }, [
    active,
    runKey,
    logoButtonRef,
    mobileMenuBtnRef,
    onComplete,
    onMainVisibleChange,
    onSidebarStageChange,
    onTopbarStageChange,
    searchPillRef,
    sidebarRef,
  ])

  if (!active) return null

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[100] overflow-hidden print:hidden"
    >
      {/* Accent-colored expanding click ripples */}
      {ripples.map((r) => (
        <span
          key={r.id}
          style={{ left: `${r.x}px`, top: `${r.y}px` }}
          className="bx-cursor-ripple fixed h-9 w-9 rounded-full border-2 border-coral"
        />
      ))}

      {/* Custom White Arrow Cursor with Dark Outline & Soft Shadow */}
      <div
        ref={cursorRef}
        style={{
          left: 0,
          top: 0,
          transformOrigin: '4px 3px',
          filter: 'drop-shadow(0 6px 12px rgba(31, 45, 65, 0.28))',
        }}
        className="fixed will-change-transform"
      >
        <svg width="26" height="28" viewBox="0 0 26 28" fill="none">
          <path
            d="M4 2.5L21.5 14.2L13.4 16.1L16.6 23.2L13.7 24.5L10.5 17.4L4.8 22.1L4 2.5Z"
            fill="#FFFFFF"
            stroke="var(--bx-black)"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  )
}
