import type { LucideIcon } from 'lucide-react'
import {
  BarChart3,
  Bot,
  Box,
  Camera,
  Clock,
  CloudRain,
  FileText,
  FolderKanban,
  Home,
  LayoutDashboard,
  MapPin,
  Palette,
  Settings,
  Shield,
  TrendingUp,
} from 'lucide-react'
import type { UserRole } from '../types/api'

export interface NavItemConfig {
  id: string
  label: string
  path: string
  icon: LucideIcon
  sectionGroup: 'Core Workspace' | 'Intelligence Engines' | 'Governance'
  subtitle: string
  backendBinding: string
  plannedStep: string
  allowedRoles?: UserRole[]
}

export const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'home',
    label: 'Home Landing',
    path: '/',
    icon: Home,
    sectionGroup: 'Core Workspace',
    subtitle: 'Public AI Bridge X platform overview and architecture showcase.',
    backendBinding: 'Public route /',
    plannedStep: 'Landing',
  },
  {
    id: 'overview',
    label: 'Overview',
    path: '/overview',
    icon: LayoutDashboard,
    sectionGroup: 'Core Workspace',
    subtitle: 'Executive operational summary across ML predictions, weather, CV, and reports.',
    backendBinding: 'GET /health, GET /system-info & aggregated task/report metrics',
    plannedStep: 'Step 14.8',
  },
  {
    id: 'projects',
    label: 'Projects',
    path: '/projects',
    icon: FolderKanban,
    sectionGroup: 'Core Workspace',
    subtitle: 'Infrastructure corridor registry, contractor allocation, and site coordinates.',
    backendBinding: 'Project management API & database layer (planned in upcoming backend steps)',
    plannedStep: 'Step 14.6',
  },
  {
    id: 'maps',
    label: 'Project Maps',
    path: '/maps',
    icon: MapPin,
    sectionGroup: 'Core Workspace',
    subtitle: 'Interactive OpenStreetMap geographic explorer with live site weather and ML probes.',
    backendBinding: 'Leaflet / OpenStreetMap + GET /weather & POST /predict',
    plannedStep: 'Step 14.13',
  },
  {
    id: 'twin-3d',
    label: '3D Digital Twin',
    path: '/3d-twin',
    icon: Box,
    sectionGroup: 'Core Workspace',
    subtitle: 'Interactive Three.js bridge structural twin and corridor coordinate globe.',
    backendBinding: 'Three.js / R3F + GET /api/v1/projects & GET /weather',
    plannedStep: 'Step 14.19',
  },
  {
    id: 'progress',
    label: 'Construction Progress',
    path: '/progress',
    icon: TrendingUp,
    sectionGroup: 'Core Workspace',
    subtitle: 'Task schedule tracking across the 6,000-record dataset and active inspections.',
    backendBinding: 'Paginated construction tasks API backed by construction_tasks.csv',
    plannedStep: 'Step 14.9',
  },
  {
    id: 'predict',
    label: 'Delay Prediction',
    path: '/predict',
    icon: Clock,
    sectionGroup: 'Intelligence Engines',
    subtitle: 'XGBoost actual_duration estimator (in days) across 7 task & complexity inputs.',
    backendBinding: 'POST /predict (models/delay_predictor.pkl)',
    plannedStep: 'Step 14.10',
  },
  {
    id: 'weather',
    label: 'Weather Monitoring',
    path: '/weather',
    icon: CloudRain,
    sectionGroup: 'Intelligence Engines',
    subtitle: 'Live 1–16 day Open-Meteo daily precipitation forecasts and rainy-day alerts.',
    backendBinding: 'GET /weather (weather.py)',
    plannedStep: 'Step 14.11',
  },
  {
    id: 'vision',
    label: 'Computer Vision',
    path: '/vision',
    icon: Camera,
    sectionGroup: 'Intelligence Engines',
    subtitle: 'Automated site photo segmentation and two-photo visual progress comparison.',
    backendBinding: 'POST /analyze-image & POST /analyze-progress',
    plannedStep: 'Step 14.12',
  },
  {
    id: 'assistant',
    label: 'AI Assistant',
    path: '/assistant',
    icon: Bot,
    sectionGroup: 'Intelligence Engines',
    subtitle: 'Workspace AI assistant grounded in project, schedule, weather, and inspection data.',
    backendBinding: 'POST /ai/chat (assistant_service.py)',
    plannedStep: 'Step 14.13',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    path: '/analytics',
    icon: BarChart3,
    sectionGroup: 'Governance',
    subtitle: 'Contractor performance breakdown, dataset EDA distributions, and SHAP explainability.',
    backendBinding: 'Analytics API & pre-generated SHAP plots in plots/',
    plannedStep: 'Step 14.14',
  },
  {
    id: 'reports',
    label: 'Reports',
    path: '/reports',
    icon: FileText,
    sectionGroup: 'Governance',
    subtitle: 'Archive of generated CSV and visual HTML progress inspection reports.',
    backendBinding: 'Reports listing & safe download routes from data/images/reports/',
    plannedStep: 'Step 14.14',
  },
  {
    id: 'users',
    label: 'User Management',
    path: '/users',
    icon: Shield,
    sectionGroup: 'Governance',
    subtitle: 'Administrator-only provisioning, project assignments, and role enforcement.',
    backendBinding: 'GET/POST/PATCH/DELETE /api/v1/users (Administrator only)',
    plannedStep: 'Step 14.15',
    allowedRoles: ['administrator'],
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    sectionGroup: 'Governance',
    subtitle: 'Signed-in user profile, active role permissions, and connected service status.',
    backendBinding: 'GET /api/v1/auth/me & GET /system-info',
    plannedStep: 'Step 14.15',
  },
  {
    id: 'design-system',
    label: 'Design System',
    path: '/design-system',
    icon: Palette,
    sectionGroup: 'Governance',
    subtitle: 'Visual design tokens, component states, and monochrome/Admindek UI gallery.',
    backendBinding: 'Static workspace style guide (/design-system)',
    plannedStep: 'UI System',
  },
]

export function findNavItemByPath(pathname: string): NavItemConfig | undefined {
  if (pathname === '/') {
    return NAV_ITEMS.find((item) => item.id === 'home') ?? NAV_ITEMS[0]
  }
  if (pathname === '/overview') {
    return NAV_ITEMS.find((item) => item.id === 'overview') ?? NAV_ITEMS[0]
  }
  return NAV_ITEMS.find(
    (item) =>
      item.path !== '/' &&
      item.path !== '/overview' &&
      (pathname === item.path || pathname.startsWith(`${item.path}/`)),
  )
}
