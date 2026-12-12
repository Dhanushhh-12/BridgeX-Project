import { useEffect, useMemo, useRef, useState } from 'react'
import { Calendar, CheckCircle2, Database, Info, RefreshCw, WifiOff } from 'lucide-react'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useGsapScrollSections } from '../lib/motion'
import {
  ConstructionProgressChart,
  DelayPredictionSummary,
  KpiSummaryGrid,
  WeatherRiskCard,
  type BenchmarkPredictionItem,
} from '../components/dashboard'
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
  Select,
  Table,
  type TableColumn,
} from '../components/ui'
import {
  getHealth,
  getPlatformAnalytics,
  getSystemInfo,
  getWeather,
  invalidateApiCache,
  postPredict,
  toUserErrorMessage,
} from '../services/apiClient'
import type {
  ActivityEventRecord,
  AnalyticsProjectSummary,
  HealthResponse,
  PlatformAnalyticsResponse,
  PredictionResponse,
  SystemInfoResponse,
  WeatherResponse,
} from '../types/api'

const DEFAULT_COORDS = { label: 'Hyderabad Site (Default)', latitude: 17.385, longitude: 78.4867 }

const PERIOD_OPTIONS = [
  { value: 'all', label: 'All Periods (14d Weather)' },
  { value: '7d', label: 'Last 7 Days (7d Weather)' },
  { value: '14d', label: 'Last 14 Days (14d Weather)' },
  { value: '30d', label: 'Last 30 Days (14d Weather)' },
]

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'Active', label: 'Active' },
  { value: 'At Risk', label: 'At Risk' },
  { value: 'Completed', label: 'Completed' },
]

