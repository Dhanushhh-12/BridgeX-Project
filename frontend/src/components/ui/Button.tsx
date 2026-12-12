import type { ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { motion, type HTMLMotionProps } from 'motion/react'
import { cn } from '../../lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: ButtonVariant
  size?: ButtonSize
  isLoading?: boolean
  leftIcon?: ReactNode
  rightIcon?: ReactNode
  children?: ReactNode
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#4680ff] text-[#ffffff] border border-[#4680ff] shadow-[0_4px_14px_rgba(70,128,255,0.28)] hover:bg-[#346ce6] hover:border-[#346ce6] active:bg-[#2c5fd0] font-semibold',
  secondary:
    'bg-[var(--bx-glass-card)] text-[var(--bx-black)] border border-[var(--bx-glass-border)] backdrop-blur-sm hover:bg-[var(--bx-glass-hover)] hover:border-[#4680ff]/35 active:bg-[var(--bx-glass-card-subtle)] font-medium',
  outline:
    'bg-[var(--bx-glass-card-subtle)] text-[#4680ff] border border-[#4680ff]/60 backdrop-blur-sm hover:bg-[#4680ff] hover:text-[#ffffff] hover:border-[#4680ff] active:bg-[#346ce6] active:border-[#346ce6] active:text-[#ffffff] font-medium',
  ghost:
    'bg-transparent text-[var(--bx-black)] border border-transparent hover:bg-[var(--bx-glass-card-subtle)] hover:text-[#4680ff] font-medium',
  danger:
    'bg-[var(--bx-glass-card)] text-[#f44336] border border-[#f44336]/50 backdrop-blur-sm hover:bg-[var(--bx-status-danger-bg)] hover:border-[#f44336] font-semibold',
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-11 px-5 text-[15px] gap-2',
}

export function Button({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled,
  leftIcon,
  rightIcon,
  className,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled || isLoading)

  return (
    <motion.button
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      whileTap={isDisabled ? undefined : { scale: 0.98 }}
      transition={{ duration: 0.1 }}
      className={cn(
        'inline-flex items-center justify-center rounded-[8px] transition-colors duration-150 select-none',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4680ff]',
        'disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        leftIcon && <span className="shrink-0" aria-hidden="true">{leftIcon}</span>
      )}
      <span>{children}</span>
      {!isLoading && rightIcon && (
        <span className="shrink-0" aria-hidden="true">
          {rightIcon}
        </span>
      )}
    </motion.button>
  )
}
