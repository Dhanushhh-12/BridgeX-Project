/**
 * Centralized Asia/Kolkata (IST) Date & Time Utilities for AI Bridge X.
 *
 * Ensures consistent timezone rendering across live synchronized clocks,
 * backend sync timestamps, project update timestamps, and preserved historical records.
 */

export const APP_TIMEZONE = 'Asia/Kolkata'

const headerDateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: APP_TIMEZONE,
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
})

const shortDateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: APP_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

const timeWithSecondsFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: APP_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
})

const timeNoSecondsFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: APP_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
})

const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: APP_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
})

const dateTimeSecondsFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: APP_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
})

const isoDatePartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function parseBackendDate(value?: string | number | Date | null): Date | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }
  if (typeof value === 'number') {
    const dt = new Date(value)
    return Number.isNaN(dt.getTime()) ? null : dt
  }
  const trimmed = value.trim()
  if (!trimmed) return null

  // Pure calendar date strings ("YYYY-MM-DD") stay anchored to that IST calendar day
  const dateOnlyMatch = /^(\d{4}-\d{2}-\d{2})$/.exec(trimmed)
  if (dateOnlyMatch) {
    const dt = new Date(`${dateOnlyMatch[1]}T12:00:00+05:30`)
    return Number.isNaN(dt.getTime()) ? null : dt
  }

  // Support legacy "YYYY-MM-DD HH:MM UTC" strings safely
  const legacyUtcMatch = /^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})(?::(\d{2}))?\s+UTC$/i.exec(
    trimmed,
  )
  if (legacyUtcMatch) {
    const secs = legacyUtcMatch[3] || '00'
    const dt = new Date(`${legacyUtcMatch[1]}T${legacyUtcMatch[2]}:${secs}Z`)
    return Number.isNaN(dt.getTime()) ? null : dt
  }

  const parsed = new Date(trimmed)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function formatIstHeaderDate(input: Date | number | string): string {
  const dt = parseBackendDate(input)
  return dt ? headerDateFormatter.format(dt) : '—'
}

export function formatIstDate(input?: string | number | Date | null): string {
  const dt = parseBackendDate(input)
  return dt ? shortDateFormatter.format(dt) : '—'
}

export function formatIstTime(
  input?: string | number | Date | null,
  includeSeconds = true,
): string {
  const dt = parseBackendDate(input)
  if (!dt) return '—'
  const base = includeSeconds
    ? timeWithSecondsFormatter.format(dt)
    : timeNoSecondsFormatter.format(dt)
  return `${base.toUpperCase()} IST`
}

export function formatIstDateTime(
  input?: string | number | Date | null,
  includeSeconds = false,
): string {
  const dt = parseBackendDate(input)
  if (!dt) return '—'
  const formatted = includeSeconds
    ? dateTimeSecondsFormatter.format(dt)
    : dateTimeFormatter.format(dt)
  return `${formatted} IST`
}

export function formatIstIsoDateKey(input: Date | number | string = new Date()): string {
  const dt = parseBackendDate(input)
  if (!dt) return ''
  return isoDatePartsFormatter.format(dt)
}