export function ExecutiveOverviewPage() {
  const pageRef = useRef<HTMLDivElement | null>(null)
  const reducedMotion = useReducedMotion()
  useGsapScrollSections(pageRef, '.bx-scroll-section', reducedMotion)

  const [selectedProjectId, setSelectedProjectId] = useState<string>('all')
  const [selectedPeriod, setSelectedPeriod] = useState<string>('all')
  const [selectedStatus, setSelectedStatus] = useState<string>('all')
  const [refreshToken, setRefreshToken] = useState<number>(0)

  const [weatherNonce, setWeatherNonce] = useState<number>(0)
  const [mlNonce, setMlNonce] = useState<number>(0)

  // Live Backend & Service Status State (/health & /system-info?probe_weather=true)
  const [healthState, setHealthState] = useState<{
    status: 'loading' | 'ready' | 'error'
    health: HealthResponse | null
    system: SystemInfoResponse | null
    error: string | null
  }>({ status: 'loading', health: null, system: null, error: null })

  // Persisted SQLite Portfolio & Telemetry State (GET /api/v1/analytics)
  const [analyticsState, setAnalyticsState] = useState<{
    status: 'loading' | 'ready' | 'error'
    data: PlatformAnalyticsResponse | null
    error: string | null
  }>({ status: 'loading', data: null, error: null })

  // Live Weather State (/weather)
  const [weatherState, setWeatherState] = useState<{
    status: 'loading' | 'ready' | 'error'
    data: WeatherResponse | null
    error: string | null
  }>({ status: 'loading', data: null, error: null })

  // Live ML Predictions State (/predict)
  const [mlState, setMlState] = useState<{
    status: 'loading' | 'ready' | 'error' | 'empty'
    items: BenchmarkPredictionItem[]
    error: string | null
  }>({ status: 'loading', items: [], error: null })

  const [lastRefreshed, setLastRefreshed] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  )

  const persistedProjects: AnalyticsProjectSummary[] = useMemo(
    () => analyticsState.data?.projects ?? [],
    [analyticsState.data],
  )

  const filteredProjects = useMemo(() => {
    return persistedProjects.filter((proj) => {
      const matchProject =
        selectedProjectId === 'all' || proj.project_code === selectedProjectId
      const matchPeriod =
        selectedPeriod === 'all' || proj.reporting_period === selectedPeriod
      const matchStatus = selectedStatus === 'all' || proj.status === selectedStatus
      return matchProject && matchPeriod && matchStatus
    })
  }, [persistedProjects, selectedPeriod, selectedProjectId, selectedStatus])

  const filteredActivities = useMemo(() => {
    const events = analyticsState.data?.recent_activity_events ?? []
    if (selectedProjectId === 'all') return events.slice(0, 12)
    return events
      .filter((ev) => !ev.project_code || ev.project_code === selectedProjectId)
      .slice(0, 12)
  }, [analyticsState.data, selectedProjectId])

  const weatherTarget = useMemo(() => {
    if (selectedProjectId !== 'all') {
      const found = persistedProjects.find((p) => p.project_code === selectedProjectId)
      if (found && found.latitude !== null && found.longitude !== null) {
        return {
          label: `${found.name} (${found.latitude.toFixed(2)}, ${found.longitude.toFixed(2)})`,
          latitude: found.latitude,
          longitude: found.longitude,
        }
      }
    }
    return DEFAULT_COORDS
  }, [persistedProjects, selectedProjectId])

  const weatherDays = selectedPeriod === '7d' ? 7 : 14

  const mlCacheRef = useRef<Map<string, PredictionResponse>>(new Map())

  useEffect(() => {
    const controller = new AbortController()
    const force = refreshToken > 0
    Promise.all([
      getHealth({ signal: controller.signal, forceRefresh: force }),
      getSystemInfo(false, { signal: controller.signal, forceRefresh: force }),
    ])
      .then(([health, system]) => {
        if (!controller.signal.aborted) {
          setHealthState({ status: 'ready', health, system, error: null })
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setHealthState({
          status: 'error',
          health: null,
          system: null,
          error: toUserErrorMessage(
            err,
            'Platform health status is temporarily unavailable.',
          ),
        })
      })

    getPlatformAnalytics({ signal: controller.signal, forceRefresh: force })
      .then((data) => {
        if (!controller.signal.aborted) {
          setAnalyticsState({ status: 'ready', data, error: null })
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setAnalyticsState({
          status: 'error',
          data: null,
          error: toUserErrorMessage(
            err,
            'Unable to load workspace analytics. Please try again.',
          ),
        })
      })

    return () => {
      controller.abort()
    }
  }, [refreshToken])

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
      { signal: controller.signal, forceRefresh: refreshToken > 0 || weatherNonce > 0 },
    )
      .then((data) => {
        settled = true
        window.clearTimeout(loadingTimer)
        if (!controller.signal.aborted) {
          setWeatherState({ status: 'ready', data, error: null })
        }
      })
      .catch((err) => {
        settled = true
        window.clearTimeout(loadingTimer)
        if (controller.signal.aborted) return
        setWeatherState({
          status: 'error',
          data: null,
          error: toUserErrorMessage(
            err,
            'Weather information could not be retrieved right now.',
          ),
        })
      })
    return () => {
      settled = true
      window.clearTimeout(loadingTimer)
      controller.abort()
    }
  }, [weatherDays, weatherTarget.latitude, weatherTarget.longitude, refreshToken, weatherNonce])

  const projectsWithTasks = useMemo(
    () => filteredProjects.filter((p) => p.benchmark_task !== null),
    [filteredProjects],
  )

  useEffect(() => {
    const controller = new AbortController()
    if (analyticsState.status === 'loading') {
      return () => {
        controller.abort()
      }
    }
    if (projectsWithTasks.length === 0) {
      Promise.resolve().then(() => {
        if (!controller.signal.aborted) {
          setMlState({ status: 'empty', items: [], error: null })
        }
      })
      return () => {
        controller.abort()
      }
    }

    const allCached = projectsWithTasks.every((proj) => {
      const cacheKey = `${proj.project_code}:${JSON.stringify(proj.benchmark_task!)}`
      return mlCacheRef.current.has(cacheKey)
    })

    if (allCached) {
      const resolved = projectsWithTasks.map((proj) => {
        const input = proj.benchmark_task!
        const cacheKey = `${proj.project_code}:${JSON.stringify(input)}`
        return {
          projectId: proj.project_code,
          projectName: proj.name,
          input,
          result: mlCacheRef.current.get(cacheKey)!,
        }
      })
      Promise.resolve().then(() => {
        if (!controller.signal.aborted) {
          setMlState({ status: 'ready', items: resolved, error: null })
        }
      })
      return () => {
        controller.abort()
      }
    }

    let settled = false
    const loadingTimer = window.setTimeout(() => {
      if (!settled && !controller.signal.aborted) {
        setMlState((prev) => ({ ...prev, status: 'loading', error: null }))
      }
    }, 60)

    Promise.all(
      projectsWithTasks.map(async (proj) => {
        const input = proj.benchmark_task!
        const cacheKey = `${proj.project_code}:${JSON.stringify(input)}`
        const cached = mlCacheRef.current.get(cacheKey)
        const result = cached ?? (await postPredict(input, { signal: controller.signal }))
        if (!cached) {
          mlCacheRef.current.set(cacheKey, result)
        }
        return {
          projectId: proj.project_code,
          projectName: proj.name,
          input,
          result,
        }
      }),
    )
      .then((results) => {
        settled = true
        window.clearTimeout(loadingTimer)
        if (!controller.signal.aborted) {
          setMlState({ status: 'ready', items: results, error: null })
        }
      })
      .catch((err) => {
        settled = true
        window.clearTimeout(loadingTimer)
        if (controller.signal.aborted) return
        setMlState({
          status: 'error',
          items: [],
          error: toUserErrorMessage(
            err,
            'AI prediction service is temporarily unavailable.',
          ),
        })
      })
    return () => {
      settled = true
      window.clearTimeout(loadingTimer)
      controller.abort()
    }
  }, [analyticsState.status, projectsWithTasks, refreshToken, mlNonce])

  function handleRetryWeather() {
    setWeatherState((prev) => ({ ...prev, status: 'loading', error: null }))
    setWeatherNonce((prev) => prev + 1)
  }

  function handleRetryMl() {
    mlCacheRef.current.clear()
    setMlState((prev) => ({ ...prev, status: 'loading', error: null }))
    setMlNonce((prev) => prev + 1)
  }

  function handleRefreshAll() {
    invalidateApiCache()
    mlCacheRef.current.clear()
    setHealthState((prev) => ({ ...prev, status: 'loading', error: null }))
    setAnalyticsState((prev) => ({ ...prev, status: 'loading', error: null }))
    setWeatherState((prev) => ({ ...prev, status: 'loading', error: null }))
    setMlState((prev) => ({ ...prev, status: 'loading', error: null }))
    setLastRefreshed(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    )
    setRefreshToken((prev) => prev + 1)
  }

  function handleProjectFilterChange(nextId: string) {
    setSelectedProjectId(nextId)
  }

  function handlePeriodFilterChange(nextPeriod: string) {
    setSelectedPeriod(nextPeriod)
  }

  function handleStatusFilterChange(nextStatus: string) {
    setSelectedStatus(nextStatus)
  }

  function handleResetFilters() {
    setSelectedProjectId('all')
    setSelectedPeriod('all')
    setSelectedStatus('all')
  }

  const kpiMetrics = useMemo(() => {
    const total = filteredProjects.length
    const active = filteredProjects.filter((p) => p.status === 'Active').length
    const atRisk = filteredProjects.filter((p) => p.status === 'At Risk').length
    const completed = filteredProjects.filter((p) => p.status === 'Completed').length
    const avgProgress =
      total > 0
        ? Number(
          (
            filteredProjects.reduce((sum, p) => sum + p.calculated_actual_pct, 0) / total
          ).toFixed(1),
        )
        : null
    const avgMlDuration =
      mlState.status === 'ready' && mlState.items.length > 0
        ? mlState.items.reduce((sum, item) => sum + item.result.predicted_value, 0) /
        mlState.items.length
        : null
    const seededReferenceOnly =
      total > 0 && filteredProjects.every((p) => p.is_demo_reference)

    return { total, active, atRisk, completed, avgProgress, avgMlDuration, seededReferenceOnly }
  }, [filteredProjects, mlState.items, mlState.status])

  const projectSelectOptions = useMemo(
    () => [
      { value: 'all', label: `All Projects (${persistedProjects.length})` },
      ...persistedProjects.map((p) => ({
        value: p.project_code,
        label: `${p.project_code} · ${p.name}`,
      })),
    ],
    [persistedProjects],
  )

  const progressChartProjects = useMemo(
    () =>
      filteredProjects.map((proj) => ({
        id: proj.project_code,
        name: proj.name,
        plannedProgressPct: proj.calculated_planned_pct,
        actualProgressPct: proj.calculated_actual_pct,
        isDemoReference: proj.is_demo_reference,
      })),
    [filteredProjects],
  )

  const activityColumns: TableColumn<ActivityEventRecord>[] = useMemo(
    () => [
      {
        key: 'title',
        header: 'Recorded Event',
        render: (row) => (
          <div>
            <span className="font-semibold text-editorial-blue">{row.title}</span>
            {row.project_code && (
              <span className="ml-2 font-mono text-[11px] text-charcoal/70">
                [{row.project_code}]
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'description',
        header: 'Event Details',
        render: (row) => <span className="text-xs text-charcoal/85">{row.description}</span>,
      },
      {
        key: 'status',
        header: 'Outcome',
        render: (row) => (
          <Badge
            variant={
              row.status === 'Attention'
                ? 'critical'
                : row.status === 'Completed'
                  ? 'success'
                  : 'info'
            }
            showDot
          >
            {row.status}
          </Badge>
        ),
      },
      {
        key: 'timestamp',
        header: 'Recorded At',
        render: (row) => (
          <span className="font-mono text-xs text-charcoal/80">
            {new Date(row.timestamp).toLocaleString()}
          </span>
        ),
      },
      {
        key: 'source',
        header: 'Source',
        render: (row) => <Badge variant="info">{row.source}</Badge>,
      },
    ],
    [],
  )

  const isAnyLoading =
    healthState.status === 'loading' ||
    analyticsState.status === 'loading' ||
    weatherState.status === 'loading' ||
    mlState.status === 'loading'

  const hasActiveFilters =
    selectedProjectId !== 'all' || selectedPeriod !== 'all' || selectedStatus !== 'all'

  const services = healthState.system?.services
  const overallHealthy =
    healthState.status === 'ready' && healthState.health?.status === 'healthy'

  return (
    <div ref={pageRef} className="space-y-6">
      <PageHeader
        eyebrow="Executive Intelligence"
        title="Executive Overview"
        description="Infrastructure Project Intelligence and Monitoring"
        breadcrumbs={[{ label: 'Overview' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] px-3 py-1.5 text-xs text-charcoal backdrop-blur-xs">
              <Calendar className="h-3.5 w-3.5 text-editorial-blue" aria-hidden="true" />
              <span>Updated: {lastRefreshed}</span>
            </span>

            {healthState.status === 'ready' && healthState.health ? (
              <Badge variant={overallHealthy ? 'success' : 'warning'} showDot>
                API {healthState.health.version}: {healthState.health.status}
              </Badge>
            ) : healthState.status === 'error' ? (
              <Badge variant="critical" showDot>
                SERVICE UNAVAILABLE
              </Badge>
            ) : (
              <Badge variant="neutral">Checking API...</Badge>
            )}

            <Button
              variant="primary"
              size="sm"
              isLoading={isAnyLoading}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={handleRefreshAll}
            >
              Refresh Live Data
            </Button>
          </div>
        }
      />

      {/* Transparent Data Grounding & Runtime Service Probes */}
      <Card variant="sand" padding="sm">
        <div className="space-y-3 text-xs text-charcoal">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-editorial-blue" aria-hidden="true" />
              <p className="leading-relaxed">
                <strong className="text-editorial-blue">Data Source Transparency:</strong>{' '}
                Portfolio metrics, construction progress bars, and activity logs are computed live
                from saved workspace project records (<strong>DATABASE DATA</strong>). Weather
                forecasts, task duration estimates, and AI assistant status are queried live from
                platform services (<strong>LIVE API DATA</strong>). Progress formula:
                planned-duration-weighted average across linked tasks.
                {kpiMetrics.seededReferenceOnly &&
                  ' Note: current portfolio rows are seeded demo reference projects until you add custom projects.'}
              </p>
            </div>
            {healthState.status === 'ready' && healthState.system && (
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-editorial-blue">
                <CheckCircle2 className="h-3.5 w-3.5 text-sage" aria-hidden="true" />
                {healthState.system.application_name} ({healthState.system.backend_status})
              </span>
            )}
          </div>

          {services && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border-neutral pt-2.5">
              <span className="inline-flex items-center gap-1 font-semibold text-editorial-blue">
                <Database className="h-3.5 w-3.5" aria-hidden="true" /> Platform Services:
              </span>
              <Badge variant={services.database.connected ? 'success' : 'critical'} showDot>
                Database: {services.database.connected ? 'DATABASE DATA' : 'SERVICE UNAVAILABLE'}
              </Badge>
              <Badge variant={services.ml_model.loaded ? 'info' : 'critical'} showDot>
                XGBoost ML: {services.ml_model.loaded ? 'LIVE API DATA' : 'SERVICE UNAVAILABLE'}
              </Badge>
              <Badge
                variant={
                  weatherState.status === 'ready' || services.weather.status === 'healthy'
                    ? 'info'
                    : weatherState.status === 'error' || services.weather.status === 'unavailable'
                      ? 'critical'
                      : 'neutral'
                }
                showDot
              >
                Open-Meteo:{' '}
                {weatherState.status === 'ready' || services.weather.status === 'healthy'
                  ? 'LIVE API DATA'
                  : weatherState.status === 'error' || services.weather.status === 'unavailable'
                    ? 'SERVICE UNAVAILABLE'
                    : 'Checking...'}
              </Badge>
              <Badge variant={services.ollama.status === 'healthy' ? 'info' : 'critical'} showDot>
                Ollama ({services.ollama.model}):{' '}
                {services.ollama.status === 'healthy' ? 'LIVE API DATA' : 'SERVICE UNAVAILABLE'}
              </Badge>
            </div>
          )}
        </div>
      </Card>

      {healthState.status === 'error' && (
        <ErrorState
          compact
          title="Platform Service Temporarily Unavailable"
          message={
            healthState.error ??
            'Live workspace health checks could not be completed. Retry to refresh status.'
          }
          action={
            <Button
              size="sm"
              variant="outline"
              leftIcon={<WifiOff className="h-3.5 w-3.5" />}
              onClick={handleRefreshAll}
            >
              Retry Connection
            </Button>
          }
        />
      )}

      {/* Working Filters Bar */}
      <Card padding="sm">
        <div className="grid gap-3 md:grid-cols-4 md:items-end">
          <Select
            label="Project Selection & Weather Target"
            options={projectSelectOptions}
            value={selectedProjectId}
            onChange={(e) => handleProjectFilterChange(e.target.value)}
          />
          <Select
            label="Task Reporting Period"
            options={PERIOD_OPTIONS}
            value={selectedPeriod}
            onChange={(e) => handlePeriodFilterChange(e.target.value)}
          />
          <Select
            label="Project Status"
            options={STATUS_OPTIONS}
            value={selectedStatus}
            onChange={(e) => handleStatusFilterChange(e.target.value)}
          />
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              size="md"
              disabled={!hasActiveFilters}
              onClick={handleResetFilters}
            >
              Reset Filters
            </Button>
          </div>
        </div>
      </Card>

      {/* KPI Cards */}
      <KpiSummaryGrid
        totalProjects={kpiMetrics.total}
        activeProjects={kpiMetrics.active}
        averageProgressPct={kpiMetrics.avgProgress}
        atRiskProjects={kpiMetrics.atRisk}
        completedProjects={kpiMetrics.completed}
        averagePredictedDurationDays={kpiMetrics.avgMlDuration}
        mlStatus={mlState.status}
        dbStatus={analyticsState.status}
        seededReferenceOnly={kpiMetrics.seededReferenceOnly}
      />

      {/* Row 2: Wide Construction Progress (2/3) + Narrow Weather Risk (1/3) */}
      <div className="bx-scroll-section grid gap-[24px] xl:grid-cols-12">
        <div className="xl:col-span-8">
          <ConstructionProgressChart
            projects={progressChartProjects}
            status={analyticsState.status}
            errorMessage={analyticsState.error}
          />
        </div>
        <div className="xl:col-span-4">
          <WeatherRiskCard
            siteLabel={weatherTarget.label}
            status={weatherState.status}
            errorMessage={weatherState.error}
            weather={weatherState.data}
            onRetry={handleRetryWeather}
          />
        </div>
      </div>

      {/* Row 3: Wide Recorded Platform Activity (2/3) + Narrow ML Schedule Health (1/3) */}
      <div className="bx-scroll-section grid gap-[24px] xl:grid-cols-12">
        <div className="xl:col-span-8">
          <Card padding="none" className="h-full overflow-hidden">
            <CardHeader className="px-[24px] py-4">
              <div>
                <CardTitle>Recorded Platform Activity Feed</CardTitle>
                <CardDescription>
                  Chronological feed built from saved project logs, predictions, weather checks,
                  inspections, and generated reports.
                </CardDescription>
              </div>
              <Badge
                variant={analyticsState.status === 'error' ? 'critical' : 'info'}
                showDot
              >
                {analyticsState.status === 'error' ? 'SERVICE UNAVAILABLE' : 'DATABASE DATA'}
              </Badge>
            </CardHeader>
            <CardContent className="p-[24px]">
              {analyticsState.status === 'error' ? (
                <ErrorState
                  compact
                  title="Activity Feed Unavailable"
                  message={analyticsState.error ?? 'Unable to load workspace activity events right now.'}
                />
              ) : (
                <Table
                  caption="Recorded backend platform activity events"
                  columns={activityColumns}
                  data={filteredActivities}
                  rowKey={(row) => row.id}
                  emptyTitle="No recorded activity events"
                  emptyDescription="Run an ML prediction, weather check, project edit, CV scan, or report export to record events."
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div className="xl:col-span-4">
          <DelayPredictionSummary
            status={mlState.status}
            errorMessage={mlState.error}
            items={mlState.items}
            onRetry={handleRetryMl}
          />
        </div>
      </div>

      {/* Live SQLite Database Telemetry & Counts */}
      {analyticsState.data && (
        <div className="bx-scroll-section">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Live Platform Integration Summary</CardTitle>
                <CardDescription>
                  Verified portfolio counts from workspace records
                  {analyticsState.data.generated_at
                    ? ` · Checked ${new Date(analyticsState.data.generated_at).toLocaleString()}`
                    : ''}
                  .
                </CardDescription>
              </div>
              <Badge variant="info" showDot>
                DATABASE DATA
              </Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
                  <p className="bx-label">DB Projects</p>
                  <p className="mt-1 text-lg font-semibold text-editorial-blue bx-tabular">
                    {analyticsState.data.database_counts.projects}
                  </p>
                </div>
                <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
                  <p className="bx-label">DB Tasks</p>
                  <p className="mt-1 text-lg font-semibold text-editorial-blue bx-tabular">
                    {analyticsState.data.database_counts.tasks}
                  </p>
                </div>
                <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
                  <p className="bx-label">ML Runs Logged</p>
                  <p className="mt-1 text-lg font-semibold text-editorial-blue bx-tabular">
                    {analyticsState.data.database_counts.ml_predictions_logged}
                  </p>
                </div>
                <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
                  <p className="bx-label">Weather Queries</p>
                  <p className="mt-1 text-lg font-semibold text-editorial-blue bx-tabular">
                    {analyticsState.data.database_counts.weather_forecasts_logged}
                  </p>
                </div>
                <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
                  <p className="bx-label">CV Analyses</p>
                  <p className="mt-1 text-lg font-semibold text-editorial-blue bx-tabular">
                    {analyticsState.data.database_counts.cv_analyses_logged}
                  </p>
                </div>
                <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
                  <p className="bx-label">Reports Exported</p>
                  <p className="mt-1 text-lg font-semibold text-editorial-blue bx-tabular">
                    {analyticsState.data.database_counts.reports_generated}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
