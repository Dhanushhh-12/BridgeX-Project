export interface ServerTimePayload {
  status?: string
  server_date: string
  server_time: string
  formatted_date: string
  formatted_time: string
  timestamp: number
  timestamp_ms: number
  timezone: string
  utc_offset: string
  iso_8601: string
  utc_iso_8601: string
}

export interface HealthResponse {
  status: string
  core_healthy?: boolean
  application: string
  version: string
  database?: string
  ml_model?: string
  computer_vision?: string
  server_time?: ServerTimePayload
  checked_at?: string
}

export interface ComputerVisionServiceStatus {
  status: 'healthy' | 'degraded' | 'unavailable'
  available: boolean
  model_loaded: boolean
  cached_on_disk: boolean
  model: string
  detail: string
}

export interface OllamaServiceStatus {
  status: 'healthy' | 'degraded' | 'unavailable'
  available: boolean
  model: string
  model_available: boolean
  installed_models_count: number
  detail: string
  checked_at: string
}

export interface SystemInfoResponse {
  application_name: string
  version: string
  backend_status: string
  core_healthy?: boolean
  checked_at?: string
  server_time?: ServerTimePayload
  services?: {
    database: {
      status: 'healthy' | 'unavailable'
      connected: boolean
    }
    ml_model: {
      status: 'healthy' | 'unavailable'
      loaded: boolean
      target: string
    }
    computer_vision?: ComputerVisionServiceStatus
    ollama: OllamaServiceStatus
    weather: {
      status: 'healthy' | 'unavailable' | 'untested'
      available: boolean | null
      provider: string
      detail: string
      checked_at: string | null
    }
  }
}

export interface PredictionRequestPayload {
  task_type: string
  contractor: string
  planned_duration: number
  crew_size: number
  material_cost: number
  weather_risk: number
  complexity_level: number
}

export interface PredictionResponse {
  status: string
  target: string
  predicted_value: number
  units: string
}

export interface DailyRainfallPoint {
  date: string
  rainfall_mm: number
  is_rainy: boolean
}

export interface WeatherResponse {
  status: string
  source: string
  record_kind?: string
  fetched_at?: string
  latitude: number
  longitude: number
  forecast_days: number
  rain_threshold_mm: number
  rainy_days_count: number
  total_rainfall_mm: number
  units: string
  daily_forecast: DailyRainfallPoint[]
}

export interface DetectedClassRow {
  image_filename: string
  predicted_class_id: number
  predicted_class_name: string
  pixel_count: number
  percentage_of_image_pixels: number
}

export interface SiteRegionGroup {
  region: string
  pixel_count: number
  percentage_of_image_pixels: number
  classes: string[]
}

export interface AnalyzeImageResponse {
  upload_status: string
  result_id: string
  original_filename: string
  project_id: string | null
  description: string | null
  image_format: string
  file_size_bytes: number
  dimensions: { width: number; height: number }
  analyzed_dimensions: { width: number; height: number }
  saved_upload_path?: string
  segmentation_status: string
  processing_time_ms?: number
  model_used: string
  saved_mask_path?: string
  segmented_mask_data_url?: string
  overlay_image_data_url?: string
  site_region_groups?: SiteRegionGroup[]
  detected_classes_count: number
  detected_classes: DetectedClassRow[]
  interpretation_note: string
}

export interface ClassShiftRow {
  class_id: number
  class_name: string
  pixels_1: number
  pct_1: number
  pixels_2: number
  pct_2: number
  diff_pct: number
}

export interface AnalyzeProgressResponse {
  analysis_status: string
  result_id: string
  project_id: string | null
  task_description: string | null
  previous_image: {
    original_filename: string
    format: string
    file_size_bytes: number
    original_dimensions: { width: number; height: number }
  }
  current_image: {
    original_filename: string
    format: string
    file_size_bytes: number
    original_dimensions: { width: number; height: number }
  }
  matched_dimensions: { width: number; height: number }
  ai_visual_observations: {
    segmentation_model: string
    image_difference_score_pct: number
    raw_changed_pixels_pct: number
    semantic_region_change_pct: number
    detected_classes_count: number
    top_visible_class_shifts: ClassShiftRow[]
  }
  generated_reports?: {
    csv_report_path: string
    html_report_path: string
    visual_assets_dir: string
  }
  engineer_verification: {
    verified_completion_pct: number | null
    verification_status: string
  }
  limitations: string
}

