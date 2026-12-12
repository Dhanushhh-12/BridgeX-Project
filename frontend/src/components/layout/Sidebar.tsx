import { useEffect, useState, type FocusEvent, type MouseEvent, type RefObject } from 'react'
import { LogIn, LogOut, Moon, Search, Sun, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { NavLink, useNavigate } from 'react-router-dom'
import { NAV_ITEMS } from '../../config/navigation'
import { useAuth } from '../../context/useAuth'
import { cn } from '../../lib/cn'
import { BX_EASE, BX_OVERLAY_TRANSITION } from '../../lib/motion'

export interface SidebarProps {
  isMobileOpen: boolean
  onCloseMobile: () => void
  onReplayIntro: () => void
  isIntroRunning: boolean
  introStage: 'hidden' | 'unrolling' | 'visible'
  isWarmSurface: boolean
  onToggleSurface: () => void
  onFocusSearch: () => void
  sidebarRef?: RefObject<HTMLElement | null>
  logoButtonRef?: RefObject<HTMLButtonElement | null>
}

interface FloatingTooltipState {
  label: string
  top: number
  left: number
}

function SidebarBridgeMark() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-[18px] w-[18px]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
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
  )
}

export function Sidebar({
  isMobileOpen,
  onCloseMobile,
  onReplayIntro,
  isIntroRunning,
  introStage,
  isWarmSurface,
  onToggleSurface,
  onFocusSearch,
  sidebarRef,
  logoButtonRef,
}: SidebarProps) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [tooltip, setTooltip] = useState<FloatingTooltipState | null>(null)

  const allowedItems = NAV_ITEMS.filter(
    (item) => !item.allowedRoles || (user && item.allowedRoles.includes(user.role)),
  )

  const showTooltip = (
    event: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>,
    label: string,
  ) => {
    const rect = event.currentTarget.getBoundingClientRect()
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 14,
    })
  }

  const hideTooltip = () => setTooltip(null)

  useEffect(() => {
    if (!isMobileOpen) return

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onCloseMobile()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = prevOverflow
    }
  }, [isMobileOpen, onCloseMobile])

  function handleAuthAction() {
    onCloseMobile()
    if (user) {
      void logout().then(() => navigate('/login', { replace: true }))
    } else {
      navigate('/login')
    }
  }

  const popItems = introStage === 'unrolling'
  const isSidebarHidden = introStage === 'hidden'

  return (
    <>
      {/* Desktop / Laptop Floating Pill Capsule (> 820px) */}
      <aside
        ref={sidebarRef}
        aria-label="Workspace sidebar"
        onMouseLeave={hideTooltip}
        className={cn(
          'bx-sidebar-capsule fixed bottom-3 left-3 top-3 z-40 hidden w-[56px] flex-col items-center rounded-[28px] border border-white/15 bg-[var(--bx-glass-sidebar)] py-3 text-white backdrop-blur-xl',
          'shadow-[0_20px_48px_rgba(12,24,44,0.28),inset_0_1px_0_rgba(255,255,255,0.14)] min-[821px]:flex print:hidden',
          isSidebarHidden
            ? 'pointer-events-none opacity-0'
            : 'pointer-events-auto opacity-100',
        )}
      >
        {/* Top: Round 34px Brand Logo in Accent Colour (Replays intro on click) */}
        <div className="relative flex w-full shrink-0 flex-col items-center pb-2">
          <button
            ref={logoButtonRef}
            type="button"
            onClick={() => {
              if (!isIntroRunning) onReplayIntro()
            }}
            onMouseEnter={(e) => showTooltip(e, 'AI Bridge X (Replay intro)')}
            onFocus={(e) => showTooltip(e, 'AI Bridge X (Replay intro)')}
            onBlur={hideTooltip}
            aria-label="AI Bridge X — Replay navigation intro"
            style={popItems ? { animationDelay: '0ms' } : undefined}
            className={cn(
              'group relative flex h-[34px] w-[34px] items-center justify-center rounded-full bg-coral text-white',
              'shadow-[0_6px_16px_rgba(70,128,255,0.35)] transition-transform duration-200 hover:scale-[1.08] hover:bg-coral-hover',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
              popItems && 'bx-intro-pop',
            )}
          >
            <SidebarBridgeMark />
          </button>
          <div className="mt-2.5 h-px w-6 rounded-full bg-white/15" aria-hidden="true" />
        </div>

        {/* Middle: Scrollable Icon-Only Circular Nav Items (Zero overlap at any viewport height) */}
        <nav
          aria-label="Primary navigation"
          onScroll={hideTooltip}
          className="bx-sidebar-list bx-no-scrollbar flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto overflow-x-hidden py-1"
        >
          {allowedItems.map((item, idx) => {
            const Icon = item.icon
            const delayMs = (idx + 1) * 55
            return (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === '/' || item.path === '/overview'}
                aria-label={item.label}
                onMouseEnter={(e) => showTooltip(e, item.label)}
                onFocus={(e) => showTooltip(e, item.label)}
                onBlur={hideTooltip}
                style={popItems ? { animationDelay: `${delayMs}ms` } : undefined}
                className={({ isActive }) =>
                  cn(
                    'bx-sidebar-btn group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-200',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
                    isActive
                      ? 'text-white'
                      : 'text-[var(--bx-sidebar-text)] hover:bg-white/10 hover:text-white',
                    popItems && 'bx-intro-pop',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="bx-floating-sidebar-active"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-white/20 ring-1 ring-white/25 shadow-[0_4px_14px_rgba(70,128,255,0.32),inset_0_1px_0_rgba(255,255,255,0.25)]"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={cn(
                        'relative z-10 h-[17px] w-[17px] transition-transform duration-200 group-hover:scale-[1.08]',
                        isActive ? 'text-white' : 'text-[var(--bx-sidebar-text)] group-hover:text-white',
                      )}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </>
                )}
              </NavLink>
            )
          })}
        </nav>

        {/* Bottom: Utility Icons (Search, Theme Toggle, Log Out / Sign In) */}
        <div className="flex w-full shrink-0 flex-col items-center gap-1 pt-2">
          <div className="mb-1 h-px w-6 rounded-full bg-white/15" aria-hidden="true" />

          <button
            type="button"
            onClick={onFocusSearch}
            onMouseEnter={(e) => showTooltip(e, 'Search (⌘K)')}
            onFocus={(e) => showTooltip(e, 'Search (⌘K)')}
            onBlur={hideTooltip}
            aria-label="Focus search bar"
            style={popItems ? { animationDelay: `${(allowedItems.length + 1) * 55}ms` } : undefined}
            className={cn(
              'bx-sidebar-btn group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--bx-sidebar-text)] transition-all duration-200',
              'hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
              popItems && 'bx-intro-pop',
            )}
          >
            <Search
              className="h-[17px] w-[17px] transition-transform duration-200 group-hover:scale-[1.08]"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={onToggleSurface}
            onMouseEnter={(e) => showTooltip(e, isWarmSurface ? 'Dark mode' : 'Light mode')}
            onFocus={(e) => showTooltip(e, isWarmSurface ? 'Dark mode' : 'Light mode')}
            onBlur={hideTooltip}
            aria-label={isWarmSurface ? 'Switch to dark theme' : 'Switch to light theme'}
            style={popItems ? { animationDelay: `${(allowedItems.length + 2) * 55}ms` } : undefined}
            className={cn(
              'bx-sidebar-btn group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--bx-sidebar-text)] transition-all duration-200',
              'hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
              popItems && 'bx-intro-pop',
            )}
          >
            {isWarmSurface ? (
              <Sun
                className="h-[17px] w-[17px] transition-transform duration-200 group-hover:scale-[1.08]"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : (
              <Moon
                className="h-[17px] w-[17px] transition-transform duration-200 group-hover:scale-[1.08]"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={handleAuthAction}
            onMouseEnter={(e) => showTooltip(e, user ? 'Log out' : 'Sign in')}
            onFocus={(e) => showTooltip(e, user ? 'Log out' : 'Sign in')}
            onBlur={hideTooltip}
            aria-label={user ? 'Log out' : 'Sign in'}
            style={popItems ? { animationDelay: `${(allowedItems.length + 3) * 55}ms` } : undefined}
            className={cn(
              'bx-sidebar-btn group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--bx-sidebar-text)] transition-all duration-200',
              'hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
              popItems && 'bx-intro-pop',
            )}
          >
            {user ? (
              <LogOut
                className="h-[17px] w-[17px] transition-transform duration-200 group-hover:scale-[1.08]"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : (
              <LogIn
                className="h-[17px] w-[17px] transition-transform duration-200 group-hover:scale-[1.08]"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            )}
          </button>
        </div>
      </aside>

      {/* Fixed Viewport Tooltip (Never clipped by scrollable nav or capsule clip-path) */}
      {tooltip && !isSidebarHidden && (
        <div
          role="tooltip"
          style={{ top: `${tooltip.top}px`, left: `${tooltip.left}px` }}
          className="pointer-events-none fixed z-[70] hidden -translate-y-1/2 whitespace-nowrap rounded-full border border-white/15 bg-[var(--bx-glass-sidebar)] px-3 py-1.5 text-xs font-medium text-white shadow-[0_10px_28px_rgba(12,24,44,0.28)] backdrop-blur-lg min-[821px]:block"
        >
          {tooltip.label}
        </div>
      )}

      {/* Mobile / Tablet Slide-In Drawer (<= 820px) */}
      <AnimatePresence>
        {isMobileOpen && (
          <div
            id="mobile-primary-nav"
            className="fixed inset-0 z-50 flex min-[821px]:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation drawer"
          >
            <motion.div
              key="mobile-drawer-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={BX_OVERLAY_TRANSITION}
              onClick={onCloseMobile}
              aria-hidden="true"
              className="fixed inset-0 bg-[var(--bx-sidebar-bg)]/40 backdrop-blur-[2px]"
            />

            <motion.aside
              key="mobile-drawer-capsule"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: BX_EASE }}
              className="relative z-10 m-3 flex h-[calc(100%-24px)] w-72 max-w-[84vw] flex-col justify-between rounded-[28px] border border-white/15 bg-[var(--bx-glass-sidebar)] p-4 text-white shadow-[0_24px_54px_rgba(12,24,44,0.36)] backdrop-blur-xl"
            >
              <div className="flex shrink-0 items-center justify-between pb-3">
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile()
                    if (!isIntroRunning) onReplayIntro()
                  }}
                  aria-label="AI Bridge X — Replay navigation intro"
                  className="flex items-center gap-3 rounded-full pr-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-coral text-white">
                    <SidebarBridgeMark />
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate text-sm font-semibold text-white">
                      AI Bridge X
                    </span>
                    <span className="block truncate text-[11px] text-[var(--bx-sidebar-text)]">
                      Infrastructure Platform
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onCloseMobile}
                  aria-label="Close navigation menu"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <X className="h-[17px] w-[17px]" strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>

              <nav
                aria-label="Mobile primary navigation"
                className="flex-1 space-y-1 overflow-y-auto py-2 pr-1"
              >
                {allowedItems.map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.id}
                      to={item.path}
                      end={item.path === '/' || item.path === '/overview'}
                      onClick={onCloseMobile}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-3 rounded-full px-3.5 py-2.5 text-[13px] transition-colors',
                          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white',
                          isActive
                            ? 'bg-white/18 font-semibold text-white'
                            : 'font-medium text-[var(--bx-sidebar-text)] hover:bg-white/10 hover:text-white',
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            className={cn(
                              'h-[17px] w-[17px] shrink-0',
                              isActive ? 'text-white' : 'text-[var(--bx-sidebar-text)]',
                            )}
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  )
                })}
              </nav>

              <div className="mt-2 flex shrink-0 items-center justify-between gap-2 border-t border-white/15 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile()
                    onFocusSearch()
                  }}
                  aria-label="Focus search bar"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-[var(--bx-sidebar-text)] transition-colors hover:bg-white/20 hover:text-white"
                >
                  <Search className="h-[17px] w-[17px]" strokeWidth={1.8} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onToggleSurface}
                  aria-label={isWarmSurface ? 'Switch to dark theme' : 'Switch to light theme'}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-[var(--bx-sidebar-text)] transition-colors hover:bg-white/20 hover:text-white"
                >
                  {isWarmSurface ? (
                    <Sun className="h-[17px] w-[17px]" strokeWidth={1.8} aria-hidden="true" />
                  ) : (
                    <Moon className="h-[17px] w-[17px]" strokeWidth={1.8} aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleAuthAction}
                  aria-label={user ? 'Log out' : 'Sign in'}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-white/15 px-4 text-xs font-semibold text-white transition-colors hover:bg-coral"
                >
                  {user ? (
                    <LogOut className="h-[17px] w-[17px]" strokeWidth={1.8} aria-hidden="true" />
                  ) : (
                    <LogIn className="h-[17px] w-[17px]" strokeWidth={1.8} aria-hidden="true" />
                  )}
                  <span>{user ? 'Log out' : 'Sign in'}</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}
