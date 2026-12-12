import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Info, RefreshCw, Trash2 } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { PageHeader } from '../components/layout'
import {
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
} from '../lib/theme'
import {
  ModelPerformanceAndShap,
  PredictionForm,
  PredictionResultCard,
  WorkspaceTaskDelaysPanel,
  riskBadgeVariant,
} from '../components/predict'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Table,
  type TableColumn,
} from '../components/ui'
import {
  ApiClientError,
  getBackendProjects,
  getPlatformAnalytics,
  getWorkspaceDelayInsights,
  postExplainPrediction,
  toUserErrorMessage,
} from '../services/apiClient'
import { usePlatformSync } from '../context/usePlatformSync'
import { formatIstDateTime, formatIstTime } from '../utils/dateTime'
import type {
  ExplainPredictionPayload,
  ExplainPredictionResponse,
  ManagedProjectRecord,
  PlatformAnalyticsResponse,
  WorkspaceDelayInsightsResponse,
} from '../types/api'

interface SessionPredictionRun {
  id: string
  runLabel: string
  timestamp: string
  input: ExplainPredictionPayload
  result: ExplainPredictionResponse
  varianceDays: number
}

export function DelayPredictionPage() {
  const { services, isSyncing, syncVersion, lastSyncedAt, synchronizedNowMs, syncNow } =
    usePlatformSync()
  const simulatorRef = useRef<HTMLDivElement | null>(null)
  const [analyticsNonce, setAnalyticsNonce] = useState(0)
  const [insightsNonce, setInsightsNonce] = useState(0)
  const [insightsProjectCode, setInsightsProjectCode] = useState('all')
  const [projects, setProjects] = useState<ManagedProjectRecord[]>([])
  const [simulatorSeed, setSimulatorSeed] = useState<ExplainPredictionPayload | null>(null)
  const [simulatorSeedKey, setSimulatorSeedKey] = useState(0)

  const [recentDbRuns, setRecentDbRuns] = useState<
    PlatformAnalyticsResponse['recent_predictions']
  >([])

  const [insightsState, setInsightsState] = useState<{
    status: 'loading' | 'ready' | 'error'
    data: WorkspaceDelayInsightsResponse | null
    error: string | null
  }>({ status: 'loading', data: null, error: null })

  const [predictionState, setPredictionState] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error'
    input: ExplainPredictionPayload | null
    result: ExplainPredictionResponse | null
    errorMessage: string | null
    errorStatusCode: number | null
  }>({
    status: 'idle',
    input: null,
    result: null,
    errorMessage: null,
    errorStatusCode: null,
  })

  const [sessionRuns, setSessionRuns] = useState<SessionPredictionRun[]>([])

  useEffect(() => {
    const controller = new AbortController()
    getBackendProjects({ signal: controller.signal, forceRefresh: syncVersion > 0 })
      .then((res) => {
        if (!controller.signal.aborted) setProjects(res.projects)
      })
      .catch(() => {
        if (!controller.signal.aborted) setProjects([])
      })

    return () => {
      controller.abort()
    }
  }, [syncVersion])

  useEffect(() => {
    const controller = new AbortController()
    getPlatformAnalytics({
      signal: controller.signal,
      forceRefresh: syncVersion > 0 || analyticsNonce > 0,
    })
      .then((res) => {
        if (!controller.signal.aborted) setRecentDbRuns(res.recent_predictions)
      })
      .catch(() => {
        if (!controller.signal.aborted) setRecentDbRuns([])
      })

    return () => {
      controller.abort()
    }
  }, [analyticsNonce, syncVersion])

  useEffect(() => {
    const controller = new AbortController()
    getWorkspaceDelayInsights(
      { projectCode: insightsProjectCode, includeWeather: true },
      {
        signal: controller.signal,
        forceRefresh: syncVersion > 0 || insightsNonce > 0,
      },
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setInsightsState({ status: 'ready', data, error: null })
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setInsightsState({
          status: 'error',
          data: null,
          error: toUserErrorMessage(
            err,
            'Unable to evaluate workspace task delays right now. Please try again.',
          ),
        })
      })

    return () => {
      controller.abort()
    }
  }, [insightsNonce, insightsProjectCode, syncVersion])

  async function runPrediction(payload: ExplainPredictionPayload) {
    setPredictionState({
      status: 'loading',
      input: payload,
      result: null,
      errorMessage: null,
      errorStatusCode: null,
    })

    try {
      const response = await postExplainPrediction(payload)
      const varianceDays = response.expected_delay_days

      setPredictionState({
        status: 'ready',
        input: payload,
        result: response,
        errorMessage: null,
        errorStatusCode: null,
      })

      setSessionRuns((prev) => {
        const nextIndex = prev.length + 1
        const entry: SessionPredictionRun = {
          id: `run-${Date.now()}-${nextIndex}`,
          runLabel: `Run #${nextIndex}`,
          timestamp: formatIstTime(response.server_time?.iso_8601 ?? synchronizedNowMs, true),
          input: payload,
          result: response,
          varianceDays,
        }
        return [entry, ...prev].slice(0, 12)
      })
      setAnalyticsNonce((n) => n + 1)
    } catch (err) {
      const statusCode = err instanceof ApiClientError ? err.status : null
      const message = toUserErrorMessage(
        err,
        'Unable to generate delay analysis right now. Please try again.',
      )
      setPredictionState({
        status: 'error',
        input: payload,
        result: null,
        errorMessage: message,
        errorStatusCode: statusCode,
      })
    }
  }

  function handleRetryLast() {
    if (predictionState.input) {
      void runPrediction(predictionState.input)
    }
  }

  function handleCheckBackend() {
    void syncNow({ probeWeather: true, bumpDataVersion: true })
    setInsightsState((prev) => ({ ...prev, status: 'loading', error: null }))
    setInsightsNonce((n) => n + 1)
  }

  function handleLoadTaskIntoSimulator(payload: ExplainPredictionPayload) {
    setSimulatorSeed({ ...payload })
    setSimulatorSeedKey((k) => k + 1)
    simulatorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    void runPrediction(payload)
  }

  const comparisonChartData = useMemo(
    () =>
      [...sessionRuns].reverse().map((run) => ({
        name: `${run.runLabel} (${run.input.task_type.split(' ')[0]})`,
        Planned: run.input.planned_duration,
        Predicted: run.result.predicted_actual_duration,
      })),
    [sessionRuns],
  )

  const historyColumns: TableColumn<SessionPredictionRun>[] = useMemo(
    () => [
      {
        key: 'runLabel',
        header: 'Run',
        render: (row) => (
          <span className="font-mono text-xs font-semibold text-editorial-blue">
            {row.runLabel}
          </span>
        ),
      },
      {
        key: 'task',
        header: 'Task & Contractor',
        render: (row) => (
          <div className="text-xs">
            <p className="font-semibold text-editorial-blue">{row.result.task_name}</p>
            <p className="text-charcoal/75">
              {row.input.task_type} · {row.input.contractor}
            </p>
          </div>
        ),
      },
      {
        key: 'planned',
        header: 'Planned',
        align: 'right',
        render: (row) => <span className="font-mono text-xs">{row.input.planned_duration}d</span>,
      },
      {
        key: 'predicted',
        header: 'Predicted',
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs font-semibold text-editorial-blue">
            {row.result.predicted_actual_duration.toFixed(1)}d
          </span>
        ),
      },
      {
        key: 'variance',
        header: 'Delay & Risk',
        render: (row) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={riskBadgeVariant(row.result.delay_risk_level)} showDot>
              {row.result.delay_risk_level}
            </Badge>
            <Badge variant={row.varianceDays > 0 ? 'warning' : 'success'}>
              {row.varianceDays > 0 ? `+${row.varianceDays}d` : `${row.varianceDays}d`}
            </Badge>
          </div>
        ),
      },
      {
        key: 'reason',
        header: 'Primary Driver',
        render: (row) => (
          <span className="text-xs text-charcoal/85">{row.result.main_reason.title}</span>
        ),
      },
      {
        key: 'timestamp',
        header: 'Session Time',
        render: (row) => <span className="font-mono text-xs text-charcoal/75">{row.timestamp}</span>,
      },
    ],
    [],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence Engines"
        title="ML Delay Prediction & Analytics"
        description="Estimate construction task actual duration (in days) using the trained XGBoost regression model."
        breadcrumbs={[{ label: 'Delay Prediction' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {lastSyncedAt && (
              <span className="rounded-[8px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] px-2.5 py-1 text-[11px] text-charcoal">
                Synced: {formatIstTime(lastSyncedAt, true)}
              </span>
            )}
            <Badge
              variant={
                services.mlModel === 'Online'
                  ? 'info'
                  : services.mlModel === 'Connecting'
                    ? 'neutral'
                    : services.mlModel === 'Model Not Loaded'
                      ? 'warning'
                      : 'critical'
              }
              showDot
            >
              ML Engine: {services.mlModel}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              isLoading={isSyncing}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={handleCheckBackend}
            >
              Sync Now
            </Button>
          </div>
        }
      />

      {/* Model Target Clarification */}
      <Card variant="sand" padding="sm">
        <div className="flex items-start gap-2.5 text-xs text-charcoal">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-editorial-blue" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-editorial-blue">Explainable Delay Intelligence:</strong>{' '}
            Predicts expected task duration in <strong>days</strong>, highlights evidence-backed
            causes (weather, upstream dependencies, complexity, crew capacity), traces downstream
            task consequences, and recommends targeted preventive actions.
          </p>
        </div>
      </Card>

      {/* Portfolio Task-Wise Delay Intelligence */}
      <WorkspaceTaskDelaysPanel
        status={insightsState.status}
        data={insightsState.data}
        errorMessage={insightsState.error}
        projects={projects}
        selectedProjectCode={insightsProjectCode}
        onProjectChange={(code) => setInsightsProjectCode(code)}
        onRefresh={() => {
          setInsightsState((prev) => ({ ...prev, status: 'loading', error: null }))
          setInsightsNonce((n) => n + 1)
        }}
        onLoadTaskIntoSimulator={handleLoadTaskIntoSimulator}
      />

      {/* Interactive Scenario Simulator + Complete Explanation */}
      <div ref={simulatorRef} className="space-y-6">
        <PredictionForm
          key={simulatorSeedKey}
          isSubmitting={predictionState.status === 'loading'}
          projects={projects}
          externalSeed={simulatorSeed}
          onSubmitPayload={(payload) => void runPrediction(payload)}
        />
        <PredictionResultCard
          status={predictionState.status}
          input={predictionState.input}
          result={predictionState.result}
          errorMessage={predictionState.errorMessage}
          errorStatusCode={predictionState.errorStatusCode}
          onRetry={handleRetryLast}
        />
      </div>

      {/* Live Session Task-Level Comparison (In-Browser Only) */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Task-Level Prediction Comparison (Current Session)</CardTitle>
            <CardDescription>
              Compares live prediction outputs from this browser session against their planned
              durations (all runs are recorded in workspace history).
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="info">Live Session</Badge>
            {sessionRuns.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => setSessionRuns([])}
              >
                Clear Session
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {sessionRuns.length === 0 ? (
            <EmptyState
              title="No Live Predictions in This Session Yet"
              description="Submit at least one prediction above to compare Planned vs. Predicted Actual Duration across tasks."
            />
          ) : (
            <>
              <div
                className="h-[240px] w-full"
                aria-label="Planned versus predicted task duration comparison chart"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={comparisonChartData}
                    margin={{ top: 10, right: 16, left: -10, bottom: 8 }}
                    barGap={6}
                  >
                    <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={CHART_AXIS_TICK}
                      axisLine={{ stroke: CHART_GRID_STROKE }}
                      tickLine={false}
                    />
                    <YAxis
                      unit="d"
                      tick={CHART_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(v) => [`${v ?? 0} days`, undefined]}
                      contentStyle={CHART_TOOLTIP_STYLE}
                      itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                      labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--bx-muted)' }} />
                    <Bar dataKey="Predicted" name="Predicted Actual (days)" fill="#4680ff" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Planned" name="Planned Duration (days)" fill="#04a9f5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <Table
                caption="Current browser session live prediction comparisons"
                columns={historyColumns}
                data={sessionRuns}
                rowKey={(row) => row.id}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Evaluation Metrics & Global SHAP Explainability */}
      <ModelPerformanceAndShap />

      {/* Recent Persisted SQLite ML Runs */}
      {recentDbRuns.length > 0 && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recent Saved Predictions</CardTitle>
              <CardDescription>
                Latest duration prediction runs stored in workspace history.
              </CardDescription>
            </div>
            <Badge variant="info" showDot>
              Saved Records
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {recentDbRuns.slice(0, 6).map((run) => (
                <div
                  key={run.id}
                  className="rounded-sm border border-border-neutral bg-ivory/50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-editorial-blue">{run.task_type}</span>
                    <span className="font-mono font-semibold text-editorial-blue">
                      {Number(run.predicted_duration_days).toFixed(1)}d
                    </span>
                  </div>
                  <p className="mt-0.5 text-charcoal/80">
                    {run.contractor} · Planned {run.planned_duration}d
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-charcoal/65">
                    Saved {formatIstDateTime(run.created_at, true)}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Optional Backend Extensions Note */}
      <Card variant="ivory" padding="sm">
        <div className="flex items-start gap-2.5 text-xs text-charcoal">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-coral" aria-hidden="true" />
          <p>
            <strong className="text-editorial-blue">Prediction History Note:</strong>{' '}
            Summary predictions are saved to workspace history, while per-input feature attribution
            charts display global model drivers unless local explanation details are requested.
          </p>
        </div>
      </Card>
    </div>
  )
}
