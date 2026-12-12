import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  getHealth,
  getServerTime,
  getSystemInfo,
  invalidateApiCache,
  subscribeServerTimeUpdates,
  toUserErrorMessage,
} from '../services/apiClient'
import type { HealthResponse, ServerTimePayload, SystemInfoResponse } from '../types/api'
import { formatIstIsoDateKey } from '../utils/dateTime'
import { useAuth } from './useAuth'
import {
  PlatformSyncContext,
  type PlatformServiceStatuses,
  type PlatformSyncContextValue,
  type ServiceAvailabilityStatus,
} from './usePlatformSync'

const POLL_INTERVAL_MS = 30_000
const WEATHER_PROBE_INTERVAL_MS = 120_000

const INITIAL_SERVICES: PlatformServiceStatuses = {
  backend: 'Connecting',
  database: 'Connecting',
  mlModel: 'Connecting',
  computerVision: 'Connecting',
  weather: 'Connecting',
  ollama: 'Connecting',
}

function mapCvStatus(
  sys?: SystemInfoResponse | null,
  health?: HealthResponse | null,
): ServiceAvailabilityStatus {
  const cv = sys?.services?.computer_vision
  if (cv) {
    if (cv.status === 'healthy') return 'Online'
    if (cv.status === 'degraded') return 'Degraded'
    return 'Service Unavailable'
  }
  if (health?.computer_vision === 'healthy') return 'Online'
  if (health?.computer_vision === 'degraded') return 'Degraded'
  if (health?.computer_vision === 'unavailable') return 'Service Unavailable'
  return 'Connecting'
}

