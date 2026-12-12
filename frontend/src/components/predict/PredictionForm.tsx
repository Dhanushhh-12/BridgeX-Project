import { useState, type FormEvent } from 'react'
import { Play, RotateCcw } from 'lucide-react'
import {
  CONTRACTORS,
  PREDICTION_PRESETS,
  TASK_TYPES,
} from '../../data/mlModelMetadata'
import type {
  ExplainPredictionPayload,
  ManagedProjectRecord,
  PredictionRequestPayload,
} from '../../types/api'
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Select } from '../ui'
import {
  validatePredictionForm,
  type PredictionFormErrors,
  type PredictionFormState,
} from './validatePredictionForm'

export interface PredictionFormProps {
  isSubmitting: boolean
  projects?: ManagedProjectRecord[]
  externalSeed?: ExplainPredictionPayload | null
  onSubmitPayload: (payload: ExplainPredictionPayload) => void
}

function buildFormState(seed: ExplainPredictionPayload | null): PredictionFormState {
  const src = seed ?? PREDICTION_PRESETS[0].payload
  return {
    task_type: src.task_type,
    contractor: src.contractor,
    planned_duration: String(src.planned_duration),
    crew_size: String(src.crew_size),
    material_cost: String(src.material_cost),
    weather_risk: String(src.weather_risk),
    complexity_level: String(src.complexity_level),
  }
}

export function PredictionForm({
  isSubmitting,
  projects = [],
  externalSeed = null,
  onSubmitPayload,
}: PredictionFormProps) {
  const [form, setForm] = useState<PredictionFormState>(() => buildFormState(externalSeed))
  const [taskName, setTaskName] = useState(externalSeed?.task_name ?? '')
  const [projectCode, setProjectCode] = useState(externalSeed?.project_code ?? '')
  const [taskCode, setTaskCode] = useState(externalSeed?.task_code ?? '')
  const [includeAiBrief, setIncludeAiBrief] = useState(externalSeed?.include_ai_brief ?? false)
  const [errors, setErrors] = useState<PredictionFormErrors>({})

  function applyPreset(presetPayload: PredictionRequestPayload) {
    setForm({
      task_type: presetPayload.task_type,
      contractor: presetPayload.contractor,
      planned_duration: String(presetPayload.planned_duration),
      crew_size: String(presetPayload.crew_size),
      material_cost: String(presetPayload.material_cost),
      weather_risk: String(presetPayload.weather_risk),
      complexity_level: String(presetPayload.complexity_level),
    })
    setTaskName('')
    setTaskCode('')
    setErrors({})
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const check = validatePredictionForm(form)
    if (!check.valid) {
      setErrors(check.errors)
      return
    }
    setErrors({})
    onSubmitPayload({
      ...check.payload,
      task_name: taskName.trim() || undefined,
      project_code: projectCode || undefined,
      task_code: taskCode || undefined,
      include_weather: true,
      include_ai_brief: includeAiBrief,
    })
  }

  const taskOptions = TASK_TYPES.map((t) => ({
    value: t,
    label: t,
  }))

  const contractorOptions = CONTRACTORS.map((c) => ({
    value: c,
    label: c,
  }))

  const projectOptions = [
    { value: '', label: 'None (Scenario Only)' },
    ...projects.map((p) => ({
      value: p.project_code,
      label: `${p.project_code} — ${p.name}`,
    })),
  ]

  const weatherOptions = [
    { value: '1', label: '1 — Clear / Low Risk' },
    { value: '2', label: '2 — Mild Weather Risk' },
    { value: '3', label: '3 — Moderate Weather Risk' },
    { value: '4', label: '4 — Elevated Rain/Wind Risk' },
    { value: '5', label: '5 — Severe Weather Risk' },
  ]

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Task Delay &amp; Impact Simulator</CardTitle>
          <CardDescription>
            Estimate duration and analyze causes, downstream impacts, and preventive actions.
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PREDICTION_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              type="button"
              size="sm"
              variant="outline"
              onClick={() => applyPreset(preset.payload)}
            >
              {preset.label}
            </Button>
          ))}
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Task Name (Optional)"
              maxLength={140}
              placeholder="e.g., Viaduct Pier Pouring"
              value={taskName}
              onChange={(e) => setTaskName(e.target.value)}
            />

            <Select
              label="Link Project Context (Optional)"
              options={projectOptions}
              value={projectCode}
              helperText="Links live site rainfall and task dependencies"
              onChange={(e) => {
                setProjectCode(e.target.value)
                setTaskCode('')
              }}
            />

            <Select
              label="Construction Task Type"
              options={taskOptions}
              value={form.task_type}
              error={errors.task_type}
              helperText="Construction stage category"
              required
              onChange={(e) => setForm((prev) => ({ ...prev, task_type: e.target.value }))}
            />

            <Select
              label="Responsible Contractor"
              options={contractorOptions}
              value={form.contractor}
              error={errors.contractor}
              helperText="Assigned construction contractor"
              required
              onChange={(e) => setForm((prev) => ({ ...prev, contractor: e.target.value }))}
            />

            <Input
              label="Planned Duration (Days)"
              type="number"
              min={1}
              max={365}
              step={1}
              value={form.planned_duration}
              error={errors.planned_duration}
              helperText="Integer range: 1 to 365 days"
              required
              onChange={(e) => setForm((prev) => ({ ...prev, planned_duration: e.target.value }))}
            />

            <Input
              label="Crew Size (Workers)"
              type="number"
              min={1}
              max={500}
              step={1}
              value={form.crew_size}
              error={errors.crew_size}
              helperText="Integer range: 1 to 500 workers"
              required
              onChange={(e) => setForm((prev) => ({ ...prev, crew_size: e.target.value }))}
            />

            <Input
              label="Material Cost (USD)"
              type="number"
              min={100}
              max={10000000}
              step="0.01"
              value={form.material_cost}
              error={errors.material_cost}
              helperText="Numeric range: $100 to $10,000,000"
              required
              onChange={(e) => setForm((prev) => ({ ...prev, material_cost: e.target.value }))}
            />

            <Select
              label="Weather Risk Score (1–5)"
              options={weatherOptions}
              value={form.weather_risk}
              error={errors.weather_risk}
              helperText="Exposure scale from 1 (low) to 5 (severe)"
              required
              onChange={(e) => setForm((prev) => ({ ...prev, weather_risk: e.target.value }))}
            />

            <Input
              label="Engineering Complexity (1–10)"
              type="number"
              min={1}
              max={10}
              step={1}
              value={form.complexity_level}
              error={errors.complexity_level}
              helperText="Integer score from 1 (simple) to 10 (very complex)"
              required
              onChange={(e) => setForm((prev) => ({ ...prev, complexity_level: e.target.value }))}
            />

            <div className="flex flex-col justify-center rounded-sm border border-border-neutral bg-ivory/60 px-3.5 py-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-editorial-blue">
                  <input
                    type="checkbox"
                    checked={includeAiBrief}
                    onChange={(e) => setIncludeAiBrief(e.target.checked)}
                    className="h-3.5 w-3.5 accent-editorial-blue"
                  />
                  Include AI Mitigation Briefing
                </label>
                <Badge variant="neutral">Optional</Badge>
              </div>
              <p className="mt-1 text-[11px] text-charcoal/75">
                Adds a concise local AI summary alongside deterministic recommendations.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-neutral pt-4">
            <Button
              type="button"
              variant="outline"
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={() => applyPreset(PREDICTION_PRESETS[0].payload)}
            >
              Reset Default
            </Button>

            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              leftIcon={<Play className="h-4 w-4" />}
            >
              Analyze Delay &amp; Actions
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
