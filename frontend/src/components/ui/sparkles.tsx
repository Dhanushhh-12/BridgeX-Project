import { useCallback, useId, useMemo } from 'react'
import type { Container, Engine, ISourceOptions } from '@tsparticles/engine'
import { Particles, ParticlesProvider } from '@tsparticles/react'
import { loadSlim } from '@tsparticles/slim'
import { motion, useAnimation } from 'framer-motion'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { cn } from '../../lib/cn'

export interface SparklesProps {
  id?: string
  className?: string
  background?: string
  minSize?: number
  maxSize?: number
  speed?: number
  particleColor?: string | string[]
  particleDensity?: number
}

// Module-level stable initializer required by @tsparticles/react v4 ParticlesProvider
const initSparklesEngine = async (engine: Engine): Promise<void> => {
  await loadSlim(engine)
}

function getPerformanceAdjustedDensity(baseDensity: number): number {
  if (typeof window === 'undefined') return baseDensity
  const narrowScreen = window.innerWidth < 768
  const lowCoreCount =
    typeof navigator !== 'undefined' &&
    typeof navigator.hardwareConcurrency === 'number' &&
    navigator.hardwareConcurrency <= 4

  if (narrowScreen || lowCoreCount) {
    return Math.max(20, Math.round(baseDensity * 0.55))
  }
  return baseDensity
}

export function SparklesCore({
  id,
  className,
  background = 'transparent',
  minSize = 0.6,
  maxSize = 1.6,
  speed = 0.45,
  particleColor = ['#F4F4FF', '#6D5EF5', '#22D3EE'],
  particleDensity = 68,
}: SparklesProps) {
  const reducedMotion = useReducedMotion()
  const controls = useAnimation()
  const generatedId = useId()
  const resolvedId = id ?? `bx-sparkles-${generatedId.replace(/:/g, '')}`

  const effectiveDensity = useMemo(
    () => getPerformanceAdjustedDensity(particleDensity),
    [particleDensity],
  )

  const handleParticlesLoaded = useCallback(
    async (container?: Container): Promise<void> => {
      if (container) {
        await controls.start({
          opacity: 1,
          transition: { duration: 0.9, ease: 'easeOut' },
        })
      }
    },
    [controls],
  )

  const options = useMemo<ISourceOptions>(
    () => ({
      background: {
        color: {
          value: background,
        },
      },
      fullScreen: {
        enable: false,
        zIndex: 0,
      },
      fpsLimit: 60,
      detectRetina: true,
      interactivity: {
        events: {
          onClick: { enable: false },
          onHover: { enable: false },
          resize: { enable: true },
        },
      },
      particles: {
        color: {
          value: particleColor,
        },
        links: {
          enable: false,
        },
        move: {
          enable: true,
          direction: 'none',
          outModes: {
            default: 'out',
          },
          random: true,
          speed: {
            min: 0.1,
            max: speed,
          },
          straight: false,
        },
        number: {
          density: {
            enable: true,
            width: 900,
            height: 900,
          },
          value: effectiveDensity,
        },
        opacity: {
          value: {
            min: 0.12,
            max: 0.72,
          },
          animation: {
            enable: true,
            speed: 0.85,
            sync: false,
          },
        },
        shape: {
          type: 'circle',
        },
        size: {
          value: {
            min: minSize,
            max: maxSize,
          },
        },
      },
    }),
    [background, effectiveDensity, maxSize, minSize, particleColor, speed],
  )

  if (reducedMotion) {
    return null
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={controls}
      aria-hidden="true"
      className={cn('pointer-events-none select-none opacity-0', className)}
    >
      <ParticlesProvider init={initSparklesEngine}>
        <Particles
          id={resolvedId}
          className="h-full w-full text-transparent select-none"
          options={options}
          particlesLoaded={handleParticlesLoaded}
        />
      </ParticlesProvider>
    </motion.div>
  )
}
