import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  CloudRain,
  GitBranch,
  Lightbulb,
  ShieldAlert,
  TrendingDown,
} from 'lucide-react'
import type {
  DelayReasonItem,
  ExplainPredictionResponse,
} from '../../types/api'
import { Badge } from '../ui'
import { riskBadgeVariant } from './validatePredictionForm'

function ConfidenceTag({ reason }: { reason: DelayReasonItem }) {
  const supported = reason.confidence === 'supported_by_data'
  return (
    <Badge variant={supported ? 'info' : 'neutral'}>
      {supported ? 'Supported by Data' : 'Possible Contributing Factor'}
    </Badge>
  )
}

export interface DelayExplanationDetailsProps {
  data: ExplainPredictionResponse
  compactHeader?: boolean
}

export function DelayExplanationDetails({
  data,
  compactHeader = false,
}: DelayExplanationDetailsProps) {
  const maxShapAbs = Math.max(
    0.5,
    ...data.shap_drivers.map((d) => Math.abs(d.shap_days)),
  )

  return (
    <div className="space-y-4">
      {/* Core Prediction & Risk Metrics Strip */}
      {!compactHeader && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-[10px] border border-[#383838] bg-[#242424] px-3.5 py-3 text-white">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C0C0C0]">
              Predicted Duration
            </p>
            <p className="mt-1 text-2xl font-semibold text-white bx-tabular">
              {data.predicted_actual_duration.toFixed(1)} {data.units}
            </p>
            <p className="mt-0.5 text-[11px] text-[#E8E8E8]">Model estimate</p>
          </div>

          <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] px-3.5 py-3">
            <p className="bx-label">Planned Duration</p>
            <p className="mt-1 text-xl font-semibold text-editorial-blue bx-tabular">
              {data.original_planned_duration} {data.units}
            </p>
            <p className="mt-0.5 text-[11px] text-charcoal/70">Original schedule</p>
          </div>

          <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] px-3.5 py-3">
            <p className="bx-label">Expected Delay</p>
            <p
              className={`mt-1 text-xl font-semibold bx-tabular ${
                data.expected_delay_days > 0 ? 'text-coral' : 'text-sage'
              }`}
            >
              {data.expected_delay_days > 0
                ? `+${data.expected_delay_days.toFixed(1)}`
                : data.expected_delay_days.toFixed(1)}{' '}
              {data.units}
            </p>
            <p className="mt-0.5 text-[11px] text-charcoal/70">
              {data.expected_delay_days > 0
                ? 'Projected overrun'
                : data.expected_delay_days < 0
                  ? 'Ahead of baseline'
                  : 'Matches plan'}
            </p>
          </div>

          <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] px-3.5 py-3">
            <p className="bx-label">Delay Risk Level</p>
            <div className="mt-1.5">
              <Badge variant={riskBadgeVariant(data.delay_risk_level)} showDot>
                {data.delay_risk_level} Risk
              </Badge>
            </div>
            <p className="mt-1 text-[11px] text-charcoal/70">
              {data.project_code ? `Project ${data.project_code}` : data.task_type}
            </p>
          </div>

          <div className="rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] px-3.5 py-3">
            <p className="bx-label">Delay Probability</p>
            <p className="mt-1 text-sm font-semibold text-editorial-blue">
              {data.delay_probability_supported && data.delay_probability_pct !== null
                ? `${data.delay_probability_pct.toFixed(0)}%`
                : 'Not Supported'}
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-charcoal/70">
              Duration model outputs days
            </p>
          </div>
        </div>
      )}

      {/* 1. WHY: Delay Reason Analysis */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-3 rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-coral" aria-hidden="true" />
              <h4 className="text-xs font-semibold uppercase tracking-wide text-editorial-blue">
                1. Reasons for Delay
              </h4>
            </div>
            {data.weather_context.status === 'available' ? (
              <Badge
                variant={(data.weather_context.rainy_days_count ?? 0) > 0 ? 'warning' : 'info'}
              >
                <CloudRain className="h-3 w-3" aria-hidden="true" />
                {data.weather_context.rainy_days_count} Rainy Days ({data.weather_context.total_rainfall_mm?.toFixed(1)} mm)
              </Badge>
            ) : (
              <Badge variant="neutral">{data.weather_context.status === 'offline' ? 'Weather Offline' : 'No Site Coords'}</Badge>
            )}
          </div>

          {/* Main Reason */}
          <div className="rounded-[8px] border border-coral/35 bg-ivory/75 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-editorial-blue">
                Main Reason: {data.main_reason.title}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <ConfidenceTag reason={data.main_reason} />
                {data.main_reason.impact_days !== null && data.main_reason.impact_days > 0 && (
                  <Badge variant="warning">+{data.main_reason.impact_days.toFixed(2)}d impact</Badge>
                )}
              </div>
            </div>
            <p className="mt-1.5 leading-relaxed text-charcoal/85">{data.main_reason.evidence}</p>
          </div>

          {/* Contributing Factors */}
          {data.contributing_factors.length > 0 && (
            <div className="space-y-2">
              <p className="bx-label">Other Contributing Factors</p>
              <div className="space-y-2">
                {data.contributing_factors.map((factor) => (
                  <div
                    key={factor.id}
                    className="rounded-[8px] border border-border-neutral bg-ivory/50 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-editorial-blue">{factor.title}</span>
                      <div className="flex items-center gap-1.5">
                        <ConfidenceTag reason={factor} />
                        {factor.impact_days !== null && factor.impact_days > 0 && (
                          <span className="font-mono text-[11px] text-coral">
                            +{factor.impact_days.toFixed(2)}d
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-charcoal/80">
                      {factor.evidence}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.weather_context.status !== 'available' && (
            <p className="text-[11px] text-charcoal/70">{data.weather_context.note}</p>
          )}
        </div>

        {/* Per-Prediction Model Drivers (SHAP) */}
        <div className="space-y-3 rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-4 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-editorial-blue">
              Model Feature Attribution
            </h4>
            {data.shap_baseline_days !== null && (
              <span className="font-mono text-[11px] text-charcoal/70">
                Base {data.shap_baseline_days.toFixed(1)}d
              </span>
            )}
          </div>

          {data.shap_drivers.length === 0 ? (
            <p className="text-xs text-charcoal/75">
              Per-feature attribution details are unavailable for this prediction.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.shap_drivers.map((drv) => {
                const widthPct = Math.min(
                  100,
                  Math.round((Math.abs(drv.shap_days) / maxShapAbs) * 100),
                )
                const pushesUp = drv.shap_days > 0.05
                const pushesDown = drv.shap_days < -0.05
                return (
                  <div key={drv.feature} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-charcoal">{drv.label}</span>
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold ${
                          pushesUp
                            ? 'text-coral'
                            : pushesDown
                              ? 'text-sage'
                              : 'text-charcoal/65'
                        }`}
                      >
                        {drv.shap_days > 0 ? `+${drv.shap_days.toFixed(2)}d` : `${drv.shap_days.toFixed(2)}d`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sand">
                        <div
                          className={`h-full rounded-full ${
                            pushesUp
                              ? 'bg-coral'
                              : pushesDown
                                ? 'bg-sage'
                                : 'bg-charcoal/30'
                          }`}
                          style={{ width: `${Math.max(6, widthPct)}%` }}
                        />
                      </div>
                      <span className="w-24 truncate text-right font-mono text-[10px] text-charcoal/70">
                        {drv.input_value}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* 2. WHAT HAPPENS NEXT & 3. RECOMMENDED PREVENTIVE ACTIONS */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Expected Impact */}
        <div className="space-y-3 rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-4">
          <div className="flex items-center gap-2">
            <TrendingDown className="h-4 w-4 text-editorial-blue" aria-hidden="true" />
            <h4 className="text-xs font-semibold uppercase tracking-wide text-editorial-blue">
              2. Expected Impact — What Happens Next
            </h4>
          </div>

          <ul className="space-y-2 text-xs text-charcoal/85">
            {data.expected_consequences.consequence_items.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2 leading-relaxed">
                <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-coral" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {data.expected_consequences.downstream_tasks.length > 0 && (
            <div className="space-y-1.5 border-t border-border-neutral pt-2.5">
              <p className="bx-label flex items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 text-editorial-blue" aria-hidden="true" />
                Downstream Dependent Tasks ({data.expected_consequences.downstream_tasks.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {data.expected_consequences.downstream_tasks.map((dep) => (
                  <span
                    key={dep.task_code}
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-border-neutral bg-ivory/75 px-2.5 py-1 text-[11px] text-charcoal"
                  >
                    <span className="font-mono font-semibold text-editorial-blue">
                      {dep.task_code}
                    </span>
                    <span>{dep.category}</span>
                    <Badge
                      variant={
                        dep.status === 'Delayed'
                          ? 'critical'
                          : dep.status === 'Completed'
                            ? 'success'
                            : 'neutral'
                      }
                    >
                      {dep.status}
                    </Badge>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Recommended Preventive Actions */}
        <div className="space-y-3 rounded-[10px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-4">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-sage" aria-hidden="true" />
            <h4 className="text-xs font-semibold uppercase tracking-wide text-editorial-blue">
              3. Recommended Preventive Actions
            </h4>
          </div>

          <div className="space-y-2">
            {data.recommended_actions.map((rec, idx) => (
              <div
                key={`${rec.category}-${idx}`}
                className="rounded-[8px] border border-border-neutral bg-ivory/65 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-editorial-blue">{rec.category}</span>
                  <Badge
                    variant={
                      rec.priority === 'High'
                        ? 'critical'
                        : rec.priority === 'Medium'
                          ? 'warning'
                          : 'success'
                    }
                  >
                    {rec.priority} Priority
                  </Badge>
                </div>
                <p className="mt-1 font-medium text-charcoal">{rec.action}</p>
                <p className="mt-1 text-[11px] text-charcoal/75">
                  Addresses: {rec.target_factor} — {rec.rationale}
                </p>
              </div>
            ))}
          </div>

          {data.ai_brief_status === 'available' && data.ai_advisory_brief && (
            <div className="rounded-[8px] border border-[#4680ff]/35 bg-ivory/80 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-editorial-blue">
                <Bot className="h-3.5 w-3.5 text-coral" aria-hidden="true" />
                AI Engineer Briefing
              </p>
              <p className="mt-1 whitespace-pre-line leading-relaxed text-charcoal/85">
                {data.ai_advisory_brief}
              </p>
            </div>
          )}

          {data.ai_brief_status === 'unavailable' && (
            <div className="flex items-center gap-2 text-[11px] text-charcoal/70">
              <AlertTriangle className="h-3.5 w-3.5 text-coral" aria-hidden="true" />
              <span>AI summary briefing is currently offline; deterministic recommendations above remain active.</span>
            </div>
          )}

          {data.expected_delay_days <= 0 && (
            <div className="flex items-center gap-2 text-[11px] text-sage">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Projected within baseline schedule; keep routine monitoring active.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
