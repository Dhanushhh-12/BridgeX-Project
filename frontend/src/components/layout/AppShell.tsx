import { Suspense, cloneElement, useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useLocation, useOutlet } from 'react-router-dom'
import { cn } from '../../lib/cn'
import { BX_PAGE_TRANSITION } from '../../lib/motion'
import { LoadingIndicator, ParticlesComponent } from '../ui'
import {
  CursorIntro,
  INTRO_SESSION_KEY,
  type SidebarIntroStage,
  type TopbarIntroStage,
} from './CursorIntro'
import { Sidebar } from './Sidebar'
import { TopHeader, type TopHeaderHandle } from './TopHeader'

const shouldSkipInitialIntro = () => {
  if (typeof window === 'undefined') return true
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true
  return window.sessionStorage.getItem(INTRO_SESSION_KEY) === '1'
}

export function AppShell() {
  const location = useLocation()
  const currentOutlet = useOutlet()

  const skipIntro = shouldSkipInitialIntro()

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [isLightTheme, setIsLightTheme] = useState(true)

  const [introActive, setIntroActive] = useState<boolean>(() => !skipIntro)
  const [introRunKey, setIntroRunKey] = useState<number>(() => (skipIntro ? 0 : 1))
  const [sidebarStage, setSidebarStage] = useState<SidebarIntroStage>(() =>
    skipIntro ? 'visible' : 'hidden',
  )
  const [topbarStage, setTopbarStage] = useState<TopbarIntroStage>(() =>
    skipIntro ? 'visible' : 'hidden',
  )
  const [mainVisible, setMainVisible] = useState<boolean>(() => skipIntro)

  const sidebarRef = useRef<HTMLElement | null>(null)
  const logoButtonRef = useRef<HTMLButtonElement | null>(null)
  const mobileMenuBtnRef = useRef<HTMLButtonElement | null>(null)
  const searchPillRef = useRef<HTMLDivElement | null>(null)
  const headerHandleRef = useRef<TopHeaderHandle | null>(null)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isLightTheme ? 'light' : 'dark')
    return () => {
      document.documentElement.setAttribute('data-theme', 'light')
    }
  }, [isLightTheme])

  const handleToggleSurface = useCallback(() => {
    setIsLightTheme((prev) => !prev)
  }, [])

  const handleFocusSearch = useCallback(() => {
    headerHandleRef.current?.focusSearch()
  }, [])

  const handleReplayIntro = useCallback(() => {
    if (introActive) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    setIsMobileMenuOpen(false)
    setSidebarStage('hidden')
    setTopbarStage('hidden')
    setMainVisible(false)
    setIntroRunKey((prev) => prev + 1)
    setIntroActive(true)
  }, [introActive])

  const handleIntroComplete = useCallback(() => {
    setIntroActive(false)
    setSidebarStage('visible')
    setTopbarStage('visible')
    setMainVisible(true)
  }, [])

  return (
    <div
      data-theme={isLightTheme ? 'light' : 'dark'}
      className="relative flex min-h-screen flex-col overflow-x-clip text-charcoal transition-colors duration-200"
    >
      <ParticlesComponent />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-coral focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <Sidebar
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onReplayIntro={handleReplayIntro}
        isIntroRunning={introActive}
        introStage={sidebarStage}
        isWarmSurface={isLightTheme}
        onToggleSurface={handleToggleSurface}
        onFocusSearch={handleFocusSearch}
        sidebarRef={sidebarRef}
        logoButtonRef={logoButtonRef}
      />

      <div className="relative z-10 flex min-w-0 flex-1 flex-col min-[821px]:ml-[84px]">
        <TopHeader
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          introStage={topbarStage}
          mobileMenuBtnRef={mobileMenuBtnRef}
          searchPillRef={searchPillRef}
          headerHandleRef={headerHandleRef}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            'relative min-w-0 flex-1 px-4 pb-6 pt-6 transition-opacity duration-500 focus:outline-none sm:px-6 sm:pb-8 sm:pt-7 lg:px-8',
            mainVisible ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
        >
          <div className="mx-auto w-full min-w-0 max-w-[1360px]">
            <Suspense fallback={<LoadingIndicator label="Loading workspace module..." />}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={location.pathname}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={BX_PAGE_TRANSITION}
                >
                  {currentOutlet ? cloneElement(currentOutlet, { key: location.pathname }) : null}
                </motion.div>
              </AnimatePresence>
            </Suspense>
          </div>
        </main>
      </div>

      <CursorIntro
        runKey={introRunKey}
        active={introActive}
        sidebarRef={sidebarRef}
        logoButtonRef={logoButtonRef}
        mobileMenuBtnRef={mobileMenuBtnRef}
        searchPillRef={searchPillRef}
        onSidebarStageChange={setSidebarStage}
        onTopbarStageChange={setTopbarStage}
        onMainVisibleChange={setMainVisible}
        onComplete={handleIntroComplete}
      />
    </div>
  )
}
