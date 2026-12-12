import { useEffect, useState } from 'react'

/**
 * Debounce rapid state changes (such as search inputs) while keeping UI inputs responsive.
 */
export function useDebouncedValue<T>(value: T, delayMs = 200): T {
  const [debounced, setDebounced] = useState<T>(value)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value)
    }, delayMs)
    return () => window.clearTimeout(timer)
  }, [delayMs, value])

  return debounced
}
