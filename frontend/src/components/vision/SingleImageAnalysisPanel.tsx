import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Camera, CheckCircle2, Download, Info, Layers, RefreshCw, SlidersHorizontal } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useObjectUrl } from '../../hooks/useObjectUrl'
import {
  CHART_AXIS_TICK,
  CHART_GRID_STROKE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
} from '../../lib/theme'
import { ApiClientError, postAnalyzeImage, toUserErrorMessage } from '../../services/apiClient'
import { usePlatformSync } from '../../context/usePlatformSync'
import { formatIstTime } from '../../utils/dateTime'
import type { AnalyzeImageResponse, DetectedClassRow } from '../../types/api'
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
  Input,
  LoadingIndicator,
  Table,
  type TableColumn,
} from '../ui'
import { ImageDropzone } from './ImageDropzone'

export interface SingleImageAnalysisPanelProps {
  selectedProjectLabel: string
  onAnalysisComplete: (item: {
    kind: 'single'
    resultId: string
    summary: string
    timestamp: string
    projectLabel: string
  }) => void
}

export function SingleImageAnalysisPanel({
  selectedProjectLabel,
  onAnalysisComplete,
}: SingleImageAnalysisPanelProps) {
  const { synchronizedNowMs, reportCvModelLoaded } = usePlatformSync()
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [description, setDescription] = useState('')
  const [uploadPct, setUploadPct] = useState(0)
  const [viewMode, setViewMode] = useState<'grid' | 'slider'>('grid')
  const [compareLayer, setCompareLayer] = useState<'overlay' | 'mask'>('overlay')
  const [sliderPct, setSliderPct] = useState(50)
  const isSubmittingRef = useRef(false)
  const previewUrl = useObjectUrl(selectedFile)

  const [state, setState] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error'
    data: AnalyzeImageResponse | null
    error: string | null
    errorCode: number | null
  }>({ status: 'idle', data: null, error: null, errorCode: null })

  async function runSegmentationAnalysis() {
    if (!selectedFile || isSubmittingRef.current) return
    isSubmittingRef.current = true
    setUploadPct(0)
    setState({ status: 'loading', data: null, error: null, errorCode: null })

    try {
      const response = await postAnalyzeImage(
        {
          file: selectedFile,
          projectId: selectedProjectLabel || undefined,
          description: description || undefined,
        },
        (pct) => setUploadPct(pct),
      )

      setState({ status: 'ready', data: response, error: null, errorCode: null })
      reportCvModelLoaded(true)
      const topLabel = response.detected_classes[0]
        ? `${response.detected_classes[0].predicted_class_name} (${response.detected_classes[0].percentage_of_image_pixels}%)`
        : `${response.detected_classes_count} classes`

      onAnalysisComplete({
        kind: 'single',
        resultId: response.result_id,
        summary: `Single segmentation: ${topLabel}`,
        timestamp: formatIstTime(synchronizedNowMs, true),
        projectLabel: response.project_id ?? 'General',
      })
    } catch (err) {
      const code = err instanceof ApiClientError ? err.status : null
      setState({
        status: 'error',
        data: null,
        error: toUserErrorMessage(err, 'Failed to analyze uploaded image.'),
        errorCode: code,
      })
    } finally {
      isSubmittingRef.current = false
    }
  }

  function handleAnalyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void runSegmentationAnalysis()
  }

  function downloadDataUrl(dataUrl: string, filename: string) {
    const link = document.createElement('a')
    link.href = dataUrl
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const classColumns: TableColumn<DetectedClassRow>[] = useMemo(
    () => [
      {
        key: 'id',
        header: 'ADE20K ID',
        render: (row) => <span className="font-mono text-xs">{row.predicted_class_id}</span>,
      },
      {
        key: 'name',
        header: 'Detected Class Label',
        render: (row) => (
          <span className="font-semibold text-editorial-blue">{row.predicted_class_name}</span>
        ),
      },
      {
        key: 'pixels',
        header: 'Pixel Count',
        align: 'right',
        render: (row) => <span className="font-mono text-xs">{row.pixel_count.toLocaleString()}</span>,
      },
      {
        key: 'share',
        header: 'Image Pixel Share',
        align: 'right',
        render: (row) => (
          <Badge variant="neutral">{row.percentage_of_image_pixels.toFixed(2)}%</Badge>
        ),
      },
    ],
    [],
  )

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Single-Image Semantic Segmentation</CardTitle>
            <CardDescription>
              Analyze a construction site photograph using automated scene classification.
            </CardDescription>
          </div>
          <Badge variant="info">Vision Engine</Badge>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleAnalyze} className="space-y-4">
            <ImageDropzone
              label="Construction Site Photograph"
              file={selectedFile}
              disabled={state.status === 'loading'}
              onFileChange={(f) => {
                setSelectedFile(f)
                if (state.status !== 'idle') {
                  setState({ status: 'idle', data: null, error: null, errorCode: null })
                }
              }}
            />

            <Input
              label="Optional Description"
              maxLength={500}
              placeholder="e.g., North abutment concrete formwork inspection view"
              value={description}
              disabled={state.status === 'loading'}
              onChange={(e) => setDescription(e.target.value)}
            />

            {state.status === 'loading' && (
              <div className="space-y-2 rounded-sm border border-border-neutral bg-ivory/70 p-3">
                <div className="flex items-center justify-between text-xs font-medium text-editorial-blue">
                  <span>
                    {uploadPct < 100
                      ? `Uploading image (${uploadPct}%)...`
                      : 'Upload complete — Running site image segmentation...'}
                  </span>
                  <span className="font-mono">{uploadPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-xs bg-sand">
                  <div
                    className="h-full bg-coral transition-[width] duration-150"
                    style={{ width: `${uploadPct}%` }}
                  />
                </div>
                <LoadingIndicator inline size="sm" label="Analyzing site image features..." />
              </div>
            )}

            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                disabled={!selectedFile || state.status === 'loading'}
                isLoading={state.status === 'loading'}
                leftIcon={<Camera className="h-4 w-4" />}
              >
                Run Segmentation Analysis
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {state.status === 'error' && (
        <ErrorState
          title={
            state.errorCode === 503
              ? 'Computer Vision Model Unavailable'
              : state.errorCode === 413
                ? 'Uploaded Image Exceeds 10 MB Limit'
                : 'Image Analysis Failed'
          }
          message={state.error ?? 'Could not complete image analysis right now. Please retry.'}
          action={
            selectedFile ? (
              <Button
                type="button"
                size="sm"
                variant="primary"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => void runSegmentationAnalysis()}
              >
                Retry Analysis
              </Button>
            ) : undefined
          }
        />
      )}

      {state.status === 'ready' && state.data && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Segmentation Output Summary</CardTitle>
                <CardDescription>
                  Reference: <code className="font-mono">{state.data.result_id}</code> · Format:{' '}
                  {state.data.image_format} · Original {state.data.dimensions.width}×
                  {state.data.dimensions.height} px · Analyzed {state.data.analyzed_dimensions.width}×
                  {state.data.analyzed_dimensions.height} px
                  {typeof state.data.processing_time_ms === 'number' &&
                    ` · Processing time ${(state.data.processing_time_ms / 1000).toFixed(2)} s`}
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success" showDot>
                  <CheckCircle2 className="h-3 w-3 text-sage" aria-hidden="true" />
                  {state.data.segmentation_status}
                </Badge>
                {state.data.segmented_mask_data_url && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    leftIcon={<Download className="h-3.5 w-3.5" />}
                    onClick={() =>
                      downloadDataUrl(
                        state.data!.segmented_mask_data_url!,
                        `${state.data!.result_id}_mask.png`,
                      )
                    }
                  >
                    Download Mask
                  </Button>
                )}
                {state.data.overlay_image_data_url && (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    leftIcon={<Download className="h-3.5 w-3.5" />}
                    onClick={() =>
                      downloadDataUrl(
                        state.data!.overlay_image_data_url!,
                        `${state.data!.result_id}_overlay.png`,
                      )
                    }
                  >
                    Download Overlay
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              {/* View Switcher & Metadata Summary */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={viewMode === 'grid' ? 'primary' : 'outline'}
                    leftIcon={<Layers className="h-3.5 w-3.5" />}
                    onClick={() => setViewMode('grid')}
                  >
                    Side-by-Side View
                  </Button>
                  {previewUrl &&
                    (state.data.overlay_image_data_url || state.data.segmented_mask_data_url) && (
                      <Button
                        type="button"
                        size="sm"
                        variant={viewMode === 'slider' ? 'primary' : 'outline'}
                        leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                        onClick={() => setViewMode('slider')}
                      >
                        Compare Slider
                      </Button>
                    )}
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="neutral">
                    Original {state.data.dimensions.width}×{state.data.dimensions.height}
                  </Badge>
                  <Badge variant="info">
                    {state.data.detected_classes_count} Detected Categories
                  </Badge>
                  {typeof state.data.processing_time_ms === 'number' && (
                    <Badge variant="success">
                      {(state.data.processing_time_ms / 1000).toFixed(2)}s Inference
                    </Badge>
                  )}
                </div>
              </div>

              {/* Visual Output Panels */}
              {viewMode === 'grid' ? (
                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3 backdrop-blur-sm">
                    <p className="bx-label mb-2">1. Original Site Image</p>
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt={`Original ${state.data.original_filename}`}
                        className="max-h-72 w-full rounded-[8px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] object-contain"
                      />
                    ) : (
                      <EmptyState title="Preview cleared" description="Original preview unavailable." />
                    )}
                  </div>

                  <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3 backdrop-blur-sm">
                    <p className="bx-label mb-2">2. Color-Coded Overlay</p>
                    {state.data.overlay_image_data_url ? (
                      <img
                        src={state.data.overlay_image_data_url}
                        alt={`Color-coded segmentation overlay for ${state.data.original_filename}`}
                        className="max-h-72 w-full rounded-[8px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] object-contain"
                      />
                    ) : (
                      <EmptyState title="Overlay unavailable" description="Run analysis to render overlay." />
                    )}
                  </div>

                  <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3 backdrop-blur-sm">
                    <p className="bx-label mb-2">3. Segmentation Mask</p>
                    {state.data.segmented_mask_data_url ? (
                      <img
                        src={state.data.segmented_mask_data_url}
                        alt={`Segmentation mask for ${state.data.original_filename}`}
                        className="max-h-72 w-full rounded-[8px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] object-contain"
                      />
                    ) : (
                      <EmptyState title="Mask unavailable" description="Mask image was not returned." />
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-editorial-blue">Comparison Layer:</span>
                      <Button
                        type="button"
                        size="sm"
                        variant={compareLayer === 'overlay' ? 'primary' : 'outline'}
                        onClick={() => setCompareLayer('overlay')}
                      >
                        Color Overlay
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={compareLayer === 'mask' ? 'primary' : 'outline'}
                        onClick={() => setCompareLayer('mask')}
                      >
                        Segmentation Mask
                      </Button>
                    </div>
                    <span className="font-mono text-charcoal/75">
                      Split: {sliderPct}% Segmented / {100 - sliderPct}% Original
                    </span>
                  </div>

                  <div className="relative mx-auto max-h-[400px] w-full max-w-3xl overflow-hidden rounded-[8px] border border-[var(--bx-glass-border)] bg-black/5">
                    <img
                      src={previewUrl ?? ''}
                      alt="Original comparison base"
                      className="block max-h-[400px] w-full object-contain"
                    />
                    <img
                      src={
                        compareLayer === 'overlay'
                          ? (state.data.overlay_image_data_url ?? state.data.segmented_mask_data_url ?? '')
                          : (state.data.segmented_mask_data_url ?? '')
                      }
                      alt="Segmented comparison overlay"
                      className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                      style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                    />
                    <div
                      className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.45)]"
                      style={{ left: `${sliderPct}%` }}
                    />
                  </div>

                  <div className="mx-auto flex max-w-3xl items-center gap-3">
                    <span className="text-[11px] font-medium text-charcoal/75">Segmented</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={sliderPct}
                      aria-label="Original vs segmented comparison slider"
                      onChange={(e) => setSliderPct(Number(e.target.value))}
                      className="w-full accent-[#4680ff]"
                    />
                    <span className="text-[11px] font-medium text-charcoal/75">Original</span>
                  </div>
                </div>
              )}

              {/* Grouped Site Regions Identified */}
              {state.data.site_region_groups && state.data.site_region_groups.length > 0 && (
                <div className="space-y-2">
                  <p className="bx-label">Detected Site Region Breakdown</p>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    {state.data.site_region_groups.map((grp) => (
                      <div
                        key={grp.region}
                        className="rounded-[8px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] p-3 text-xs"
                      >
                        <p className="font-semibold text-editorial-blue">{grp.region}</p>
                        <p className="mt-1 text-lg font-semibold text-editorial-blue bx-tabular">
                          {grp.percentage_of_image_pixels.toFixed(1)}%
                        </p>
                        <p className="mt-1 truncate text-[11px] text-charcoal/70">
                          {grp.classes.join(', ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {state.data.detected_classes.length > 0 && (
                <div className="h-[230px] w-full" aria-label="Detected ADE20K class share bar chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={state.data.detected_classes.slice(0, 8)}
                      layout="vertical"
                      margin={{ top: 4, right: 24, left: 20, bottom: 4 }}
                    >
                      <CartesianGrid stroke={CHART_GRID_STROKE} strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} unit="%" tick={CHART_AXIS_TICK} />
                      <YAxis
                        type="category"
                        dataKey="predicted_class_name"
                        width={110}
                        tick={{ fill: '#7c8798', fontSize: 11, fontWeight: 500 }}
                      />
                      <Tooltip
                        formatter={(v) => [`${Number(v ?? 0).toFixed(2)}%`, 'Pixel Share']}
                        contentStyle={CHART_TOOLTIP_STYLE}
                        itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                        labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                      />
                      <Bar dataKey="percentage_of_image_pixels" fill="#4680ff" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              <Table
                caption="SegFormer ADE20K detected classes"
                columns={classColumns}
                data={state.data.detected_classes}
                rowKey={(row) => String(row.predicted_class_id)}
              />

              <div className="flex items-start gap-2 rounded-sm border border-coral/60 bg-ivory/75 p-3 text-xs text-charcoal">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-coral" aria-hidden="true" />
                <p>{state.data.interpretation_note}</p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
