import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { cn } from '../../lib/cn'
import { EmptyState } from './EmptyState'
import { LoadingIndicator } from './LoadingIndicator'

export type SortDirection = 'asc' | 'desc'

export interface TableColumn<T> {
  key: string
  header: string
  sortable?: boolean
  align?: 'left' | 'right' | 'center'
  widthClass?: string
  render: (row: T) => ReactNode
}

export interface TableProps<T> {
  columns: TableColumn<T>[]
  data: T[]
  rowKey: (row: T, index: number) => string
  caption?: string
  isLoading?: boolean
  emptyTitle?: string
  emptyDescription?: string
  sortKey?: string
  sortDirection?: SortDirection
  onSortChange?: (key: string) => void
  className?: string
}

const ALIGN_CLASSES = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
}

export function Table<T>({
  columns,
  data,
  rowKey,
  caption,
  isLoading = false,
  emptyTitle = 'No records available',
  emptyDescription = 'Adjust your filters or load project records to view rows here.',
  sortKey,
  sortDirection = 'asc',
  onSortChange,
  className,
}: TableProps<T>) {
  if (isLoading) {
    return (
      <div className={cn('rounded-[12px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] backdrop-blur-md shadow-[var(--bx-shadow-glass)]', className)}>
        <LoadingIndicator label="Loading table records..." />
      </div>
    )
  }

  if (data.length === 0) {
    return (
      <div className={cn('rounded-[12px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] backdrop-blur-md shadow-[var(--bx-shadow-glass)]', className)}>
        <EmptyState title={emptyTitle} description={emptyDescription} />
      </div>
    )
  }

  return (
    <div
      className={cn(
        'w-full max-w-full overflow-x-auto overscroll-x-contain rounded-[12px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] shadow-[var(--bx-shadow-glass)] backdrop-blur-md',
        className,
      )}
    >
      <table className="w-full min-w-[540px] border-collapse text-sm text-[var(--bx-black)] bx-tabular">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-[var(--bx-glass-divider)] bg-[var(--bx-glass-table-head)] text-[var(--bx-black)]">
            {columns.map((col) => {
              const isSorted = sortKey === col.key
              const alignClass = ALIGN_CLASSES[col.align ?? 'left']

              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={
                    col.sortable
                      ? isSorted
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                      : undefined
                  }
                  className={cn(
                    'px-3 py-2.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap sm:px-4 sm:py-3',
                    alignClass,
                    col.widthClass,
                  )}
                >
                  {col.sortable && onSortChange ? (
                    <button
                      type="button"
                      onClick={() => onSortChange(col.key)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-[2px] hover:text-[#4680ff]',
                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4680ff]',
                        col.align === 'right' && 'flex-row-reverse',
                      )}
                    >
                      <span>{col.header}</span>
                      {isSorted ? (
                        sortDirection === 'asc' ? (
                          <ArrowUp className="h-3.5 w-3.5 text-[#4680ff]" aria-hidden="true" />
                        ) : (
                          <ArrowDown className="h-3.5 w-3.5 text-[#4680ff]" aria-hidden="true" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3.5 w-3.5 text-[var(--bx-muted)]" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--bx-glass-divider)] bg-transparent">
          {data.map((row, idx) => (
            <tr
              key={rowKey(row, idx)}
              className="transition-colors duration-150 hover:bg-[var(--bx-glass-hover)]"
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={cn(
                    'px-3 py-2.5 align-middle text-xs sm:px-4 sm:py-3 sm:text-sm text-charcoal',
                    ALIGN_CLASSES[col.align ?? 'left'],
                  )}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
