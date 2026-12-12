import { memo, useMemo } from 'react'
import { Activity, Layers } from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
} from '../../lib/theme'
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingIndicator,
} from '../ui'

export interface ProgressChartProjectItem {
  id: string
  name: string
  plannedProgressPct: number
  actualProgressPct: number
  isDemoReference?: boolean
}

export interface ConstructionProgressChartProps {
  projects: ProgressChartProjectItem[]
  status?: 'loading' | 'ready' | 'error'
  errorMessage?: string | null
}

export const ConstructionProgressChart = memo(function ConstructionProgressChart({
  projects,
  status = 'ready',
  errorMessage = null,
}: ConstructionProgressChartProps) {
  const chartData = useMemo(
    () =>
      projects.map((project) => ({
        name: project.name.replace(' (Demo)', ''),
        Planned: project.plannedProgressPct,
        Actual: project.actualProgressPct,
      })),
    [projects],
  )

  const hasSeededRefs = projects.some((p) => p.isDemoReference)

  const avgActual = useMemo(() => {
    if (chartData.length === 0) return 0
    return Math.round(chartData.reduce((acc, row) => acc + row.Actual, 0) / chartData.length)
  }, [chartData])

  const avgPlanned = useMemo(() => {
    if (chartData.length === 0) return 0
    return Math.round(chartData.reduce((acc, row) => acc + row.Planned, 0) / chartData.length)
  }, [chartData])

  return (
    <Card padding="none" className="flex h-full flex-col overflow-hidden">
      <CardHeader className="min-h-[82px] px-[24px] py-4">
        <div>
          <CardTitle>Construction Progress Analytics</CardTitle>
          <CardDescription>
            Duration-weighted planned vs. actual completion (%) from project task records
            {hasSeededRefs ? ' (includes seeded reference rows).' : '.'}
          </CardDescription>
        </div>
        <Badge
          variant={status === 'error' ? 'critical' : status === 'loading' ? 'neutral' : 'info'}
          showDot
        >
          {status === 'error'
            ? 'SERVICE UNAVAILABLE'
            : status === 'loading'
              ? 'Loading DB'
              : 'DATABASE DATA'}
        </Badge>
      </CardHeader>

      <CardContent className="flex-1 p-[24px]">
        {status === 'loading' ? (
          <LoadingIndicator label="Loading project progress rollups..." />
        ) : status === 'error' ? (
          <ErrorState
            compact
            title="Database Progress Unavailable"
            message={errorMessage ?? 'Unable to load project progress right now. Please try again.'}
          />
        ) : chartData.length === 0 ? (
          <EmptyState
            title="No projects match current filters"
            description="Reset project or status filters to view planned vs. actual progress."
          />
        ) : (
          <div className="space-y-5">
            {/* Admindek Two Side-by-Side Circular Counters */}
            <div className="flex flex-wrap items-center gap-8">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#4680ff] text-white">
                  <Activity className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs text-[var(--bx-muted)]">Actual Progress Avg</p>
                  <p className="text-xl font-light text-[var(--bx-black)] bx-tabular">
                    {avgActual}%
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00bcd4] text-white">
                  <Layers className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs text-[var(--bx-muted)]">Planned Progress Avg</p>
                  <p className="text-xl font-light text-[var(--bx-black)] bx-tabular">
                    {avgPlanned}%
                  </p>
                </div>
              </div>
            </div>

            <div
              className="h-[245px] w-full min-w-0 sm:h-[265px]"
              aria-label="Planned versus actual construction progress area chart"
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData}
                  margin={{ top: 14, right: 12, left: -16, bottom: 8 }}
                >
                  <CartesianGrid stroke={CHART_GRID_STROKE} vertical={false} />
                  <XAxis
                    dataKey="name"
                    minTickGap={16}
                    tickFormatter={(val) => String(val).slice(0, 12)}
                    tick={CHART_AXIS_TICK}
                    axisLine={{ stroke: CHART_GRID_STROKE }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    unit="%"
                    tick={CHART_AXIS_TICK}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value) => [`${value ?? 0}%`, undefined]}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                    labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  />
                  <Legend
                    iconType="circle"
                    wrapperStyle={{ fontSize: '12px', paddingTop: '8px', color: 'var(--bx-muted)' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="Planned"
                    name="Planned (%)"
                    stroke="#04a9f5"
                    strokeWidth={2}
                    fill="#04a9f5"
                    fillOpacity={0.28}
                    dot={{ r: 3.5, fill: '#04a9f5', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#04a9f5' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="Actual"
                    name="Actual (%)"
                    stroke="#4680ff"
                    strokeWidth={2}
                    fill="#4680ff"
                    fillOpacity={0.34}
                    dot={{ r: 3.5, fill: '#4680ff', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#4680ff' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
})