export function PlatformSyncProvider({ children }: { children: ReactNode }) {
  const { status: authStatus } = useAuth()

  const [isSyncing, setIsSyncing] = useState(true)
  const [healthData, setHealthData] = useState<HealthResponse | null>(null)
  const [systemInfo, setSystemInfo] = useState<SystemInfoResponse | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null)
  const [syncVersion, setSyncVersion] = useState(0)
  const [serverOffsetMs, setServerOffsetMs] = useState(0)
  const [clientNowMs, setClientNowMs] = useState(() => Date.now())
  const [liveWeatherOverride, setLiveWeatherOverride] = useState<boolean | null>(null)
  const [cvLoadedOverride, setCvLoadedOverride] = useState(false)

  const wasBackendOfflineRef = useRef(false)
  const lastWeatherProbeAtRef = useRef(0)
  const syncControllerRef = useRef<AbortController | null>(null)

  const applyServerTime = useCallback((st: ServerTimePayload) => {
    if (typeof st.timestamp_ms === 'number' && Number.isFinite(st.timestamp_ms)) {
      const nextOffset = st.timestamp_ms - Date.now()
      setServerOffsetMs(nextOffset)
      setLastSyncedAt(st.iso_8601)
    }
  }, [])

  useEffect(() => {
    subscribeServerTimeUpdates(applyServerTime)
    return () => {
      subscribeServerTimeUpdates(null)
    }
  }, [applyServerTime])

  const syncNow = useCallback(
    async (options?: { probeWeather?: boolean; bumpDataVersion?: boolean }) => {
      syncControllerRef.current?.abort()
      const controller = new AbortController()
      syncControllerRef.current = controller

      const nowMs = Date.now()
      const shouldProbeWeather =
        options?.probeWeather ?? nowMs - lastWeatherProbeAtRef.current >= WEATHER_PROBE_INTERVAL_MS

      setIsSyncing(true)
      try {
        const [timeResult, healthResult, sysResult] = await Promise.allSettled([
          getServerTime({ signal: controller.signal, forceRefresh: true }),
          getHealth({ signal: controller.signal, forceRefresh: true }),
          getSystemInfo(shouldProbeWeather, { signal: controller.signal, forceRefresh: true }),
        ])

        if (controller.signal.aborted) return

        const hasCoreResponse =
          healthResult.status === 'fulfilled' ||
          sysResult.status === 'fulfilled' ||
          timeResult.status === 'fulfilled'

        if (timeResult.status === 'fulfilled') {
          applyServerTime(timeResult.value)
        }
        if (healthResult.status === 'fulfilled') {
          setHealthData(healthResult.value)
          if (healthResult.value.server_time) {
            applyServerTime(healthResult.value.server_time)
          }
        }
        if (sysResult.status === 'fulfilled') {
          setSystemInfo(sysResult.value)
          if (shouldProbeWeather) {
            lastWeatherProbeAtRef.current = Date.now()
            const wAvail = sysResult.value.services?.weather.available
            if (typeof wAvail === 'boolean') {
              setLiveWeatherOverride(wAvail)
            }
          }
          if (sysResult.value.server_time) {
            applyServerTime(sysResult.value.server_time)
          }
        }

        if (hasCoreResponse) {
          setErrorMessage(null)
          const recoveredFromOffline = wasBackendOfflineRef.current
          wasBackendOfflineRef.current = false
          if (recoveredFromOffline || options?.bumpDataVersion) {
            invalidateApiCache()
            setSyncVersion((v) => v + 1)
          }
        } else {
          wasBackendOfflineRef.current = true
          const firstErr =
            healthResult.status === 'rejected'
              ? healthResult.reason
              : sysResult.status === 'rejected'
                ? sysResult.reason
                : timeResult.status === 'rejected'
                  ? timeResult.reason
                  : null
          setHealthData(null)
          setSystemInfo(null)
          setErrorMessage(
            toUserErrorMessage(
              firstErr,
              'Backend services are currently unreachable. Retrying automatically.',
            ),
          )
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSyncing(false)
        }
      }
    },
    [applyServerTime],
  )

  // Initial automatic sync on app open + periodic background sync
  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void syncNow({ probeWeather: true })
    }, 0)

    const pollTimer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return
      }
      void syncNow({ probeWeather: false })
    }, POLL_INTERVAL_MS)

    function handleOnline() {
      void syncNow({ probeWeather: true, bumpDataVersion: true })
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        void syncNow({ probeWeather: false })
      }
    }

    window.addEventListener('online', handleOnline)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.clearTimeout(initTimer)
      window.clearInterval(pollTimer)
      window.removeEventListener('online', handleOnline)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      syncControllerRef.current?.abort()
    }
  }, [syncNow])

  // Clear cached user-scoped reads and re-sync immediately when authentication session changes
  const prevAuthStatusRef = useRef(authStatus)
  useEffect(() => {
    if (prevAuthStatusRef.current !== authStatus) {
      prevAuthStatusRef.current = authStatus
      invalidateApiCache()
      const timer = window.setTimeout(() => {
        setSyncVersion((v) => v + 1)
        void syncNow({ probeWeather: false })
      }, 0)
      return () => {
        window.clearTimeout(timer)
      }
    }
  }, [authStatus, syncNow])

  // Live 1-second synchronized IST clock ticker + automatic midnight date rollover re-sync
  const synchronizedNowMs = clientNowMs + serverOffsetMs
  const currentIstDateKey = formatIstIsoDateKey(synchronizedNowMs)
  const prevDateKeyRef = useRef(currentIstDateKey)

  useEffect(() => {
    const tickTimer = window.setInterval(() => {
      setClientNowMs(Date.now())
    }, 1000)
    return () => {
      window.clearInterval(tickTimer)
    }
  }, [])

  useEffect(() => {
    if (prevDateKeyRef.current && currentIstDateKey && prevDateKeyRef.current !== currentIstDateKey) {
      prevDateKeyRef.current = currentIstDateKey
      invalidateApiCache()
      const timer = window.setTimeout(() => {
        setSyncVersion((v) => v + 1)
        void syncNow({ probeWeather: true })
      }, 0)
      return () => {
        window.clearTimeout(timer)
      }
    } else {
      prevDateKeyRef.current = currentIstDateKey
    }
  }, [currentIstDateKey, syncNow])

  const reportWeatherLiveStatus = useCallback((available: boolean) => {
    setLiveWeatherOverride(available)
  }, [])

  const reportCvModelLoaded = useCallback((loaded: boolean) => {
    if (loaded) setCvLoadedOverride(true)
  }, [])

  const services = useMemo<PlatformServiceStatuses>(() => {
    if (!healthData && !systemInfo) {
      return errorMessage
        ? {
            backend: 'Offline',
            database: 'Offline',
            mlModel: 'Offline',
            computerVision: 'Offline',
            weather: 'Offline',
            ollama: 'Offline',
          }
        : INITIAL_SERVICES
    }

    const dbConnected =
      systemInfo?.services?.database.connected ?? healthData?.database === 'connected'
    const mlLoaded =
      systemInfo?.services?.ml_model.loaded ?? healthData?.ml_model === 'loaded'

    const weatherFromSys = systemInfo?.services?.weather
    let weatherStatus: ServiceAvailabilityStatus = 'Connecting'
    if (liveWeatherOverride === true) {
      weatherStatus = 'Online'
    } else if (liveWeatherOverride === false) {
      weatherStatus = 'Service Unavailable'
    } else if (weatherFromSys) {
      weatherStatus =
        weatherFromSys.status === 'healthy'
          ? 'Online'
          : weatherFromSys.status === 'unavailable'
            ? 'Service Unavailable'
            : 'Connecting'
    }

    const ollamaSys = systemInfo?.services?.ollama
    let ollamaStatus: ServiceAvailabilityStatus = 'Connecting'
    if (ollamaSys) {
      if (ollamaSys.status === 'healthy') ollamaStatus = 'Online'
      else if (ollamaSys.status === 'degraded') ollamaStatus = 'Degraded'
      else ollamaStatus = 'Service Unavailable'
    }

    const cvResolved: ServiceAvailabilityStatus = cvLoadedOverride
      ? 'Online'
      : mapCvStatus(systemInfo, healthData)

    const backendStatus: ServiceAvailabilityStatus = !dbConnected
      ? 'Degraded'
      : !mlLoaded
        ? 'Degraded'
        : 'Online'

    return {
      backend: backendStatus,
      database: dbConnected ? 'Online' : 'Service Unavailable',
      mlModel: mlLoaded ? 'Online' : 'Model Not Loaded',
      computerVision: cvResolved,
      weather: weatherStatus,
      ollama: ollamaStatus,
    }
  }, [cvLoadedOverride, errorMessage, healthData, liveWeatherOverride, systemInfo])

  const coreHealthy =
    services.backend === 'Online' && services.database === 'Online'

  const optionalDegraded =
    services.weather === 'Service Unavailable' ||
    services.ollama === 'Service Unavailable' ||
    services.ollama === 'Degraded' ||
    services.computerVision === 'Degraded'

  const value = useMemo<PlatformSyncContextValue>(
    () => ({
      isSyncing,
      coreHealthy,
      optionalDegraded,
      services,
      healthData,
      systemInfo,
      errorMessage,
      synchronizedNowMs,
      currentIstDateKey,
      lastSyncedAt,
      syncVersion,
      syncNow,
      reportWeatherLiveStatus,
      reportCvModelLoaded,
    }),
    [
      coreHealthy,
      currentIstDateKey,
      errorMessage,
      healthData,
      isSyncing,
      lastSyncedAt,
      optionalDegraded,
      reportCvModelLoaded,
      reportWeatherLiveStatus,
      services,
      syncNow,
      syncVersion,
      synchronizedNowMs,
      systemInfo,
    ],
  )

  return (
    <PlatformSyncContext.Provider value={value}>{children}</PlatformSyncContext.Provider>
  )
}
