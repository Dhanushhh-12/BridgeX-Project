import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  helperText?: string
  error?: string
  leftAddon?: ReactNode
}

export function Input({
  id,
  label,
  helperText,
  error,
  leftAddon,
  required,
  className,
  ...rest
}: InputProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const helperId = helperText ? `${inputId}-helper` : undefined
  const errorId = error ? `${inputId}-error` : undefined
  const describedBy = [errorId, helperId].filter(Boolean).join(' ') || undefined

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="text-xs font-semibold uppercase tracking-wide text-editorial-blue"
        >
          {label}
          {required && (
            <span className="ml-1 text-coral" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}

      <div className="relative flex items-center">
        {leftAddon && (
          <span
            className="pointer-events-none absolute left-3 flex items-center text-editorial-blue/70"
            aria-hidden="true"
          >
            {leftAddon}
          </span>
        )}
        <input
          id={inputId}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={cn(
            'h-10 w-full rounded-[8px] border bg-[var(--bx-glass-input)] px-3 text-sm text-[var(--bx-black)] placeholder:text-[var(--bx-muted)]/85 backdrop-blur-sm',
            'transition-colors duration-150',
            'focus-visible:border-[#4680ff] focus-visible:bg-[var(--bx-glass-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4680ff]/20',
            'disabled:cursor-not-allowed disabled:bg-[var(--bx-glass-card-subtle)] disabled:text-[var(--bx-muted)]',
            Boolean(leftAddon) && 'pl-9',
            error
              ? 'border-[#f44336]'
              : 'border-[var(--bx-glass-border)] hover:border-[#4680ff]/45',
            className,
          )}
          {...rest}
        />
      </div>

      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-editorial-blue border-l-2 border-coral pl-2">
          {error}
        </p>
      )}

      {!error && helperText && (
        <p id={helperId} className="text-xs text-charcoal/75">
          {helperText}
        </p>
      )}
    </div>
  )
}
