import { useEffect, useRef, useState } from 'react'

export interface ParticlesComponentProps {
  forceDark?: boolean
  className?: string
}

interface ParticleNode {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  alpha: number
}

function readDocumentDark(): boolean {
  if (typeof document === 'undefined') return false
  const html = document.documentElement
  return html.classList.contains('dark') || html.getAttribute('data-theme') === 'dark'
}

export default function ParticlesComponent({
  forceDark = false,
  className = '',
}: ParticlesComponentProps) {
  const [isDark, setIsDark] = useState<boolean>(() => forceDark || readDocumentDark())
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const isDarkRef = useRef<boolean>(isDark)

  useEffect(() => {
    isDarkRef.current = isDark
  }, [isDark])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const html = document.documentElement
    const syncTheme = () => {
      const next = forceDark || readDocumentDark()
      isDarkRef.current = next
      setIsDark(next)
    }
    syncTheme()
    if (forceDark) return

    const observer = new MutationObserver(syncTheme)
    observer.observe(html, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    })
    return () => observer.disconnect()
  }, [forceDark])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || typeof window === 'undefined') return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let width = 1
    let height = 1
    let dpr = 1
    let rafId = 0
    let paused = document.hidden

    const nodes: ParticleNode[] = []
    const pointer = { x: -9999, y: -9999, active: false }

    const createNode = (x?: number, y?: number): ParticleNode => ({
      x: x ?? Math.random() * width,
      y: y ?? Math.random() * height,
      vx: (Math.random() - 0.5) * 0.72,
      vy: (Math.random() - 0.5) * 0.72,
      r: 1.2 + Math.random() * 1.9,
      alpha: 0.35 + Math.random() * 0.42,
    })

    const rebuildNodes = () => {
      const targetCount = width < 768 ? 34 : 68
      nodes.length = 0
      for (let i = 0; i < targetCount; i++) {
        nodes.push(createNode())
      }
    }

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      width = Math.max(1, window.innerWidth)
      height = Math.max(1, window.innerHeight)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (nodes.length === 0) {
        rebuildNodes()
      } else {
        for (let i = 0; i < nodes.length; i++) {
          if (nodes[i].x > width) nodes[i].x = Math.random() * width
          if (nodes[i].y > height) nodes[i].y = Math.random() * height
        }
      }
    }

    const drawFrame = (advanceMotion: boolean) => {
      ctx.clearRect(0, 0, width, height)

      const dark = isDarkRef.current
      const nodeRgb = dark ? '0, 245, 255' : '2, 119, 189'
      const lineRgb = dark ? '0, 217, 255' : '2, 136, 209'
      const linkDist = 148
      const linkDistSq = linkDist * linkDist
      const grabDistSq = 190 * 190

      const nLen = nodes.length
      if (advanceMotion) {
        for (let i = 0; i < nLen; i++) {
          const p = nodes[i]
          p.x += p.vx
          p.y += p.vy
          if (p.x <= 0 || p.x >= width) {
            p.vx *= -1
            p.x = Math.max(0, Math.min(width, p.x))
          }
          if (p.y <= 0 || p.y >= height) {
            p.vy *= -1
            p.y = Math.max(0, Math.min(height, p.y))
          }
        }
      }

      ctx.lineWidth = 1
      for (let i = 0; i < nLen; i++) {
        const a = nodes[i]
        for (let j = i + 1; j < nLen; j++) {
          const b = nodes[j]
          const dx = a.x - b.x
          const dy = a.y - b.y
          const d2 = dx * dx + dy * dy
          if (d2 < linkDistSq) {
            const opacity = (1 - d2 / linkDistSq) * 0.32
            ctx.strokeStyle = `rgba(${lineRgb}, ${opacity.toFixed(3)})`
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
          }
        }

        if (pointer.active) {
          const mx = a.x - pointer.x
          const my = a.y - pointer.y
          const md2 = mx * mx + my * my
          if (md2 < grabDistSq) {
            const grabOpacity = (1 - md2 / grabDistSq) * 0.55
            ctx.strokeStyle = `rgba(${lineRgb}, ${grabOpacity.toFixed(3)})`
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(pointer.x, pointer.y)
            ctx.stroke()
          }
        }
      }

      for (let i = 0; i < nLen; i++) {
        const p = nodes[i]
        ctx.fillStyle = `rgba(${nodeRgb}, ${p.alpha.toFixed(2)})`
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    const loop = () => {
      if (paused || reduceMotion) return
      drawFrame(true)
      rafId = window.requestAnimationFrame(loop)
    }

    const onPointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX
      pointer.y = e.clientY
      pointer.active = true
    }

    const onPointerLeave = () => {
      pointer.active = false
    }

    const onPointerDown = (e: PointerEvent) => {
      if (reduceMotion) return
      if (nodes.length < 96) {
        for (let k = 0; k < 2; k++) {
          nodes.push(createNode(e.clientX, e.clientY))
        }
      }
    }

    const onVisibilityChange = () => {
      paused = document.hidden
      if (!paused && !reduceMotion) {
        if (rafId) window.cancelAnimationFrame(rafId)
        rafId = window.requestAnimationFrame(loop)
      }
    }

    resize()
    if (reduceMotion) {
      drawFrame(false)
    } else if (!paused) {
      rafId = window.requestAnimationFrame(loop)
    }

    window.addEventListener('resize', resize, { passive: true })
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    document.addEventListener('pointerleave', onPointerLeave)
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('pointerleave', onPointerLeave)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [isDark])

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 overflow-hidden transition-colors duration-500 print:hidden ${
        isDark
          ? 'bg-gradient-to-tr from-[#000814] via-[#003566] to-[#0077b6]'
          : 'bg-gradient-to-tr from-[#e3f2fd] via-[#90caf9] to-[#64b5f6]'
      } ${className}`}
    >
      {/* Subtle ambient depth glows to give frosted glass surfaces gentle luminous refraction */}
      <div
        className={`absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full blur-3xl transition-opacity duration-500 ${
          isDark ? 'bg-[#00d9ff]/15' : 'bg-white/45'
        }`}
      />
      <div
        className={`absolute -bottom-28 right-8 h-[460px] w-[460px] rounded-full blur-3xl transition-opacity duration-500 ${
          isDark ? 'bg-[#4680ff]/20' : 'bg-[#e3f2fd]/55'
        }`}
      />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  )
}
