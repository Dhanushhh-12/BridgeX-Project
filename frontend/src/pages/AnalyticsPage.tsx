import { useEffect, useMemo, useRef, useState } from 'react'
import { Calendar, Download, Info, Printer, RefreshCw } from 'lucide-react'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useGsapScrollSections } from '../lib/motion'
import {
  MlAndConstructionCharts,
  ProjectPortfolioCharts,
  WeatherAndCvAnalyticsSection,
} from '../components/analytics'
import { PageHeader } from '../components/layout'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  Select,
} from '../components/ui'
import {
  CSV_CONTRACTOR_ANALYTICS,
  HELD_OUT_ML_SAMPLES,
  SAVED_CV_REPORTS,
} from '../data/analyticsDataset'
import { MODEL_EVALUATION } from '../data/mlModelMetadata'
import {
  getBackendProjects,
  getBackendTasks,
  getPlatformAnalytics,
  getWeather,
  invalidateApiCache,
  postPredict,
  toUserErrorMessage,
} from '../services/apiClient'
import { usePlatformSync } from '../context/usePlatformSync'
import { formatIstIsoDateKey, formatIstTime } from '../utils/dateTime'
import type {
  BackendTaskRecord,
  ManagedProjectRecord,
  PlatformAnalyticsResponse,
  PredictionRequestPayload,
  PredictionResponse,
  WeatherResponse,
} from '../types/api'
import { downloadAnalyticsCsv, type CsvExportRow } from '../utils/exportAnalyticsCsv'

const PERIOD_OPTIONS = [
  { value: 'all', label: 'All Reporting Periods' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '14d', label: 'Last 14 Days' },
  { value: '30d', label: 'Last 30 Days' },
]

const DEFAULT_ANALYTICS_SITE = {
  label: 'Hyderabad Site (Default)',
  latitude: 17.385,
  longitude: 78.4867,
}

