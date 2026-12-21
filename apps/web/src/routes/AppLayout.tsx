import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { IconButton } from '../components/IconButton'
import { BrandLockup } from '../components/BrandMark'
import { Avatar } from '../components/Avatar'
import { BellIcon, CloseIcon, HomeIcon, InsightsIcon, LogoutIcon, MenuIcon, PeopleIcon, SettingsIcon, TransactionIcon } from '../components/icons'
import { useNotifications } from '../hooks/usePeople'
import { useProfile } from '../hooks/useProfile'
import { DrawerProvider } from '../context/DrawerContext'
import { PrivacyProvider } from '../context/PrivacyContext'

const NAV_LINKS = [
  { to: '/', label: 'Home', icon: HomeIcon },
  { to: '/accounts', label: 'Transactions', icon: TransactionIcon },
  { to: '/insights', label: 'Insights', icon: InsightsIcon },
  { to: '/shared', label: 'Shared', icon: PeopleIcon },
  { to: '/notifications', label: 'Notifications', icon: BellIcon },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
]

/** "Demo User" → "Demo U." — first name plus the last name's initial. */
function shortDisplayName(displayName: string | null | undefined): string {
  const name = displayName?.trim()
  if (!name) return 'Account'
  const parts = name.split(/\s+/)
  if (parts.length === 1) return parts[0]
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`
}

/**
 * Desktop/tablet: a fixed left rail. Phone widths: a top bar with a menu
 * button that slides the same rail in as a drawer (see .app-rail in CSS) —
 * closed by picking a page, the backdrop, the close button or Escape.
 */
export function AppLayout() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { profile } = useProfile()
  // Notifications' rail link: a count of requests to answer; with none, a dot
  // for updates not seen yet (opening the page clears it).
  const { requests, unseenUpdates } = useNotifications()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const railRef = useRef<HTMLElement>(null)

  // Navigating closes the drawer.
  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!menuOpen) return
    railRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  function closeMenu() {
    setMenuOpen(false)
    menuButtonRef.current?.focus()
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className={`app-shell${menuOpen ? ' is-menu-open' : ''}`}>
      <header className="app-topbar">
        <BrandLockup />
        <button
          ref={menuButtonRef}
          type="button"
          className="app-menu-button"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          aria-controls="app-rail"
          onClick={() => setMenuOpen(true)}
        >
          <MenuIcon />
        </button>
      </header>

      {menuOpen && <div className="app-rail-backdrop" onClick={closeMenu} aria-hidden="true" />}

      <aside id="app-rail" ref={railRef} className="app-rail" aria-label="Main menu">
        <div className="app-rail-head">
          <BrandLockup />
          <IconButton className="app-menu-close" variant="plain" label="Close menu" icon={<CloseIcon />} onClick={closeMenu} />
        </div>
        <nav className="app-rail-nav" aria-label="Primary">
          {NAV_LINKS.map(({ to, label, icon: Icon }) => {
            const isNotifications = to === '/notifications'
            const count = isNotifications ? requests : 0
            const dot = isNotifications && count === 0 && unseenUpdates > 0
            const a11yLabel = count ? `${label}, ${count} to answer` : dot ? `${label}, new updates` : label
            return (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                aria-label={a11yLabel}
                className={({ isActive }) => `app-rail-link${isActive ? ' active' : ''}`}
              >
                <Icon />
                <span className="app-rail-label">{label}</span>
                {count > 0 && (
                  <span className="app-rail-count" aria-hidden="true">
                    {count}
                  </span>
                )}
                {dot && <span className="app-rail-dot" aria-hidden="true" />}
              </NavLink>
            )
          })}
        </nav>
        <div className="app-rail-user">
          <Avatar url={profile?.avatarUrl ?? null} name={profile?.displayName ?? null} size={30} />
          <span className="app-rail-identity-name">{shortDisplayName(profile?.displayName)}</span>
          <IconButton variant="plain" size="small" label="Log out" icon={<LogoutIcon />} onClick={handleLogout} />
        </div>
      </aside>
      <div className="app-content">
        <DrawerProvider>
          {/* Hide balances (privacy mode) applies to every page. */}
          <PrivacyProvider>
            <Outlet />
          </PrivacyProvider>
        </DrawerProvider>
      </div>
    </div>
  )
}
