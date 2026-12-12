import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn'

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'critical'

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
  showDot?: boolean
  children: ReactNode
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-[var(--bx-glass-card-subtle)] text-[var(--bx-muted)] border-[var(--bx-glass-border)] backdrop-blur-xs',
  info: 'bg-[#4680ff]/12 text-[#346ce6] border-[#4680ff]/30',
  success: 'bg-[#4caf50]/14 text-[#2e7d32] border-[#4caf50]/30',
  warning: 'bg-[#f59300]/14 text-[#b26a00] border-[#f59300]/30',
  critical: 'bg-[#f44336]/14 text-[#d32f2f] border-[#f44336]/30',
}

const DOT_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-[#7c8798]',
  info: 'bg-[#4680ff]',
  success: 'bg-[#4caf50]',
  warning: 'bg-[#f59300]',
  critical: 'bg-[#f44336]',
}

export function Badge({
  variant = 'neutral',
  showDot = false,
  className,
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-xs font-semibold tracking-wide',
        BADGE_CLASSES[variant],
        className,
      )}
      {...rest}
    >
      {showDot && (
        <span
          className={cn('h-1.5 w-1.5 rounded-full shrink-0', DOT_CLASSES[variant])}
          aria-hidden="true"
        />
      )}
      <span>{children}</span>
    </span>
  )
}
