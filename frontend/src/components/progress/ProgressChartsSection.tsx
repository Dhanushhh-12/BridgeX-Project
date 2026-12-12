import { memo, useMemo } from 'react'
import { History } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CSV_STAGE_BENCHMARKS } from '../../data/demoProgressData'
import {
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
} from '../../lib/theme'
import type { BackendTaskRecord, ProgressHistoryRecord } from '../../types/api'
import { formatIstDate } from '../../utils/dateTime'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from '../ui'

export interface ProgressTimelineChartProps {
  historyEntries: ProgressHistoryRecord[]
  selectedProjectLabel?: string
}

export const ProgressTimelineChart = memo(function ProgressTimelineChart({
  historyEntries,
  selectedProjectLabel,
}: ProgressTimelineChartProps) {
  const timelineChartData = useMemo(() => {
    const projectSnaps = historyEntries.filter((entry) => entry.entity_type === 'project')
    const source = projectSnaps.length > 0 ? projectSnaps : historyEntries
    return [...source]
      .sort((a, b) => {
        const dateA = a.update_date || a.recorded_at.slice(0, 10)
        const dateB = b.update_date || b.recorded_at.slice(0, 10)
        const cmp = dateA.localeCompare(dateB)
        return cmp !== 0 ? cmp : a.id - b.id
      })
      .map((entry) => {
        const rawDate = entry.update_date || entry.recorded_at.slice(0, 10)
        return {
          id: entry.id,
          dateLabel: formatIstDate(rawDate),
          rawDate,
          Actual: entry.actual_progress_pct,
          Planned: entry.planned_progress_pct,
          notes: entry.notes || 'Progress snapshot',
          actor: entry.recorded_by_username,
        }
      })
  }, [historyEntries])

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>
            Progress Over Time{selectedProjectLabel ? ` — ${selectedProjectLabel}` : ''}
          </CardTitle>
          <CardDescription>
            Chronological progress snapshots preserved across update dates without overwriting prior records.
          </CardDescription>
        </div>
        <Badge variant={timelineChartData.length > 0 ? 'info' : 'neutral'} showDot>
          {timelineChartData.length > 0
            ? `${timelineChartData.length} Snapshot${timelineChartData.length === 1 ? '' : 's'}`
            : 'Select Project'}
        </Badge>
      </CardHeader>
      <CardContent className="pt-0">
        {timelineChartData.length === 0 ? (
          <EmptyState
            icon={<History className="h-5 w-5 text-sage" />}
            title="Select a Project or Record Progress"
            description="Choose a specific project or record a dated progress update to chart multi-date progress trajectories."
          />
        ) : (
          <div className="h-[260px] w-full min-w-0" aria-label="Chronological multi-date progress chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={timelineChartData}
                margin={{ top: 12, right: 16, left: -16, bottom: 8 }}
              >
                <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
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
                  formatter={(val, name) => [`${val ?? 0}%`, name]}
                  labelFormatter={(label, payload) => {
                    const item = payload?.[0]?.payload as { notes?: string; actor?: string } | undefined
                    return item?.notes
                      ? `${label} — ${item.notes} (@${item.actor ?? 'system'})`
                      : String(label)
                  }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                  labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--bx-muted)' }} />
                <Area
                  type="monotone"
                  dataKey="Actual"
                  name="Actual Progress (%)"
                  stroke="#4680ff"
                  fill="#4680ff"
                  fillOpacity={0.18}
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
                <Area
                  type="monotone"
                  dataKey="Planned"
                  name="Planned Target (%)"
                  stroke="#00bcd4"
                  fill="#00bcd4"
                  fillOpacity={0.08}
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={{ r: 3 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
})

export interface ProgressChartsSectionProps {
  tasks: BackendTaskRecord[]
  historyEntries?: ProgressHistoryRecord[]
  selectedProjectLabel?: string
}

export const ProgressChartsSection = memo(function ProgressChartsSection({
  tasks,
  historyEntries = [],
  selectedProjectLabel,
}: ProgressChartsSectionProps) {
  const taskComparisonData = useMemo(
    () =>
      tasks.map((task) => ({
        name: task.task_code,
        fullName: task.task_name.replace(' (Demo)', ''),
        Planned: task.planned_progress_pct,
        Actual: task.actual_progress_pct,
      })),
    [tasks],
  )

  const stageChartData = useMemo(
    () =>
      CSV_STAGE_BENCHMARKS.map((item) => {
        const matched = tasks.filter((t) => t.category === item.stage)
        const avgActual =
          matched.length > 0
            ? Math.round(matched.reduce((s, t) => s + t.actual_progress_pct, 0) / matched.length)
            : 0
        const avgPlanned =
          matched.length > 0
            ? Math.round(matched.reduce((s, t) => s + t.planned_progress_pct, 0) / matched.length)
            : 0
        return {
          stage: item.stage.replace('Foundation ', 'Fdn. ').replace('Structural ', 'Struct. '),
          Planned: avgPlanned,
          Actual: avgActual,
          hasData: matched.length > 0,
        }
      }).filter((row) => row.hasData),
    [tasks],
  )

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-2">
        {/* Chart 1: Planned vs Actual Progress by Task */}
        <Card className="flex flex-col">
          <CardHeader>
            <div>
              <CardTitle>Planned vs. Actual Progress (By Task)</CardTitle>
              <CardDescription>
                Compares saved target completion % against recorded actual progress %.
              </CardDescription>
            </div>
            <Badge variant="info" showDot>
              Saved Records
            </Badge>
          </CardHeader>
          <CardContent className="flex-1">
            {taskComparisonData.length === 0 ? (
              <EmptyState
                title="No tasks match active filters"
                description="Reset project, status, or category filters to render task progress bars."
              />
            ) : (
              <div className="h-[240px] w-full min-w-0 sm:h-[270px]" aria-label="Planned versus actual task progress chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={taskComparisonData}
                    margin={{ top: 10, right: 10, left: -18, bottom: 8 }}
                    barGap={4}
                  >
                    <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="name"
                      minTickGap={14}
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
                      formatter={(val, name) => [`${val ?? 0}%`, name]}
                      labelFormatter={(label) => {
                        const found = taskComparisonData.find((d) => d.name === label)
                        return found ? `${found.name} — ${found.fullName}` : String(label)
                      }}
                      contentStyle={CHART_TOOLTIP_STYLE}
                      itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                      labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--bx-muted)' }} />
                    <Bar dataKey="Actual" name="Actual (%)" fill="#4680ff" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Planned" name="Planned (%)" fill="#04a9f5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Chart 2: Progress by Construction Stage */}
        <Card className="flex flex-col">
          <CardHeader>
            <div>
              <CardTitle>Progress by Construction Category</CardTitle>
              <CardDescription>
                Mean planned vs. actual completion % aggregated from saved task records.
              </CardDescription>
            </div>
            <Badge variant="info" showDot>
              Saved Records
            </Badge>
          </CardHeader>
          <CardContent className="flex-1">
            {stageChartData.length === 0 ? (
              <EmptyState
                title="No stages match active filters"
                description="Select All Categories or another project to view stage comparisons."
              />
            ) : (
              <div className="h-[270px] w-full" aria-label="Construction stage progress chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stageChartData}
                    margin={{ top: 10, right: 12, left: -16, bottom: 8 }}
                    barGap={4}
                  >
                    <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="stage"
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
                      formatter={(val, name) => [`${val ?? 0}%`, name]}
                      contentStyle={CHART_TOOLTIP_STYLE}
                      itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                      labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--bx-muted)' }} />
                    <Bar dataKey="Actual" name="Stage Actual (%)" fill="#4680ff" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Planned" name="Stage Planned (%)" fill="#00bcd4" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Chart 3: Chronological Multi-Date Progress Trajectory */}
      <ProgressTimelineChart
        historyEntries={historyEntries}
        selectedProjectLabel={selectedProjectLabel}
      />
    </div>
  )
})
