import { Clock, Info } from 'lucide-react'
import type { ExplainPredictionResponse, PredictionRequestPayload } from '../../types/api'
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
} from '../ui'
import { DelayExplanationDetails } from './DelayExplanationDetails'
import { riskBadgeVariant } from './validatePredictionForm'

export interface PredictionResultCardProps {
  status: 'idle' | 'loading' | 'ready' | 'error'
  input: PredictionRequestPayload | null
  result: ExplainPredictionResponse | null
  errorMessage: string | null
  errorStatusCode: number | null
  onRetry: () => void
}

export function PredictionResultCard({
  status,
  input,
  result,
  errorMessage,
  errorStatusCode,
  onRetry,
}: PredictionResultCardProps) {
  return (
    <Card className="flex flex-col">
      <CardHeader>
        <div>
          <CardTitle>
            {status === 'ready' && result ? result.task_name : 'Delay Intelligence Output'}
          </CardTitle>
          <CardDescription>
            Predicted duration, risk level, delay drivers, downstream consequences, and preventive actions.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {status === 'ready' && result && (
            <Badge variant={riskBadgeVariant(result.delay_risk_level)} showDot>
              {result.delay_risk_level} Risk
            </Badge>
          )}
          <Badge variant={status === 'ready' ? 'info' : status === 'error' ? 'warning' : 'neutral'} showDot>
            {status === 'ready'
              ? 'Online'
              : status === 'error'
                ? errorStatusCode === 503
                  ? 'Model Not Loaded'
                  : 'Service Unavailable'
                : 'Ready'}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="flex-1 space-y-4">
        {status === 'idle' && (
          <EmptyState
            icon={<Clock className="h-5 w-5 text-editorial-blue" />}
            title="Submit Task Inputs to Analyze Delays"
            description="Configure task parameters above (or click Simulate on any portfolio task below) to view reasons, consequences, and mitigation steps."
          />
        )}

        {status === 'loading' && (
          <LoadingIndicator label="Running duration forecast, feature attribution, weather & dependency analysis..." />
        )}

        {status === 'error' && (
          <ErrorState
            title={
              errorStatusCode === 503
                ? 'Prediction Model Unavailable'
                : errorStatusCode === 422 || errorStatusCode === 400
                  ? 'Input Validation Rejected'
                  : 'Prediction Request Failed'
            }
            message={
              errorMessage ??
              'The prediction model is temporarily unavailable. Please try again in a moment.'
            }
            action={
              <Button size="sm" variant="primary" onClick={onRetry}>
                Retry Prediction
              </Button>
            }
          />
        )}

        {status === 'ready' && input && result && (
          <div className="space-y-4">
            <DelayExplanationDetails data={result} />

            <div className="flex items-start gap-2 text-[11px] text-charcoal/75">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-editorial-blue" aria-hidden="true" />
              <span>
                Input evaluated: {input.task_type} · {input.contractor} · Crew {input.crew_size} ·
                Material Cost ${input.material_cost.toLocaleString()} · Weather {input.weather_risk}/5 ·
                Complexity {input.complexity_level}/10
              </span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
