import { memo, useMemo } from 'react'
import { Clock, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { PredictionRequestPayload, PredictionResponse } from '../../types/api'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingIndicator,
} from '../ui'

export interface BenchmarkPredictionItem {
  projectId: string
  projectName: string
  input: PredictionRequestPayload
  result: PredictionResponse
}

export interface DelayPredictionSummaryProps {
  status: 'loading' | 'ready' | 'error' | 'empty'
  errorMessage: string | null
  items: BenchmarkPredictionItem[]
  onRetry: () => void
}

function RingGauge({
  label,
  percent,
  ringColor,
  labelColor,
}: {
  label: string
  percent: number
  ringColor: string
  labelColor: string
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)))
  const radius = 34
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference - (clamped / 100) * circumference

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative flex h-[86px] w-[86px] items-center justify-center">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 84 84" aria-hidden="true">
          <circle
            cx="42"
            cy="42"
            r={radius}
            fill="none"
            stroke="var(--bx-light-silver)"
            strokeWidth="6"
          />
          <circle
            cx="42"
            cy="42"
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>
        <span className="absolute text-base font-light text-[var(--bx-black)] bx-tabular">
          {clamped}%
        </span>
      </div>
      <span
        className="text-[11px] font-bold uppercase tracking-wider"
        style={{ color: labelColor }}
      >
        {label}
      </span>
    </div>
  )
}

export const DelayPredictionSummary = memo(function DelayPredictionSummary({
  status,
  errorMessage,
  items,
  onRetry,
}: DelayPredictionSummaryProps) {
  const gaugeStats = useMemo(() => {
    if (items.length === 0) return { overrunPct: 0, onTrackPct: 0 }
    const overrunCount = items.filter(
      (entry) => entry.result.predicted_value > entry.input.planned_duration,
    ).length
    const overrunPct = Math.round((overrunCount / items.length) * 100)
    const onTrackPct = 100 - overrunPct
    return { overrunPct, onTrackPct }
  }, [items])

  return (
    <Card padding="none" className="flex h-full flex-col overflow-hidden">
      <CardHeader className="px-[24px] py-4">
        <div>
          <CardTitle>ML Schedule Health</CardTitle>
          <CardDescription>
            Live XGBoost task duration estimates vs. planned baselines.
          </CardDescription>
        </div>
        <Badge
          variant={status === 'ready' ? 'info' : status === 'error' ? 'critical' : 'neutral'}
          showDot
        >
          {status === 'ready'
            ? 'LIVE API DATA'
            : status === 'error'
              ? 'SERVICE UNAVAILABLE'
              : 'ML API'}
        </Badge>
      </CardHeader>

      <CardContent className="flex-1 space-y-5 p-[24px]">
        {status === 'loading' && <LoadingIndicator label="Running live XGBoost predictions..." />}

        {status === 'error' && (
          <ErrorState
            compact
            title="ML prediction service unavailable"
            message={errorMessage ?? 'Prediction service is temporarily unavailable. Please retry.'}
            action={
              <Button
                size="sm"
                variant="outline"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={onRetry}
              >
                Retry
              </Button>
            }
          />
        )}

        {status === 'empty' && (
          <EmptyState
            title="No benchmark tasks selected"
            description="Select at least one project or reset filters to run live ML duration estimates."
          />
        )}

        {status === 'ready' && items.length > 0 && (
          <>
            {/* Two Centered Admindek Ring Gauges */}
            <div className="flex items-center justify-around py-2">
              <RingGauge
                label="OVERRUN RISK"
                percent={gaugeStats.overrunPct}
                ringColor="#f44336"
                labelColor="#f59300"
              />
              <RingGauge
                label="ON SCHEDULE"
                percent={gaugeStats.onTrackPct}
                ringColor="#1de9b6"
                labelColor="#00bcd4"
              />
            </div>

            <div className="space-y-2.5 border-t border-[var(--bx-glass-divider)] pt-4">
              {items.slice(0, 3).map((entry) => {
                const planned = entry.input.planned_duration
                const predicted = entry.result.predicted_value
                const diffDays = Number((predicted - planned).toFixed(1))

                return (
                  <div
                    key={entry.projectId}
                    className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] px-3 py-2 text-xs backdrop-blur-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--bx-black)]">
                        {entry.projectName}
                      </p>
                      <p className="truncate text-[11px] text-[var(--bx-muted)]">
                        {entry.input.task_type} · Plan {planned}d
                      </p>
                    </div>

                    <div className="shrink-0 text-right bx-tabular">
                      <p className="font-semibold text-[var(--bx-black)]">
                        {predicted.toFixed(1)}d
                      </p>
                      <span
                        className={
                          diffDays > 0 ? 'text-[11px] font-medium text-[#f44336]' : 'text-[11px] font-medium text-[#4caf50]'
                        }
                      >
                        {diffDays > 0 ? `+${diffDays}d` : `${diffDays}d`}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </CardContent>

      <CardFooter className="justify-between border-t border-[var(--bx-light-silver)] px-[24px] py-3.5">
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--bx-muted)]">
          <Clock className="h-3.5 w-3.5 text-[#4680ff]" aria-hidden="true" />
          Target: <code>actual_duration</code>
        </span>
        <Link to="/predict">
          <Button size="sm" variant="outline">
            Delay Predictor
          </Button>
        </Link>
      </CardFooter>
    </Card>
  )
})
