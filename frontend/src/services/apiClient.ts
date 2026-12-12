import type {
  AdminCreateUserPayload,
  AdminUpdateUserPayload,
  AIChatRequestPayload,
  AIChatResponse,
  AnalyzeImageResponse,
  AnalyzeProgressResponse,
  ApiErrorPayload,
  AuthSessionResponse,
  AuthUser,
  BackendProjectDetailResponse,
  BackendTasksResponse,
  CreateProjectPayload,
  HealthResponse,
  LoginPayload,
  ManagedProjectRecord,
  ManagedProjectsResponse,
  PlatformAnalyticsResponse,
  PredictionRequestPayload,
  PredictionResponse,
  RegisterPayload,
  ReportGenerationPayload,
  ReportPreviewResponse,
  ReportsCatalogResponse,
  SystemInfoResponse,
  UpdateProjectPayload,
  UsersListResponse,
  WeatherResponse,
} from '../types/api'
import { frontendEnv } from './env'

let authTokenProvider: () => string | null = () => null
let unauthorizedHandler: ((reason?: string) => void) | null = null

export function configureAuthClient(options: {
  getToken: () => string | null
  onUnauthorized: (reason?: string) => void
}): void {
  authTokenProvider = options.getToken
  unauthorizedHandler = options.onUnauthorized
}

function getAuthHeader(): Record<string, string> {
  const token = authTokenProvider()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function maybeHandleUnauthorized(path: string, status: number, message: string): void {
  if (
    status === 401 &&
    unauthorizedHandler &&
    !path.startsWith('/api/v1/auth/login') &&
    !path.startsWith('/api/v1/auth/register')
  ) {
    unauthorizedHandler(message)
  }
}

export class ApiClientError extends Error {
  status: number

  constructor(message: string, status = 0) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
  }
}

const TECHNICAL_ERROR_PATTERN =
  /fastapi|uvicorn|sqlite|operationalerror|integrityerror|constraint\s+failed|traceback|internal server error|pydantic|value_error|typeerror|keyerror|attributeerror|indexerror|permissionerror|filenotfounderror|jsondecodeerror|axioserror|connectionerror|connectionrefused|winerror|max retries|gaierror|remotedisconnected|brokenpipe|econnrefused|econnaborted|enotfound|etimedout|stack\s*trace|errno|\.py\b|\.pkl\b|\.db\b|\/api\/v\d+|http\s+\d{3}|port\s+\d{2,5}|localhost|127\.0\.0\.1|httpx|ollama|segformer|open-meteo|bad gateway|gateway timeout|socket|detail:|<\w+>/i

export interface ApiRequestOptions {
  signal?: AbortSignal
  forceRefresh?: boolean
}

const READ_CACHE_TTL_MS = 5000
const readCache = new Map<string, { expiresAt: number; data: unknown }>()
const inFlightRequests = new Map<string, Promise<unknown>>()

export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    readCache.clear()
    inFlightRequests.clear()
    return
  }
  for (const key of readCache.keys()) {
    const sep = key.indexOf(':')
    const pathPart = sep >= 0 ? key.slice(sep + 1) : key
    if (pathPart.startsWith(prefix)) {
      readCache.delete(key)
    }
  }
  for (const key of inFlightRequests.keys()) {
    const sep = key.indexOf(':')
    const pathPart = sep >= 0 ? key.slice(sep + 1) : key
    if (pathPart.startsWith(prefix)) {
      inFlightRequests.delete(key)
    }
  }
}

export function toUserErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) {
    return sanitizeUserErrorMessage(err.message, err.status)
  }
  if (import.meta.env.DEV && err) {
    console.debug('[apiClient] Non-API error suppressed from UI:', err)
  }
  return fallback
}

function statusFallbackMessage(status: number): string {
  switch (status) {
    case 400:
      return 'Please check the entered details and try again.'
    case 401:
      return 'Your session is no longer active or credentials could not be verified. Please sign in again.'
    case 403:
      return 'You do not have permission to perform this action.'
    case 404:
      return 'The requested record could not be found.'
    case 409:
      return 'This action conflicts with existing data. Please refresh and try again.'
    case 413:
      return 'The uploaded file exceeds the allowed size limit.'
    case 422:
      return 'Some input values appear invalid. Please review the form and try again.'
    case 429:
      return 'Too many requests right now. Please wait a moment and try again.'
    case 502:
    case 503:
    case 504:
      return 'Service is temporarily unavailable. Please try again in a moment.'
    default:
      if (status >= 500) {
        return 'An unexpected service error occurred. Please try again.'
      }
      return 'Unable to complete the request. Please try again.'
  }
}

