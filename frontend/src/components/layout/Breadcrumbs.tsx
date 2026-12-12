import { ChevronRight, Home } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '../../lib/cn'

export interface BreadcrumbItem {
  label: string
  to?: string
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[]
  className?: string
}

export function Breadcrumbs({ items, className }: BreadcrumbsProps) {
  return (
    <nav aria-label="Breadcrumb" className={cn('flex items-center', className)}>
      <ol className="flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--bx-muted)]">
        <li className="inline-flex items-center">
          <Link
            to="/overview"
            className="inline-flex items-center gap-1.5 rounded-[2px] py-0.5 font-normal text-[var(--bx-muted)] transition-colors hover:text-[#4680ff]"
          >
            <Home className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Dashboard</span>
          </Link>
        </li>

        {items.map((item, idx) => {
          const isLast = idx === items.length - 1
          return (
            <li key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--bx-muted)]" aria-hidden="true" />
              {isLast || !item.to ? (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  className={cn(
                    'py-0.5',
                    isLast ? 'font-medium text-[var(--bx-black)]' : 'text-[var(--bx-muted)]',
                  )}
                >
                  {item.label}
                </span>
              ) : (
                <Link
                  to={item.to}
                  className="rounded-[2px] py-0.5 text-[var(--bx-muted)] transition-colors hover:text-[#4680ff]"
                >
                  {item.label}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
