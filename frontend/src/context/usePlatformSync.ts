import { createContext, useContext } from 'react'
import type { HealthResponse, SystemInfoResponse } from '../types/api'

export type ServiceAvailabilityStatus =
  | 'Online'
  | 'Offline'
  | 'Connecting'
  | 'Degraded'
  | 'Model Not Loaded'
  | 'Service Unavailable'

export interface PlatformServiceStatuses {
  backend: ServiceAvailabilityStatus
  database: ServiceAvailabilityStatus
  mlModel: ServiceAvailabilityStatus
  computerVision: ServiceAvailabilityStatus
  weather: ServiceAvailabilityStatus
  ollama: ServiceAvailabilityStatus
}

export interface PlatformSyncContextValue {
  isSyncing: boolean
  coreHealthy: boolean
  optionalDegraded: boolean
  services: PlatformServiceStatuses
  healthData: HealthResponse | null
  systemInfo: SystemInfoResponse | null
  errorMessage: string | null
  /** Synchronized epoch ms adjusted by backend /api/v1/time offset */
  synchronizedNowMs: number
  /** Current Asia/Kolkata YYYY-MM-DD key from synchronized clock */
  currentIstDateKey: string
  /** Last successful backend sync ISO-8601 timestamp */
  lastSyncedAt: string | null
  /** Monotonic version incremented when backend recovers from Offline -> Online or explicit resync occurs */
  syncVersion: number
  syncNow: (options?: { probeWeather?: boolean; bumpDataVersion?: boolean }) => Promise<void>
  reportWeatherLiveStatus: (available: boolean) => void
  reportCvModelLoaded: (loaded: boolean) => void
}

export const PlatformSyncContext = createContext<PlatformSyncContextValue | null>(null)

export function usePlatformSync(): PlatformSyncContextValue {
  const ctx = useContext(PlatformSyncContext)
  if (!ctx) {
    throw new Error('usePlatformSync must be used inside PlatformSyncProvider.')
  }
  return ctx
}