export function AnalyticsPage() {
  const { services, coreHealthy, lastSyncedAt, synchronizedNowMs, syncVersion, syncNow, reportWeatherLiveStatus } =
    usePlatformSync()
  const analyticsPageRef = useRef<HTMLDivElement | null>(null)
  const reduceMotion = useReducedMotion()
  useGsapScrollSections(analyticsPageRef, '.bx-scroll-section', reduceMotion)

  const [selectedProjectCode, setSelectedProjectCode] = useState('all')
  const [selectedPeriod, setSelectedPeriod] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [refreshNonce, setRefreshNonce] = useState(0)

  const [dbState, setDbState] = useState<{
    status: 'loading' | 'ready' | 'error'
    projects: ManagedProjectRecord[]
    tasks: BackendTaskRecord[]
    analytics: PlatformAnalyticsResponse | null
    error: string | null
  }>({ status: 'loading', projects: [], tasks: [], analytics: null, error: null })

  const [weatherState, setWeatherState] = useState<{
    status: 'loading' | 'ready' | 'error'
    data: WeatherResponse | null
    error: string | null
  }>({ status: 'loading', data: null, error: null })

  const [mlProbeState, setMlProbeState] = useState<{
    status: 'loading' | 'ready' | 'error' | 'empty'
    input: PredictionRequestPayload | null
    data: PredictionResponse | null
  }>({ status: 'loading', input: null, data: null })

  const mlCacheRef = useRef<Map<string, PredictionResponse>>(new Map())

  useEffect(() => {
    const controller = new AbortController()
    const force = refreshNonce > 0 || syncVersion > 0

    Promise.all([
      getBackendProjects({ signal: controller.signal, forceRefresh: force }),
      getBackendTasks(200, 0, { signal: controller.signal, forceRefresh: force }),
      getPlatformAnalytics({ signal: controller.signal, forceRefresh: force }),
    ])
      .then(([projRes, taskRes, analyticsRes]) => {
        if (!controller.signal.aborted) {
          setDbState({
            status: 'ready',
            projects: projRes.projects,
            tasks: taskRes.tasks,
            analytics: analyticsRes,
            error: null,
          })
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setDbState({
            status: 'error',
            projects: [],
            tasks: [],
            analytics: null,
            error: toUserErrorMessage(
              err,
              'Unable to load workspace analytics right now. Please try again.',
            ),
          })
        }
      })

    return () => {
      controller.abort()
    }
  }, [refreshNonce, syncVersion])

  const filteredTasks = useMemo(() => {
    return dbState.tasks.filter((t) => {
      const matchProject =
        selectedProjectCode === 'all' || t.project_code === selectedProjectCode
      const matchPeriod = selectedPeriod === 'all' || t.reporting_period === selectedPeriod
      return matchProject && matchPeriod
    })
  }, [dbState.tasks, selectedPeriod, selectedProjectCode])

  const filteredProjects = useMemo(() => {
    const taskProjCodes = new Set(filteredTasks.map((t) => t.project_code))
    return dbState.projects.filter((p) => {
      const matchProj =
        selectedProjectCode === 'all' || p.project_code === selectedProjectCode
      const matchPeriod = selectedPeriod === 'all' || taskProjCodes.has(p.project_code)
      const matchFrom = !dateFrom || (p.start_date && p.start_date >= dateFrom)
      const matchTo = !dateTo || (p.start_date && p.start_date <= dateTo)
      return matchProj && matchPeriod && matchFrom && matchTo
    })
  }, [dateFrom, dateTo, dbState.projects, filteredTasks, selectedPeriod, selectedProjectCode])

  const weatherTarget = useMemo(() => {
    const withCoords = filteredProjects.find(
      (p) => p.latitude !== null && p.longitude !== null,
    )
    if (withCoords && withCoords.latitude !== null && withCoords.longitude !== null) {
      return {
        label:
          selectedProjectCode === 'all'
            ? `${withCoords.name} (Workspace Default)`
            : `${withCoords.name} (${withCoords.location})`,
        latitude: withCoords.latitude,
        longitude: withCoords.longitude,
      }
    }
    return DEFAULT_ANALYTICS_SITE
  }, [filteredProjects, selectedProjectCode])

  const weatherDays = selectedPeriod === '7d' ? 7 : 14

  const benchmarkPayload: PredictionRequestPayload | null = useMemo(() => {
    const pickedTask = filteredTasks[0] ?? dbState.tasks[0]
    if (!pickedTask) return null
    return {
      task_type: pickedTask.category,
      contractor: pickedTask.contractor,
      planned_duration: pickedTask.planned_duration_days,
      crew_size: pickedTask.crew_size,
      material_cost: pickedTask.material_cost,
      weather_risk: pickedTask.weather_risk,
      complexity_level: pickedTask.complexity_level,
    }
  }, [dbState.tasks, filteredTasks])

  const benchmarkKey = benchmarkPayload ? JSON.stringify(benchmarkPayload) : null

  useEffect(() => {
    const controller = new AbortController()
    let settled = false
    const loadingTimer = window.setTimeout(() => {
      if (!settled && !controller.signal.aborted) {
        setWeatherState((prev) => ({ ...prev, status: 'loading', error: null }))
      }
    }, 60)

    getWeather(
      {
        latitude: weatherTarget.latitude,
        longitude: weatherTarget.longitude,
        days: weatherDays,
        thresholdMm: 5.0,
      },
      { signal: controller.signal, forceRefresh: refreshNonce > 0 || syncVersion > 0 },
    )
      .then((data) => {
        settled = true
        window.clearTimeout(loadingTimer)
        if (!controller.signal.aborted) {
          setWeatherState({ status: 'ready', data, error: null })
          reportWeatherLiveStatus(true)
        }
      })
      .catch((err) => {
        settled = true
        window.clearTimeout(loadingTimer)
        if (!controller.signal.aborted) {
          setWeatherState({
            status: 'error',
            data: null,
            error: toUserErrorMessage(err, 'Weather information could not be retrieved.'),
          })
          reportWeatherLiveStatus(false)
        }
      })
    return () => {
      settled = true
      window.clearTimeout(loadingTimer)
      controller.abort()
    }
  }, [refreshNonce, reportWeatherLiveStatus, syncVersion, weatherDays, weatherTarget.latitude, weatherTarget.longitude])

  useEffect(() => {
    const controller = new AbortController()
    if (dbState.status === 'loading') {
      return () => {
        controller.abort()
      }
    }
    if (!benchmarkPayload || !benchmarkKey) {
      Promise.resolve().then(() => {
        if (!controller.signal.aborted) setMlProbeState({ status: 'empty', input: null, data: null })
      })
      return () => {
        controller.abort()
      }
    }

    const cached = mlCacheRef.current.get(benchmarkKey)
    if (cached) {
      Promise.resolve().then(() => {
        if (!controller.signal.aborted) {
          setMlProbeState({ status: 'ready', input: benchmarkPayload, data: cached })
        }
      })
      return () => {
        controller.abort()
      }
    }

    let settled = false
    const loadingTimer = window.setTimeout(() => {
      if (!settled && !controller.signal.aborted) {
        setMlProbeState((prev) => ({ ...prev, status: 'loading' }))
      }
    }, 60)

    postPredict(benchmarkPayload, { signal: controller.signal })
      .then((data) => {
        settled = true
        window.clearTimeout(loadingTimer)
        if (!controller.signal.aborted) {
          mlCacheRef.current.set(benchmarkKey, data)
          setMlProbeState({ status: 'ready', input: benchmarkPayload, data })
        }
      })
      .catch(() => {
        settled = true
        window.clearTimeout(loadingTimer)
        if (!controller.signal.aborted) {
          setMlProbeState({ status: 'error', input: benchmarkPayload, data: null })
        }
      })
    return () => {
      settled = true
      window.clearTimeout(loadingTimer)
      controller.abort()
    }
  }, [benchmarkKey, benchmarkPayload, dbState.status, refreshNonce])

  function handleRefreshAll() {
    invalidateApiCache()
    mlCacheRef.current.clear()
    void syncNow({ probeWeather: true, bumpDataVersion: true })
    setDbState((prev) => ({ ...prev, status: 'loading', error: null }))
    setWeatherState((prev) => ({ ...prev, status: 'loading', error: null }))
    setMlProbeState((prev) => ({ ...prev, status: 'loading' }))
    setRefreshNonce((n) => n + 1)
  }

  function handleResetFilters() {
    setSelectedProjectCode('all')
    setSelectedPeriod('all')
    setDateFrom('')
    setDateTo('')
  }

  function handleExportCsv() {
    const rows: CsvExportRow[] = []

    filteredProjects.forEach((p) => {
      rows.push({
        section: 'Project Analytics',
        dataSource: p.is_demo_reference ? 'Sample Project' : 'Saved Records',
        itemLabel: `${p.project_code} ${p.name}`,
        metricName: 'Actual vs Planned Progress (%)',
        value: `${p.actual_progress_pct}% vs ${p.planned_progress_pct}%`,
        notes: `Status: ${p.status}; Start: ${p.start_date || 'N/A'}`,
      })
    })

    filteredTasks.forEach((t) => {
      rows.push({
        section: 'Task Analytics',
        dataSource: t.is_demo_reference ? 'Sample Project' : 'Saved Records',
        itemLabel: `${t.task_code} ${t.task_name}`,
        metricName: 'Current Progress (%) / Duration (days)',
        value: `${t.actual_progress_pct}% / Plan ${t.planned_duration_days}d`,
        notes: `Status: ${t.status}; Contractor: ${t.contractor}`,
      })
    })

    rows.push(
      {
        section: 'ML Evaluation',
        dataSource: 'Prediction Engine',
        itemLabel: MODEL_EVALUATION.algorithm,
        metricName: 'MAE (days)',
        value: MODEL_EVALUATION.metrics.maeDays,
        notes: `${MODEL_EVALUATION.testRecords} held-out test records`,
      },
      {
        section: 'ML Evaluation',
        dataSource: 'Prediction Engine',
        itemLabel: MODEL_EVALUATION.algorithm,
        metricName: 'RMSE (days)',
        value: MODEL_EVALUATION.metrics.rmseDays,
        notes: 'Task duration target',
      },
      {
        section: 'ML Evaluation',
        dataSource: 'Prediction Engine',
        itemLabel: MODEL_EVALUATION.algorithm,
        metricName: 'R2 Score',
        value: MODEL_EVALUATION.metrics.r2Score,
        notes: `${MODEL_EVALUATION.metrics.r2Percent}% test variance explained`,
      },
    )

    HELD_OUT_ML_SAMPLES.forEach((s) => {
      rows.push({
        section: 'ML Held-Out Sample',
        dataSource: 'Prediction Engine',
        itemLabel: `Task #${s.taskId} (${s.taskType})`,
        metricName: 'Predicted vs Recorded Actual (days)',
        value: `${s.predictedActualDays}d vs ${s.recordedActualDays}d`,
        notes: `Error: ${s.errorDays}d`,
      })
    })

    CSV_CONTRACTOR_ANALYTICS.forEach((c) => {
      rows.push({
        section: 'Contractor Analytics',
        dataSource: 'Historical Benchmark',
        itemLabel: c.contractor,
        metricName: 'Tasks / Mean Planned / Mean Actual / Overrun',
        value: `${c.taskCount} tasks | ${c.meanPlannedDays}d -> ${c.meanActualDays}d (+${c.meanOverrunDays}d)`,
        notes: '6,000-task historical baseline',
      })
    })

    if (weatherState.status === 'ready' && weatherState.data) {
      weatherState.data.daily_forecast.forEach((d) => {
        rows.push({
          section: 'Weather Analytics',
          dataSource: 'Weather Service',
          itemLabel: `${weatherTarget.label} (${d.date})`,
          metricName: 'Daily Rainfall (mm)',
          value: d.rainfall_mm,
          notes: d.is_rainy ? 'Rainy (>= threshold)' : 'Dry window',
        })
      })
    }

    SAVED_CV_REPORTS.forEach((cv) => {
      rows.push({
        section: 'Computer Vision Archive',
        dataSource: 'Inspection Archive',
        itemLabel: cv.reportName,
        metricName: 'Image Diff % / Semantic Shift %',
        value: `${cv.imageDiffScorePct}% / ${cv.semanticRegionChangePct}%`,
        notes: `${cv.validationStatus}; ${cv.visibleChangesSummary}`,
      })
    })

    const dateTag = formatIstIsoDateKey(synchronizedNowMs)
    downloadAnalyticsCsv(rows, `bridgex-analytics-${dateTag}.csv`)
  }

  const projectOptions = useMemo(
    () => [
      { value: 'all', label: `All Projects (${dbState.projects.length})` },
      ...dbState.projects.map((p) => ({
        value: p.project_code,
        label: `${p.project_code} · ${p.name}`,
      })),
    ],
    [dbState.projects],
  )

  const avgProjectProgress = useMemo(() => {
    if (filteredProjects.length === 0) return null
    return (
      filteredProjects.reduce((sum, p) => sum + p.actual_progress_pct, 0) / filteredProjects.length
    )
  }, [filteredProjects])

  const hasFilters =
    selectedProjectCode !== 'all' || selectedPeriod !== 'all' || Boolean(dateFrom) || Boolean(dateTo)

  return (
    <div ref={analyticsPageRef} className="space-y-6">
      <PageHeader
        eyebrow="Governance & Intelligence"
        title="Advanced Analytics & Insights"
        description="Portfolio rollups, forecast accuracy, contractor baselines, site weather trends, and visual inspection analytics."
        breadcrumbs={[{ label: 'Analytics' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] px-2.5 py-1.5 text-xs text-charcoal backdrop-blur-xs">
              <Calendar className="h-3.5 w-3.5 text-editorial-blue" aria-hidden="true" />
              {lastSyncedAt
                ? `Synced: ${formatIstTime(lastSyncedAt, true)}`
                : `Time: ${formatIstTime(synchronizedNowMs, true)}`}
            </span>
            <Badge
              variant={
                services.backend === 'Offline'
                  ? 'critical'
                  : !coreHealthy
                    ? 'warning'
                    : services.backend === 'Connecting'
                      ? 'neutral'
                      : 'success'
              }
              showDot
            >
              {services.backend === 'Connecting'
                ? 'Connecting...'
                : coreHealthy
                  ? 'Online'
                  : services.backend}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={handleRefreshAll}
            >
              Refresh
            </Button>
            <Button
              size="sm"
              variant="outline"
              leftIcon={<Printer className="h-3.5 w-3.5" />}
              onClick={() => window.print()}
            >
              Print / PDF
            </Button>
            <Button
              size="sm"
              variant="primary"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              onClick={handleExportCsv}
            >
              Export CSV
            </Button>
          </div>
        }
      />

      {/* Portfolio Analytics Summary Bar */}
      <Card variant="sand" padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-charcoal">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-editorial-blue" aria-hidden="true" />
            <p>
              <strong className="text-editorial-blue">Analytics Overview:</strong> Charts combine
              saved project records, live weather and duration forecasts, and historical benchmark
              datasets.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="info">Live Forecasts</Badge>
            <Badge variant={dbState.status === 'error' ? 'critical' : 'info'}>
              {dbState.status === 'error'
                ? 'Offline'
                : `Portfolio (${dbState.analytics ? `${dbState.analytics.database_counts.projects} Projects · ${dbState.analytics.database_counts.tasks} Tasks` : 'Loading...'})`}
            </Badge>
            <Badge variant="info">Model R² 0.9744</Badge>
            <Badge variant="neutral">
              Benchmark ({dbState.analytics ? dbState.analytics.csv_dataset.total_csv_rows.toLocaleString() : '6,000'} tasks)
            </Badge>
          </div>
        </div>
      </Card>

      {dbState.status === 'error' && (
        <ErrorState
          compact
          title="Analytics Unavailable"
          message={dbState.error ?? 'Unable to load workspace analytics right now. Please try again.'}
          action={
            <Button size="sm" variant="outline" onClick={handleRefreshAll}>
              Retry
            </Button>
          }
        />
      )}

      {/* Filters Toolbar */}
      <Card padding="sm" className="print:hidden">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <Select
            label="Project Filter"
            options={projectOptions}
            value={selectedProjectCode}
            onChange={(e) => setSelectedProjectCode(e.target.value)}
          />
          <Select
            label="Task Reporting Period"
            options={PERIOD_OPTIONS}
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
          />
          <Input
            label="Project Start From"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
          <Input
            label="Project Start To"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
          <div className="flex justify-end">
            <Button variant="outline" size="md" disabled={!hasFilters} onClick={handleResetFilters}>
              Reset Filters
            </Button>
          </div>
        </div>
      </Card>

      {/* Executive Analytics KPI Summary */}
      <section aria-label="Executive Analytics Summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="bx-label">Portfolio Projects</span>
            <Badge variant={dbState.status === 'error' ? 'critical' : 'info'}>
              {dbState.status === 'error' ? 'Offline' : 'Saved Records'}
            </Badge>
          </div>
          <p className="mt-2 text-2xl font-semibold text-editorial-blue bx-tabular">
            {dbState.status === 'error' ? 'Unavailable' : filteredProjects.length}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal/75">
            Avg Progress: {avgProjectProgress !== null ? `${avgProjectProgress.toFixed(1)}%` : '—'}
          </p>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="bx-label">Model Accuracy (R² / MAE)</span>
            <Badge variant="info">Validated</Badge>
          </div>
          <p className="mt-2 text-2xl font-semibold text-editorial-blue bx-tabular">
            {MODEL_EVALUATION.metrics.r2Score.toFixed(4)}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal/75">
            MAE {MODEL_EVALUATION.metrics.maeDays}d · RMSE {MODEL_EVALUATION.metrics.rmseDays}d
          </p>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="bx-label">Historical Contractor Tasks</span>
            <Badge variant="neutral">Benchmark</Badge>
          </div>
          <p className="mt-2 text-2xl font-semibold text-editorial-blue bx-tabular">
            {dbState.analytics
              ? dbState.analytics.csv_dataset.total_csv_rows.toLocaleString()
              : MODEL_EVALUATION.totalRecords.toLocaleString()}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal/75">
            Across 5 contractors &amp; 8 task stages
          </p>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="bx-label">Site Vision Analyses</span>
            <Badge variant={dbState.status === 'error' ? 'critical' : 'info'}>
              {dbState.status === 'error' ? 'Offline' : 'Saved Records'}
            </Badge>
          </div>
          <p className="mt-2 text-2xl font-semibold text-editorial-blue bx-tabular">
            {dbState.analytics ? dbState.analytics.database_counts.cv_analyses_logged : SAVED_CV_REPORTS.length}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal/75">
            All pending engineer verification
          </p>
        </Card>
      </section>

      {/* Section 3: Project & Task Donut + Bar Charts */}
      <div className="bx-scroll-section">
        <ProjectPortfolioCharts
          projects={filteredProjects}
          tasks={filteredTasks}
          reduceMotion={reduceMotion}
        />
      </div>

      {/* Section 4 & 5: ML Model Analytics & Synthetic Construction/Contractor Analytics */}
      <div className="bx-scroll-section">
        <MlAndConstructionCharts
          liveBenchmarkInput={mlProbeState.input}
          liveBenchmarkResult={mlProbeState.data}
          liveBenchmarkStatus={mlProbeState.status}
          reduceMotion={reduceMotion}
        />
      </div>

      {/* Section 6 & 7: Weather Trends & Computer Vision Comparison Analytics */}
      <div className="bx-scroll-section">
        <WeatherAndCvAnalyticsSection
          siteLabel={weatherTarget.label}
          weatherStatus={weatherState.status}
          weather={weatherState.data}
          weatherError={weatherState.error}
          onRetryWeather={handleRefreshAll}
          reduceMotion={reduceMotion}
        />
      </div>

      {/* Workspace Activity Summary */}
      {dbState.analytics && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Workspace Activity Summary</CardTitle>
              <CardDescription>
                Current counts across tracked construction tasks, forecasts, and inspections.
              </CardDescription>
            </div>
            <Badge variant="info" showDot>
              Saved Records
            </Badge>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
              <p className="bx-label">Tasks (Completed / Delayed)</p>
              <p className="mt-1 text-base font-semibold text-editorial-blue bx-tabular">
                {dbState.analytics.database_counts.tasks} ({dbState.analytics.database_counts.completed_tasks} done /{' '}
                {dbState.analytics.database_counts.delayed_tasks} delayed)
              </p>
            </div>
            <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
              <p className="bx-label">Duration Forecasts Run</p>
              <p className="mt-1 text-base font-semibold text-editorial-blue bx-tabular">
                {dbState.analytics.database_counts.ml_predictions_logged}
              </p>
            </div>
            <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
              <p className="bx-label">Weather Checks</p>
              <p className="mt-1 text-base font-semibold text-editorial-blue bx-tabular">
                {dbState.analytics.database_counts.weather_forecasts_logged}
              </p>
            </div>
            <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
              <p className="bx-label">Site Inspections</p>
              <p className="mt-1 text-base font-semibold text-editorial-blue bx-tabular">
                {dbState.analytics.database_counts.cv_analyses_logged}
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
