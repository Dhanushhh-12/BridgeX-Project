import { useRef } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useAnimatedNumber, useGsapStagger } from '../../lib/motion'
import { SkeletonBlock } from '../ui'

export interface KpiSummaryGridProps {
  totalProjects: number
  activeProjects: number
  averageProgressPct: number | null
  atRiskProjects: number
  completedProjects: number
  averagePredictedDurationDays: number | null
  mlStatus: 'loading' | 'ready' | 'error' | 'empty'
  dbStatus?: 'loading' | 'ready' | 'error'
  seededReferenceOnly?: boolean
}

function SparklineGraphic() {
  return (
    <svg viewBox="0 0 86 38" className="h-[38px] w-[76px] shrink-0 text-white/85" fill="none" aria-hidden="true">
      <polyline
        points="2,28 16,22 29,26 44,12 58,18 72,8 84,11"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="84" cy="11" r="2.5" fill="currentColor" />
    </svg>
  )
}

function AreaSparkGraphic() {
  return (
    <svg viewBox="0 0 86 38" className="h-[38px] w-[76px] shrink-0 text-white" fill="none" aria-hidden="true">
      <path
        d="M2,34 L2,24 C14,20 20,25 32,16 C44,7 52,19 64,12 C74,6 80,10 84,8 L84,34 Z"
        fill="currentColor"
        fillOpacity="0.22"
      />
      <path
        d="M2,24 C14,20 20,25 32,16 C44,7 52,19 64,12 C74,6 80,10 84,8"
        stroke="currentColor"
        strokeOpacity="0.9"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function BarsSparkGraphic() {
  const heights = [14, 24, 18, 30, 22, 28, 34]
  return (
    <svg viewBox="0 0 86 38" className="h-[38px] w-[76px] shrink-0 text-white/85" aria-hidden="true">
      {heights.map((h, i) => (
        <rect
          key={i}
          x={i * 12 + 4}
          y={36 - h}
          width="6"
          height={h}
          rx="1.5"
          fill="currentColor"
          fillOpacity={i % 2 === 0 ? 0.85 : 0.65}
        />
      ))}
    </svg>
  )
}

export function KpiSummaryGrid({
  totalProjects,
  activeProjects,
  averageProgressPct,
  atRiskProjects,
  completedProjects,
  averagePredictedDurationDays,
  mlStatus,
  dbStatus = 'ready',
  seededReferenceOnly = false,
}: KpiSummaryGridProps) {
  const gridRef = useRef<HTMLElement | null>(null)
  const reducedMotion = useReducedMotion()

  useGsapStagger(
    gridRef,
    '.bx-kpi-card',
    `${totalProjects}-${activeProjects}-${atRiskProjects}-${completedProjects}`,
    reducedMotion,
  )

  const animTotal = useAnimatedNumber(dbStatus === 'error' ? null : totalProjects, 0, reducedMotion)
  const animActive = useAnimatedNumber(dbStatus === 'error' ? null : activeProjects, 0, reducedMotion)
  const animAvgProgress = useAnimatedNumber(
    dbStatus === 'error' ? null : averageProgressPct,
    1,
    reducedMotion,
  )
  const animAtRisk = useAnimatedNumber(dbStatus === 'error' ? null : atRiskProjects, 0, reducedMotion)
  const animCompleted = useAnimatedNumber(
    dbStatus === 'error' ? null : completedProjects,
    0,
    reducedMotion,
  )
  const animMlAvg = useAnimatedNumber(
    mlStatus === 'ready' ? averagePredictedDurationDays : null,
    1,
    reducedMotion,
  )

  const cards = [
    {
      id: 'total',
      title: 'Total Projects',
      isLoading: dbStatus === 'loading',
      value: dbStatus === 'error' ? 'Offline' : String(animTotal),
      delta:
        dbStatus === 'error'
          ? 'Project data unavailable'
          : `${animCompleted} Completed · ${seededReferenceOnly ? 'Sample Portfolio' : 'Active Portfolio'}`,
      bgClass: 'bg-[#4680ff]/82',
      trend: 'up' as const,
      graphic: 'line' as const,
    },
    {
      id: 'active',
      title: 'Active Projects',
      isLoading: dbStatus === 'loading',
      value: dbStatus === 'error' ? 'Offline' : String(animActive),
      delta:
        dbStatus === 'error'
          ? 'Project data unavailable'
          : `${animAtRisk} At Delay Risk`,
      bgClass: 'bg-[#00bcd4]/82',
      trend: atRiskProjects > 0 ? ('down' as const) : ('up' as const),
      graphic: 'area' as const,
    },
    {
      id: 'avg-progress',
      title: 'Avg. Construction Progress',
      isLoading: dbStatus === 'loading',
      value:
        dbStatus === 'error'
          ? 'Offline'
          : averageProgressPct !== null
            ? `${animAvgProgress}%`
            : '—',
      delta: 'Duration-weighted task average',
      bgClass: 'bg-[#4caf50]/82',
      trend: 'up' as const,
      graphic: 'bars' as const,
    },
    {
      id: 'ml-avg',
      title: 'Avg. Predicted Duration',
      isLoading: mlStatus === 'loading',
      value:
        mlStatus === 'ready' && averagePredictedDurationDays !== null
          ? `${animMlAvg}d`
          : 'Offline',
      delta:
        mlStatus === 'ready'
          ? 'Estimated completion duration'
          : mlStatus === 'error'
            ? 'Prediction service offline'
            : 'No benchmark tasks',
      bgClass: 'bg-[#4680ff]/82',
      trend: mlStatus === 'ready' ? ('flat' as const) : ('down' as const),
      graphic: 'line' as const,
    },
  ]

  return (
    <section
      ref={gridRef}
      aria-label="Executive KPI Summary"
      className="grid gap-[24px] sm:grid-cols-2 xl:grid-cols-4"
    >
      {cards.map((item) => {
        const TrendIcon =
          item.trend === 'up'
            ? ArrowUpRight
            : item.trend === 'down'
              ? ArrowDownRight
              : Minus

        return (
          <article
            key={item.id}
            className={`bx-kpi-card flex min-h-[127px] items-center justify-between gap-3 rounded-[14px] border border-white/30 p-[24px] text-white shadow-[0_12px_28px_rgba(15,35,66,0.12),inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-md transition-transform duration-150 hover:-translate-y-0.5 ${item.bgClass}`}
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-normal text-white/95">{item.title}</p>
              {item.isLoading ? (
                <SkeletonBlock className="mt-2 h-8 w-24 bg-white/30" />
              ) : (
                <p className="mt-1 text-[28px] font-light leading-tight tracking-tight text-white bx-tabular">
                  {item.value}
                </p>
              )}
              <p className="mt-1.5 flex items-center gap-1 truncate text-xs text-white/70">
                <TrendIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.delta}</span>
              </p>
            </div>

            {item.graphic === 'area' ? (
              <AreaSparkGraphic />
            ) : item.graphic === 'bars' ? (
              <BarsSparkGraphic />
            ) : (
              <SparklineGraphic />
            )}
          </article>
        )
      })}
    </section>
  )
}
