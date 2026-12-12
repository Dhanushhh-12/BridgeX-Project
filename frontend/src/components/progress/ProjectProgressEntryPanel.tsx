import { useState, type FormEvent } from 'react'
import { Calendar, CheckCircle2, ClipboardPlus, Lock, PlusCircle } from 'lucide-react'
import { useAuth } from '../../context/useAuth'
import { usePlatformSync } from '../../context/usePlatformSync'
import { CONTRACTORS, TASK_TYPES } from '../../data/mlModelMetadata'
import {
  postCreateTask,
  postRecordProjectProgress,
  toUserErrorMessage,
} from '../../services/apiClient'
import type { ManagedProjectRecord } from '../../types/api'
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
  Modal,
  Select,
} from '../ui'

export interface ProjectProgressEntryPanelProps {
  projects: ManagedProjectRecord[]
  selectedProjectCode: string
  onSelectProjectCode?: (projectCode: string) => void
  onSaved: (projectCode: string) => void
  lockProjectSelection?: boolean
}

export function ProjectProgressEntryPanel({
  projects,
  selectedProjectCode,
  onSelectProjectCode,
  onSaved,
  lockProjectSelection = false,
}: ProjectProgressEntryPanelProps) {
  const { user } = useAuth()
  const { currentIstDateKey, syncNow } = usePlatformSync()
  const canEdit = Boolean(user?.permissions.can_edit_projects)

  const resolvedProjectCode =
    selectedProjectCode && selectedProjectCode !== 'all'
      ? selectedProjectCode
      : projects[0]?.project_code ?? ''

  const activeProject =
    projects.find((p) => p.project_code === resolvedProjectCode) ?? null

  const [progressDraft, setProgressDraft] = useState<{ key: string; value: string } | null>(null)
  const [dateDraft, setDateDraft] = useState<string | null>(null)
  const [statusDraft, setStatusDraft] = useState<{
    key: string
    value: 'Active' | 'At Risk' | 'Completed'
  } | null>(null)

  const progressPct =
    progressDraft && progressDraft.key === resolvedProjectCode
      ? progressDraft.value
      : activeProject
        ? String(activeProject.actual_progress_pct)
        : '0'
  const updateDate = dateDraft ?? (currentIstDateKey || '')
  const statusValue: 'Active' | 'At Risk' | 'Completed' =
    statusDraft && statusDraft.key === resolvedProjectCode
      ? statusDraft.value
      : (activeProject?.status ?? 'Active')

  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Add Task Modal state
  const [taskModalOpen, setTaskModalOpen] = useState(false)
  const [taskCode, setTaskCode] = useState('')
  const [taskName, setTaskName] = useState('')
  const [taskCategory, setTaskCategory] = useState<string>(TASK_TYPES[2])
  const [taskContractor, setTaskContractor] = useState<string>(CONTRACTORS[0])
  const [plannedDays, setPlannedDays] = useState('12')
  const [crewSize, setCrewSize] = useState('14')
  const [materialCost, setMaterialCost] = useState('65000')
  const [weatherRisk, setWeatherRisk] = useState('2')
  const [complexityLevel, setComplexityLevel] = useState('6')
  const [taskError, setTaskError] = useState<string | null>(null)
  const [creatingTask, setCreatingTask] = useState(false)

  async function handleSaveProgress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!resolvedProjectCode) return

    setErrorMsg(null)
    setSuccessMsg(null)

    const pct = Number(progressPct)
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      setErrorMsg('Progress percentage must be between 0 and 100.')
      return
    }
    const cleanDesc = description.trim()
    if (cleanDesc.length < 2) {
      setErrorMsg('Please enter a short description of work completed.')
      return
    }

    setSubmitting(true)
    try {
      const res = await postRecordProjectProgress(resolvedProjectCode, {
        actual_progress_pct: Number(pct.toFixed(1)),
        update_date: updateDate || undefined,
        description: cleanDesc,
        status: statusValue,
      })
      setSuccessMsg(
        `Saved ${res.project.project_code} update (${pct.toFixed(1)}% on ${res.entry?.update_date ?? updateDate}) and preserved previous snapshots.`,
      )
      setDescription('')
      setProgressDraft(null)
      setStatusDraft(null)
      onSaved(resolvedProjectCode)
      void syncNow({ probeWeather: false, bumpDataVersion: true })
    } catch (err) {
      setErrorMsg(
        toUserErrorMessage(err, 'Unable to record progress update. Please verify permissions and date.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCreateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!resolvedProjectCode) return
    setTaskError(null)

    const cleanCode = taskCode.trim().toUpperCase()
    const cleanName = taskName.trim()
    const duration = Number(plannedDays)
    if (cleanCode.length < 3) {
      setTaskError('Task code must be at least 3 characters (e.g. TSK-101).')
      return
    }
    if (cleanName.length < 3) {
      setTaskError('Task name must be at least 3 characters.')
      return
    }
    if (!Number.isFinite(duration) || duration < 1 || duration > 365) {
      setTaskError('Planned duration must be between 1 and 365 days.')
      return
    }

    setCreatingTask(true)
    try {
      const res = await postCreateTask(resolvedProjectCode, {
        task_code: cleanCode,
        task_name: cleanName,
        category: taskCategory,
        contractor: taskContractor,
        planned_duration_days: Math.round(duration),
        planned_progress_pct: 25,
        actual_progress_pct: 0,
        status: 'Pending',
        crew_size: Math.max(1, Math.round(Number(crewSize) || 12)),
        material_cost: Math.max(100, Number(materialCost) || 35000),
        weather_risk: Math.min(5, Math.max(1, Math.round(Number(weatherRisk) || 2))),
        complexity_level: Math.min(10, Math.max(1, Math.round(Number(complexityLevel) || 5))),
      })
      setTaskModalOpen(false)
      setTaskCode('')
      setTaskName('')
      setSuccessMsg(`Created task '${res.task.task_code}' under ${resolvedProjectCode}.`)
      onSaved(resolvedProjectCode)
      void syncNow({ probeWeather: false, bumpDataVersion: true })
    } catch (err) {
      setTaskError(
        toUserErrorMessage(err, 'Unable to create task under this project. Please check inputs.'),
      )
    } finally {
      setCreatingTask(false)
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ClipboardPlus className="h-4 w-4 text-editorial-blue" aria-hidden="true" />
            <div>
              <CardTitle>Record Dated Progress &amp; Tasks</CardTitle>
              <CardDescription>
                Append a dated progress milestone (percentage, update date, and notes). Previous entries stay preserved in history.
              </CardDescription>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={canEdit ? 'info' : 'neutral'} showDot>
              {canEdit ? 'Authorized Editor' : 'Read-Only Viewer'}
            </Badge>
            {canEdit && resolvedProjectCode && (
              <Button
                size="sm"
                variant="outline"
                leftIcon={<PlusCircle className="h-3.5 w-3.5" />}
                onClick={() => {
                  setTaskError(null)
                  setTaskModalOpen(true)
                }}
              >
                Add Task
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {!canEdit ? (
            <div className="flex items-center gap-2 rounded-sm border border-border-neutral bg-sand/60 px-3.5 py-2.5 text-xs text-editorial-blue">
              <Lock className="h-4 w-4 shrink-0 text-coral" aria-hidden="true" />
              <span>
                Only Administrators and assigned Project Managers can record progress updates or add construction tasks.
              </span>
            </div>
          ) : projects.length === 0 ? (
            <p className="text-xs text-charcoal/80">
              No projects are currently assigned to your workspace account.
            </p>
          ) : (
            <form onSubmit={handleSaveProgress} className="grid gap-3 md:grid-cols-12 md:items-end">
              {!lockProjectSelection && (
                <div className="md:col-span-3">
                  <Select
                    label="Project"
                    value={resolvedProjectCode}
                    options={projects.map((p) => ({
                      value: p.project_code,
                      label: `${p.project_code} · ${p.name}`,
                    }))}
                    onChange={(e) => {
                      const next = e.target.value
                      onSelectProjectCode?.(next)
                    }}
                  />
                </div>
              )}

              <div className={lockProjectSelection ? 'md:col-span-2' : 'md:col-span-2'}>
                <Input
                  label="Progress (%)"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  required
                  value={progressPct}
                  onChange={(e) =>
                    setProgressDraft({ key: resolvedProjectCode, value: e.target.value })
                  }
                />
              </div>

              <div className={lockProjectSelection ? 'md:col-span-3' : 'md:col-span-2'}>
                <Input
                  label="Update Date"
                  type="date"
                  required
                  max={currentIstDateKey || undefined}
                  value={updateDate}
                  onChange={(e) => setDateDraft(e.target.value)}
                />
              </div>

              <div className={lockProjectSelection ? 'md:col-span-2' : 'md:col-span-2'}>
                <Select
                  label="Status"
                  value={statusValue}
                  options={[
                    { value: 'Active', label: 'Active' },
                    { value: 'At Risk', label: 'At Risk' },
                    { value: 'Completed', label: 'Completed' },
                  ]}
                  onChange={(e) =>
                    setStatusDraft({
                      key: resolvedProjectCode,
                      value: e.target.value as 'Active' | 'At Risk' | 'Completed',
                    })
                  }
                />
              </div>

              <div className={lockProjectSelection ? 'md:col-span-5' : 'md:col-span-3'}>
                <Input
                  label="Progress Description"
                  required
                  placeholder="e.g. Completed pier cap reinforcement (Dec 10)"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-charcoal/75">
                  <Calendar className="h-3.5 w-3.5 text-editorial-blue" aria-hidden="true" />
                  Current saved progress for <strong>{resolvedProjectCode}</strong>:{' '}
                  <strong>{activeProject?.actual_progress_pct ?? 0}%</strong>
                </span>
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  isLoading={submitting}
                  leftIcon={<ClipboardPlus className="h-3.5 w-3.5" />}
                >
                  Save Progress Update
                </Button>
              </div>
            </form>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-sm border border-sage bg-ivory px-3.5 py-2 text-xs font-medium text-editorial-blue"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-sage" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && <ErrorState compact title="Progress Update Error" message={errorMsg} />}
        </CardContent>
      </Card>

      <Modal
        isOpen={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title={`Add Construction Task — ${resolvedProjectCode}`}
        description="Creates a persisted construction task under this project and updates its progress rollup."
        footer={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => setTaskModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="add-task-modal-form"
              variant="primary"
              isLoading={creatingTask}
            >
              Create Task
            </Button>
          </div>
        }
      >
        <form id="add-task-modal-form" onSubmit={handleCreateTask} className="space-y-3">
          {taskError && <ErrorState compact title="Task Creation Error" message={taskError} />}

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Task Code"
              required
              placeholder="TSK-201"
              value={taskCode}
              onChange={(e) => setTaskCode(e.target.value)}
            />
            <Input
              label="Planned Duration (Days)"
              type="number"
              min={1}
              max={365}
              required
              value={plannedDays}
              onChange={(e) => setPlannedDays(e.target.value)}
            />
          </div>

          <Input
            label="Task Name"
            required
            placeholder="Main Pier Foundation Piling"
            value={taskName}
            onChange={(e) => setTaskName(e.target.value)}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Stage Category"
              value={taskCategory}
              options={TASK_TYPES.map((t) => ({ value: t, label: t }))}
              onChange={(e) => setTaskCategory(e.target.value)}
            />
            <Select
              label="Contractor"
              value={taskContractor}
              options={CONTRACTORS.map((c) => ({ value: c, label: c }))}
              onChange={(e) => setTaskContractor(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Crew Size"
              type="number"
              min={1}
              max={500}
              value={crewSize}
              onChange={(e) => setCrewSize(e.target.value)}
            />
            <Input
              label="Weather Risk (1-5)"
              type="number"
              min={1}
              max={5}
              value={weatherRisk}
              onChange={(e) => setWeatherRisk(e.target.value)}
            />
            <Input
              label="Complexity (1-10)"
              type="number"
              min={1}
              max={10}
              value={complexityLevel}
              onChange={(e) => setComplexityLevel(e.target.value)}
            />
          </div>

          <Input
            label="Estimated Material Cost (USD)"
            type="number"
            min={100}
            value={materialCost}
            onChange={(e) => setMaterialCost(e.target.value)}
          />
        </form>
      </Modal>
    </>
  )
}
