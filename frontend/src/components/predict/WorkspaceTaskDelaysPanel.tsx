import { useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  CloudRain,
  Play,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
import type {
  DelayRiskLevel,
  ExplainPredictionPayload,
  ExplainPredictionResponse,
  ManagedProjectRecord,
  WorkspaceDelayInsightsResponse,
} from '../../types/api'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingIndicator,
  SearchField,
  Select,
} from '../ui'
import { DelayExplanationDetails } from './DelayExplanationDetails'
import { riskBadgeVariant } from './validatePredictionForm'
import { usePlatformSync } from '../../context/usePlatformSync'
import { formatIstTime } from '../../utils/dateTime'

const RISK_OPTIONS = [
  { value: 'all', label: 'All Risk Levels' },
  { value: 'High', label: 'High Risk' },
  { value: 'Medium', label: 'Medium Risk' },
  { value: 'Low', label: 'Low Risk' },
]

export interface WorkspaceTaskDelaysPanelProps {
  status: 'loading' | 'ready' | 'error'
  data: WorkspaceDelayInsightsResponse | null
  errorMessage: string | null
  projects: ManagedProjectRecord[]
  selectedProjectCode: string
  onProjectChange: (projectCode: string) => void
  onRefresh: () => void
  onLoadTaskIntoSimulator: (payload: ExplainPredictionPayload) => void
}

