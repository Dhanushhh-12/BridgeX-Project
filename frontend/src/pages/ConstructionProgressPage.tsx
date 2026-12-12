import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Hourglass,
  Info,
  RefreshCw,
} from 'lucide-react'
import { PageHeader } from '../components/layout'
import {
  ConstructionStagesBoard,
  ProgressChartsSection,
  ProgressSummaryGrid,
  ProjectProgressEntryPanel,
  TaskTimelineCard,
} from '../components/progress'
import { BackendTasksPanel } from '../components/progress/BackendTasksPanel'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  ErrorState,
  LoadingIndicator,
  Modal,
  SearchField,
  Select,
  Table,
  type SortDirection,
  type TableColumn,
} from '../components/ui'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { CSV_STAGE_BENCHMARKS } from '../data/demoProgressData'
import {
  getBackendProjects,
  getBackendTasks,
  getPlatformAnalytics,
  getProjectProgressHistory,
  invalidateApiCache,
  postPredict,
  toUserErrorMessage,
} from '../services/apiClient'
import { usePlatformSync } from '../context/usePlatformSync'
import { formatIstDate, formatIstDateTime, formatIstTime } from '../utils/dateTime'
import type {
  BackendTaskRecord,
  ManagedProjectRecord,
  PlatformAnalyticsResponse,
  PredictionResponse,
  ProgressHistoryRecord,
} from '../types/api'

const PERIOD_OPTIONS = [
  { value: 'all', label: 'All Periods' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '14d', label: 'Last 14 Days' },
  { value: '30d', label: 'Last 30 Days' },
]

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'Completed', label: 'Completed' },
  { value: 'In Progress', label: 'In Progress' },
  { value: 'Pending', label: 'Pending' },
  { value: 'Delayed', label: 'Delayed (Duration > Plan)' },
]

const PAGE_SIZE_OPTIONS = [
  { value: '10', label: '10 per page' },
  { value: '20', label: '20 per page' },
  { value: '50', label: '50 per page' },
]

function StatusBadge({ status }: { status: BackendTaskRecord['status'] }) {
  if (status === 'Completed') {
    return (
      <Badge variant="success">
        <CheckCircle2 className="h-3 w-3 text-status-success" aria-hidden="true" />
        Completed
      </Badge>
    )
  }
  if (status === 'In Progress') {
    return (
      <Badge variant="info">
        <Clock className="h-3 w-3 text-[#242424]" aria-hidden="true" />
        In Progress
      </Badge>
    )
  }
  if (status === 'Delayed') {
    return (
      <Badge variant="critical">
        <AlertTriangle className="h-3 w-3 text-status-danger" aria-hidden="true" />
        Delayed
      </Badge>
    )
  }
  return (
    <Badge variant="neutral">
      <Hourglass className="h-3 w-3 text-charcoal/70" aria-hidden="true" />
      Pending
    </Badge>
  )
}

