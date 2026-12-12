import { useEffect, useMemo, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Info,
  MapPin,
  RefreshCw,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/layout'
import { ManagedProjectsPanel } from '../components/projects/ManagedProjectsPanel'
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
  Input,
  LoadingIndicator,
  SearchField,
  Select,
  Table,
  type SortDirection,
  type TableColumn,
} from '../components/ui'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { getBackendProjects, getHealth, invalidateApiCache, toUserErrorMessage } from '../services/apiClient'
import type { HealthResponse, ManagedProjectRecord } from '../types/api'

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'Active', label: 'Active' },
  { value: 'At Risk', label: 'Attention Required' },
  { value: 'Completed', label: 'Completed' },
]

const PAGE_SIZE_OPTIONS = [
  { value: '5', label: '5 per page' },
  { value: '10', label: '10 per page' },
  { value: '20', label: '20 per page' },
]

export function ProjectsPage() {
  const [searchQuery, setSearchQuery] = useState('')
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 180)
  const [statusFilter, setStatusFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [locationFilter, setLocationFilter] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortKey, setSortKey] = useState<string>('project_code')
  const [sortDir, setSortDir] = useState<SortDirection>('asc')
  const [currentPage, setCurrentPage] = useState<number>(1)
  const [pageSize, setPageSize] = useState<number>(10)
  const [reloadNonce, setReloadNonce] = useState(0)

  const [apiHealth, setApiHealth] = useState<{
    status: 'loading' | 'ready' | 'error'
    data: HealthResponse | null
  }>({ status: 'loading', data: null })

  const [projectsState, setProjectsState] = useState<{
    status: 'loading' | 'ready' | 'error'
    projects: ManagedProjectRecord[]
    scopedToAssigned: boolean
    error: string | null
  }>({ status: 'loading', projects: [], scopedToAssigned: false, error: null })

  useEffect(() => {
    const controller = new AbortController()
    const force = reloadNonce > 0

    getHealth({ signal: controller.signal, forceRefresh: force })
      .then((data) => {
        if (!controller.signal.aborted) setApiHealth({ status: 'ready', data })
      })
      .catch(() => {
        if (!controller.signal.aborted) setApiHealth({ status: 'error', data: null })
      })

    getBackendProjects({ signal: controller.signal, forceRefresh: force })
      .then((res) => {
        if (!controller.signal.aborted) {
          setProjectsState({
            status: 'ready',
            projects: res.projects,
            scopedToAssigned: res.scoped_to_assigned,
            error: null,
          })
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setProjectsState({
            status: 'error',
            projects: [],
            scopedToAssigned: false,
            error: toUserErrorMessage(err, 'Unable to load projects. Please try again.'),
          })
        }
      })

    return () => {
      controller.abort()
    }
  }, [reloadNonce])

  const typeOptions = useMemo(() => {
    const unique = Array.from(new Set(projectsState.projects.map((p) => p.project_type))).sort()
    return [
      { value: 'all', label: 'All Project Types' },
      ...unique.map((t) => ({ value: t, label: t })),
    ]
  }, [projectsState.projects])

  const locationOptions = useMemo(() => {
    const unique = Array.from(new Set(projectsState.projects.map((p) => p.location))).sort()
    return [
      { value: 'all', label: 'All Locations' },
      ...unique.map((loc) => ({ value: loc, label: loc })),
    ]
  }, [projectsState.projects])

  const filteredAndSortedProjects = useMemo(() => {
    const q = debouncedSearchQuery.trim().toLowerCase()

    const filtered = projectsState.projects.filter((proj) => {
      const matchesSearch =
        !q ||
        proj.project_code.toLowerCase().includes(q) ||
        proj.name.toLowerCase().includes(q) ||
        proj.location.toLowerCase().includes(q) ||
        proj.project_type.toLowerCase().includes(q)

      const matchesStatus = statusFilter === 'all' || proj.status === statusFilter
      const matchesType = typeFilter === 'all' || proj.project_type === typeFilter
      const matchesLocation = locationFilter === 'all' || proj.location === locationFilter
      const matchesFrom = !dateFrom || (proj.start_date && proj.start_date >= dateFrom)
      const matchesTo = !dateTo || (proj.start_date && proj.start_date <= dateTo)

      return (
        matchesSearch &&
        matchesStatus &&
        matchesType &&
        matchesLocation &&
        matchesFrom &&
        matchesTo
      )
    })

    return [...filtered].sort((a, b) => {
      let cmp = 0
      switch (sortKey) {
        case 'name':
          cmp = a.name.localeCompare(b.name)
          break
        case 'location':
          cmp = a.location.localeCompare(b.location)
          break
        case 'start_date':
          cmp = (a.start_date || '').localeCompare(b.start_date || '')
          break
        case 'expected_completion':
          cmp = (a.expected_completion || '').localeCompare(b.expected_completion || '')
          break
        case 'actual_progress_pct':
          cmp = a.actual_progress_pct - b.actual_progress_pct
          break
        case 'status':
          cmp = a.status.localeCompare(b.status)
          break
        default:
          cmp = a.project_code.localeCompare(b.project_code)
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [
    dateFrom,
    dateTo,
    debouncedSearchQuery,
    locationFilter,
    projectsState.projects,
    sortDir,
    sortKey,
    statusFilter,
    typeFilter,
  ])

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedProjects.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const startIdx = (safePage - 1) * pageSize
  const paginatedProjects = filteredAndSortedProjects.slice(startIdx, startIdx + pageSize)

  const summaryStats = useMemo(() => {
    const total = filteredAndSortedProjects.length
    const active = filteredAndSortedProjects.filter((p) => p.status === 'Active').length
    const completed = filteredAndSortedProjects.filter((p) => p.status === 'Completed').length
    const attention = filteredAndSortedProjects.filter((p) => p.status === 'At Risk').length
    const totalTasks = filteredAndSortedProjects.reduce(
      (sum, p) => sum + (p.task_count ?? 0),
      0,
    )
    const seededOnly =
      total > 0 && filteredAndSortedProjects.every((p) => p.is_demo_reference)
    return { total, active, completed, attention, totalTasks, seededOnly }
  }, [filteredAndSortedProjects])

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
    setSearchQuery('')
    setStatusFilter('all')
    setTypeFilter('all')
    setLocationFilter('all')
    setDateFrom('')
    setDateTo('')
    setCurrentPage(1)
  }

  function refreshFromBackend() {
    invalidateApiCache()
    setProjectsState((prev) => ({ ...prev, status: 'loading', error: null }))
    setReloadNonce((n) => n + 1)
  }

  const hasActiveFilters =
    Boolean(searchQuery) ||
    statusFilter !== 'all' ||
    typeFilter !== 'all' ||
    locationFilter !== 'all' ||
    Boolean(dateFrom) ||
    Boolean(dateTo)

  const dbBadgeVariant =
    projectsState.status === 'error'
      ? 'critical'
      : projectsState.status === 'loading'
        ? 'neutral'
        : 'info'
  const dbBadgeText =
    projectsState.status === 'error'
      ? 'SERVICE UNAVAILABLE'
      : projectsState.status === 'loading'
        ? 'Loading DB'
        : 'DATABASE DATA'

  const columns: TableColumn<ManagedProjectRecord>[] = useMemo(
    () => [
      {
        key: 'project_code',
        header: 'Project ID',
        sortable: true,
        render: (row) => (
          <div className="space-y-0.5">
            <span className="font-mono text-xs font-semibold text-editorial-blue">
              {row.project_code}
            </span>
            {row.is_demo_reference && (
              <span className="block font-mono text-[10px] text-charcoal/65">Seeded Ref</span>
            )}
          </div>
        ),
      },
      {
        key: 'name',
        header: 'Project Name',
        sortable: true,
        render: (row) => (
          <div className="min-w-[170px]">
            <Link
              to={`/projects/${row.project_code}`}
              className="font-semibold text-editorial-blue hover:text-coral-hover hover:underline"
            >
              {row.name}
            </Link>
            <p className="text-[11px] text-charcoal/70">{row.project_type}</p>
          </div>
        ),
      },
      {
        key: 'location',
        header: 'Location',
        sortable: true,
        render: (row) => (
          <span className="inline-flex items-center gap-1 text-xs text-charcoal">
            <MapPin className="h-3.5 w-3.5 text-sage shrink-0" aria-hidden="true" />
            {row.location}
          </span>
        ),
      },
      {
        key: 'task_count',
        header: 'Tasks',
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs text-editorial-blue bx-tabular">
            {row.task_count ?? 0}
          </span>
        ),
      },
      {
        key: 'start_date',
        header: 'Start / Target',
        sortable: true,
        render: (row) => (
          <span className="font-mono text-xs text-charcoal/85">
            {row.start_date || '—'} &rarr; {row.expected_completion || '—'}
          </span>
        ),
      },
      {
        key: 'actual_progress_pct',
        header: 'Progress (DB)',
        sortable: true,
        render: (row) => (
          <div className="min-w-[110px] space-y-1">
            <div className="flex items-center justify-between text-xs font-medium text-editorial-blue">
              <span>{row.actual_progress_pct}%</span>
              <span className="text-[10px] text-charcoal/65">Plan {row.planned_progress_pct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-xs bg-sand" aria-hidden="true">
              <div
                className={row.status === 'At Risk' ? 'h-full bg-status-danger' : 'h-full bg-secondary'}
                style={{ width: `${row.actual_progress_pct}%` }}
              />
            </div>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        sortable: true,
        render: (row) => (
          <Badge
            variant={
              row.status === 'At Risk'
                ? 'critical'
                : row.status === 'Completed'
                  ? 'success'
                  : 'info'
            }
            showDot
          >
            {row.status === 'At Risk' ? 'Attention Required' : row.status}
          </Badge>
        ),
      },
      {
        key: 'actions',
        header: 'Actions',
        align: 'right',
        render: (row) => (
          <Link to={`/projects/${row.project_code}`}>
            <Button size="sm" variant="outline" leftIcon={<Eye className="h-3.5 w-3.5" />}>
              View Details
            </Button>
          </Link>
        ),
      },
    ],
    [],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Core Workspace"
        title="Project Management"
        description="Monitor workspace infrastructure corridors, manage project records with role permissions, and inspect live site weather and ML checks."
        breadcrumbs={[{ label: 'Projects' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {apiHealth.status === 'ready' && apiHealth.data ? (
              <Badge
                variant={apiHealth.data.status === 'healthy' ? 'success' : 'warning'}
                showDot
              >
                API {apiHealth.data.version}: {apiHealth.data.status}
              </Badge>
            ) : apiHealth.status === 'error' ? (
              <Badge variant="critical" showDot>
                SERVICE UNAVAILABLE
              </Badge>
            ) : (
              <Badge variant="neutral">Checking API...</Badge>
            )}
            <Badge variant={dbBadgeVariant} showDot>
              {dbBadgeText}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              isLoading={projectsState.status === 'loading'}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={refreshFromBackend}
            >
              Refresh DB
            </Button>
          </div>
        }
      />

      {/* Transparent SQLite Persistence Notice */}
      <Card variant="sand" padding="sm">
        <div className="flex items-start gap-2.5 text-xs text-charcoal">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-editorial-blue" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-editorial-blue">Database Grounding:</strong> This directory
            loads saved project records from workspace storage (<strong>DATABASE DATA</strong>).
            {summaryStats.seededOnly &&
              ' Current records are the initial seeded reference projects until an Administrator adds new project corridors below.'}{' '}
            Click <strong>View Details</strong> on any row to inspect linked tasks, live Open-Meteo
            weather, and XGBoost ML benchmarks.
          </p>
        </div>
      </Card>

      {projectsState.status === 'error' && (
        <ErrorState
          compact
          title="Projects Unavailable"
          message={projectsState.error ?? 'Unable to load projects right now. Please try again.'}
          action={
            <Button size="sm" variant="outline" onClick={refreshFromBackend}>
              Retry
            </Button>
          }
        />
      )}

      {/* Summary Cards */}
      <section aria-label="Project Portfolio Summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="bx-label">Total Projects</span>
            <Badge variant={dbBadgeVariant}>{dbBadgeText}</Badge>
          </div>
          <p className="mt-2 text-2xl font-semibold text-editorial-blue bx-tabular">
            {projectsState.status === 'error' ? 'Unavailable' : summaryStats.total}
          </p>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="bx-label">Active Projects</span>
            <Badge variant={dbBadgeVariant}>{dbBadgeText}</Badge>
          </div>
          <p className="mt-2 text-2xl font-semibold text-editorial-blue bx-tabular">
            {projectsState.status === 'error' ? 'Unavailable' : summaryStats.active}
          </p>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="bx-label">Completed</span>
            <Badge variant={dbBadgeVariant}>{dbBadgeText}</Badge>
          </div>
          <p className="mt-2 text-2xl font-semibold text-editorial-blue bx-tabular">
            {projectsState.status === 'error' ? 'Unavailable' : summaryStats.completed}
          </p>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="bx-label">Requires Attention</span>
            <Badge variant={dbBadgeVariant}>{dbBadgeText}</Badge>
          </div>
          <p className="mt-2 text-2xl font-semibold text-coral bx-tabular">
            {projectsState.status === 'error' ? 'Unavailable' : summaryStats.attention}
          </p>
        </Card>

        <Card padding="sm">
          <div className="flex items-center justify-between gap-2">
            <span className="bx-label">Linked Tasks (DB)</span>
            <Badge variant={dbBadgeVariant}>{dbBadgeText}</Badge>
          </div>
          <p className="mt-2 text-2xl font-semibold text-editorial-blue bx-tabular">
            {projectsState.status === 'error' ? 'Unavailable' : summaryStats.totalTasks}
          </p>
          <p className="mt-0.5 text-[11px] text-charcoal/70">
            {projectsState.scopedToAssigned ? 'Scoped to PM assignments' : 'Across filtered projects'}
          </p>
        </Card>
      </section>

      {/* Filters Toolbar */}
      <Card padding="sm">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6 lg:items-end">
          <div className="lg:col-span-2">
            <SearchField
              label="Search Projects"
              value={searchQuery}
              onValueChange={(val) => {
                setSearchQuery(val)
                setCurrentPage(1)
              }}
              placeholder="Search ID, name, location, or type..."
            />
          </div>

          <Select
            label="Status"
            options={STATUS_FILTER_OPTIONS}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setCurrentPage(1)
            }}
          />

          <Select
            label="Project Type"
            options={typeOptions}
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value)
              setCurrentPage(1)
            }}
          />

          <Select
            label="Location"
            options={locationOptions}
            value={locationFilter}
            onChange={(e) => {
              setLocationFilter(e.target.value)
              setCurrentPage(1)
            }}
          />

          <div className="flex items-end justify-end">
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

        <div className="mt-3 grid gap-3 border-t border-border-neutral pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Start Date From"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value)
              setCurrentPage(1)
            }}
          />
          <Input
            label="Start Date To"
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value)
              setCurrentPage(1)
            }}
          />
        </div>
      </Card>

      {/* Project Table */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Infrastructure Projects Directory</CardTitle>
            <CardDescription>
              Sortable, filterable project registry. Click any project or{' '}
              <strong>View Details</strong> to inspect linked tasks, live weather, and ML duration
              checks.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={dbBadgeVariant}>{dbBadgeText}</Badge>
            <Select
              aria-label="Rows per page"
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
          {projectsState.status === 'loading' ? (
            <LoadingIndicator label="Loading project records..." />
          ) : (
            <Table
              caption="Infrastructure project management table"
              columns={columns}
              data={paginatedProjects}
              rowKey={(row) => row.project_code}
              sortKey={sortKey}
              sortDirection={sortDir}
              onSortChange={handleSortChange}
              emptyTitle="No projects match your criteria"
              emptyDescription="Adjust filters or create a new project below (Administrator role)."
            />
          )}
        </CardContent>

        <CardFooter className="flex-wrap justify-between">
          <span className="text-xs text-charcoal/80 bx-tabular">
            {filteredAndSortedProjects.length === 0
              ? 'Showing 0 records'
              : `Showing ${startIdx + 1}–${Math.min(startIdx + pageSize, filteredAndSortedProjects.length)} of ${filteredAndSortedProjects.length} project(s)`}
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

      {/* Role-Protected SQLite Backend Projects CRUD Panel */}
      <ManagedProjectsPanel onProjectsChanged={refreshFromBackend} />
    </div>
  )
}