export function WorkspaceTaskDelaysPanel({
  status,
  data,
  errorMessage,
  projects,
  selectedProjectCode,
  onProjectChange,
  onRefresh,
  onLoadTaskIntoSimulator,
}: WorkspaceTaskDelaysPanelProps) {
  const { services } = usePlatformSync()
  const [riskFilter, setRiskFilter] = useState<'all' | DelayRiskLevel>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedTaskCode, setExpandedTaskCode] = useState<string | null>(null)

  const projectOptions = useMemo(
    () => [
      { value: 'all', label: 'All Workspace Projects' },
      ...projects.map((p) => ({
        value: p.project_code,
        label: `${p.project_code} — ${p.name}`,
      })),
    ],
    [projects],
  )

  const filteredTasks = useMemo(() => {
    const rows = data?.tasks ?? []
    const q = searchQuery.trim().toLowerCase()
    return rows.filter((t) => {
      if (riskFilter !== 'all' && t.delay_risk_level !== riskFilter) return false
      if (!q) return true
      return (
        t.task_name.toLowerCase().includes(q) ||
        (t.task_code ?? '').toLowerCase().includes(q) ||
        (t.project_code ?? '').toLowerCase().includes(q) ||
        t.contractor.toLowerCase().includes(q) ||
        t.task_type.toLowerCase().includes(q) ||
        t.main_reason.title.toLowerCase().includes(q)
      )
    })
  }, [data?.tasks, riskFilter, searchQuery])

  const riskChartData = useMemo(() => {
    const s = data?.summary
    if (!s) return []
    return [
      { level: 'High Risk', count: s.high_risk_count, fill: '#f44336' },
      { level: 'Medium Risk', count: s.medium_risk_count, fill: '#f59300' },
      { level: 'Low Risk', count: s.low_risk_count, fill: '#4caf50' },
    ]
  }, [data?.summary])

  function handleSimulateTask(task: ExplainPredictionResponse) {
    onLoadTaskIntoSimulator({
      task_type: task.task_type,
      contractor: task.contractor,
      planned_duration: task.original_planned_duration,
      crew_size: task.crew_size ?? 15,
      material_cost: task.material_cost ?? 59161.84,
      weather_risk: task.weather_risk ?? 2,
      complexity_level: task.complexity_level ?? 5,
      task_name: task.task_name,
      project_code: task.project_code ?? undefined,
      task_code: task.task_code ?? undefined,
      include_weather: true,
    })
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Portfolio Task Delay Intelligence</CardTitle>
            <CardDescription>
              Evaluates active project tasks with the duration model, live site weather, task
              stage dependencies, and preventive recommendations.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {data?.evaluated_at && (
              <span className="text-[11px] text-charcoal/70">
                Evaluated: {formatIstTime(data.evaluated_at, true)}
              </span>
            )}
            <Badge
              variant={
                status === 'ready'
                  ? 'info'
                  : status === 'error'
                    ? services.backend === 'Offline'
                      ? 'critical'
                      : 'warning'
                    : 'neutral'
              }
              showDot
            >
              {status === 'ready'
                ? 'Online'
                : status === 'error'
                  ? services.backend === 'Offline'
                    ? 'Offline'
                    : services.mlModel === 'Model Not Loaded'
                      ? 'Model Not Loaded'
                      : 'Service Unavailable'
                  : 'Analyzing...'}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              isLoading={status === 'loading'}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={onRefresh}
            >
              Re-evaluate
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {status === 'loading' && (
            <LoadingIndicator label="Evaluating workspace tasks, weather risk, and dependencies..." />
          )}

          {status === 'error' && (
            <ErrorState
              compact
              title="Portfolio Delay Analysis Unavailable"
              message={
                errorMessage ??
                'Unable to evaluate workspace task delays right now. Please try again.'
              }
              action={
                <Button size="sm" variant="outline" onClick={onRefresh}>
                  Retry
                </Button>
              }
            />
          )}

          {status === 'ready' && data && (
            <>
              {/* Predicted Delay Summary Cards */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3.5">
                  <p className="bx-label">Evaluated Tasks</p>
                  <p className="mt-1 text-2xl font-semibold text-editorial-blue bx-tabular">
                    {data.summary.total_tasks}
                  </p>
                  <p className="mt-0.5 text-[11px] text-charcoal/70">
                    {data.summary.delayed_tasks_count} projected over plan
                  </p>
                </div>

                <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3.5">
                  <p className="bx-label">High Risk Tasks</p>
                  <p className="mt-1 text-2xl font-semibold text-coral bx-tabular">
                    {data.summary.high_risk_count}
                  </p>
                  <p className="mt-0.5 text-[11px] text-charcoal/70">
                    {data.summary.medium_risk_count} medium · {data.summary.low_risk_count} low
                  </p>
                </div>

                <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3.5">
                  <p className="bx-label">Total Expected Delay</p>
                  <p className="mt-1 text-2xl font-semibold text-editorial-blue bx-tabular">
                    +{data.summary.total_expected_delay_days.toFixed(1)}d
                  </p>
                  <p className="mt-0.5 text-[11px] text-charcoal/70">
                    Combined overrun exposure
                  </p>
                </div>

                <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3.5">
                  <p className="bx-label">Avg Overrun (Delayed)</p>
                  <p className="mt-1 text-2xl font-semibold text-editorial-blue bx-tabular">
                    +{data.summary.avg_expected_delay_days.toFixed(1)}d
                  </p>
                  <p className="mt-0.5 text-[11px] text-charcoal/70">
                    Per task exceeding plan
                  </p>
                </div>

                <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3.5">
                  <p className="bx-label">Weather-Flagged Tasks</p>
                  <p className="mt-1 inline-flex items-center gap-1.5 text-2xl font-semibold text-editorial-blue bx-tabular">
                    <CloudRain className="h-5 w-5 text-coral" aria-hidden="true" />
                    {data.summary.weather_flagged_tasks}
                  </p>
                  <p className="mt-0.5 text-[11px] text-charcoal/70">
                    Rainfall or elevated weather risk
                  </p>
                </div>
              </div>

              {/* Reason & Risk Distribution Charts */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-4">
                  <p className="bx-label mb-2">Primary Delay Reason Categories</p>
                  {data.top_delay_reasons.length === 0 ? (
                    <EmptyState
                      title="No Overrun Drivers Flagged"
                      description="All evaluated tasks are projected within baseline schedule."
                    />
                  ) : (
                    <div className="h-[175px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={data.top_delay_reasons}
                          layout="vertical"
                          margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                        >
                          <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" horizontal={false} />
                          <XAxis type="number" allowDecimals={false} tick={CHART_AXIS_TICK} />
                          <YAxis
                            type="category"
                            dataKey="category"
                            width={130}
                            tick={{ fill: '#242424', fontSize: 11, fontWeight: 500 }}
                          />
                          <Tooltip
                            formatter={(v) => [`${v ?? 0} task(s)`, 'Primary Driver']}
                            contentStyle={CHART_TOOLTIP_STYLE}
                            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                            labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                          />
                          <Bar dataKey="count" fill="#4680ff" radius={[0, 4, 4, 0]} barSize={20} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-4">
                  <p className="bx-label mb-2">Task Delay Risk Distribution</p>
                  <div className="h-[175px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={riskChartData}
                        margin={{ top: 8, right: 16, left: -16, bottom: 4 }}
                      >
                        <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="level" tick={CHART_AXIS_TICK} />
                        <YAxis allowDecimals={false} tick={CHART_AXIS_TICK} />
                        <Tooltip
                          formatter={(v) => [`${v ?? 0} task(s)`, 'Tasks']}
                          contentStyle={CHART_TOOLTIP_STYLE}
                          itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                          labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                        />
                        <Bar dataKey="count" radius={[4, 4, 0, 0]} barSize={36}>
                          {riskChartData.map((entry) => (
                            <Cell key={entry.level} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Filter Bar */}
              <div className="grid gap-3 md:grid-cols-3 md:items-end">
                <SearchField
                  label="Search Task or Reason"
                  value={searchQuery}
                  onValueChange={setSearchQuery}
                  placeholder="Task name, project, contractor, reason..."
                />
                <Select
                  label="Filter by Project"
                  options={projectOptions}
                  value={selectedProjectCode}
                  onChange={(e) => onProjectChange(e.target.value)}
                />
                <Select
                  label="Filter by Risk Level"
                  options={RISK_OPTIONS}
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value as 'all' | DelayRiskLevel)}
                />
              </div>

              {/* Expandable Task-Wise Prediction Details */}
              {filteredTasks.length === 0 ? (
                <EmptyState
                  title="No matching tasks found"
                  description="Adjust search, project, or risk level filters to inspect task predictions."
                />
              ) : (
                <div className="space-y-3">
                  {filteredTasks.map((task) => {
                    const key = task.task_code ?? task.task_name
                    const isExpanded = expandedTaskCode === key
                    return (
                      <div
                        key={key}
                        className="rounded-[12px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] backdrop-blur-sm transition-colors"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {task.task_code && (
                                <span className="font-mono text-xs font-semibold text-editorial-blue">
                                  {task.task_code}
                                </span>
                              )}
                              <span className="text-sm font-semibold text-editorial-blue">
                                {task.task_name}
                              </span>
                              <Badge variant={riskBadgeVariant(task.delay_risk_level)} showDot>
                                {task.delay_risk_level} Risk
                              </Badge>
                              {task.project_code && (
                                <Badge variant="neutral">{task.project_code}</Badge>
                              )}
                            </div>
                            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-charcoal/80">
                              <span>{task.task_type}</span>
                              <span>· {task.contractor}</span>
                              <span className="inline-flex items-center gap-1 font-medium text-editorial-blue">
                                <ShieldAlert className="h-3 w-3 text-coral" aria-hidden="true" />
                                {task.main_reason.title}
                              </span>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-4">
                            <div className="grid grid-cols-3 gap-3 text-right text-xs bx-tabular">
                              <div>
                                <span className="block text-[10px] uppercase text-charcoal/65">
                                  Planned
                                </span>
                                <span className="font-mono font-medium text-editorial-blue">
                                  {task.original_planned_duration}d
                                </span>
                              </div>
                              <div>
                                <span className="block text-[10px] uppercase text-charcoal/65">
                                  Predicted
                                </span>
                                <span className="font-mono font-semibold text-editorial-blue">
                                  {task.predicted_actual_duration.toFixed(1)}d
                                </span>
                              </div>
                              <div>
                                <span className="block text-[10px] uppercase text-charcoal/65">
                                  Delay
                                </span>
                                <span
                                  className={`font-mono font-semibold ${
                                    task.expected_delay_days > 0 ? 'text-coral' : 'text-sage'
                                  }`}
                                >
                                  {task.expected_delay_days > 0
                                    ? `+${task.expected_delay_days.toFixed(1)}d`
                                    : `${task.expected_delay_days.toFixed(1)}d`}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                leftIcon={<Play className="h-3 w-3" />}
                                onClick={() => handleSimulateTask(task)}
                              >
                                Simulate
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                aria-expanded={isExpanded}
                                rightIcon={
                                  isExpanded ? (
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  )
                                }
                                onClick={() =>
                                  setExpandedTaskCode(isExpanded ? null : key)
                                }
                              >
                                {isExpanded ? 'Hide Details' : 'Explain'}
                              </Button>
                            </div>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="border-t border-[var(--bx-glass-divider)] bg-[var(--bx-glass-card-subtle)] p-4">
                            <DelayExplanationDetails data={task} />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