export interface AIChatRequestPayload {
  message: string
}

export interface AIChatResponse {
  success: boolean
  response: string
}

export interface ReportCatalogItem {
  report_type: string
  title: string
  description: string
  available: boolean
  unavailable_reason: string | null
  data_source: string
  supports_chart: boolean
}

export interface ReportProjectRef {
  project_id: string
  name: string
  location: string
  latitude: number
  longitude: number
  is_demo_reference: boolean
}

export interface ReportsCatalogResponse {
  reports: ReportCatalogItem[]
  projects: ReportProjectRef[]
  task_types: string[]
  contractors: string[]
}

export interface ReportGenerationPayload {
  report_type: string
  project_id: string
  days?: number
  threshold_mm?: number
  task_type?: string | null
  contractor?: string | null
  max_rows?: number
}

export interface ReportChartPayload {
  title: string
  labels: string[]
  series: Array<{ name: string; values: number[] }>
}

export interface ReportPreviewResponse {
  status: string
  report_type: string
  title: string
  data_source: string
  generated_at: string
  project_reference: {
    project_id: string
    name: string
    location: string
    is_demo_reference: boolean
  }
  executive_summary: string
  metrics: Array<{ label: string; value: string }>
  chart: ReportChartPayload | null
  columns: string[]
  rows: string[][]
  limitations: string
}

export interface ApiErrorPayload {
  success?: boolean
  error?: string
  message?: string
  detail?: unknown
}

export type UserRole = 'administrator' | 'project_manager' | 'viewer'

export interface UserPermissions {
  can_manage_users: boolean
  can_create_projects: boolean
  can_edit_projects: boolean
  can_delete_projects: boolean
  can_access_analytics: boolean
  can_run_predictions: boolean
  can_export_reports: boolean
}

export interface AuthUser {
  id: number
  username: string
  email: string
  full_name: string
  role: UserRole
  role_label: string
  is_active: boolean
  assigned_projects: string[]
  permissions: UserPermissions
  created_at: string
  updated_at: string
}

export interface AuthSessionResponse {
  status: string
  access_token: string
  token_type: string
  expires_at: string
  user: AuthUser
}

export interface RegisterPayload {
  username: string
  email: string
  full_name: string
  password: string
}

export interface LoginPayload {
  identifier: string
  password: string
}

export interface UsersListResponse {
  status: string
  count: number
  users: AuthUser[]
  requested_by: string
}

export interface AdminCreateUserPayload {
  username: string
  email: string
  full_name: string
  password: string
  role: UserRole
  assigned_projects: string[]
  is_active: boolean
}

export interface AdminUpdateUserPayload {
  role?: UserRole
  is_active?: boolean
  assigned_projects?: string[]
}

export interface ManagedProjectRecord {
  id: number
  project_code: string
  name: string
  project_type: string
  location: string
  corridor: string
  status: 'Active' | 'At Risk' | 'Completed'
  planned_progress_pct: number
  actual_progress_pct: number
  latitude: number | null
  longitude: number | null
  start_date: string
  expected_completion: string
  description: string
  is_demo_reference: boolean
  notes: string
  task_count?: number | null
  owner_user_id?: number | null
  created_at?: string
  updated_at: string
}

export interface ManagedProjectsResponse {
  status: string
  role: UserRole
  scoped_to_assigned: boolean
  total?: number
  count: number
  limit?: number
  offset?: number
  projects: ManagedProjectRecord[]
}

export interface BackendTaskRecord {
  id: number
  task_code: string
  project_code: string
  project_name: string
  task_name: string
  category: string
  contractor: string
  planned_duration_days: number
  actual_duration_days: number | null
  planned_progress_pct: number
  actual_progress_pct: number
  status: 'Completed' | 'In Progress' | 'Pending' | 'Delayed'
  crew_size: number
  material_cost: number
  weather_risk: number
  complexity_level: number
  reporting_period: '7d' | '14d' | '30d'
  is_demo_reference: boolean
  created_at?: string
  updated_at: string
}

