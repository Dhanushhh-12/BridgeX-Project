import { useEffect, useMemo, useState } from 'react'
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
import { MODEL_EVALUATION } from '../data/mlModelMetadata'
import {
  ApiClientError,
  getHealth,
  getPlatformAnalytics,
  postPredict,
  toUserErrorMessage,
} from '../services/apiClient'
import type {
  HealthResponse,
  PlatformAnalyticsResponse,
  PredictionRequestPayload,
  PredictionResponse,
} from '../types/api'

interface SessionPredictionRun {
  id: string
  runLabel: string
  timestamp: string
  input: PredictionRequestPayload
  result: PredictionResponse
  varianceDays: number
}

export function DelayPredictionPage() {
  const [healthNonce, setHealthNonce] = useState(0)
  const [analyticsNonce, setAnalyticsNonce] = useState(0)
  const [apiHealth, setApiHealth] = useState<{
    status: 'loading' | 'ready' | 'error'
    data: HealthResponse | null
  }>({ status: 'loading', data: null })
  const [recentDbRuns, setRecentDbRuns] = useState<
    PlatformAnalyticsResponse['recent_predictions']
  >([])

  const [predictionState, setPredictionState] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error'
    input: PredictionRequestPayload | null
    result: PredictionResponse | null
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
    getHealth({ signal: controller.signal, forceRefresh: healthNonce > 0 })
      .then((data) => {
        if (!controller.signal.aborted) setApiHealth({ status: 'ready', data })
      })
      .catch(() => {
        if (!controller.signal.aborted) setApiHealth({ status: 'error', data: null })
      })

    return () => {
      controller.abort()
    }
  }, [healthNonce])

  useEffect(() => {
    const controller = new AbortController()
    getPlatformAnalytics({
      signal: controller.signal,
      forceRefresh: healthNonce > 0 || analyticsNonce > 0,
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
  }, [healthNonce, analyticsNonce])

  async function runPrediction(payload: PredictionRequestPayload) {
    setPredictionState({
      status: 'loading',
      input: payload,
      result: null,
      errorMessage: null,
      errorStatusCode: null,
    })

    try {
      const response = await postPredict(payload)
      const varianceDays = Number((response.predicted_value - payload.planned_duration).toFixed(1))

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
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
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
        'Unable to generate prediction right now. Please try again.',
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
    setApiHealth((prev) => ({ ...prev, status: 'loading' }))
    setHealthNonce((n) => n + 1)
  }

  const comparisonChartData = useMemo(
    () =>
      [...sessionRuns].reverse().map((run) => ({
        name: `${run.runLabel} (${run.input.task_type.split(' ')[0]})`,
        Planned: run.input.planned_duration,
        Predicted: run.result.predicted_value,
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
            <p className="font-semibold text-editorial-blue">{row.input.task_type}</p>
            <p className="text-charcoal/75">{row.input.contractor}</p>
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
        header: 'Predicted Actual',
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs font-semibold text-editorial-blue">
            {row.result.predicted_value.toFixed(1)}d
          </span>
        ),
      },
      {
        key: 'variance',
        header: 'Overrun Indicator',
        render: (row) => (
          <Badge variant={row.varianceDays > 0 ? 'warning' : 'success'}>
            {row.varianceDays > 0 ? `+${row.varianceDays}d over plan` : `${row.varianceDays}d`}
          </Badge>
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
            {apiHealth.status === 'ready' && apiHealth.data ? (
              <Badge
                variant={
                  apiHealth.data.status === 'healthy' && apiHealth.data.ml_model !== 'unavailable'
                    ? 'info'
                    : 'critical'
                }
                showDot
              >
                {apiHealth.data.ml_model === 'unavailable'
                  ? 'SERVICE UNAVAILABLE (ML)'
                  : `LIVE API DATA · API ${apiHealth.data.version}`}
              </Badge>
            ) : apiHealth.status === 'error' ? (
              <Badge variant="critical" showDot>
                SERVICE UNAVAILABLE
              </Badge>
            ) : (
              <Badge variant="neutral">Checking API...</Badge>
            )}
            <Button
              size="sm"
              variant="outline"
              isLoading={apiHealth.status === 'loading'}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={handleCheckBackend}
            >
              Check Backend
            </Button>
          </div>
        }
      />

      {/* Model Target Clarification */}
      <Card variant="sand" padding="sm">
        <div className="flex items-start gap-2.5 text-xs text-charcoal">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-editorial-blue" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-editorial-blue">Model Scope Clarification:</strong>{' '}
            The duration model estimates total{' '}
            <code>{MODEL_EVALUATION.targetVariable}</code> in <strong>days</strong> across 7 task
            features. It does not output delay probability percentages or calendar completion
            dates. Positive differences above planned duration indicate potential schedule overrun.
          </p>
        </div>
      </Card>

      {/* Main Form + Live Prediction Result */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <PredictionForm
            isSubmitting={predictionState.status === 'loading'}
            onSubmitPayload={(payload) => void runPrediction(payload)}
          />
        </div>
        <div className="xl:col-span-5">
          <PredictionResultCard
            status={predictionState.status}
            input={predictionState.input}
            result={predictionState.result}
            errorMessage={predictionState.errorMessage}
            errorStatusCode={predictionState.errorStatusCode}
            onRetry={handleRetryLast}
          />
        </div>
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
            <Badge variant="info">LIVE API DATA</Badge>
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
              DATABASE DATA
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
                    {new Date(run.created_at).toLocaleString()}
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
