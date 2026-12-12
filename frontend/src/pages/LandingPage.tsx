import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { BuildingParticles } from '../components/ui'
import { useAuth } from '../context/useAuth'

const CAPABILITY_LAYERS = [
  {
    step: '01',
    title: 'Project & Task Registry',
    detail:
      'Structured civil infrastructure projects, contractors, and task schedules with role-based access.',
    accent: 'bg-[#4680ff]',
  },
  {
    step: '02',
    title: 'XGBoost Delay Forecasting',
    detail:
      'Duration regression estimates actual task days across complexity, crew size, cost, and weather risk.',
    accent: 'bg-[#00bcd4]',
  },
  {
    step: '03',
    title: 'Live Weather Intelligence',
    detail:
      'Open-Meteo 1–16 day site precipitation feeds and rainy-day outdoor construction alerts.',
    accent: 'bg-[#4caf50]',
  },
  {
    step: '04',
    title: 'SegFormer Site Vision',
    detail: 'Local ADE20K semantic segmentation and two-photo visual inspection comparisons.',
    accent: 'bg-[#04a9f5]',
  },
  {
    step: '05',
    title: '3D Digital Twin & Reports',
    detail:
      'Three.js bridge inspection scene, analytics exports, and grounded Ollama AI assistance.',
    accent: 'bg-[#a389d4]',
  },
]

export function LandingPage() {
  const { status, user } = useAuth()
  const isAuthenticated = status === 'authenticated' && Boolean(user)

  return (
    <div className="space-y-6">
      {/* Hero Overview Card (Inside Main Content Right of Sidebar) */}
      <section className="rounded-[16px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] p-5 shadow-[var(--bx-shadow-glass)] backdrop-blur-md sm:p-7 lg:p-8">
        <div className="grid items-center gap-6 lg:grid-cols-12 lg:gap-8">
          <div className="space-y-6 lg:col-span-5">
            <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#4680ff]/25 bg-[#4680ff]/10 px-3 py-1 text-xs font-semibold text-[#4680ff]">
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Infrastructure Progress &amp; Delay Intelligence</span>
            </div>

            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-[var(--bx-black)] sm:text-3xl lg:text-[36px]">
              Predict construction delays before critical bridge milestones slip.
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-[var(--bx-muted)] sm:text-[15px]">
              AI Bridge X brings project tracking, XGBoost task duration forecasting, live
              Open-Meteo rainfall monitoring, SegFormer site vision, and 3D digital twins into one
              role-protected workspace—accessible directly from the left navigation sidebar.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={isAuthenticated ? '/overview' : '/login'}
                className="inline-flex h-11 items-center gap-2 rounded-[4px] bg-[#4680ff] px-5 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(70,128,255,0.28)] transition-colors hover:bg-[#346ce6]"
              >
                <span>{isAuthenticated ? 'Open Workspace Overview' : 'Sign In to Workspace'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              {!isAuthenticated && (
                <Link
                  to="/register"
                  className="inline-flex h-11 items-center rounded-[8px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] px-5 text-sm font-semibold text-[var(--bx-black)] backdrop-blur-sm transition-colors hover:bg-[var(--bx-glass-hover)]"
                >
                  Create Viewer Account
                </Link>
              )}
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-[var(--bx-light-silver)] pt-6">
              <div>
                <p className="text-xl font-semibold text-[var(--bx-black)] sm:text-2xl">13+</p>
                <p className="text-xs text-[var(--bx-muted)]">Sidebar Modules</p>
              </div>
              <div>
                <p className="text-xl font-semibold text-[#4680ff] sm:text-2xl">XGBoost</p>
                <p className="text-xs text-[var(--bx-muted)]">Duration Forecasting</p>
              </div>
              <div>
                <p className="text-xl font-semibold text-[#4caf50] sm:text-2xl">3 Roles</p>
                <p className="text-xs text-[var(--bx-muted)]">RBAC Enforcement</p>
              </div>
            </div>
          </div>

          {/* Right Platform Intelligence Stack Card: Interactive Building Particles */}
          <div className="lg:col-span-7">
            <BuildingParticles />
          </div>
        </div>

        {/* End-to-End Site Telemetry Pipeline Strip */}
        <div className="mt-8 grid gap-3 border-t border-[var(--bx-glass-divider)] pt-6 sm:grid-cols-2 lg:grid-cols-5">
          {CAPABILITY_LAYERS.map((layer) => (
            <div
              key={layer.step}
              className="flex items-start gap-2.5 rounded-[12px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card-subtle)] p-3 backdrop-blur-sm transition-colors hover:bg-[var(--bx-glass-hover)]"
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] text-[10px] font-bold text-white ${layer.accent}`}
              >
                {layer.step}
              </span>
              <div className="min-w-0">
                <h3 className="truncate text-xs font-semibold text-[var(--bx-black)]">
                  {layer.title}
                </h3>
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--bx-muted)]">
                  {layer.detail}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Architecture Pillars (Non-navigation informational cards) */}
      <section className="grid gap-6 md:grid-cols-3">
        <div className="rounded-[14px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] p-6 shadow-[var(--bx-shadow-glass)] backdrop-blur-md transition-shadow hover:shadow-[var(--bx-shadow-glass-hover)]">
          <ShieldCheck className="h-6 w-6 text-[#4680ff]" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-[var(--bx-black)]">
            Role-Based Access Control
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--bx-muted)]">
            Protected workspace modules use Argon2id password verification, expiring JWT sessions,
            and Viewer, Project Manager, and Administrator permissions.
          </p>
        </div>

        <div className="rounded-[14px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] p-6 shadow-[var(--bx-shadow-glass)] backdrop-blur-md transition-shadow hover:shadow-[var(--bx-shadow-glass-hover)]">
          <Bot className="h-6 w-6 text-[#00bcd4]" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-[var(--bx-black)]">
            Grounded Local Models
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--bx-muted)]">
            Delay predictions, CPU SegFormer segmentation, and optional local Ollama chat run
            through the FastAPI backend with transparent attribution.
          </p>
        </div>

        <div className="rounded-[14px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-card)] p-6 shadow-[var(--bx-shadow-glass)] backdrop-blur-md transition-shadow hover:shadow-[var(--bx-shadow-glass-hover)]">
          <CheckCircle2 className="h-6 w-6 text-[#4caf50]" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-[var(--bx-black)]">
            Transparent Reporting
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--bx-muted)]">
            Every workspace chart separates saved database metrics, live Open-Meteo feeds, ML
            inference outputs, and offline synthetic benchmarks.
          </p>
        </div>
      </section>
    </div>
  )
}
