export interface AiThemePalette {
  bg: string
  panel: string
  sand: string
  orange: string
  deepOrange: string
  black: string
  muted: string
  border: string
  gridStroke: string
  tooltipBg: string
  tooltipBorder: string
  tooltipText: string
  success: string
  warning: string
  danger: string
  blue: string
  cyan: string
  green: string
  sky: string
  teal: string
  purple: string
  navy: string
  yellow: string
}

export const BRAND_PALETTE: AiThemePalette = {
  bg: '#f4f7fa',
  panel: '#ffffff',
  sand: '#e9edf2',
  orange: '#f59300',
  deepOrange: '#4680ff',
  black: '#1f2d41',
  muted: '#7c8798',
  border: '#e9edf2',
  gridStroke: '#e9edf2',
  tooltipBg: '#263548',
  tooltipBorder: '#354861',
  tooltipText: '#ffffff',
  success: '#4caf50',
  warning: '#f59300',
  danger: '#f44336',
  blue: '#4680ff',
  cyan: '#00bcd4',
  green: '#4caf50',
  sky: '#04a9f5',
  teal: '#1de9b6',
  purple: '#a389d4',
  navy: '#263548',
  yellow: '#f5b700',
}

export const CHART_TOOLTIP_STYLE = {
  backgroundColor: 'rgba(24, 38, 58, 0.90)',
  backdropFilter: 'blur(12px)',
  borderColor: 'rgba(255, 255, 255, 0.16)',
  color: '#ffffff',
  borderRadius: '10px',
  boxShadow: '0 10px 28px rgba(12, 24, 44, 0.25)',
  fontSize: '12px',
} as const

export const CHART_TOOLTIP_ITEM_STYLE = { color: '#ffffff' } as const
export const CHART_TOOLTIP_LABEL_STYLE = { color: '#c5cedb', fontWeight: 600 } as const
export const CHART_AXIS_TICK = { fill: '#55657a', fontSize: 11 } as const
export const CHART_GRID_STROKE = 'rgba(31, 45, 65, 0.10)'

export function getThemePalette(): AiThemePalette {
  return BRAND_PALETTE
}

export function useThemePalette(): AiThemePalette {
  return BRAND_PALETTE
}
