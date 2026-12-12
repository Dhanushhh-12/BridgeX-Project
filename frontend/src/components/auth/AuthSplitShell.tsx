import type { ReactNode } from 'react'
import { Home, X } from 'lucide-react'
import { motion } from 'motion/react'
import { Link, useNavigate } from 'react-router-dom'
import constructionIllustration from '../../assets/construction-login-illustration.png'
import { ParticlesComponent } from '../ui'

const CURRENT_YEAR = new Date().getFullYear()

export interface AuthSplitShellProps {
  children: ReactNode
}

/**
 * Shared split-card authentication shell matching the dark-navy isometric
 * construction illustration left panel and crisp white form panel on the right.
 */
export function AuthSplitShell({ children }: AuthSplitShellProps) {
  const navigate = useNavigate()

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-x-clip bg-[#0a0f1f] px-4 py-8 sm:px-6">
      <ParticlesComponent forceDark />
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex w-full max-w-[920px] flex-col overflow-hidden rounded-[20px] bg-[#0f172a] shadow-[0_25px_50px_-12px_rgba(0,0,0,0.7)] md:min-h-[580px] md:flex-row"
      >
        {/* LEFT – Reference Isometric Construction Illustration & Overlay */}
        <div className="relative h-[240px] shrink-0 overflow-hidden bg-[#0b1224] md:h-auto md:flex-[1.12]">
          <img
            src={constructionIllustration}
            alt="Construction Simulation Platform isometric infrastructure"
            className="h-full w-full object-cover object-left-bottom"
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0b1224]/90 via-[#0b1224]/30 to-transparent"
          />

          <svg
            viewBox="0 0 80 600"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute -right-px top-0 hidden h-full w-12 text-white md:block"
          >
            <path d="M80,0 C18,165 18,435 80,600 L80,600 L80,0 Z" fill="currentColor" />
          </svg>

          <div className="pointer-events-none absolute inset-0 flex flex-col p-6 sm:p-[28px_30px]">
            <div className="mb-4 flex items-center gap-2.5 sm:mb-5">
              <div className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] bg-gradient-to-br from-[#f97316] to-[#fb923c] text-white shadow-[0_4px_12px_rgba(249,115,22,0.4)]">
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2 16h20" />
                  <path d="M5 16v-4c0-3.5 3.1-6 7-6s7 2.5 7 6v4" />
                  <path d="M8.5 16v-5" />
                  <path d="M12 16V6" />
                  <path d="M15.5 16v-5" />
                </svg>
              </div>
              <div className="leading-tight">
                <p className="text-[13.5px] font-medium text-[#e2e8f0]">AI Bridge X</p>
                <span className="block text-[11px] font-normal text-[#94a3b8]">
                  Infrastructure Intelligence Platform
                </span>
              </div>
            </div>

            <p className="mb-3 max-w-[290px] text-[12.5px] leading-relaxed text-[#94a3b8]">
              Bridge schedule delay prediction, live rainfall risk, computer vision inspection, and
              3D structural telemetry.
            </p>

            <h1 className="text-[21px] font-bold leading-snug text-white sm:text-[25px]">
              <span className="mr-1.5 inline-block rounded-[5px] bg-white/12 px-2.5 py-0.5 font-semibold">
                Construction
              </span>
              Intelligence Platform
            </h1>
          </div>
        </div>

        {/* RIGHT – White Form Panel */}
        <div className="relative flex flex-col justify-center bg-white px-7 pb-14 pt-12 text-[#0f172a] sm:px-[40px] sm:pb-12 sm:pt-12 md:flex-[0.92]">
          <div className="absolute right-[18px] top-[18px] flex gap-2">
            <Link
              to="/"
              aria-label="Back to Home page"
              title="Back to Home page"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f1f5f9] text-[#64748b] transition-colors hover:bg-[#e2e8f0] hover:text-[#0f172a]"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => navigate('/')}
              aria-label="Return to Home page"
              title="Return to Home"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f1f5f9] text-[#64748b] transition-colors hover:bg-[#e2e8f0] hover:text-[#0f172a]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {children}

          <p className="absolute bottom-4 left-0 right-0 text-center text-[11px] text-[#94a3b8]">
            AI Bridge X &copy; {CURRENT_YEAR} Infrastructure Intelligence Platform
          </p>
        </div>
      </motion.div>
    </main>
  )
}