export interface ProgressHistoryRecord {
  id: number
  entity_type: 'project' | 'task'
  entity_code: string
  project_code: string
  planned_progress_pct: number
  actual_progress_pct: number
  actual_duration_days: number | null
  status: string
  notes: string
  recorded_by: number | null
  recorded_by_username: string
  recorded_at: string
  update_date?: string | null
}

export interface ProgressHistoryResponse {
  status: string
  server_time?: ServerTimePayload
  project_code: string
  project_created_at?: string
  project_updated_at?: string
  created_at?: string
  updated_at?: string
  count: number
  history: ProgressHistoryRecord[]
}

export interface BackendTasksResponse {
  status: string
  role: UserRole
  scoped_to_assigned: boolean
  total: number
  count: number
  tasks: BackendTaskRecord[]
}

export interface BackendProjectDetailResponse {
  status: string
  project: ManagedProjectRecord
  tasks: BackendTaskRecord[]
}

export interface AuditLogRecord {
  id: number
  actor_username: string
  actor_role: string
  action: string
  entity_type: string
  entity_id: string
  details: string
  created_at: string
}

export interface AnalyticsProjectSummary {
  id: number
  project_code: string
  name: string
  project_type: string
  location: string
  corridor: string
  status: 'Active' | 'At Risk' | 'Completed'
  planned_progress_pct: number
  actual_progress_pct: number
  calculated_planned_pct: number
  calculated_actual_pct: number
  progress_formula: string
  task_count: number
  completed_tasks: number
  delayed_tasks: number
  reporting_period: '7d' | '14d' | '30d'
  latitude: number | null
  longitude: number | null
  start_date: string
  expected_completion: string
  is_demo_reference: boolean
  updated_at: string
  benchmark_task: PredictionRequestPayload | null
}

export interface ActivityEventRecord {
  id: string
  project_code: string | null
  title: string
  description: string
  category: string
  status: string
  timestamp: string
  source: 'DATABASE DATA' | 'LIVE API DATA'
}

export interface PlatformAnalyticsResponse {
  status: string
  generated_at?: string
  server_time?: ServerTimePayload
  progress_formula?: string
  role: UserRole
  scoped_to_assigned: boolean
  database_counts: {
    projects: number
    active_projects: number
    at_risk_projects: number
    completed_projects: number
    average_project_progress_pct: number | null
    tasks: number
    completed_tasks: number
    in_progress_tasks: number
    delayed_tasks: number
    ml_predictions_logged: number
    weather_forecasts_logged: number
    cv_analyses_logged: number
    reports_generated: number
  }
  accessible_project_codes: string[]
  projects?: AnalyticsProjectSummary[]
  recent_activity_events?: ActivityEventRecord[]
  recent_predictions: Array<{
    id: number
    project_code: string | null
    task_type: string
    contractor: string
    planned_duration: number
    predicted_duration_days: number
    created_at: string
  }>
  recent_cv_analyses: Array<{
    result_id: string
    analysis_kind: string
    project_code: string | null
    image_diff_score_pct: number | null
    semantic_change_pct: number | null
    verification_status: string
    created_at: string
  }>
  recent_audit_logs: AuditLogRecord[]
  csv_dataset: {
    total_csv_rows: number
    contractors: Array<{
      contractor: string
      task_count: number
      mean_planned_days: number
      mean_actual_days: number
      mean_overrun_days: number
      mean_material_cost: number
    }>
    stages: Array<{
      stage: string
      record_count: number
      mean_planned_days: number
      mean_actual_days: number
    }>
  }
}

export interface CreateProjectPayload {
  project_code: string
  name: string
  project_type: string
  location: string
  corridor: string
  status: 'Active' | 'At Risk' | 'Completed'
  planned_progress_pct: number
  actual_progress_pct: number
  latitude?: number | null
  longitude?: number | null
  start_date?: string
  expected_completion?: string
  description?: string
  notes: string
}