function sanitizeUserErrorMessage(candidate: string | undefined, status: number): string {
  const trimmed = candidate?.trim()
  if (!trimmed || TECHNICAL_ERROR_PATTERN.test(trimmed)) {
    return statusFallbackMessage(status)
  }
  return trimmed
}

function parseErrorMessage(rawText: string, status: number): string {
  if (import.meta.env.DEV && rawText) {
    console.debug(`[apiClient] HTTP ${status} error body:`, rawText)
  }

  try {
    const parsed = rawText ? (JSON.parse(rawText) as ApiErrorPayload & { detail?: unknown }) : {}
    if (typeof parsed.message === 'string') {
      return sanitizeUserErrorMessage(parsed.message, status)
    }
    if (typeof parsed.detail === 'string') {
      return sanitizeUserErrorMessage(parsed.detail, status)
    }
    if (Array.isArray(parsed.detail) && parsed.detail.length > 0) {
      const first = parsed.detail[0] as { msg?: unknown }
      if (typeof first?.msg === 'string') {
        return sanitizeUserErrorMessage(first.msg, status)
      }
      return statusFallbackMessage(422)
    }
  } catch {
    // Non-JSON upstream error body
  }
  return statusFallbackMessage(status)
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 10000,
): Promise<T> {
  const controller = new AbortController()
  const externalSignal = init.signal
  if (externalSignal?.aborted) {
    controller.abort()
  }
  const onExternalAbort = () => controller.abort()
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true })
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(`${frontendEnv.requestBaseUrl}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...getAuthHeader(),
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    })

    const rawText = await response.text()

    if (!response.ok) {
      const msg = parseErrorMessage(rawText, response.status)
      maybeHandleUnauthorized(path, response.status, msg)
      throw new ApiClientError(msg, response.status)
    }

    if (!rawText.trim()) {
      return null as T
    }

    try {
      return JSON.parse(rawText) as T
    } catch {
      throw new ApiClientError('Received an unreadable response from the service.', response.status)
    }
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err
    }
    if (import.meta.env.DEV) {
      console.debug('[apiClient] Request error:', path, err)
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ApiClientError('You appear to be offline. Please check your connection and try again.')
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (externalSignal?.aborted) {
        throw err
      }
      throw new ApiClientError('The request took too long to respond. Please try again.')
    }
    throw new ApiClientError('Service is temporarily unreachable. Please try again shortly.')
  } finally {
    window.clearTimeout(timer)
    externalSignal?.removeEventListener('abort', onExternalAbort)
  }
}

function cachedGetJson<T>(
  path: string,
  options: ApiRequestOptions = {},
  timeoutMs = 10000,
): Promise<T> {
  const tokenKey = authTokenProvider() || 'anon'
  const cacheKey = `${tokenKey}:${path}`

  if (!options.forceRefresh) {
    const cached = readCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) {
      return Promise.resolve(cached.data as T)
    }
    const existing = inFlightRequests.get(cacheKey)
    if (existing) {
      return existing as Promise<T>
    }
  }

  const req = requestJson<T>(path, { signal: options.signal }, timeoutMs)
    .then((data) => {
      readCache.set(cacheKey, { expiresAt: Date.now() + READ_CACHE_TTL_MS, data })
      return data
    })
    .finally(() => {
      inFlightRequests.delete(cacheKey)
    })

  inFlightRequests.set(cacheKey, req)
  return req
}

function uploadFormWithProgress<T>(
  path: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
  timeoutMs = 120000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${frontendEnv.requestBaseUrl}${path}`)
    xhr.timeout = timeoutMs
    xhr.setRequestHeader('Accept', 'application/json')
    const token = authTokenProvider()
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100))
      }
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        if (!xhr.responseText.trim()) {
          resolve(null as T)
          return
        }
        try {
          resolve(JSON.parse(xhr.responseText) as T)
        } catch {
          reject(new ApiClientError('Received an unreadable response from the service.', xhr.status))
        }
      } else {
        const msg = parseErrorMessage(xhr.responseText, xhr.status)
        maybeHandleUnauthorized(path, xhr.status, msg)
        reject(new ApiClientError(msg, xhr.status))
      }
    }

    xhr.onerror = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        reject(
          new ApiClientError('You appear to be offline. Please check your connection and upload again.'),
        )
        return
      }
      reject(new ApiClientError('Network connection interrupted while uploading image. Please try again.'))
    }

    xhr.ontimeout = () => {
      reject(
        new ApiClientError(
          'Image analysis timed out. Please retry or try a smaller site image.',
        ),
      )
    }

    xhr.send(formData)
  })
}

