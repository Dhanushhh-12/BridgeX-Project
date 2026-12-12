import { memo, useMemo } from 'react'
import { CloudRain, Droplets, RefreshCw, Sun } from 'lucide-react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import {
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
  CHART_TOOLTIP_STYLE,
} from '../../lib/theme'
import type { WeatherResponse } from '../../types/api'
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

export interface WeatherRiskCardProps {
  siteLabel: string
  status: 'loading' | 'ready' | 'error'
  errorMessage: string | null
  weather: WeatherResponse | null
  onRetry: () => void
}

export const WeatherRiskCard = memo(function WeatherRiskCard({
  siteLabel,
  status,
  errorMessage,
  weather,
  onRetry,
}: WeatherRiskCardProps) {
  const weatherSegments = useMemo(() => {
    if (!weather || weather.daily_forecast.length === 0) return []
    const total = weather.daily_forecast.length
    const rainy = weather.rainy_days_count
    const trace = weather.daily_forecast.filter(
      (d) => !d.is_rainy && d.rainfall_mm > 0,
    ).length
    const dryClear = Math.max(0, total - rainy - trace)

    return [
      {
        name: 'Clear Dry Window',
        days: dryClear,
        pct: Math.round((dryClear / total) * 1000) / 10,
        color: '#1de9b6',
        barColor: 'bg-[#4680ff]',
        icon: Sun,
      },
      {
        name: 'Light Moisture (< threshold)',
        days: trace,
        pct: Math.round((trace / total) * 1000) / 10,
        color: '#04a9f5',
        barColor: 'bg-[#00bcd4]',
        icon: Droplets,
      },
      {
        name: 'Rain Risk Days (>= threshold)',
        days: rainy,
        pct: Math.round((rainy / total) * 1000) / 10,
        color: '#a389d4',
        barColor: 'bg-[#4caf50]',
        icon: CloudRain,
      },
    ]
  }, [weather])

  const activePieSlices = useMemo(
    () => weatherSegments.filter((seg) => seg.days > 0),
    [weatherSegments],
  )

  return (
    <Card padding="none" className="flex h-full flex-col overflow-hidden">
      <CardHeader className="min-h-[82px] px-[24px] py-4">
        <div>
          <CardTitle>Weather Risk Analytics</CardTitle>
          <CardDescription>
            Live Open-Meteo {weather ? `${weather.forecast_days}-day` : ''} forecast for {siteLabel}.
          </CardDescription>
        </div>
        <Badge
          variant={status === 'ready' ? 'info' : status === 'error' ? 'critical' : 'neutral'}
          showDot
        >
          {status === 'ready'
            ? 'LIVE API DATA'
            : status === 'error'
              ? 'SERVICE UNAVAILABLE'
              : 'Checking...'}
        </Badge>
      </CardHeader>

      <CardContent className="flex-1 space-y-4 p-[24px]">
        {status === 'loading' && (
          <LoadingIndicator label="Fetching live Open-Meteo rainfall forecast..." />
        )}

        {status === 'error' && (
          <ErrorState
            title="Live Weather Unavailable"
            message={
              errorMessage ??
              'Open-Meteo weather forecast could not be loaded. No placeholder forecast is displayed.'
            }
            action={
              <Button
                size="sm"
                variant="primary"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={onRetry}
              >
                Retry Weather Fetch
              </Button>
            }
          />
        )}

        {status === 'ready' && weather && (
          <>
            {weather.daily_forecast.length === 0 ? (
              <EmptyState
                title="Empty forecast window"
                description="No daily rainfall points were returned for this coordinate."
              />
            ) : (
              <>
                <div className="h-[195px] w-full" aria-label="Weather window distribution pie chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={activePieSlices}
                        dataKey="days"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={78}
                        stroke="#ffffff"
                        strokeWidth={2}
                      >
                        {activePieSlices.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val) => [`${val ?? 0} day(s)`, undefined]}
                        contentStyle={CHART_TOOLTIP_STYLE}
                        itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                        labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                {/* Admindek Progress Breakdown Rows (4px bars) */}
                <div className="space-y-3.5 pt-1">
                  {weatherSegments.map((seg) => {
                    const Icon = seg.icon
                    return (
                      <div key={seg.name} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="flex items-center gap-2 font-medium text-[var(--bx-black)]">
                            <Icon className="h-3.5 w-3.5 text-[var(--bx-muted)]" aria-hidden="true" />
                            <span>{seg.name}</span>
                          </span>
                          <span className="font-semibold text-[var(--bx-black)] bx-tabular">
                            {seg.pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-[4px] w-full overflow-hidden rounded-full bg-[var(--bx-light-silver)]">
                          <div
                            className={`h-full rounded-full ${seg.barColor}`}
                            style={{ width: `${Math.min(100, Math.max(0, seg.pct))}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="flex items-center justify-between border-t border-[var(--bx-light-silver)] pt-3 text-xs text-[var(--bx-muted)]">
                  <span>Total Rain: {weather.total_rainfall_mm.toFixed(1)} {weather.units}</span>
                  <span>Threshold &ge; {weather.rain_threshold_mm} mm</span>
                </div>
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
})
