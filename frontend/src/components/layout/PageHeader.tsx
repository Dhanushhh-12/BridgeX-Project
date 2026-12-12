import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { Breadcrumbs, type BreadcrumbItem } from './Breadcrumbs'

export interface PageHeaderProps {
  title: string
  description?: string
  eyebrow?: string
  breadcrumbs?: BreadcrumbItem[]
  actions?: ReactNode
  className?: string
}

export function PageHeader({
  title,
  description,
  eyebrow,
  breadcrumbs,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        'bx-page-header flex flex-col gap-3 rounded-[14px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] px-5 py-4 shadow-[var(--bx-shadow-glass)] backdrop-blur-md sm:flex-row sm:items-end sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        {eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--bx-muted)]">
            {eyebrow}
          </p>
        )}
        <h1 className="bx-heading-page break-words leading-tight">{title}</h1>
        {breadcrumbs && breadcrumbs.length > 0 && (
          <Breadcrumbs items={breadcrumbs} className="pt-0.5" />
        )}
        {description && (
          <p className="bx-body max-w-3xl pt-1 text-[13px] text-[var(--bx-muted)]">
            {description}
          </p>
        )}
      </div>

      {actions && (
        <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto sm:gap-2.5">
          {actions}
        </div>
      )}
    </div>
  )
}
