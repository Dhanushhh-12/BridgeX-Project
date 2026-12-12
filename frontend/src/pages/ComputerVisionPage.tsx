import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Cpu, Info, RefreshCw } from 'lucide-react'
import { PageHeader } from '../components/layout'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Select,
  Table,
  Tabs,
  type TableColumn,
} from '../components/ui'
import { ProgressComparisonPanel, SingleImageAnalysisPanel } from '../components/vision'
import { SEGFORMER_MODEL_INFO, validateOptionalProjectId } from '../data/cvMetadata'
import {
  getBackendProjects,
  getHealth,
  getPlatformAnalytics,
  invalidateApiCache,
} from '../services/apiClient'
import type { HealthResponse, ManagedProjectRecord, PlatformAnalyticsResponse } from '../types/api'

interface SessionCvHistoryItem {
  resultId: string
  kind: 'single' | 'comparison'
  projectLabel: string
  summary: string
  timestamp: string
}

export function ComputerVisionPage() {
  const [backendProjects, setBackendProjects] = useState<ManagedProjectRecord[]>([])
  const [selectedProjectId, setSelectedProjectId] = useState<string>('custom')
  const [customProjectTag, setCustomProjectTag] = useState('')
  const [healthNonce, setHealthNonce] = useState(0)
  const [sessionHistory, setSessionHistory] = useState<SessionCvHistoryItem[]>([])
  const [dbCvHistory, setDbCvHistory] = useState<PlatformAnalyticsResponse['recent_cv_analyses']>([])

  const [apiHealth, setApiHealth] = useState<{
    status: 'loading' | 'ready' | 'error'
    data: HealthResponse | null
  }>({ status: 'loading', data: null })

  useEffect(() => {
    const controller = new AbortController()
    const forceRefresh = healthNonce > 0

    getHealth({ signal: controller.signal, forceRefresh })
      .then((data) => {
        if (!controller.signal.aborted) setApiHealth({ status: 'ready', data })
      })
      .catch(() => {
        if (!controller.signal.aborted) setApiHealth({ status: 'error', data: null })
      })

    getBackendProjects({ signal: controller.signal, forceRefresh })
      .then((res) => {
        if (controller.signal.aborted) return
        setBackendProjects(res.projects)
        setSelectedProjectId((current) =>
          current === 'custom' ? 'custom' : current || 'custom',
        )
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setBackendProjects([])
          setSelectedProjectId((current) => current || 'custom')
        }
      })

    getPlatformAnalytics({ signal: controller.signal, forceRefresh })
      .then((res) => {
        if (!controller.signal.aborted) setDbCvHistory(res.recent_cv_analyses)
      })
      .catch(() => {
        if (!controller.signal.aborted) setDbCvHistory([])
      })

    return () => {
      controller.abort()
    }
  }, [healthNonce])

  const projectOptions = useMemo(
    () => [
      ...backendProjects.map((p) => ({
        value: p.project_code,
        label: `${p.project_code} — ${p.name}`,
      })),
      { value: 'custom', label: 'Custom Project Identifier' },
    ],
    [backendProjects],
  )

  const customError = selectedProjectId === 'custom' ? validateOptionalProjectId(customProjectTag) : null

  const activeProjectReference = useMemo(() => {
    if (selectedProjectId === 'custom') {
      return customError ? '' : customProjectTag.trim()
    }
    const found = backendProjects.find((p) => p.project_code === selectedProjectId)
    return found ? found.project_code : selectedProjectId
  }, [backendProjects, customError, customProjectTag, selectedProjectId])

  const addHistoryItem = useCallback((item: SessionCvHistoryItem) => {
    setSessionHistory((prev) => [item, ...prev].slice(0, 15))
  }, [])

  const historyColumns: TableColumn<SessionCvHistoryItem>[] = useMemo(
    () => [
      {
        key: 'resultId',
        header: 'Reference ID',
        render: (row) => (
          <span className="font-mono text-xs font-semibold text-editorial-blue">{row.resultId}</span>
        ),
      },
      {
        key: 'kind',
        header: 'Analysis Mode',
        render: (row) => (
          <Badge variant={row.kind === 'comparison' ? 'info' : 'neutral'}>
            {row.kind === 'comparison' ? '2-Photo Comparison' : 'Single Segmentation'}
          </Badge>
        ),
      },
      {
        key: 'projectLabel',
        header: 'Project Reference',
        render: (row) => <span className="text-xs text-charcoal">{row.projectLabel}</span>,
      },
      {
        key: 'summary',
        header: 'Observed Result',
        render: (row) => <span className="text-xs text-charcoal/85">{row.summary}</span>,
      },
      {
        key: 'timestamp',
        header: 'Session Time',
        render: (row) => <span className="font-mono text-xs text-charcoal/75">{row.timestamp}</span>,
      },
    ],
    [],
  )

  const combinedHistory = useMemo<SessionCvHistoryItem[]>(() => {
    const seen = new Set(sessionHistory.map((item) => item.resultId))
    const persisted = dbCvHistory
      .filter((row) => !seen.has(row.result_id))
      .map((row) => ({
        resultId: row.result_id,
        kind: (row.analysis_kind === 'comparison' ? 'comparison' : 'single') as
          | 'single'
          | 'comparison',
        projectLabel: row.project_code ?? 'Unassigned',
        summary:
          row.image_diff_score_pct !== null
            ? `Diff ${row.image_diff_score_pct}% · Semantic shift ${row.semantic_change_pct}%`
            : `Single segmentation (${row.verification_status})`,
        timestamp: new Date(row.created_at).toLocaleString(),
      }))
    return [...sessionHistory, ...persisted].slice(0, 20)
  }, [dbCvHistory, sessionHistory])

  const tabItems = useMemo(
    () => [
      {
        id: 'single',
        label: 'Single-Image Segmentation',
        content: (
          <SingleImageAnalysisPanel
            selectedProjectLabel={activeProjectReference}
            onAnalysisComplete={addHistoryItem}
          />
        ),
      },
      {
        id: 'compare',
        label: 'Image Comparison & Visual Report',
        content: (
          <ProgressComparisonPanel
            selectedProjectLabel={activeProjectReference}
            onComparisonComplete={addHistoryItem}
          />
        ),
      },
      {
        id: 'history',
        label: 'Analysis History (DB + Session)',
        badge: combinedHistory.length,
        content: (
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Computer Vision Analysis History</CardTitle>
                <CardDescription>
                  Combines current browser session runs with saved inspection history records.
                </CardDescription>
              </div>
              <Badge variant="info">DATABASE DATA</Badge>
            </CardHeader>
            <CardContent>
              {combinedHistory.length === 0 ? (
                <EmptyState
                  title="No CV Analyses Run Yet"
                  description="Run a single-image segmentation or two-photo comparison to record results here."
                />
              ) : (
                <Table
                  caption="Computer vision analyses history"
                  columns={historyColumns}
                  data={combinedHistory}
                  rowKey={(row) => row.resultId}
                />
              )}
            </CardContent>
          </Card>
        ),
      },
    ],
    [activeProjectReference, addHistoryItem, combinedHistory, historyColumns],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence Engines"
        title="Computer Vision & Site Image Analysis"
        description="Run local pretrained SegFormer site segmentation and two-photo visual comparison without external cloud AI APIs."
        breadcrumbs={[{ label: 'Computer Vision' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {apiHealth.status === 'ready' && apiHealth.data ? (
              <Badge variant="success" showDot>
                API {apiHealth.data.version}: {apiHealth.data.status}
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
              onClick={() => {
                invalidateApiCache()
                setHealthNonce((n) => n + 1)
              }}
            >
              Check Backend
            </Button>
          </div>
        }
      />

      {/* Project Context Selector + Upload Policy */}
      <Card padding="sm">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 lg:items-end">
          <Select
            label="Project Reference"
            options={projectOptions}
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            helperText="Tagged cleanly in backend metadata (letters, digits, '.', '_', '-')"
          />

          {selectedProjectId === 'custom' && (
            <Input
              label="Custom Project Identifier"
              maxLength={100}
              placeholder="e.g., Bridge-Span-North"
              value={customProjectTag}
              error={customError ?? undefined}
              onChange={(e) => setCustomProjectTag(e.target.value)}
            />
          )}

          <div className="rounded-sm border border-border-neutral bg-ivory/60 px-3.5 py-2.5 text-xs">
            <span className="bx-label">Active Reference Tag</span>
            <p className="mt-0.5 font-mono font-semibold text-editorial-blue">
              {activeProjectReference || 'None (Optional)'}
            </p>
          </div>
        </div>
      </Card>

      {/* Main Analysis Tabs */}
      <Tabs items={tabItems} ariaLabel="Computer vision analysis modes" />

      {/* SegFormer Model Scope & Verified Class Limitations */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-editorial-blue" aria-hidden="true" />
            <div>
              <CardTitle>SegFormer Model Scope &amp; Limitations</CardTitle>
              <CardDescription>
                Verified against <code>{SEGFORMER_MODEL_INFO.checkpoint}</code> and{' '}
                <code>analyze_segmentation.py</code>.
              </CardDescription>
            </div>
          </div>
          <Badge variant="warning">Not Construction-Trained</Badge>
        </CardHeader>

        <CardContent className="grid gap-4 md:grid-cols-2 text-xs">
          <div className="rounded-sm border border-border-neutral bg-ivory/60 p-4 space-y-2">
            <p className="bx-label">Present General ADE20K Scene Labels</p>
            <p className="text-charcoal/85">
              {SEGFORMER_MODEL_INFO.presentRelevantLabels.join(', ')} (out of 150 general scene
              categories).
            </p>
          </div>

          <div className="rounded-sm border border-coral/60 bg-sand/40 p-4 space-y-2">
            <p className="bx-label">Absent Construction-Specific Labels</p>
            <p className="text-charcoal/85">
              <code>{SEGFORMER_MODEL_INFO.absentConstructionLabels.join(', ')}</code> do{' '}
              <strong>not</strong> exist in ADE20K. Outputs show visual scene regions—never
              certified construction progress or structural inspection verdicts.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Saved Inspection Preview Note */}
      <Card variant="sand" padding="sm">
        <div className="flex items-start gap-2.5 text-xs text-charcoal">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-coral" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-editorial-blue">Overlay Preview Note:</strong>{' '}
            Inspection metadata, detected surface percentages, and generated comparison reports are
            saved automatically in workspace history; interactive segmentation metrics appear above
            while server overlay image streaming is kept disabled.
          </p>
        </div>
      </Card>

      <Card variant="ivory" padding="sm">
        <div className="flex items-start gap-2 text-xs text-charcoal">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-editorial-blue" aria-hidden="true" />
          <span>
            Image validation active: Only verified JPEG and PNG uploads within 10 MB are accepted,
            with EXIF metadata normalized safely.
          </span>
        </div>
      </Card>
    </div>
  )
}