export function getHealth(options?: ApiRequestOptions): Promise<HealthResponse> {
  return cachedGetJson<HealthResponse>('/health', options)
}

export function getSystemInfo(
  probeWeather = false,
  options?: ApiRequestOptions,
): Promise<SystemInfoResponse> {
  const qs = probeWeather ? '?probe_weather=true' : ''
  return cachedGetJson<SystemInfoResponse>(
    `/system-info${qs}`,
    probeWeather ? { ...options, forceRefresh: true } : options,
    probeWeather ? 15000 : 10000,
  )
}

export function getWeather(
  params: {
    latitude: number
    longitude: number
    days?: number
    thresholdMm?: number
  },
  options?: ApiRequestOptions,
): Promise<WeatherResponse> {
  const search = new URLSearchParams({
    latitude: String(params.latitude),
    longitude: String(params.longitude),
    days: String(params.days ?? 7),
    threshold_mm: String(params.thresholdMm ?? 5.0),
  })
  return cachedGetJson<WeatherResponse>(
    `/weather?${search.toString()}`,
    options,
    12000,
  )
}

export function postPredict(
  payload: PredictionRequestPayload,
  options?: ApiRequestOptions,
): Promise<PredictionResponse> {
  invalidateApiCache('/api/v1/analytics')
  return requestJson<PredictionResponse>('/predict', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal: options?.signal,
  })
}

export function postAnalyzeImage(
  params: {
    file: File
    projectId?: string
    description?: string
  },
  onProgress?: (percent: number) => void,
): Promise<AnalyzeImageResponse> {
  invalidateApiCache('/api/v1/analytics')
  invalidateApiCache('/api/v1/reports')
  const form = new FormData()
  form.append('file', params.file)
  if (params.projectId?.trim()) form.append('project_id', params.projectId.trim())
  if (params.description?.trim()) form.append('description', params.description.trim())
  return uploadFormWithProgress<AnalyzeImageResponse>('/analyze-image', form, onProgress)
}

export function postAnalyzeProgress(
  params: {
    previousImage: File
    currentImage: File
    projectId?: string
    taskDescription?: string
  },
  onProgress?: (percent: number) => void,
): Promise<AnalyzeProgressResponse> {
  invalidateApiCache('/api/v1/analytics')
  invalidateApiCache('/api/v1/reports')
  const form = new FormData()
  form.append('previous_image', params.previousImage)
  form.append('current_image', params.currentImage)
  if (params.projectId?.trim()) form.append('project_id', params.projectId.trim())
  if (params.taskDescription?.trim()) form.append('task_description', params.taskDescription.trim())
  return uploadFormWithProgress<AnalyzeProgressResponse>('/analyze-progress', form, onProgress)
}

export function postAiChat(payload: AIChatRequestPayload): Promise<AIChatResponse> {
  return requestJson<AIChatResponse>(
    '/ai/chat',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    70000,
  )
}

export function getReportsCatalog(options?: ApiRequestOptions): Promise<ReportsCatalogResponse> {
  return cachedGetJson<ReportsCatalogResponse>('/api/v1/reports/catalog', options)
}

export function postReportPreview(
  payload: ReportGenerationPayload,
): Promise<ReportPreviewResponse> {
  return requestJson<ReportPreviewResponse>(
    '/api/v1/reports/preview',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    30000,
  )
}

export async function downloadReportExport(
  format: 'pdf' | 'csv',
  payload: ReportGenerationPayload,
): Promise<{ filename: string; sizeBytes: number }> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 45000)

  try {
    const exportPath = `/api/v1/reports/export/${format}`
    const response = await fetch(`${frontendEnv.requestBaseUrl}${exportPath}`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeader(),
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      const errText = await response.text()
      const msg = parseErrorMessage(errText, response.status)
      maybeHandleUnauthorized(exportPath, response.status, msg)
      throw new ApiClientError(msg, response.status)
    }

    const blob = await response.blob()
    const disposition = response.headers.get('Content-Disposition') || ''
    const match = disposition.match(/filename="([^"]+)"/)
    const fallbackName = `bridgex_${payload.report_type}_${payload.project_id}.${format}`
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '_')
    const filename = match?.[1] || fallbackName

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)

    return { filename, sizeBytes: blob.size }
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err
    }
    if (import.meta.env.DEV) {
      console.debug('[apiClient] Export error:', err)
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ApiClientError('You appear to be offline. Please check your connection and retry export.')
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError('Report generation timed out. Please try again.')
    }
    throw new ApiClientError('Unable to reach the report export service right now. Please try again.')
  } finally {
    window.clearTimeout(timer)
  }
}

