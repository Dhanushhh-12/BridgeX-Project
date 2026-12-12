import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Bell,
  Clock,
  FolderKanban,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Palette,
  RefreshCw,
  Search,
  Settings,
  Shield,
  X,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { findNavItemByPath, NAV_ITEMS } from '../../config/navigation'
import { useAuth } from '../../context/useAuth'
import { usePlatformSync } from '../../context/usePlatformSync'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { cn } from '../../lib/cn'
import { BX_EASE } from '../../lib/motion'
import { formatIstHeaderDate, formatIstTime } from '../../utils/dateTime'
import { Badge } from '../ui'

export interface TopHeaderHandle {
  focusSearch: () => void
}

export interface TopHeaderProps {
  onOpenMobileMenu?: () => void
  introStage?: 'hidden' | 'revealing' | 'visible'
  mobileMenuBtnRef?: RefObject<HTMLButtonElement | null>
  searchPillRef?: RefObject<HTMLDivElement | null>
  headerHandleRef?: RefObject<TopHeaderHandle | null>
}

function getUserInitials(fullName?: string, username?: string): string {
  const source = (fullName || username || 'User').trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

export function TopHeader({
  onOpenMobileMenu,
  introStage = 'visible',
  mobileMenuBtnRef,
  searchPillRef,
  headerHandleRef,
}: TopHeaderProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const {
    isSyncing,
    coreHealthy,
    optionalDegraded,
    services,
    synchronizedNowMs,
    lastSyncedAt,
    syncNow,
  } = usePlatformSync()

  const [searchQuery, setSearchQuery] = useState('')
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 120)
  const [searchFocused, setSearchFocused] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [activePopover, setActivePopover] = useState<{
    kind: 'notifications' | 'profile'
    path: string
  } | null>(null)

  const headerRef = useRef<HTMLElement | null>(null)
  const searchBoxRef = useRef<HTMLDivElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const notifBoxRef = useRef<HTMLDivElement | null>(null)
  const profileBoxRef = useRef<HTMLDivElement | null>(null)

  const formattedDate = formatIstHeaderDate(synchronizedNowMs)
  const formattedClock = formatIstTime(synchronizedNowMs, false)
  const formattedSyncTime = lastSyncedAt ? formatIstTime(lastSyncedAt, true) : null

  const alertCount = useMemo(() => {
    let count = 0
    if (services.backend === 'Offline' || services.backend === 'Degraded') count += 1
    if (services.mlModel === 'Model Not Loaded') count += 1
    if (services.weather === 'Service Unavailable') count += 1
    if (services.ollama === 'Service Unavailable') count += 1
    return count
  }, [services.backend, services.mlModel, services.ollama, services.weather])

  const overallBadgeVariant =
    services.backend === 'Offline'
      ? 'critical'
      : !coreHealthy || optionalDegraded
        ? 'warning'
        : services.backend === 'Connecting'
          ? 'neutral'
          : 'success'

  const overallBadgeLabel =
    services.backend === 'Offline'
      ? 'Offline'
      : !coreHealthy || optionalDegraded
        ? 'Degraded'
        : services.backend === 'Connecting'
          ? 'Connecting'
          : 'Online'

  useImperativeHandle(
    headerHandleRef,
    () => ({
      focusSearch: () => {
        setMobileSearchOpen(true)
        setSearchFocused(true)
        setActivePopover(null)
        window.requestAnimationFrame(() => {
          searchInputRef.current?.focus()
        })
      },
    }),
    [],
  )

  const allowedNavItems = useMemo(
    () =>
      NAV_ITEMS.filter(
        (item) => !item.allowedRoles || (user && item.allowedRoles.includes(user.role)),
      ),
    [user],
  )

  const activeRouteMeta = useMemo(() => {
    const matched = findNavItemByPath(location.pathname)
    if (matched) {
      return { title: matched.label, Icon: matched.icon, group: matched.sectionGroup }
    }
    if (location.pathname.startsWith('/projects/')) {
      return { title: 'Project Details', Icon: FolderKanban, group: 'Core Workspace' }
    }
    if (location.pathname === '/design-system') {
      return { title: 'Design System', Icon: Palette, group: 'Governance' }
    }
    return { title: 'AI Bridge X', Icon: LayoutDashboard, group: 'Infrastructure Platform' }
  }, [location.pathname])

  const searchResults = useMemo(() => {
    const q = debouncedSearchQuery.trim().toLowerCase()
    const baseEntries = allowedNavItems.map((item) => ({
      id: item.id,
      label: item.label,
      path: item.path,
      meta: item.sectionGroup,
    }))
    if (!q) return baseEntries.slice(0, 8)
    return baseEntries.filter(
      (entry) =>
        entry.label.toLowerCase().includes(q) || entry.meta.toLowerCase().includes(q),
    )
  }, [allowedNavItems, debouncedSearchQuery])

  const notificationsOpen =
    activePopover?.kind === 'notifications' && activePopover.path === location.pathname
  const profileOpen =
    activePopover?.kind === 'profile' && activePopover.path === location.pathname
  const searchResultsOpen = searchFocused || searchQuery.trim().length > 0

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node
      if (!searchBoxRef.current?.contains(target)) {
        setSearchFocused(false)
        setMobileSearchOpen(false)
      }
      if (!notifBoxRef.current?.contains(target) && !profileBoxRef.current?.contains(target)) {
        setActivePopover(null)
      }
    }

    function handleGlobalKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setActivePopover(null)
        setSearchFocused(false)
        setMobileSearchOpen(false)
        searchInputRef.current?.blur()
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setMobileSearchOpen(true)
        setSearchFocused(true)
        setActivePopover(null)
        window.requestAnimationFrame(() => {
          searchInputRef.current?.focus()
        })
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleGlobalKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleGlobalKeyDown)
    }
  }, [])

  function togglePopover(kind: 'notifications' | 'profile') {
    setSearchFocused(false)
    setActivePopover((prev) =>
      prev?.kind === kind && prev.path === location.pathname
        ? null
        : { kind, path: location.pathname },
    )
  }

  function handleSelectRoute(path: string) {
    navigate(path)
    setSearchQuery('')
    setSearchFocused(false)
    setMobileSearchOpen(false)
    setActivePopover(null)
  }

  const ActiveIcon = activeRouteMeta.Icon
  const initials = user ? getUserInitials(user.full_name, user.username) : 'BX'
  const isRevealing = introStage === 'revealing'
  const isHidden = introStage === 'hidden'
  const isSettingsActive = location.pathname === '/settings'

  const circleBtnClass =
    'border border-[var(--bx-glass-border)] bg-[var(--bx-glass-input)] text-[var(--bx-black)] shadow-[0_4px_12px_rgba(31,45,65,0.05)] backdrop-blur-sm hover:-translate-y-0.5 hover:border-coral/40 hover:bg-[var(--bx-glass-hover)] hover:text-coral hover:shadow-[0_8px_20px_rgba(31,45,65,0.1)]'

  return (
    <header
      ref={headerRef}
      className={cn(
        'sticky top-3 z-30 px-4 transition-opacity duration-300 sm:px-6 lg:px-8 print:hidden',
        isHidden ? 'pointer-events-none opacity-0' : 'pointer-events-auto opacity-100',
      )}
    >
      <div className="mx-auto flex h-[62px] w-full max-w-[1360px] items-center justify-between gap-3 rounded-[24px] border border-[var(--bx-glass-border)] bg-[var(--bx-glass-nav)] px-3.5 shadow-[var(--bx-shadow-glass)] backdrop-blur-xl sm:px-4">
        {/* Left: Mobile Drawer Button (<=820px) + Route Icon Badge + Date/Group & Page Title */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            ref={mobileMenuBtnRef}
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            aria-controls="mobile-primary-nav"
            className={cn(
              'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-200 min-[821px]:hidden',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral',
              circleBtnClass,
              isRevealing && 'bx-intro-pop',
            )}
          >
            <Menu className="h-[17px] w-[17px]" strokeWidth={1.8} aria-hidden="true" />
          </button>

          <span
            className={cn(
              'hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-coral/12 text-coral min-[480px]:inline-flex',
              mobileSearchOpen && 'max-[620px]:hidden',
              isRevealing && 'bx-intro-pop',
            )}
            aria-hidden="true"
          >
            <ActiveIcon className="h-[18px] w-[18px]" strokeWidth={1.9} />
          </span>

          <div
            className={cn(
              'min-w-0 leading-tight',
              mobileSearchOpen && 'max-[620px]:hidden',
              isRevealing && 'bx-intro-title-drop',
            )}
          >
            <p className="flex items-center gap-1.5 truncate text-[11px] font-medium tracking-wide text-sage">
              <span className="truncate">{formattedDate}</span>
              <span className="opacity-55" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10.5px] font-semibold text-editorial-blue bx-tabular">
                <Clock className="h-3 w-3 text-coral" aria-hidden="true" />
                {formattedClock}
              </span>
              <span className="hidden opacity-55 sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="hidden truncate font-semibold text-coral/90 sm:inline">
                {activeRouteMeta.group}
              </span>
            </p>
            <h1 className="mt-0.5 truncate text-[16px] font-semibold tracking-tight text-charcoal sm:text-[17px]">
              {activeRouteMeta.title}
            </h1>
          </div>
        </div>

        {/* Right: Pill Search (270px -> 350px focus), Notification Bell, Settings, Round Avatar */}
        <div
          className={cn(
            'flex shrink-0 items-center gap-2 sm:gap-2.5',
            mobileSearchOpen && 'max-[620px]:flex-1 max-[620px]:justify-end',
          )}
        >
          {/* Rounded Pill Search */}
          <div
            ref={(node) => {
              searchBoxRef.current = node
              if (searchPillRef) {
                searchPillRef.current = node
              }
            }}
            className="relative flex items-center"
          >
            <div
              className={cn(
                'relative flex h-10 items-center overflow-hidden rounded-full border border-[var(--bx-glass-border)] bg-[var(--bx-glass-input)] text-charcoal shadow-[inset_0_1px_2px_rgba(31,45,65,0.03)] backdrop-blur-sm transition-[width,background-color,border-color,box-shadow] duration-300 ease-out focus-within:border-coral/45 focus-within:bg-[var(--bx-glass-hover)] focus-within:shadow-[0_6px_20px_rgba(70,128,255,0.14)]',
                mobileSearchOpen
                  ? 'max-[820px]:w-[215px] max-[620px]:w-full max-[620px]:min-w-[200px]'
                  : 'max-[820px]:w-10',
                isRevealing && 'bx-intro-search-expand',
                searchFocused
                  ? 'min-[821px]:w-[260px] min-[960px]:w-[350px]'
                  : 'min-[821px]:w-[215px] min-[960px]:w-[275px] min-[821px]:focus-within:w-[260px] min-[960px]:focus-within:w-[350px]',
              )}
            >
              <button
                type="button"
                onClick={() => {
                  setMobileSearchOpen(true)
                  setSearchFocused(true)
                  window.requestAnimationFrame(() => searchInputRef.current?.focus())
                }}
                aria-label="Search workspace modules"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sage transition-colors hover:text-coral focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
              >
                <Search className="h-[17px] w-[17px]" strokeWidth={1.8} aria-hidden="true" />
              </button>

              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onFocus={() => {
                  setMobileSearchOpen(true)
                  setSearchFocused(true)
                  setActivePopover(null)
                }}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchResults.length > 0) {
                    e.preventDefault()
                    handleSelectRoute(searchResults[0].path)
                  }
                }}
                placeholder="Search modules..."
                aria-label="Search workspace modules"
                className={cn(
                  'h-full min-w-0 flex-1 bg-transparent pr-2 text-[13px] text-charcoal outline-none placeholder:text-sage',
                  !mobileSearchOpen &&
                    'max-[820px]:pointer-events-none max-[820px]:w-0 max-[820px]:opacity-0',
                )}
              />

              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    searchInputRef.current?.focus()
                  }}
                  aria-label="Clear search query"
                  className="mr-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sage transition-colors hover:bg-sand hover:text-charcoal"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : (
                <kbd className="pointer-events-none mr-2.5 hidden shrink-0 items-center rounded-full border border-sand bg-[var(--bx-white-pure)] px-2 py-0.5 font-sans text-[10px] font-semibold text-sage min-[821px]:inline-flex">
                  ⌘K
                </kbd>
              )}
            </div>

            <AnimatePresence>
              {searchResultsOpen && (
                <motion.div
                  key="header-search-popover"
                  id="header-search-panel"
                  role="region"
                  aria-label="Quick module search results"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: BX_EASE }}
                  className="fixed inset-x-3 top-[5.25rem] z-40 rounded-[24px] border border-[var(--bx-glass-border-strong)] bg-[var(--bx-glass-modal)] p-2 shadow-[var(--bx-shadow-glass-lg)] backdrop-blur-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2.5 sm:w-80"
                >
                  {searchResults.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-sage">
                      No modules match &ldquo;{searchQuery}&rdquo;.
                    </p>
                  ) : (
                    <ul className="max-h-64 space-y-0.5 overflow-y-auto">
                      {searchResults.map((entry) => (
                        <li key={entry.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleSelectRoute(entry.path)}
                            className="flex w-full items-center justify-between rounded-full px-3 py-2 text-left text-xs transition-colors hover:bg-ivory"
                          >
                            <span className="font-semibold text-charcoal">{entry.label}</span>
                            <span className="text-[11px] text-sage">{entry.meta}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="mx-0.5 hidden h-5 w-px bg-sand sm:block" aria-hidden="true" />

          {/* Global Backend Health Status Pill (hidden on very small widths) */}
          <button
            type="button"
            onClick={() => void syncNow({ probeWeather: true, bumpDataVersion: true })}
            title={
              formattedSyncTime
                ? `Last synced ${formattedSyncTime} (click to sync now)`
                : 'Synchronizing backend services...'
            }
            className="hidden items-center gap-1.5 rounded-full border border-[var(--bx-glass-border)] bg-[var(--bx-glass-input)] px-2.5 py-1.5 text-[11px] font-medium text-charcoal transition-colors hover:border-coral/40 md:inline-flex"
          >
            <Badge variant={overallBadgeVariant} showDot>
              {overallBadgeLabel}
            </Badge>
            <RefreshCw
              className={cn('h-3 w-3 text-sage', isSyncing && 'animate-spin text-coral')}
              aria-hidden="true"
            />
          </button>

          {/* Notification Bell Button + Popover (80ms stagger on intro) */}
          <div ref={notifBoxRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => togglePopover('notifications')}
              aria-expanded={notificationsOpen}
              aria-controls="header-notifications-panel"
              aria-label="Toggle notifications and service health panel"
              style={isRevealing ? { animationDelay: '80ms' } : undefined}
              className={cn(
                'relative inline-flex h-10 w-10 items-center justify-center rounded-full transition-all duration-200',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral',
                circleBtnClass,
                notificationsOpen && 'ring-2 ring-coral/50',
                isRevealing && 'bx-intro-pop',
              )}
            >
              <Bell className="h-[17px] w-[17px]" strokeWidth={1.8} aria-hidden="true" />
              {alertCount > 0 && (
                <span
                  className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-coral ring-2 ring-[var(--bx-white-pure)]"
                  aria-hidden="true"
                />
              )}
            </button>

            <AnimatePresence>
              {notificationsOpen && (
                <motion.div
                  key="notifications-popover"
                  id="header-notifications-panel"
                  role="region"
                  aria-label="Synchronized service status and alerts"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: BX_EASE }}
                  className="fixed inset-x-3 top-[5.25rem] z-40 rounded-[24px] border border-[var(--bx-glass-border-strong)] bg-[var(--bx-glass-modal)] p-4 shadow-[var(--bx-shadow-glass-lg)] backdrop-blur-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2.5 sm:w-88"
                >
                  <div className="flex items-center justify-between border-b border-sand pb-2.5">
                    <span className="text-xs font-semibold uppercase tracking-wide text-charcoal">
                      Workspace Sync &amp; Health
                    </span>
                    <Badge variant={overallBadgeVariant} showDot>
                      {overallBadgeLabel}
                    </Badge>
                  </div>

                  <div className="mt-2.5 space-y-1.5 text-[11px] text-charcoal">
                    <div className="flex items-center justify-between">
                      <span className="text-sage">Core Backend &amp; SQLite</span>
                      <Badge variant={coreHealthy ? 'success' : 'critical'}>{services.database}</Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sage">XGBoost Delay Engine</span>
                      <Badge variant={services.mlModel === 'Online' ? 'info' : 'warning'}>
                        {services.mlModel}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sage">Computer Vision</span>
                      <Badge variant={services.computerVision === 'Online' ? 'info' : 'warning'}>
                        {services.computerVision}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sage">Weather Feed (Open-Meteo)</span>
                      <Badge variant={services.weather === 'Online' ? 'info' : 'neutral'}>
                        {services.weather}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sage">Local AI (Ollama)</span>
                      <Badge variant={services.ollama === 'Online' ? 'info' : 'neutral'}>
                        {services.ollama}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-sand pt-2.5 text-[11px] text-sage">
                    <span>
                      {formattedSyncTime ? `Synced: ${formattedSyncTime}` : 'Waiting for sync...'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void syncNow({ probeWeather: true, bumpDataVersion: true })}
                      className="font-semibold text-coral hover:underline"
                    >
                      Sync Now
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Settings Shortcut Button (160ms stagger on intro) */}
          <button
            type="button"
            onClick={() => handleSelectRoute('/settings')}
            aria-label="Open workspace settings"
            aria-current={isSettingsActive ? 'page' : undefined}
            style={isRevealing ? { animationDelay: '160ms' } : undefined}
            className={cn(
              'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-200',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral',
              circleBtnClass,
              isSettingsActive && 'ring-2 ring-coral/60 text-coral',
              isRevealing && 'bx-intro-pop',
            )}
          >
            <Settings className="h-[17px] w-[17px]" strokeWidth={1.8} aria-hidden="true" />
          </button>

          {/* Round User Avatar with White Ring + Account Dropdown (or Sign In Pill when logged out) */}
          {user ? (
            <div ref={profileBoxRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => togglePopover('profile')}
                aria-expanded={profileOpen}
                aria-controls="header-profile-menu"
                aria-label="Open user account menu"
                style={isRevealing ? { animationDelay: '240ms' } : undefined}
                className={cn(
                  'inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bx-sidebar-bg)] text-xs font-semibold text-white ring-2 ring-[var(--bx-white-pure)] transition-all duration-200 hover:-translate-y-0.5',
                  'shadow-[0_6px_18px_rgba(31,45,65,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral',
                  profileOpen && 'ring-coral',
                  isRevealing && 'bx-intro-pop',
                )}
              >
                <span>{initials}</span>
              </button>

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    key="profile-popover"
                    id="header-profile-menu"
                    role="menu"
                    aria-label="User profile menu"
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.16, ease: BX_EASE }}
                    className="fixed inset-x-3 top-[5.25rem] z-40 rounded-[24px] border border-[var(--bx-glass-border-strong)] bg-[var(--bx-glass-modal)] p-2.5 shadow-[var(--bx-shadow-glass-lg)] backdrop-blur-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2.5 sm:w-64"
                  >
                    <div className="border-b border-sand px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-charcoal">
                          {user.full_name ?? 'Signed-in User'}
                        </p>
                        <Badge variant="info">{user.role_label}</Badge>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-sage">
                        @{user.username} · {user.email}
                      </p>
                    </div>

                    <div className="mt-1.5 space-y-0.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleSelectRoute('/settings')}
                        className="flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-xs font-medium text-charcoal transition-colors hover:bg-ivory hover:text-coral"
                      >
                        <Settings className="h-3.5 w-3.5 text-sage" strokeWidth={1.8} aria-hidden="true" />
                        <span>Profile &amp; Security</span>
                      </button>
                      {user.role === 'administrator' && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => handleSelectRoute('/users')}
                          className="flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-xs font-medium text-charcoal transition-colors hover:bg-ivory hover:text-coral"
                        >
                          <Shield className="h-3.5 w-3.5 text-sage" strokeWidth={1.8} aria-hidden="true" />
                          <span>User &amp; Role Management</span>
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleSelectRoute('/design-system')}
                        className="flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-xs font-medium text-charcoal transition-colors hover:bg-ivory hover:text-coral"
                      >
                        <Palette className="h-3.5 w-3.5 text-sage" strokeWidth={1.8} aria-hidden="true" />
                        <span>Design System Reference</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setActivePopover(null)
                          void logout().then(() => navigate('/login', { replace: true }))
                        }}
                        className="mt-1 flex w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-xs font-semibold text-status-danger transition-colors hover:bg-ivory"
                      >
                        <LogOut className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleSelectRoute('/login')}
              aria-label="Sign in to AI Bridge X"
              style={isRevealing ? { animationDelay: '240ms' } : undefined}
              className={cn(
                'inline-flex h-10 items-center gap-1.5 rounded-full bg-coral px-4 text-xs font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-coral-hover',
                'shadow-[0_6px_16px_rgba(70,128,255,0.28)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral',
                isRevealing && 'bx-intro-pop',
              )}
            >
              <LogIn className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              <span>Login</span>
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
