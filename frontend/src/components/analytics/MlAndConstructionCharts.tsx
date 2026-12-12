import { memo, useMemo } from 'react'
import { Info } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  CSV_CONTRACTOR_ANALYTICS,
  HELD_OUT_ML_SAMPLES,
} from '../../data/analyticsDataset'
import { CSV_STAGE_BENCHMARKS } from '../../data/demoProgressData'
import { MODEL_EVALUATION } from '../../data/mlModelMetadata'
import {
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
} from '../../lib/theme'
import type { PredictionRequestPayload, PredictionResponse } from '../../types/api'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui'

export interface MlAndConstructionChartsProps {
  liveBenchmarkInput: PredictionRequestPayload | null
  liveBenchmarkResult: PredictionResponse | null
  liveBenchmarkStatus: 'loading' | 'ready' | 'error' | 'empty'
  reduceMotion: boolean
}

export const MlAndConstructionCharts = memo(function MlAndConstructionCharts({
  liveBenchmarkInput,
  liveBenchmarkResult,
  liveBenchmarkStatus,
  reduceMotion,
}: MlAndConstructionChartsProps) {
  const stageAreaData = useMemo(
    () =>
      CSV_STAGE_BENCHMARKS.map((s) => ({
        stage: s.stage.replace('Foundation ', 'Fdn. ').replace('Structural ', 'Struct. '),
        Planned: s.csvMeanPlannedDays,
        Actual: s.csvMeanActualDays,
      })),
    [],
  )

  const contractorChartData = useMemo(
    () =>
      CSV_CONTRACTOR_ANALYTICS.map((c) => ({
        name: c.contractor.replace(' Engineering', '').replace(' Civil Works', '').replace(' Infrastructure', ''),
        fullName: c.contractor,
        taskCount: c.taskCount,
        meanOverrun: c.meanOverrunDays,
        meanPlanned: c.meanPlannedDays,
        meanActual: c.meanActualDays,
      })),
    [],
  )

  return (
    <div className="space-y-6">
      {/* ML Analytics Row */}
      <div className="grid gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-7 flex flex-col">
          <CardHeader>
            <div>
              <CardTitle>ML Predicted vs. Actual Task Duration (Held-Out Test Set)</CardTitle>
              <CardDescription>
                Evaluation outputs from the trained duration regression model across 10 held-out
                test records (20% validation split).
              </CardDescription>
            </div>
            <Badge variant="info" showDot>
              VERIFIED ML MODEL
            </Badge>
          </CardHeader>

          <CardContent className="flex-1 space-y-4">
            <div className="h-[240px] w-full min-w-0 sm:h-[265px]" aria-label="ML predicted versus recorded actual duration line chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={HELD_OUT_ML_SAMPLES}
                  margin={{ top: 10, right: 10, left: -16, bottom: 4 }}
                >
                  <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="taskId"
                    minTickGap={14}
                    tick={CHART_AXIS_TICK}
                    axisLine={{ stroke: CHART_GRID_STROKE }}
                    tickFormatter={(id) => `#${id}`}
                  />
                  <YAxis unit="d" tick={CHART_AXIS_TICK} axisLine={false} />
                  <Tooltip
                    formatter={(val) => [`${Number(val ?? 0).toFixed(1)} days`, undefined]}
                    labelFormatter={(label, payload) => {
                      const taskType = payload?.[0]?.payload?.taskType as string | undefined
                      return `Test Task #${label}${taskType ? ` (${taskType})` : ''}`
                    }}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                    labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--bx-muted)' }} />
                  <Line
                    type="monotone"
                    dataKey="predictedActualDays"
                    name="XGBoost Predicted (days)"
                    stroke="#4680ff"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#4680ff' }}
                    activeDot={{ r: 5, fill: '#00bcd4' }}
                    isAnimationActive={!reduceMotion}
                  />
                  <Line
                    type="monotone"
                    dataKey="recordedActualDays"
                    name="Recorded Actual (days)"
                    stroke="#04a9f5"
                    strokeDasharray="5 4"
                    strokeWidth={2}
                    dot={{ r: 3, fill: '#04a9f5' }}
                    activeDot={{ r: 5, fill: '#4680ff' }}
                    isAnimationActive={!reduceMotion}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="flex items-start gap-2 rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3 text-xs text-charcoal backdrop-blur-sm">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-editorial-blue" aria-hidden="true" />
              <p>
                <strong className="text-editorial-blue">Regression Target Reminder:</strong>{' '}
                <code>XGBRegressor</code> predicts continuous <code>actual_duration</code> in days—not
                delay probability or classification accuracy. Live inference runs are logged to
                workspace telemetry.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* ML Evaluation Metrics + Live /predict Probe */}
        <Card className="xl:col-span-5 flex flex-col justify-between">
          <CardHeader>
            <div>
              <CardTitle>Model Evaluation &amp; Live Probe</CardTitle>
              <CardDescription>
                Metrics measured on {MODEL_EVALUATION.testRecords.toLocaleString()} held-out test
                tasks with a live benchmark probe.
              </CardDescription>
            </div>
            <Badge variant={liveBenchmarkStatus === 'ready' ? 'info' : 'neutral'}>
              {liveBenchmarkStatus === 'ready' ? 'LIVE API DATA' : 'Metrics'}
            </Badge>
          </CardHeader>

          <CardContent className="flex-1 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3 backdrop-blur-sm">
                <p className="bx-label">MAE</p>
                <p className="mt-1 text-xl font-semibold text-editorial-blue bx-tabular">
                  {MODEL_EVALUATION.metrics.maeDays.toFixed(4)}d
                </p>
                <p className="text-[11px] text-charcoal/70">Mean abs error</p>
              </div>
              <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3 backdrop-blur-sm">
                <p className="bx-label">RMSE</p>
                <p className="mt-1 text-xl font-semibold text-editorial-blue bx-tabular">
                  {MODEL_EVALUATION.metrics.rmseDays.toFixed(4)}d
                </p>
                <p className="text-[11px] text-charcoal/70">Root mean sq error</p>
              </div>
              <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3 backdrop-blur-sm">
                <p className="bx-label">R² Score</p>
                <p className="mt-1 text-xl font-semibold text-editorial-blue bx-tabular">
                  {MODEL_EVALUATION.metrics.r2Score.toFixed(4)}
                </p>
                <p className="text-[11px] text-charcoal/70">
                  {MODEL_EVALUATION.metrics.r2Percent}% variance
                </p>
              </div>
            </div>

            <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-4 space-y-1.5 text-xs backdrop-blur-sm">
              <p className="bx-label">Live Filter Benchmark (ML Prediction)</p>
              {liveBenchmarkStatus === 'ready' && liveBenchmarkInput && liveBenchmarkResult ? (
                <>
                  <p className="font-semibold text-editorial-blue">
                    {liveBenchmarkInput.task_type} · {liveBenchmarkInput.contractor}
                  </p>
                  <p className="font-mono text-charcoal">
                    Planned: {liveBenchmarkInput.planned_duration}d &rarr; Predicted:{' '}
                    <strong className="text-coral">
                      {liveBenchmarkResult.predicted_value.toFixed(1)} {liveBenchmarkResult.units}
                    </strong>
                  </p>
                </>
              ) : liveBenchmarkStatus === 'loading' ? (
                <p className="text-charcoal/75">Running live benchmark prediction...</p>
              ) : (
                <p className="text-charcoal/75">
                  Live probe unavailable (service offline or no project selected).
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Construction Category AreaChart & Contractor Distribution BarChart */}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="flex flex-col">
          <CardHeader>
            <div>
              <CardTitle>Stage Duration Profile (Planned vs. Actual Days)</CardTitle>
              <CardDescription>
                Mean planned and recorded actual durations across 8 construction stages (6,000
                synthetic CSV rows).
              </CardDescription>
            </div>
            <Badge variant="info">SYNTHETIC CSV</Badge>
          </CardHeader>
          <CardContent className="flex-1">
            <div className="h-[260px] w-full" aria-label="Stage duration area chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={stageAreaData}
                  margin={{ top: 10, right: 14, left: -12, bottom: 4 }}
                >
                  <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="stage" tick={CHART_AXIS_TICK} axisLine={{ stroke: CHART_GRID_STROKE }} />
                  <YAxis unit="d" tick={CHART_AXIS_TICK} axisLine={false} />
                  <Tooltip
                    formatter={(v) => [`${Number(v ?? 0).toFixed(2)} days`, undefined]}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                    labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--bx-muted)' }} />
                  <Area
                    type="monotone"
                    dataKey="Actual"
                    name="Mean Actual (days)"
                    stroke="#4680ff"
                    fill="#4680ff"
                    fillOpacity={0.28}
                    strokeWidth={2}
                    isAnimationActive={!reduceMotion}
                  />
                  <Area
                    type="monotone"
                    dataKey="Planned"
                    name="Mean Planned (days)"
                    stroke="#04a9f5"
                    strokeDasharray="4 4"
                    fill="#04a9f5"
                    fillOpacity={0.22}
                    strokeWidth={2}
                    isAnimationActive={!reduceMotion}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader>
            <div>
              <CardTitle>Contractor-Wise Task Count &amp; Duration Overrun</CardTitle>
              <CardDescription>
                Verified task volume and mean overrun (actual - planned days) across the 5
                contractors in the synthetic historical baseline.
              </CardDescription>
            </div>
            <Badge variant="info">SYNTHETIC CSV</Badge>
          </CardHeader>
          <CardContent className="flex-1">
            <div className="h-[260px] w-full" aria-label="Contractor duration comparison bar chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={contractorChartData}
                  margin={{ top: 10, right: 14, left: -12, bottom: 4 }}
                  barGap={6}
                >
                  <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={CHART_AXIS_TICK} axisLine={{ stroke: CHART_GRID_STROKE }} />
                  <YAxis unit="d" tick={CHART_AXIS_TICK} axisLine={false} />
                  <Tooltip
                    formatter={(v, name) => [
                      name === 'Tasks Assigned' ? `${v ?? 0} tasks` : `${Number(v ?? 0).toFixed(2)} days`,
                      name,
                    ]}
                    labelFormatter={(_, payload) => {
                      const row = payload?.[0]?.payload as { fullName?: string; taskCount?: number } | undefined
                      return row?.fullName ? `${row.fullName} (${row.taskCount} tasks)` : ''
                    }}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                    labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--bx-muted)' }} />
                  <Bar
                    dataKey="meanPlanned"
                    name="Mean Planned (days)"
                    fill="#04a9f5"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={!reduceMotion}
                  />
                  <Bar
                    dataKey="meanActual"
                    name="Mean Actual (days)"
                    fill="#4680ff"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={!reduceMotion}
                  />
                  <Bar
                    dataKey="meanOverrun"
                    name="Mean Overrun (days)"
                    fill="#1de9b6"
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={!reduceMotion}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
})