export function postLogin(payload: LoginPayload): Promise<AuthSessionResponse> {
  invalidateApiCache()
  return requestJson<AuthSessionResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function postRegister(payload: RegisterPayload): Promise<AuthSessionResponse> {
  invalidateApiCache()
  return requestJson<AuthSessionResponse>('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function postLogout(): Promise<{ status: string; message: string }> {
  invalidateApiCache()
  return requestJson<{ status: string; message: string }>('/api/v1/auth/logout', {
    method: 'POST',
  })
}

export function getCurrentProfile(): Promise<{ status: string; user: AuthUser }> {
  return requestJson<{ status: string; user: AuthUser }>('/api/v1/auth/me')
}

export function getManagedUsers(options?: ApiRequestOptions): Promise<UsersListResponse> {
  return cachedGetJson<UsersListResponse>('/api/v1/users', options)
}

export function postManagedUser(
  payload: AdminCreateUserPayload,
): Promise<{ status: string; user: AuthUser }> {
  invalidateApiCache('/api/v1/users')
  return requestJson<{ status: string; user: AuthUser }>('/api/v1/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function patchManagedUser(
  userId: number,
  payload: AdminUpdateUserPayload,
): Promise<{ status: string; user: AuthUser }> {
  invalidateApiCache('/api/v1/users')
  return requestJson<{ status: string; user: AuthUser }>(`/api/v1/users/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteManagedUser(
  userId: number,
): Promise<{ status: string; deleted_user_id: number }> {
  invalidateApiCache('/api/v1/users')
  return requestJson<{ status: string; deleted_user_id: number }>(`/api/v1/users/${userId}`, {
    method: 'DELETE',
  })
}

export function getBackendProjects(options?: ApiRequestOptions): Promise<ManagedProjectsResponse> {
  return cachedGetJson<ManagedProjectsResponse>('/api/v1/projects', options)
}

export function postCreateProject(
  payload: CreateProjectPayload,
): Promise<{ status: string; project: ManagedProjectRecord }> {
  invalidateApiCache('/api/v1/projects')
  invalidateApiCache('/api/v1/tasks')
  invalidateApiCache('/api/v1/analytics')
  invalidateApiCache('/api/v1/reports')
  return requestJson<{ status: string; project: ManagedProjectRecord }>('/api/v1/projects', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function patchUpdateProject(
  projectCode: string,
  payload: UpdateProjectPayload,
): Promise<{ status: string; project: ManagedProjectRecord }> {
  invalidateApiCache('/api/v1/projects')
  invalidateApiCache('/api/v1/tasks')
  invalidateApiCache('/api/v1/analytics')
  return requestJson<{ status: string; project: ManagedProjectRecord }>(
    `/api/v1/projects/${encodeURIComponent(projectCode)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  )
}

export function deleteProjectRecord(
  projectCode: string,
): Promise<{ status: string; deleted_project_code: string }> {
  invalidateApiCache('/api/v1/projects')
  invalidateApiCache('/api/v1/tasks')
  invalidateApiCache('/api/v1/analytics')
  invalidateApiCache('/api/v1/reports')
  return requestJson<{ status: string; deleted_project_code: string }>(
    `/api/v1/projects/${encodeURIComponent(projectCode)}`,
    {
      method: 'DELETE',
    },
  )
}

export function getBackendProjectDetail(
  projectCode: string,
  options?: ApiRequestOptions,
): Promise<BackendProjectDetailResponse> {
  return cachedGetJson<BackendProjectDetailResponse>(
    `/api/v1/projects/${encodeURIComponent(projectCode)}`,
    options,
  )
}

export function getBackendTasks(
  limit = 50,
  offset = 0,
  options?: ApiRequestOptions,
): Promise<BackendTasksResponse> {
  return cachedGetJson<BackendTasksResponse>(
    `/api/v1/tasks?limit=${limit}&offset=${offset}`,
    options,
  )
}

export function patchBackendTask(
  taskCode: string,
  payload: {
    status?: 'Completed' | 'In Progress' | 'Pending' | 'Delayed'
    actual_progress_pct?: number
    actual_duration_days?: number
  },
): Promise<{ status: string; task: BackendTasksResponse['tasks'][number] }> {
  invalidateApiCache('/api/v1/tasks')
  invalidateApiCache('/api/v1/projects')
  invalidateApiCache('/api/v1/analytics')
  return requestJson(`/api/v1/tasks/${encodeURIComponent(taskCode)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function getPlatformAnalytics(
  options?: ApiRequestOptions,
): Promise<PlatformAnalyticsResponse> {
  return cachedGetJson<PlatformAnalyticsResponse>('/api/v1/analytics', options)
}
