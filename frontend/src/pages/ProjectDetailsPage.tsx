import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Calendar, CloudRain, Clock, History, MapPin } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../components/layout'
import { ProgressTimelineChart, ProjectProgressEntryPanel } from '../components/progress'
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
  Table,
  type TableColumn,
} from '../components/ui'
import { usePlatformSync } from '../context/usePlatformSync'
import {
  getBackendProjectDetail,
  getProjectProgressHistory,
  getWeather,
  postPredict,
  toUserErrorMessage,
} from '../services/apiClient'
import { formatIstDate, formatIstDateTime } from '../utils/dateTime'
import type {
  BackendTaskRecord,
  ManagedProjectRecord,
  PredictionRequestPayload,
  PredictionResponse,
  ProgressHistoryRecord,
  WeatherResponse,
} from '../types/api'

function resolveProjectCode(rawId: string | undefined): string {
  return rawId?.trim().toUpperCase() ?? ''
}

export function ProjectDetailsPage() {
  const { syncVersion, reportWeatherLiveStatus } = usePlatformSync()
  const { projectId } = useParams<{ projectId: string }>()
  const resolvedCode = resolveProjectCode(projectId)
  const [reloadNonce, setReloadNonce] = useState(0)

  const [detailState, setDetailState] = useState<{
    status: 'loading' | 'ready' | 'error'
    project: ManagedProjectRecord | null
    tasks: BackendTaskRecord[]
    history: ProgressHistoryRecord[]
    error: string | null
  }>({ status: 'loading', project: null, tasks: [], history: [], error: null })

  const [weatherState, setWeatherState] = useState<{
    status: 'loading' | 'ready' | 'error'
    data: WeatherResponse | null
    error: string | null
  }>({ status: 'loading', data: null, error: null })

  const [mlState, setMlState] = useState<{
    status: 'loading' | 'ready' | 'error' | 'empty'
    data: PredictionResponse | null
    error: string | null
  }>({ status: 'loading', data: null, error: null })

  useEffect(() => {
    if (!resolvedCode) return
    const controller = new AbortController()
    const force = reloadNonce > 0 || syncVersion > 0

    Promise.all([
      getBackendProjectDetail(resolvedCode, { signal: controller.signal, forceRefresh: force }),
      getProjectProgressHistory(resolvedCode, 100, { signal: controller.signal, forceRefresh: force }).catch(
        () => ({ history: [] as ProgressHistoryRecord[] }),
      ),
    ])
      .then(([res, histRes]) => {
        if (!controller.signal.aborted) {
          setDetailState({
            status: 'ready',
            project: res.project,
            tasks: res.tasks,
            history: histRes.history ?? [],
            error: null,
          })
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setDetailState({
            status: 'error',
            project: null,
            tasks: [],
            history: [],
            error: toUserErrorMessage(err, 'Unable to fetch project details right now.'),
          })
        }
      })

    return () => {
      controller.abort()
    }
  }, [reloadNonce, resolvedCode, syncVersion])

  const activeCoords = useMemo(() => {
    const lat = detailState.project?.latitude ?? null
    const lon = detailState.project?.longitude ?? null
    return lat !== null && lon !== null ? { latitude: lat, longitude: lon } : null
  }, [detailState.project])

  const benchmarkPayload: PredictionRequestPayload | null = useMemo(() => {
    const firstTask = detailState.tasks[0]
    if (firstTask) {
      return {
        task_type: firstTask.category,
        contractor: firstTask.contractor,
        planned_duration: firstTask.planned_duration_days,
        crew_size: firstTask.crew_size,
        material_cost: firstTask.material_cost,
        weather_risk: firstTask.weather_risk,
        complexity_level: firstTask.complexity_level,
      }
    }
    return null
  }, [detailState.tasks])

  const activeLat = activeCoords?.latitude ?? null
  const activeLon = activeCoords?.longitude ?? null

  useEffect(() => {
    if (activeLat === null || activeLon === null) return
    const controller = new AbortController()
    getWeather(
      {
        latitude: activeLat,
        longitude: activeLon,
        days: 7,
        thresholdMm: 5.0,
      },
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setWeatherState({ status: 'ready', data, error: null })
          reportWeatherLiveStatus(true)
        }
      })
      .catch((err) => {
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
      controller.abort()
    }
  }, [activeLat, activeLon, reportWeatherLiveStatus, syncVersion])

  const benchmarkKey = benchmarkPayload ? JSON.stringify(benchmarkPayload) : null

  useEffect(() => {
    if (detailState.status === 'loading') return
    if (!benchmarkKey) {
      Promise.resolve().then(() => {
        setMlState({ status: 'empty', data: null, error: null })
      })
      return
    }
    const payload = JSON.parse(benchmarkKey) as PredictionRequestPayload
    const controller = new AbortController()
    postPredict(payload, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setMlState({ status: 'ready', data, error: null })
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setMlState({
            status: 'error',
            data: null,
            error: toUserErrorMessage(err, 'Delay forecast service is temporarily unavailable.'),
          })
        }
      })
    return () => {
      controller.abort()
    }
  }, [benchmarkKey, detailState.status])

  const taskColumns: TableColumn<BackendTaskRecord>[] = useMemo(
    () => [
      {
        key: 'task_code',
        header: 'Task Code',
        render: (r) => (
          <span className="font-mono text-xs font-semibold text-editorial-blue">{r.task_code}</span>
        ),
      },
      {
        key: 'task_name',
        header: 'Task Name',
        render: (r) => <span className="font-medium text-editorial-blue">{r.task_name}</span>,
      },
      {
        key: 'category',
        header: 'Stage / Contractor',
        render: (r) => (
          <span className="text-xs text-charcoal/80">
            {r.category} · {r.contractor}
          </span>
        ),
      },
      {
        key: 'progress',
        header: 'Progress',
        render: (r) => (
          <span className="font-mono text-xs text-editorial-blue bx-tabular">
            {r.actual_progress_pct}% / {r.planned_progress_pct}% plan
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        render: (r) => (
          <Badge
            variant={
              r.status === 'Delayed'
                ? 'critical'
                : r.status === 'Completed'
                  ? 'success'
                  : r.status === 'In Progress'
                    ? 'info'
                    : 'neutral'
            }
            showDot
          >
            {r.status}
          </Badge>
        ),
      },
    ],
    [],
  )

  const historyColumns: TableColumn<ProgressHistoryRecord>[] = useMemo(
    () => [
      {
        key: 'update_date',
        header: 'Update Date',
        render: (r) => (
          <div>
            <span className="font-mono text-xs font-semibold text-editorial-blue">
              {formatIstDate(r.update_date || r.recorded_at)}
            </span>
            <span className="block font-mono text-[10px] text-charcoal/65">
              Saved {formatIstDateTime(r.recorded_at, true)}
            </span>
          </div>
        ),
      },
      {
        key: 'entity',
        header: 'Target',
        render: (r) => (
          <div className="text-xs">
            <Badge variant={r.entity_type === 'project' ? 'info' : 'neutral'}>
              {r.entity_type === 'project' ? 'Project Rollup' : r.entity_code}
            </Badge>
          </div>
        ),
      },
      {
        key: 'progress',
        header: 'Snapshot Progress',
        render: (r) => (
          <span className="font-mono text-xs font-semibold text-editorial-blue bx-tabular">
            {r.actual_progress_pct}% (Plan {r.planned_progress_pct}%)
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        render: (r) => <Badge variant="neutral">{r.status}</Badge>,
      },
      {
        key: 'notes',
        header: 'Recorded Change & Actor',
        render: (r) => (
          <div className="text-xs text-charcoal/85">
            <span>{r.notes || 'Progress snapshot'}</span>
            <span className="ml-1.5 font-mono text-[10px] text-charcoal/65">
              by @{r.recorded_by_username}
            </span>
          </div>
        ),
      },
    ],
    [],
  )

  if (detailState.status === 'loading') {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Project Details"
          title={`Loading ${resolvedCode}...`}
          breadcrumbs={[{ label: 'Projects', to: '/projects' }, { label: resolvedCode }]}
        />
        <Card>
          <LoadingIndicator label="Loading project details and linked tasks..." />
        </Card>
      </div>
    )
  }

  const projectRecord = detailState.project
  if (!projectRecord) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Project Details"
          title="Project Not Found or Restricted"
          breadcrumbs={[{ label: 'Projects', to: '/projects' }, { label: 'Unavailable' }]}
        />
        <Card>
          <CardContent className="pt-0">
            <EmptyState
              title="Project Unavailable"
              description={
                detailState.error ??
                'The requested project identifier does not exist or is restricted for your role.'
              }
              action={
                <Link to="/projects">
                  <Button variant="primary" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                    Back to Projects
                  </Button>
                </Link>
              }
            />
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${projectRecord.project_code} · ${projectRecord.project_type}`}
        title={projectRecord.name}
        description={
          projectRecord.description || projectRecord.notes || 'Saved workspace infrastructure project.'
        }
        breadcrumbs={[{ label: 'Projects', to: '/projects' }, { label: projectRecord.project_code }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={projectRecord.is_demo_reference ? 'warning' : 'info'} showDot>
              {projectRecord.is_demo_reference ? 'Sample Project' : 'Active Project'}
            </Badge>
            <Link to="/projects">
              <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
                Back to Projects
              </Button>
            </Link>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card padding="sm">
          <p className="bx-label">Location &amp; Coordinates</p>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-editorial-blue">
            <MapPin className="h-4 w-4 text-coral" aria-hidden="true" />
            {projectRecord.location}
          </p>
          <p className="mt-1 font-mono text-xs text-charcoal/75">
            {activeCoords
              ? `${activeCoords.latitude.toFixed(4)}, ${activeCoords.longitude.toFixed(4)}`
              : 'Coordinates unset'}
          </p>
        </Card>

        <Card padding="sm">
          <p className="bx-label">Timeline &amp; Corridor</p>
          <p className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-editorial-blue">
            <Calendar className="h-4 w-4 text-sage" aria-hidden="true" />
            {projectRecord.start_date || '—'} &rarr; {projectRecord.expected_completion || '—'}
          </p>
          <p className="mt-1 text-[11px] text-charcoal/75">{projectRecord.corridor}</p>
          <p className="mt-1 font-mono text-[10px] text-charcoal/65">
            Created {formatIstDateTime(projectRecord.created_at ?? projectRecord.updated_at)}
          </p>
        </Card>

        <Card padding="sm">
          <p className="bx-label">Construction Progress</p>
          <p className="mt-1.5 text-xl font-semibold text-editorial-blue bx-tabular">
            {projectRecord.actual_progress_pct}%{' '}
            <span className="text-xs font-normal text-charcoal/75">
              (Planned {projectRecord.planned_progress_pct}%)
            </span>
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-xs bg-sand" aria-hidden="true">
            <div
              className={projectRecord.status === 'At Risk' ? 'h-full bg-status-danger' : 'h-full bg-secondary'}
              style={{ width: `${projectRecord.actual_progress_pct}%` }}
            />
          </div>
        </Card>

        <Card padding="sm">
          <p className="bx-label">Project Status</p>
          <div className="mt-2">
            <Badge
              variant={
                projectRecord.status === 'At Risk'
                  ? 'critical'
                  : projectRecord.status === 'Completed'
                    ? 'success'
                    : 'info'
              }
              showDot
            >
              {projectRecord.status === 'At Risk' ? 'Attention Required' : projectRecord.status}
            </Badge>
          </div>
          <p className="mt-2 font-mono text-[10px] text-charcoal/65">
            Updated {formatIstDateTime(projectRecord.updated_at, true)}
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Live Site Weather (7-Day Forecast)</CardTitle>
              <CardDescription>
                Live 7-day precipitation forecast for {projectRecord.location}.
              </CardDescription>
            </div>
            <Badge
              variant={
                weatherState.status === 'ready'
                  ? 'info'
                  : weatherState.status === 'error'
                    ? 'critical'
                    : 'neutral'
              }
              showDot
            >
              {weatherState.status === 'ready'
                ? 'Available'
                : weatherState.status === 'error'
                  ? 'Offline'
                  : 'Checking...'}
            </Badge>
          </CardHeader>
          <CardContent>
            {!activeCoords ? (
              <EmptyState
                title="No Coordinates Stored"
                description="Add latitude and longitude to enable site weather forecasts."
              />
            ) : weatherState.status === 'loading' ? (
              <LoadingIndicator label="Loading site weather forecast..." />
            ) : weatherState.status === 'error' ? (
              <ErrorState
                compact
                title="Weather unavailable"
                message={weatherState.error ?? 'Weather information could not be retrieved right now.'}
              />
            ) : (
              weatherState.data && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
                    <p className="bx-label">Forecast</p>
                    <p className="mt-1 text-base font-semibold text-editorial-blue bx-tabular">
                      {weatherState.data.forecast_days} days
                    </p>
                  </div>
                  <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
                    <p className="bx-label">Rainy Days</p>
                    <p className="mt-1 inline-flex items-center gap-1 text-base font-semibold text-editorial-blue bx-tabular">
                      <CloudRain className="h-4 w-4 text-coral" aria-hidden="true" />
                      {weatherState.data.rainy_days_count}
                    </p>
                  </div>
                  <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3">
                    <p className="bx-label">Total Rain</p>
                    <p className="mt-1 text-base font-semibold text-editorial-blue bx-tabular">
                      {weatherState.data.total_rainfall_mm.toFixed(1)} {weatherState.data.units}
                    </p>
                  </div>
                </div>
              )
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Live ML Task Duration Benchmark</CardTitle>
              <CardDescription>
                Live duration estimate for{' '}
                <strong>{benchmarkPayload?.task_type ?? 'project benchmark'}</strong>.
              </CardDescription>
            </div>
            <Badge
              variant={
                mlState.status === 'ready'
                  ? 'info'
                  : mlState.status === 'error'
                    ? 'critical'
                    : 'neutral'
              }
              showDot
            >
              {mlState.status === 'ready'
                ? 'Available'
                : mlState.status === 'error'
                  ? 'Offline'
                  : 'Checking...'}
            </Badge>
          </CardHeader>
          <CardContent>
            {mlState.status === 'empty' && (
              <EmptyState
                title="No Linked Tasks Yet"
                description="Add a construction task under this project to run a live ML duration benchmark."
              />
            )}
            {mlState.status === 'loading' && (
              <LoadingIndicator label="Calculating task duration forecast..." />
            )}
            {mlState.status === 'error' && (
              <ErrorState
                compact
                title="Prediction unavailable"
                message={mlState.error ?? 'Unable to generate prediction right now.'}
              />
            )}
            {mlState.status === 'ready' && mlState.data && benchmarkPayload && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-border-neutral bg-ivory/60 p-4">
                <div>
                  <p className="text-xs text-charcoal/80">
                    {benchmarkPayload.task_type} · {benchmarkPayload.contractor}
                  </p>
                  <p className="mt-1 font-mono text-xs text-charcoal">
                    Planned: {benchmarkPayload.planned_duration}d · Crew:{' '}
                    {benchmarkPayload.crew_size} · Weather Risk: {benchmarkPayload.weather_risk}/5
                  </p>
                </div>
                <div className="text-right">
                  <p className="inline-flex items-center gap-1.5 text-lg font-semibold text-editorial-blue bx-tabular">
                    <Clock className="h-4 w-4 text-coral" aria-hidden="true" />
                    {mlState.data.predicted_value.toFixed(1)} {mlState.data.units}
                  </p>
                  <p className="text-[11px] text-charcoal/75">Predicted Task Duration</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Record Dated Progress & Add Task */}
      <ProjectProgressEntryPanel
        projects={[projectRecord]}
        selectedProjectCode={projectRecord.project_code}
        lockProjectSelection
        onSaved={() => setReloadNonce((n) => n + 1)}
      />

      {/* Saved Workspace Tasks Breakdown */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Saved Construction Tasks ({detailState.tasks.length})</CardTitle>
            <CardDescription>
              Construction tasks linked to project{' '}
              <code>{projectRecord.project_code}</code>.
            </CardDescription>
          </div>
          <Badge variant="info">Saved Tasks</Badge>
        </CardHeader>
        <CardContent>
          <Table
            caption="Saved project construction tasks"
            columns={taskColumns}
            data={detailState.tasks}
            rowKey={(r) => r.task_code}
            emptyTitle="No construction tasks linked yet"
            emptyDescription="Create or assign construction tasks under this project from the Construction Progress workspace."
          />
        </CardContent>
      </Card>

      {/* Multi-Date Progress Trajectory Chart */}
      <ProgressTimelineChart
        historyEntries={detailState.history}
        selectedProjectLabel={projectRecord.project_code}
      />

      {/* Preserved Immutable Progress History */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-editorial-blue" aria-hidden="true" />
            <div>
              <CardTitle>Preserved Progress History ({detailState.history.length})</CardTitle>
              <CardDescription>
                Chronological history of project and task progress snapshots (previous entries are
                preserved on every update).
              </CardDescription>
            </div>
          </div>
          <Badge variant="info">Historical Audit Trail</Badge>
        </CardHeader>
        <CardContent>
          <Table
            caption="Preserved chronological project progress snapshots"
            columns={historyColumns}
            data={detailState.history}
            rowKey={(r) => String(r.id)}
            emptyTitle="No progress snapshots recorded yet"
            emptyDescription="Progress updates to this project or its linked tasks will appear here chronologically."
          />
        </CardContent>
      </Card>
    </div>
  )
}
