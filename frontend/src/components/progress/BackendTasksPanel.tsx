import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ChevronLeft, ChevronRight, Lock, RefreshCw, TrendingUp } from 'lucide-react'
import { useAuth } from '../../context/useAuth'
import { usePlatformSync } from '../../context/usePlatformSync'
import { getBackendTasks, patchBackendTask, toUserErrorMessage } from '../../services/apiClient'
import { formatIstDateTime } from '../../utils/dateTime'
import type { BackendTaskRecord } from '../../types/api'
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
  Table,
  type TableColumn,
} from '../ui'

const BACKEND_TASKS_PAGE_SIZE = 10

export interface BackendTasksPanelProps {
  onTasksChanged?: () => void
}

export function BackendTasksPanel({ onTasksChanged }: BackendTasksPanelProps = {}) {
  const { user } = useAuth()
  const { syncVersion, syncNow } = usePlatformSync()
  const [tasks, setTasks] = useState<BackendTaskRecord[]>([])
  const [scopedToAssigned, setScopedToAssigned] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshNonce, setRefreshNonce] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const canEdit = Boolean(user?.permissions.can_edit_projects)

  useEffect(() => {
    const controller = new AbortController()
    getBackendTasks(200, 0, { signal: controller.signal, forceRefresh: refreshNonce > 0 || syncVersion > 0 })
      .then((res) => {
        if (!controller.signal.aborted) {
          setTasks(res.tasks)
          setScopedToAssigned(res.scoped_to_assigned)
          setErrorMsg(null)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setErrorMsg(toUserErrorMessage(err, 'Unable to load construction tasks.'))
          setLoading(false)
        }
      })
    return () => {
      controller.abort()
    }
  }, [refreshNonce, syncVersion])

  const reloadTasks = useCallback(() => {
    setLoading(true)
    setRefreshNonce((n) => n + 1)
    onTasksChanged?.()
  }, [onTasksChanged])

  const handleBumpProgress = useCallback(
    async (task: BackendTaskRecord) => {
      setStatusMsg(null)
      setErrorMsg(null)
      const nextPct = Math.min(100, Number(task.actual_progress_pct) + 10)
      try {
        const res = await patchBackendTask(task.task_code, {
          actual_progress_pct: nextPct,
          status:
            nextPct >= 100 ? 'Completed' : task.status === 'Pending' ? 'In Progress' : task.status,
        })
        setStatusMsg(
          `Saved ${res.task.task_code} progress (${res.task.actual_progress_pct}%) and preserved progress history.`,
        )
        reloadTasks()
        void syncNow({ probeWeather: false, bumpDataVersion: true })
      } catch (err) {
        setErrorMsg(
          toUserErrorMessage(err, 'You do not have permission to update this task.'),
        )
      }
    },
    [reloadTasks, syncNow],
  )

  const totalPages = Math.max(1, Math.ceil(tasks.length / BACKEND_TASKS_PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const startIdx = (safePage - 1) * BACKEND_TASKS_PAGE_SIZE
  const pagedTasks = useMemo(
    () => tasks.slice(startIdx, startIdx + BACKEND_TASKS_PAGE_SIZE),
    [startIdx, tasks],
  )

  const columns: TableColumn<BackendTaskRecord>[] = useMemo(
    () => [
      {
        key: 'task_code',
        header: 'Task ID',
        render: (r) => (
          <span className="font-mono text-xs font-semibold text-editorial-blue">
            {r.task_code}
          </span>
        ),
      },
      {
        key: 'project_code',
        header: 'Project / Task',
        render: (r) => (
          <div>
            <p className="font-medium text-editorial-blue">{r.task_name}</p>
            <p className="font-mono text-[11px] text-charcoal/70">
              {r.project_code} · {r.category}
            </p>
          </div>
        ),
      },
      {
        key: 'progress',
        header: 'Progress & Updated (IST)',
        render: (r) => (
          <div>
            <span className="font-mono text-xs text-editorial-blue bx-tabular">
              {r.actual_progress_pct}% / {r.planned_progress_pct}% plan
            </span>
            <span className="block font-mono text-[10px] text-charcoal/65">
              Updated {formatIstDateTime(r.updated_at)}
            </span>
          </div>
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
      {
        key: 'actions',
        header: 'Controls',
        align: 'right',
        render: (r) =>
          canEdit ? (
            <Button
              size="sm"
              variant="outline"
              disabled={r.actual_progress_pct >= 100}
              leftIcon={<TrendingUp className="h-3.5 w-3.5" />}
              onClick={() => void handleBumpProgress(r)}
            >
              +10% Progress
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-charcoal/65">
              <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
            </span>
          ),
      },
    ],
    [canEdit, handleBumpProgress],
  )

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Saved Construction Tasks ({tasks.length})</CardTitle>
          <CardDescription>
            {scopedToAssigned
              ? 'Scoped to your assigned infrastructure projects.'
              : 'Live construction task progress synced with workspace project records.'}
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="info" showDot>
            Saved Records
          </Badge>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={reloadTasks}
          >
            Refresh
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {statusMsg && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-sm border border-sage bg-ivory px-3.5 py-2 text-xs font-medium text-editorial-blue"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-sage" aria-hidden="true" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && <ErrorState compact title="Task Load Error" message={errorMsg} />}

        {loading ? (
          <LoadingIndicator label="Loading construction tasks..." />
        ) : (
          <Table
            caption="Saved construction tasks"
            columns={columns}
            data={pagedTasks}
            rowKey={(r) => r.task_code}
            emptyTitle="No tasks assigned"
            emptyDescription="No construction tasks matched your project scope."
          />
        )}
      </CardContent>

      <CardFooter className="flex-wrap justify-between">
        <span className="text-xs text-charcoal/80 bx-tabular">
          {tasks.length === 0
            ? 'Showing 0 tasks'
            : `Showing ${startIdx + 1}–${Math.min(startIdx + BACKEND_TASKS_PAGE_SIZE, tasks.length)} of ${tasks.length} task(s)`}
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
  )
}
