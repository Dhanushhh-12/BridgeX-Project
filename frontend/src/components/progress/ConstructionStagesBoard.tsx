import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { CSV_STAGE_BENCHMARKS } from '../../data/demoProgressData'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { cn } from '../../lib/cn'
import type { BackendTaskRecord } from '../../types/api'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui'

export interface ConstructionStagesBoardProps {
  tasks: BackendTaskRecord[]
  selectedStage: string
  onSelectStage: (stage: string) => void
  csvStages?: Array<{
    stage: string
    record_count: number
    mean_planned_days: number
    mean_actual_days: number
  }>
}

export function ConstructionStagesBoard({
  tasks,
  selectedStage,
  onSelectStage,
  csvStages,
}: ConstructionStagesBoardProps) {
  const boardRef = useRef<HTMLDivElement | null>(null)
  const animatedOnceRef = useRef(false)
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    const el = boardRef.current
    if (!el || reducedMotion || animatedOnceRef.current || tasks.length === 0) return
    const bars = el.querySelectorAll('.bx-stage-progress-fill')
    if (bars.length === 0) return
    animatedOnceRef.current = true

    const ctx = gsap.context(() => {
      gsap.fromTo(
        bars,
        { scaleX: 0 },
        {
          scaleX: 1,
          duration: 0.45,
          stagger: 0.04,
          ease: 'power2.out',
          transformOrigin: 'left center',
          clearProps: 'transform',
        },
      )
    }, el)

    return () => ctx.revert()
  }, [reducedMotion, tasks.length])

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Construction Stages Pipeline (8 Core Stages)</CardTitle>
          <CardDescription>
            Stage completion averages calculated from saved task records; duration baselines come
            from historical project task data.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">Saved Records</Badge>
          <Badge variant="neutral">Stage Baselines</Badge>
        </div>
      </CardHeader>

      <CardContent>
        <div ref={boardRef} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CSV_STAGE_BENCHMARKS.map((benchmark) => {
            const stageTasks = tasks.filter((t) => t.category === benchmark.stage)
            const totalWeight = stageTasks.reduce(
              (acc, t) => acc + Math.max(1, t.planned_duration_days),
              0,
            )
            const avgProgress =
              stageTasks.length > 0 && totalWeight > 0
                ? stageTasks.reduce(
                  (acc, t) =>
                    acc + t.actual_progress_pct * Math.max(1, t.planned_duration_days),
                  0,
                ) / totalWeight
                : null
            const liveCsv = csvStages?.find((s) => s.stage === benchmark.stage)
            const csvCount = liveCsv?.record_count ?? benchmark.csvRecordCount
            const csvPlan = liveCsv?.mean_planned_days ?? benchmark.csvMeanPlannedDays
            const csvAct = liveCsv?.mean_actual_days ?? benchmark.csvMeanActualDays

            const isSelected = selectedStage === benchmark.stage
            const hasDelayed = stageTasks.some((t) => t.status === 'Delayed')

            return (
              <button
                key={benchmark.stage}
                type="button"
                onClick={() => onSelectStage(isSelected ? 'all' : benchmark.stage)}
                aria-pressed={isSelected}
                className={cn(
                  'flex flex-col justify-between rounded-[10px] border p-3.5 text-left backdrop-blur-sm transition-colors duration-150',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-editorial-blue',
                  isSelected
                    ? 'border-[#4680ff] bg-[var(--bx-glass-hover)] shadow-[0_6px_18px_rgba(70,128,255,0.12)]'
                    : 'border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] hover:bg-[var(--bx-glass-hover)]',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[11px] font-semibold text-charcoal/70">
                      Stage 0{benchmark.sequenceOrder}
                    </span>
                    <p className="text-sm font-semibold text-editorial-blue">{benchmark.stage}</p>
                  </div>
                  <Badge variant={hasDelayed ? 'critical' : stageTasks.length > 0 ? 'info' : 'neutral'}>
                    {stageTasks.length} task{stageTasks.length === 1 ? '' : 's'}
                  </Badge>
                </div>

                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between text-xs bx-tabular">
                    <span className="text-charcoal/80">Weighted Stage Avg:</span>
                    <span className="font-semibold text-editorial-blue">
                      {avgProgress !== null ? `${avgProgress.toFixed(0)}%` : 'No matching tasks'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-xs bg-sand" aria-hidden="true">
                    <div
                      className={cn(
                        'bx-stage-progress-fill h-full',
                        hasDelayed ? 'bg-status-danger' : 'bg-secondary',
                      )}
                      style={{ width: `${avgProgress ?? 0}%` }}
                    />
                  </div>
                  <p className="font-mono text-[10px] text-charcoal/70">
                    Baseline ({csvCount.toLocaleString()} tasks): {csvPlan}d plan &rarr; {csvAct}d actual
                  </p>
                </div>
              </button>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
