import { useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import TemporalLoom, { type LoomSettings } from '../ui/temporal-loom'

export interface TemporalLoomBackdropProps {
  variant?: 'auth' | 'workspace'
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Full-viewport ambient 3D TemporalLoom backdrop tuned to the active BridgeX route.
 * Skips WebGL on `/3d-twin` (where dedicated R3F scenes already own WebGL contexts)
 * and falls back cleanly when reduced motion is preferred.
 */
export function TemporalLoomBackdrop({ variant = 'workspace' }: TemporalLoomBackdropProps) {
  const { pathname } = useLocation()
  const reducedMotion = prefersReducedMotion()
  const isDedicatedThreeRoute = pathname.startsWith('/3d-twin')

  const siteSettings = useMemo<Partial<LoomSettings>>(() => {
    const base: Partial<LoomSettings> =
      variant === 'auth'
        ? {
            exposure: 0.92,
            bloomStrength: 0.18,
            rays: 0.28,
            streak: 0.24,
            ghosts: 0.22,
            threadIntensity: 0.9,
            flow: 0.85,
            hueShift: 0.0,
          }
        : {
            exposure: 0.78,
            bloomStrength: 0.12,
            rays: 0.18,
            streak: 0.14,
            ghosts: 0.15,
            threadIntensity: 0.65,
            sparkIntensity: 0.85,
            flow: 0.72,
            dust: 0.5,
            embers: 0.45,
            hueShift: 0.0,
          }

    if (
      pathname.startsWith('/weather') ||
      pathname.startsWith('/maps') ||
      pathname.startsWith('/vision')
    ) {
      return { ...base, hueShift: 0.15 }
    }

    if (
      pathname.startsWith('/predict') ||
      pathname.startsWith('/analytics') ||
      pathname.startsWith('/assistant')
    ) {
      return { ...base, hueShift: 0.3 }
    }

    return base
  }, [pathname, variant])

  if (reducedMotion || isDedicatedThreeRoute || variant === 'workspace') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden print:hidden"
        style={{
          backgroundColor: variant === 'auth' ? '#263548' : 'var(--bx-bg)',
        }}
      />
    )
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none print:hidden"
      style={{ backgroundColor: '#263548' }}
    >
      <TemporalLoom
        quality="auto"
        targetFps={60}
        intro
        zoomOnScroll={false}
        showControls={false}
        settings={siteSettings}
        className="h-full w-full"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 75% at 50% 50%, rgba(70, 128, 255, 0.08) 0%, rgba(38, 53, 72, 0.35) 60%, rgba(22, 31, 44, 0.65) 100%)',
        }}
      />
    </div>
  )
}