export function ConstructionProgressPage() {
  const { services, coreHealthy, isSyncing, lastSyncedAt, syncVersion, errorMessage: syncError, syncNow } =
    usePlatformSync()
  const [selectedProjectCode, setSelectedProjectCode] = useState('all')
  const [selectedPeriod, setSelectedPeriod] = useState('all')
  const [selectedStatus, setSelectedStatus] = useState('all')
  const [selectedStage, setSelectedStage] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 180)
  const [sortKey, setSortKey] = useState('task_code')
  const [sortDir, setSortDir] = useState<SortDirection>('asc')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [refreshNonce, setRefreshNonce] = useState(0)

  const [dbState, setDbState] = useState<{
    status: 'loading' | 'ready' | 'error'
    tasks: BackendTaskRecord[]
    projects: ManagedProjectRecord[]
    analytics: PlatformAnalyticsResponse | null
    error: string | null
  }>({ status: 'loading', tasks: [], projects: [], analytics: null, error: null })

  // Modal state for live POST /predict check on any task row
  const [inspectTask, setInspectTask] = useState<BackendTaskRecord | null>(null)
  const [historyEntries, setHistoryEntries] = useState<ProgressHistoryRecord[]>([])
  const [entryProjectCode, setEntryProjectCode] = useState<string>('')
  const [mlCheck, setMlCheck] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error'
    data: PredictionResponse | null
    error: string | null
  }>({ status: 'idle', data: null, error: null })

  const activeHistoryProjectCode = useMemo(() => {
    if (selectedProjectCode !== 'all') return selectedProjectCode
    if (entryProjectCode && dbState.projects.some((p) => p.project_code === entryProjectCode)) {
      return entryProjectCode
    }
    return dbState.projects[0]?.project_code ?? ''
  }, [dbState.projects, entryProjectCode, selectedProjectCode])

  useEffect(() => {
    if (!activeHistoryProjectCode) return
    const controller = new AbortController()
    const force = refreshNonce > 0 || syncVersion > 0
    getProjectProgressHistory(activeHistoryProjectCode, 100, {
      signal: controller.signal,
      forceRefresh: force,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setHistoryEntries(res.history ?? [])
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setHistoryEntries([])
        }
      })
    return () => {
      controller.abort()
    }
  }, [activeHistoryProjectCode, refreshNonce, syncVersion])

  useEffect(() => {
    const controller = new AbortController()
    const force = refreshNonce > 0 || syncVersion > 0

    Promise.all([
      getBackendTasks(200, 0, { signal: controller.signal, forceRefresh: force }),
      getBackendProjects({ signal: controller.signal, forceRefresh: force }),
      getPlatformAnalytics({ signal: controller.signal, forceRefresh: force }),
    ])
      .then(([tasksRes, projectsRes, analyticsRes]) => {
        if (!controller.signal.aborted) {
          setDbState({
            status: 'ready',
            tasks: tasksRes.tasks,
            projects: projectsRes.projects,
            analytics: analyticsRes,
            error: null,
          })
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setDbState({
            status: 'error',
            tasks: [],
            projects: [],
            analytics: null,
            error: toUserErrorMessage(
              err,
              'Unable to load construction task records. Please try again.',
            ),
          })
        }
      })

    return () => {
      controller.abort()
    }
  }, [refreshNonce, syncVersion])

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

  const stageOptions = useMemo(
    () => [
      { value: 'all', label: 'All 8 Stages' },
      ...CSV_STAGE_BENCHMARKS.map((s) => ({ value: s.stage, label: s.stage })),
    ],
    [],
  )

  const filteredTasks = useMemo(() => {
    const q = debouncedSearchQuery.trim().toLowerCase()
    const list = dbState.tasks.filter((task) => {
      const matchProject =
        selectedProjectCode === 'all' || task.project_code === selectedProjectCode
      const matchPeriod = selectedPeriod === 'all' || task.reporting_period === selectedPeriod
      const matchStatus = selectedStatus === 'all' || task.status === selectedStatus
      const matchStage = selectedStage === 'all' || task.category === selectedStage
      const matchQuery =
        !q ||
        task.task_code.toLowerCase().includes(q) ||
        task.task_name.toLowerCase().includes(q) ||
        task.project_name.toLowerCase().includes(q) ||
        task.project_code.toLowerCase().includes(q) ||
        task.category.toLowerCase().includes(q) ||
        task.contractor.toLowerCase().includes(q)

      return matchProject && matchPeriod && matchStatus && matchStage && matchQuery
    })

    return [...list].sort((a, b) => {
      let cmp = 0
      switch (sortKey) {
        case 'task_name':
          cmp = a.task_name.localeCompare(b.task_name)
          break
        case 'project_name':
          cmp = a.project_name.localeCompare(b.project_name)
          break
        case 'category':
          cmp = a.category.localeCompare(b.category)
          break
        case 'planned_duration_days':
          cmp = a.planned_duration_days - b.planned_duration_days
          break
        case 'actual_duration_days':
          cmp = (a.actual_duration_days ?? -1) - (b.actual_duration_days ?? -1)
          break
        case 'actual_progress_pct':
          cmp = a.actual_progress_pct - b.actual_progress_pct
          break
        case 'status':
          cmp = a.status.localeCompare(b.status)
          break
        case 'contractor':
          cmp = a.contractor.localeCompare(b.contractor)
          break
        default:
          cmp = a.task_code.localeCompare(b.task_code)
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [
    dbState.tasks,
    debouncedSearchQuery,
    selectedPeriod,
    selectedProjectCode,
    selectedStage,
    selectedStatus,
    sortDir,
    sortKey,
  ])

  const summary = useMemo(() => {
    const total = filteredTasks.length
    const completed = filteredTasks.filter((t) => t.status === 'Completed').length
    const inProgress = filteredTasks.filter((t) => t.status === 'In Progress').length
    const pending = filteredTasks.filter((t) => t.status === 'Pending').length
    const behind = filteredTasks.filter(
      (t) =>
        t.status === 'Delayed' ||
        (t.actual_duration_days !== null && t.actual_duration_days > t.planned_duration_days),
    ).length
    const totalWeight = filteredTasks.reduce(
      (sum, t) => sum + Math.max(1, t.planned_duration_days),
      0,
    )
    const avgProgress =
      total > 0 && totalWeight > 0
        ? filteredTasks.reduce(
          (sum, t) => sum + t.actual_progress_pct * Math.max(1, t.planned_duration_days),
          0,
        ) / totalWeight
        : null
    const seededOnly = total > 0 && filteredTasks.every((t) => t.is_demo_reference)
    return { total, completed, inProgress, pending, behind, avgProgress, seededOnly }
  }, [filteredTasks])

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const startIdx = (safePage - 1) * pageSize
  const paginatedTasks = filteredTasks.slice(startIdx, startIdx + pageSize)

  function handleSortChange(nextKey: string) {
    setCurrentPage(1)
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(nextKey)
      setSortDir('asc')
    }
  }

  function handleResetFilters() {
    setSelectedProjectCode('all')
    setSelectedPeriod('all')
    setSelectedStatus('all')
    setSelectedStage('all')
    setSearchQuery('')
    setCurrentPage(1)
  }

  function handleRefreshBackendData() {
    invalidateApiCache()
    setDbState((prev) => ({ ...prev, status: 'loading', error: null }))
    setRefreshNonce((n) => n + 1)
    void syncNow({ probeWeather: false, bumpDataVersion: true })
  }

  async function handleInspectMlDuration(task: BackendTaskRecord) {
    setInspectTask(task)
    setMlCheck({ status: 'loading', data: null, error: null })
    try {
      const data = await postPredict({
        task_type: task.category,
        contractor: task.contractor,
        planned_duration: task.planned_duration_days,
        crew_size: task.crew_size,
        material_cost: task.material_cost,
        weather_risk: task.weather_risk,
        complexity_level: task.complexity_level,
      })
      setMlCheck({ status: 'ready', data, error: null })
    } catch (err) {
      setMlCheck({
        status: 'error',
        data: null,
        error: toUserErrorMessage(err, 'Unable to run duration prediction right now.'),
      })
    }
  }

  const hasFilters =
    selectedProjectCode !== 'all' ||
    selectedPeriod !== 'all' ||
    selectedStatus !== 'all' ||
    selectedStage !== 'all' ||
    Boolean(searchQuery)

  const columns: TableColumn<BackendTaskRecord>[] = useMemo(
    () => [
      {
        key: 'task_code',
        header: 'Task ID',
        sortable: true,
        render: (row) => (
          <div>
            <span className="font-mono text-xs font-semibold text-editorial-blue">
              {row.task_code}
            </span>
            {row.is_demo_reference && (
              <span className="block font-mono text-[10px] text-charcoal/65">Sample</span>
            )}
          </div>
        ),
      },
      {
        key: 'task_name',
        header: 'Task Name',
        sortable: true,
        render: (row) => <span className="font-medium text-editorial-blue">{row.task_name}</span>,
      },
      {
        key: 'project_name',
        header: 'Project Name',
        sortable: true,
        render: (row) => (
          <span className="text-xs text-charcoal">
            {row.project_name} <span className="font-mono text-[10px]">({row.project_code})</span>
          </span>
        ),
      },
      {
        key: 'category',
        header: 'Task Category',
        sortable: true,
        render: (row) => <Badge variant="neutral">{row.category}</Badge>,
      },
      {
        key: 'planned_duration_days',
        header: 'Planned Duration',
        sortable: true,
        align: 'right',
        render: (row) => <span className="font-mono text-xs">{row.planned_duration_days} days</span>,
      },
      {
        key: 'actual_duration_days',
        header: 'Actual Duration',
        sortable: true,
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs">
            {row.actual_duration_days !== null
              ? `${row.actual_duration_days.toFixed(1)} days`
              : 'In progress'}
          </span>
        ),
      },
      {
        key: 'actual_progress_pct',
        header: 'Current Progress',
        sortable: true,
        render: (row) => (
          <div className="min-w-[100px] space-y-1">
            <div className="flex items-center justify-between text-xs font-medium text-editorial-blue">
              <span>{row.actual_progress_pct}%</span>
              <span className="text-[10px] text-charcoal/65">Plan {row.planned_progress_pct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-xs bg-sand" aria-hidden="true">
              <div
                className={row.status === 'Delayed' ? 'h-full bg-status-danger' : 'h-full bg-secondary'}
                style={{ width: `${row.actual_progress_pct}%` }}
              />
            </div>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Task Status',
        sortable: true,
        render: (row) => <StatusBadge status={row.status} />,
      },
      {
        key: 'contractor',
        header: 'Contractor & Updated (IST)',
        sortable: true,
        render: (row) => (
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="block text-xs text-charcoal">{row.contractor}</span>
              <span className="block font-mono text-[10px] text-charcoal/65">
                {formatIstDateTime(row.updated_at)}
              </span>
            </div>
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Cpu className="h-3.5 w-3.5" />}
              onClick={() => void handleInspectMlDuration(row)}
            >
              ML Check
            </Button>
          </div>
        ),
      },
    ],
    [],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Core Workspace"
        title="Construction Progress Monitoring"
        description="Track workspace construction stages, planned vs. duration-weighted progress, and live ML task duration checks."
        breadcrumbs={[{ label: 'Construction Progress' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {lastSyncedAt && (
              <span className="rounded-[8px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] px-2.5 py-1.5 text-xs text-charcoal backdrop-blur-xs">
                Synced: {formatIstTime(lastSyncedAt, true)}
              </span>
            )}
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
            <Badge variant={dbState.status === 'error' ? 'critical' : 'info'} showDot>
              {dbState.status === 'error' ? 'Unavailable' : 'Saved Records'}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              isLoading={isSyncing || dbState.status === 'loading'}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={handleRefreshBackendData}
            >
              Sync Progress
            </Button>
          </div>
        }
      />

      {/* Workspace Data Notice */}
      <Card variant="sand" padding="sm">
        <div className="flex items-start gap-2.5 text-xs text-charcoal">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-editorial-blue" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-editorial-blue">Schedule Overview:</strong> Task progress,
            counts, and stage completion bars reflect active project records.
            {summary.seededOnly &&
              ' Sample reference tasks remain marked until custom project tasks are created.'}{' '}
            Click <strong>ML Check</strong> on any task to run a live duration forecast.
          </p>
        </div>
      </Card>

      {(services.backend === 'Offline' || dbState.status === 'error') && (
        <ErrorState
          compact
          title="Task Service Unavailable"
          message={
            dbState.error ??
            syncError ??
            'Task monitoring and live prediction checks are temporarily unavailable. Please retry.'
          }
          action={
            <Button size="sm" variant="outline" onClick={handleRefreshBackendData}>
              Retry
            </Button>
          }
        />
      )}

      {/* Filters Toolbar */}
      <Card padding="sm">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6 lg:items-end">
          <div className="lg:col-span-2">
            <SearchField
              label="Search Tasks"
              value={searchQuery}
              onValueChange={(val) => {
                setSearchQuery(val)
                setCurrentPage(1)
              }}
              placeholder="Search task ID, name, category, contractor..."
            />
          </div>

          <Select
            label="Project"
            options={projectOptions}
            value={selectedProjectCode}
            onChange={(e) => {
              setSelectedProjectCode(e.target.value)
              setCurrentPage(1)
            }}
          />

          <Select
            label="Reporting Period"
            options={PERIOD_OPTIONS}
            value={selectedPeriod}
            onChange={(e) => {
              setSelectedPeriod(e.target.value)
              setCurrentPage(1)
            }}
          />

          <Select
            label="Task Status"
            options={STATUS_OPTIONS}
            value={selectedStatus}
            onChange={(e) => {
              setSelectedStatus(e.target.value)
              setCurrentPage(1)
            }}
          />

          <div className="flex items-end justify-between gap-2">
            <Select
              label="Stage"
              options={stageOptions}
              value={selectedStage}
              onChange={(e) => {
                setSelectedStage(e.target.value)
                setCurrentPage(1)
              }}
            />
            <Button variant="outline" size="md" disabled={!hasFilters} onClick={handleResetFilters}>
              Reset
            </Button>
          </div>
        </div>
      </Card>

      {/* Progress Summary Cards */}
      <ProgressSummaryGrid
        totalTasks={summary.total}
        completedTasks={summary.completed}
        inProgressTasks={summary.inProgress}
        pendingTasks={summary.pending}
        averageProgressPct={summary.avgProgress}
        behindScheduleTasks={summary.behind}
        dbStatus={dbState.status}
        seededReferenceOnly={summary.seededOnly}
      />

      {/* 8 Construction Stages Pipeline */}
      <ConstructionStagesBoard
        tasks={filteredTasks}
        selectedStage={selectedStage}
        csvStages={dbState.analytics?.csv_dataset.stages}
        onSelectStage={(next) => {
          setSelectedStage(next)
          setCurrentPage(1)
        }}
      />

      {/* Record Dated Project Progress & Add Tasks */}
      <ProjectProgressEntryPanel
        projects={dbState.projects}
        selectedProjectCode={activeHistoryProjectCode}
        onSelectProjectCode={(code) => {
          setEntryProjectCode(code)
          if (selectedProjectCode !== 'all') {
            setSelectedProjectCode(code)
          }
        }}
        onSaved={() => {
          handleRefreshBackendData()
        }}
      />

      {/* Progress Charts & Multi-Date Chronological Trajectory */}
      <ProgressChartsSection
        tasks={filteredTasks}
        historyEntries={historyEntries}
        selectedProjectLabel={activeHistoryProjectCode || undefined}
      />

      {historyEntries.length > 0 && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>
                Preserved Progress History — {activeHistoryProjectCode} ({historyEntries.length})
              </CardTitle>
              <CardDescription>
                Chronological history of saved project and task milestones. Previous records are preserved on every update.
              </CardDescription>
            </div>
            <Badge variant="info" showDot>
              Immutable Log
            </Badge>
          </CardHeader>
          <CardContent>
            <Table
              caption="Chronological progress history"
              rowKey={(r) => String(r.id)}
              data={historyEntries.slice(0, 15)}
              columns={[
                {
                  key: 'update_date',
                  header: 'Update Date',
                  render: (r) => (
                    <span className="font-mono text-xs font-semibold text-editorial-blue">
                      {formatIstDate(r.update_date || r.recorded_at)}
                    </span>
                  ),
                },
                {
                  key: 'entity',
                  header: 'Scope',
                  render: (r) => (
                    <Badge variant={r.entity_type === 'project' ? 'info' : 'neutral'}>
                      {r.entity_type === 'project' ? 'Project' : r.entity_code}
                    </Badge>
                  ),
                },
                {
                  key: 'progress',
                  header: 'Progress %',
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
                  header: 'Description & User',
                  render: (r) => (
                    <span className="text-xs text-charcoal/85">
                      {r.notes || 'Progress snapshot'}{' '}
                      <span className="font-mono text-[10px] text-charcoal/65">
                        (@{r.recorded_by_username})
                      </span>
                    </span>
                  ),
                },
              ]}
            />
          </CardContent>
        </Card>
      )}

      {/* Duration Variance View */}
      <TaskTimelineCard
        selectedProjectCode={selectedProjectCode}
        projects={dbState.projects}
        tasks={filteredTasks}
      />

      {/* Construction Task Monitoring Table */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Construction Task Monitoring Table</CardTitle>
            <CardDescription>
              Saved workspace task records. Task durations reflect recorded day counts; calendar
              start/finish dates are shown only when recorded.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={dbState.status === 'error' ? 'critical' : 'info'}>
              {dbState.status === 'error' ? 'Offline' : 'Saved Records'}
            </Badge>
            <Select
              aria-label="Tasks per page"
              options={PAGE_SIZE_OPTIONS}
              value={String(pageSize)}
              onChange={(e) => {
                setPageSize(Number(e.target.value))
                setCurrentPage(1)
              }}
            />
          </div>
        </CardHeader>

        <CardContent>
          {dbState.status === 'loading' ? (
            <LoadingIndicator label="Loading construction tasks..." />
          ) : (
            <Table
              caption="Construction task monitoring table"
              columns={columns}
              data={paginatedTasks}
              rowKey={(row) => row.task_code}
              sortKey={sortKey}
              sortDirection={sortDir}
              onSortChange={handleSortChange}
              emptyTitle="No construction tasks match filters"
              emptyDescription="Reset search, project, period, status, or stage filters to view tasks."
            />
          )}
        </CardContent>

        <CardFooter className="flex-wrap justify-between">
          <span className="text-xs text-charcoal/80 bx-tabular">
            {filteredTasks.length === 0
              ? 'Showing 0 tasks'
              : `Showing ${startIdx + 1}–${Math.min(startIdx + pageSize, filteredTasks.length)} of ${filteredTasks.length} task(s)`}
          </span>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={safePage <= 1}
              leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <span className="px-2 font-mono text-xs font-medium text-editorial-blue">
              Page {safePage} of {totalPages}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={safePage >= totalPages}
              rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </CardFooter>
      </Card>

      {/* Role-Protected SQLite Task Controls */}
      <BackendTasksPanel onTasksChanged={handleRefreshBackendData} />

      {/* Live POST /predict Verification Modal */}
      <Modal
        isOpen={Boolean(inspectTask)}
        onClose={() => setInspectTask(null)}
        title={inspectTask ? `ML Duration Check — ${inspectTask.task_code}` : 'ML Duration Check'}
        description="Runs a live duration prediction in days without confusing predicted duration with completion percentage."
        footer={
          <Button variant="outline" onClick={() => setInspectTask(null)}>
            Close
          </Button>
        }
      >
        {inspectTask && (
          <div className="space-y-4">
            <div className="rounded-sm border border-border-neutral bg-ivory/60 p-3 text-xs space-y-1">
              <p className="font-semibold text-editorial-blue">{inspectTask.task_name}</p>
              <p className="text-charcoal/80">
                Category: <strong>{inspectTask.category}</strong> · Contractor:{' '}
                <strong>{inspectTask.contractor}</strong>
              </p>
              <p className="font-mono text-charcoal">
                Planned Duration: {inspectTask.planned_duration_days}d · Crew:{' '}
                {inspectTask.crew_size} · Weather Risk: {inspectTask.weather_risk}/5 · Complexity:{' '}
                {inspectTask.complexity_level}/10
              </p>
            </div>

            {mlCheck.status === 'loading' && (
              <LoadingIndicator label="Calculating task duration forecast..." />
            )}

            {mlCheck.status === 'error' && (
              <ErrorState
                title="Duration Check Unavailable"
                message={mlCheck.error ?? 'Prediction service unavailable.'}
              />
            )}

            {mlCheck.status === 'ready' && mlCheck.data && (
              <div className="rounded-[10px] border border-[#4680ff]/45 bg-[var(--bx-glass-card-subtle)] p-4 backdrop-blur-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="bx-label">Estimated Task Duration</p>
                  <Badge variant="info">Available</Badge>
                </div>
                <p className="mt-1 text-2xl font-semibold text-editorial-blue bx-tabular">
                  {mlCheck.data.predicted_value.toFixed(1)} {mlCheck.data.units}
                </p>
                <p className="mt-1 text-xs text-charcoal/80">
                  Estimated total task duration across planned crew, cost, weather, and complexity inputs.
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