export interface UpdateProjectPayload {
  status?: 'Active' | 'At Risk' | 'Completed'
  planned_progress_pct?: number
  actual_progress_pct?: number
  latitude?: number | null
  longitude?: number | null
  notes?: string
  update_date?: string
  description?: string
}

export interface RecordProjectProgressPayload {
  actual_progress_pct: number
  planned_progress_pct?: number
  update_date?: string
  description: string
  status?: 'Active' | 'At Risk' | 'Completed'
}

export interface RecordProjectProgressResponse {
  status: string
  project: ManagedProjectRecord
  entry: ProgressHistoryRecord | null
}

export interface CreateTaskPayload {
  task_code: string
  task_name: string
  category: string
  contractor: string
  planned_duration_days: number
  actual_duration_days?: number | null
  planned_progress_pct?: number
  actual_progress_pct?: number
  status?: 'Completed' | 'In Progress' | 'Pending' | 'Delayed'
  crew_size?: number
  material_cost?: number
  weather_risk?: number
  complexity_level?: number
  reporting_period?: '7d' | '14d' | '30d'
}

export type DelayRiskLevel = 'Low' | 'Medium' | 'High'

export interface ShapDriverItem {
  feature: string
  label: string
  input_value: string
  shap_days: number
  direction: 'increases_duration' | 'reduces_duration' | 'neutral'
}

export interface DelayReasonItem {
  id: string
  title: string
  category: string
  confidence: 'supported_by_data' | 'possible_contributing_factor'
  severity: 'high' | 'medium' | 'low'
  impact_days: number | null
  evidence: string
}

export interface DelayWeatherContext {
  status: 'available' | 'offline' | 'no_coordinates' | 'not_linked' | 'skipped'
  rainy_days_count: number | null
  total_rainfall_mm: number | null
  forecast_days: number
  rain_threshold_mm: number
  note: string
}

export interface DownstreamDependentTask {
  task_code: string
  task_name: string
  category: string
  contractor: string
  status: string
  planned_duration_days: number
  actual_progress_pct: number
}

export interface DelayConsequencesSummary {
  summary: string
  project_completion_impact: string
  cost_and_resource_impact: string
  progress_impact: string
  downstream_tasks: DownstreamDependentTask[]
  consequence_items: string[]
}

export interface PreventiveActionItem {
  priority: 'High' | 'Medium' | 'Low' | string
  category: string
  action: string
  rationale: string
  target_factor: string
}

export interface ExplainPredictionPayload extends PredictionRequestPayload {
  task_name?: string
  project_code?: string
  task_code?: string
  include_weather?: boolean
  include_ai_brief?: boolean
}

export interface ExplainPredictionResponse {
  status: string
  task_code: string | null
  task_name: string
  project_code: string | null
  project_name: string | null
  task_type: string
  contractor: string
  task_status: string | null
  crew_size?: number
  material_cost?: number
  weather_risk?: number
  complexity_level?: number
  original_planned_duration: number
  predicted_actual_duration: number
  expected_delay_days: number
  is_delay_predicted: boolean
  delay_probability_supported: boolean
  delay_probability_pct: number | null
  delay_probability_note: string
  delay_risk_level: DelayRiskLevel
  units: string
  shap_baseline_days: number | null
  shap_drivers: ShapDriverItem[]
  weather_context: DelayWeatherContext
  main_reason: DelayReasonItem
  contributing_factors: DelayReasonItem[]
  expected_consequences: DelayConsequencesSummary
  recommended_actions: PreventiveActionItem[]
  ai_advisory_brief?: string | null
  ai_brief_status?: 'available' | 'unavailable' | 'not_requested'
  server_time?: ServerTimePayload
  planned_progress_pct?: number
  actual_progress_pct?: number
}

export interface WorkspaceDelayInsightsResponse {
  status: string
  evaluated_at?: string
  server_time?: ServerTimePayload
  summary: {
    total_tasks: number
    delayed_tasks_count: number
    high_risk_count: number
    medium_risk_count: number
    low_risk_count: number
    total_expected_delay_days: number
    avg_expected_delay_days: number
    weather_flagged_tasks: number
  }
  top_delay_reasons: Array<{ category: string; count: number }>
  tasks: ExplainPredictionResponse[]
}
