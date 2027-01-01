import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  BookOpen,
  Briefcase,
  Calendar,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Compass,
  Flower2,
  HeartPulse,
  Home,
  Image as ImageIcon,
  LogOut,
  Menu,
  Moon,
  NotebookPen,
  Search,
  Settings,
  Sun,
  Target,
  Trees,
  TrendingUp,
  Wallet,
  Wind,
  X,
} from 'lucide-react';
import { useUniverse } from '../../hooks/useUniverse';
import { useAuth } from '../../auth/AuthContext';
import type { RouteId } from '../../types/universe';
import { formatLongDate } from '../../services/calculations';
import { defaultLocalRepository, readPreV4BackupRaw } from '../../services/repository';

interface NavItem {
  id: RouteId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Sanctuary',
    items: [
      { id: 'home', label: 'Home', icon: Home },
      { id: 'garden', label: 'My Garden', icon: Flower2 },
      { id: 'planner', label: 'My Planner', icon: CalendarCheck },
      { id: 'calendar', label: 'My Calendar', icon: Calendar },
    ],
  },
  {
    title: 'Stillness',
    items: [
      { id: 'health', label: 'My Health', icon: HeartPulse },
      { id: 'journal', label: 'My Journal', icon: NotebookPen },
      { id: 'peace', label: 'My Peace', icon: Wind },
    ],
  },
  {
    title: 'Horizon',
    items: [
      { id: 'goals', label: 'My Goals', icon: Target },
      { id: 'vision', label: 'My Vision', icon: Compass },
      { id: 'forest', label: 'My Forest', icon: Trees },
      { id: 'growth', label: 'My Growth', icon: TrendingUp },
    ],
  },
  {
    title: 'Archive',
    items: [
      { id: 'finance', label: 'My Finance', icon: Wallet },
      { id: 'learning', label: 'My Learning', icon: BookOpen },
      { id: 'career', label: 'My Career', icon: Briefcase },
      { id: 'memories', label: 'My Memories', icon: ImageIcon },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    state,
    route,
    setRoute,
    toasts,
    dismissToast,
    updateSettings,
    levelInfo,
    persistenceStatus,
    persistenceError,
    storageMode,
    migrationAborted,
    migrationError,
  } = useUniverse();
  const { user, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);

  const currentNav = ALL_NAV_ITEMS.find((i) => i.id === route) ?? ALL_NAV_ITEMS[0];
  const isDark =
    state.settings.theme === 'dark' ||
    (state.settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleTheme = () => {
    updateSettings({ theme: isDark ? 'light' : 'dark' });
  };

  const handleLogout = () => {
    if (loggingOut) return;
    setLoggingOut(true);
    void logout().finally(() => setLoggingOut(false));
  };

  const syncLabel =
    storageMode === 'cloud'
      ? persistenceStatus === 'error'
        ? 'Sync error'
        : persistenceStatus === 'saving'
        ? 'Saving…'
        : persistenceStatus === 'saved'
        ? 'Saved'
        : 'Connected'
      : persistenceStatus === 'error'
      ? 'Local error'
      : persistenceStatus === 'saving'
      ? 'Saving…'
      : 'Local only';

  const syncTitle =
    storageMode === 'cloud'
      ? persistenceStatus === 'error'
        ? persistenceError ?? 'Unable to sync with the workspace server.'
        : persistenceStatus === 'saving'
        ? 'Saving changes to your cloud workspace…'
        : 'Your workspace is synced with the server.'
      : persistenceStatus === 'error'
      ? persistenceError ?? 'Unable to save locally.'
      : 'Changes are saved only in this browser.';

  const syncDotClass =
    persistenceStatus === 'error'
      ? 'bg-rose-deep dark:bg-[#D8A9BD]'
      : persistenceStatus === 'saving'
      ? 'bg-[#C99A4B] dark:bg-[#E3C088]'
      : 'bg-celestial-mint-deep dark:bg-[#A8C7B7]';

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: { label: string; meta: string; route: RouteId }[] = [];

    for (const h of state.habits) {
      if (h.name.toLowerCase().includes(q)) {
        results.push({ label: h.name, meta: `Garden · ${h.category}`, route: 'garden' });
      }
    }
    for (const t of state.tasks) {
      if (t.title.toLowerCase().includes(q)) {
        results.push({ label: t.title, meta: `Plan · ${t.date}`, route: 'planner' });
      }
    }
    for (const j of state.journalEntries) {
      if (j.title.toLowerCase().includes(q) || j.body.toLowerCase().includes(q)) {
        results.push({ label: j.title, meta: `Diary · ${j.date}`, route: 'journal' });
      }
    }
    for (const g of state.goals) {
      if (g.title.toLowerCase().includes(q)) {
        results.push({ label: g.title, meta: `Goal · ${g.category}`, route: 'goals' });
      }
    }
    for (const b of state.learning.books) {
      if (b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q)) {
        results.push({ label: b.title, meta: `Library · ${b.author}`, route: 'learning' });
      }
    }
    for (const m of state.memories) {
      if (m.title.toLowerCase().includes(q)) {
        results.push({ label: m.title, meta: `Memory · ${m.date}`, route: 'memories' });
      }
    }
    for (const item of ALL_NAV_ITEMS) {
      if (item.label.toLowerCase().includes(q)) {
        results.push({ label: item.label, meta: 'Realm', route: item.id });
      }
    }
    return results.slice(0, 8);
  }, [searchQuery, state]);

  const upcomingNotices = useMemo(() => {
    return state.events.slice(0, 4).map((ev) => ({
      id: ev.id,
      title: ev.title,
      meta: `${ev.date} · ${ev.startTime}`,
      route: 'calendar' as RouteId,
    }));
  }, [state.events]);

  const initials =
    state.settings.name
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => p[0]?.toUpperCase())
      .slice(0, 2)
      .join('') || 'S';

  return (
    <div className="min-h-screen flex bg-cloud-canvas text-midnight dark:bg-[#141326] dark:text-[#F0EDF6] transition-colors duration-200">
      {/* Desktop Dreamscape Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-screen border-r border-midnight/10 dark:border-[#F0EDF6]/10 bg-[#ECE8F4]/78 dark:bg-[#18172E]/88 transition-[width] duration-200 ease-out z-30 ${
          sidebarCollapsed ? 'w-[74px]' : 'w-[244px]'
        }`}
      >
        {/* Celestial Brand Mark */}
        <div
          className={`flex items-center ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-5'
          } h-16 border-b border-midnight/10 dark:border-[#F0EDF6]/10`}
        >
          <button
            type="button"
            onClick={() => setRoute('home')}
            className="flex items-center gap-3 min-w-0 cursor-pointer text-left"
            aria-label="Go to Day of Hakku Mari home"
          >
            <span className="w-8 h-8 rounded-full border border-dream-lavender-deep/35 bg-gradient-to-br from-[#A99ACD]/30 to-[#9DBCD0]/30 text-midnight dark:border-[#9DBCD0]/45 dark:from-[#493B5D]/70 dark:to-[#25243F] dark:text-[#F0EDF6] flex items-center justify-center shrink-0">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M15.5 4.2A7.8 7.8 0 1 0 19.8 16.5A6.2 6.2 0 1 1 15.5 4.2Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="17.5" cy="7" r="1" fill="currentColor" />
              </svg>
            </span>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="block font-serif-display text-[19px] leading-none tracking-[-0.02em] text-midnight dark:text-[#F0EDF6] whitespace-nowrap truncate">
                  Hakku Mari
                </span>
                <span className="block font-mono text-[9px] tracking-[0.16em] uppercase text-dream-lavender-deep dark:text-[#9DBCD0]/85 mt-1 whitespace-nowrap">
                  Dreamscape
                </span>
              </div>
            )}
          </button>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              className="p-1 text-mist-muted hover:text-midnight dark:text-[#9893B0] dark:hover:text-[#F0EDF6] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {sidebarCollapsed && (
          <div className="flex justify-center pt-2.5">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              className="p-1.5 text-mist-muted hover:text-midnight dark:text-[#9893B0] dark:hover:text-[#F0EDF6] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Calm Realm Navigation */}
        <nav className="flex-1 overflow-y-auto px-3.5 py-2.5 space-y-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              {!sidebarCollapsed && (
                <p className="px-2.5 mb-1 specimen-label text-[9px] text-mist-muted/85 dark:text-[#9893B0]/70">
                  {group.title}
                </p>
              )}
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setRoute(item.id)}
                        title={sidebarCollapsed ? item.label : undefined}
                        aria-current={active ? 'page' : undefined}
                        className={`relative w-full flex items-center ${
                          sidebarCollapsed ? 'justify-center px-0' : 'px-2.5 gap-2.5'
                        } py-1.5 rounded-lg text-[13px] whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                          active
                            ? 'bg-cloud-surface/95 text-midnight font-semibold shadow-sm shadow-midnight/5 dark:bg-[#2A2847]/95 dark:text-[#F0EDF6]'
                            : 'text-plum/80 hover:text-midnight hover:bg-cloud-surface/50 dark:text-[#C3BFD4]/85 dark:hover:text-[#F0EDF6] dark:hover:bg-[#22203B]/60'
                        }`}
                      >
                        <Icon
                          className={`w-[15px] h-[15px] shrink-0 ${
                            active
                              ? 'text-dream-lavender-deep dark:text-[#9DBCD0]'
                              : 'opacity-70'
                          }`}
                        />
                        {!sidebarCollapsed && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Quiet Sanctuary Progression Footer */}
        {!sidebarCollapsed && (
          <div className="px-5 py-3 border-t border-midnight/10 dark:border-[#F0EDF6]/10 shrink-0">
            <button
              type="button"
              onClick={() => setRoute('forest')}
              className="w-full text-left group cursor-pointer"
            >
              <span className="block specimen-label text-[9.5px] text-dream-lavender-deep dark:text-[#9DBCD0]">
                Sky Sanctuary · Lvl {levelInfo.level}
              </span>
              <span className="block font-serif-display text-lg text-midnight dark:text-[#F0EDF6] leading-tight mt-0.5 group-hover:underline decoration-dream-lavender/70 underline-offset-4">
                {levelInfo.title}
              </span>
              <div className="mt-2.5 h-[3px] rounded-full bg-midnight/10 dark:bg-[#F0EDF6]/12 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#6D5D9B] to-[#9DBCD0] dark:from-[#A99ACD] dark:to-[#9DBCD0] transition-all duration-300"
                  style={{ width: `${levelInfo.progressPercent}%` }}
                />
              </div>
              <p className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0] mt-1.5 tabular-nums">
                {levelInfo.xpIntoLevel.toLocaleString()} / {levelInfo.totalForNextLevel.toLocaleString()} XP
              </p>
            </button>
          </div>
        )}
      </aside>

      {/* Main Atmospheric Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Single-Row Top Bar */}
        <header className="sticky top-0 z-20 h-14 sm:h-16 px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-4 border-b border-midnight/10 dark:border-[#F0EDF6]/10 bg-cloud-canvas/90 dark:bg-[#141326]/90">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-midnight dark:text-[#F0EDF6] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-baseline gap-3">
              <p className="font-serif-display text-[19px] sm:text-xl text-midnight dark:text-[#F0EDF6] whitespace-nowrap truncate leading-none">
                {route === 'home' ? 'Hakku Mari' : currentNav.label}
              </p>
              <span aria-hidden="true" className="hidden md:inline text-dream-lavender/70 text-xs">
                /
              </span>
              <p className="hidden md:inline specimen-label text-[10px] text-mist-muted dark:text-[#9893B0] whitespace-nowrap">
                {formatLongDate()}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <span
              data-testid="sync-status-pill"
              role="status"
              aria-live="polite"
              title={syncTitle}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-medium whitespace-nowrap ${
                persistenceStatus === 'error'
                  ? 'border-rose-deep/40 text-rose-deep dark:border-[#D8A9BD]/45 dark:text-[#D8A9BD]'
                  : 'border-midnight/12 text-ink-muted dark:border-[#F0EDF6]/14 dark:text-[#C3BFD4]'
              }`}
            >
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${syncDotClass}`} />
              {syncLabel}
            </span>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search sanctuary"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-plum/85 hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline whitespace-nowrap">Search</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 text-plum/85 hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#9DBCD0] transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Upcoming reminders"
                aria-expanded={notifOpen}
                className="p-2 text-plum/85 hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
              </button>
              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    className="absolute right-0 mt-2 w-72 rounded-xl bg-cloud-surface border border-midnight/14 p-4 z-40 dark:bg-[#1F1E37] dark:border-[#F0EDF6]/16 shadow-xl shadow-midnight/15"
                  >
                    <div className="flex items-center justify-between pb-2.5 border-b border-midnight/10 dark:border-[#F0EDF6]/12">
                      <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">
                        Upcoming
                      </span>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs text-mist-muted hover:text-midnight dark:text-[#C3BFD4] cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <ul className="mt-2 divide-y divide-midnight/8 dark:divide-[#F0EDF6]/10">
                      {upcomingNotices.map((n) => (
                        <li key={n.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setRoute(n.route);
                              setNotifOpen(false);
                            }}
                            className="w-full text-left py-2.5 hover:text-dream-lavender-deep dark:hover:text-[#9DBCD0] transition-colors cursor-pointer"
                          >
                            <p className="text-xs font-medium text-midnight dark:text-[#F0EDF6] truncate">
                              {n.title}
                            </p>
                            <p className="font-mono text-[10px] text-mist-muted dark:text-[#9893B0] mt-0.5 tabular-nums">
                              {n.meta}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => setRoute('settings')}
              aria-label={`Profile settings for ${state.settings.name}`}
              className="flex items-center gap-2 p-1 md:pr-2 cursor-pointer group"
            >
              <span className="w-7 h-7 rounded-full border border-dream-lavender-deep/40 bg-dream-lavender/15 text-midnight dark:border-[#9DBCD0]/45 dark:bg-[#2A2847] dark:text-[#F0EDF6] flex items-center justify-center font-serif-display text-sm shrink-0 group-hover:bg-midnight group-hover:text-cloud-surface dark:group-hover:bg-[#9DBCD0] dark:group-hover:text-[#141326] transition-colors">
                {initials}
              </span>
              <span className="hidden md:inline text-xs font-medium text-midnight dark:text-[#F0EDF6] whitespace-nowrap">
                {state.settings.name}
              </span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label="Sign out"
              title={user ? `Sign out ${user.username}` : 'Sign out'}
              className="p-2 text-plum/85 hover:text-midnight dark:text-[#C3BFD4] dark:hover:text-[#F0EDF6] transition-colors cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main View Area */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 pt-7 pb-24 lg:pb-16">
          {storageMode === 'local' && migrationAborted && (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-misty-rose-deep/45 bg-misty-rose/18 dark:border-[#D8A9BD]/50 dark:bg-[#3A2233]/75 p-4 text-xs text-midnight dark:text-[#F0EDF6] space-y-2.5"
            >
              <p className="font-semibold">
                Migration paused — your original local archive is preserved untouched.
              </p>
              <p className="opacity-90 leading-relaxed">
                {migrationError ?? 'A safety check prevented updating your local archive.'} Saving is paused so your real data cannot be overwritten.
              </p>
              <div className="flex flex-wrap gap-2">
                {readPreV4BackupRaw() && (
                  <button
                    type="button"
                    onClick={() => {
                      const env = readPreV4BackupRaw();
                      if (!env) return;
                      const blob = new Blob([env.rawPayload], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `hakku-mari-pre-v4-backup-${env.createdAt.slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-midnight text-cloud-surface font-medium dark:bg-[#F0EDF6] dark:text-[#141326] cursor-pointer"
                  >
                    Download Verified Pre-v4 Backup
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const raw = defaultLocalRepository.readLatestRaw();
                    if (!raw) return;
                    const blob = new Blob([raw], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `hakku-mari-raw-local-data.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-midnight/25 font-medium dark:border-[#F0EDF6]/25 cursor-pointer"
                >
                  Download Original Raw Data
                </button>
              </div>
            </div>
          )}
          <AnimatePresence mode="wait">
            <motion.div
              key={route}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 px-2 flex items-center justify-around bg-[#ECE8F4] dark:bg-[#18172E] border-t border-midnight/12 dark:border-[#F0EDF6]/12 shadow-[0_-4px_20px_rgba(20,19,38,0.06)]"
      >
        {(
          [
            { id: 'home', label: 'Home', icon: Home },
            { id: 'garden', label: 'Garden', icon: Flower2 },
            { id: 'health', label: 'Health', icon: HeartPulse },
            { id: 'journal', label: 'Journal', icon: NotebookPen },
          ] as NavItem[]
        ).map((item) => {
          const Icon = item.icon;
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setRoute(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1.5 min-w-[56px] text-[10.5px] font-medium cursor-pointer ${
                active
                  ? 'text-dream-lavender-deep dark:text-[#9DBCD0]'
                  : 'text-mist-muted dark:text-[#9893B0]'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-label="More pages"
          className="flex flex-col items-center justify-center gap-0.5 px-3 py-1.5 min-w-[56px] text-[10.5px] font-medium text-mist-muted dark:text-[#9893B0] cursor-pointer"
        >
          <Menu className="w-[18px] h-[18px]" />
          <span>Realms</span>
        </button>
      </nav>

      {/* Mobile Full Sanctuary Sheet */}
      <AnimatePresence>
        {moreOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="All pages">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMoreOpen(false)}
              className="absolute inset-0 bg-[#141326]/65"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="relative max-h-[82vh] overflow-y-auto rounded-t-2xl bg-cloud-surface dark:bg-[#1F1E37] border-t border-midnight/16 dark:border-[#F0EDF6]/16 p-6"
            >
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-midnight/10 dark:border-[#F0EDF6]/12">
                <div>
                  <span className="specimen-label text-dream-lavender-deep dark:text-[#9DBCD0]">Dreamscape</span>
                  <h2 className="font-serif-display text-3xl text-midnight dark:text-[#F0EDF6] leading-tight">
                    All Realms
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close menu"
                  className="p-2 text-mist-muted hover:text-midnight dark:text-[#F0EDF6] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                {ALL_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setRoute(item.id);
                        setMoreOpen(false);
                      }}
                      className={`flex items-center gap-2.5 py-2.5 border-b border-midnight/8 dark:border-[#F0EDF6]/8 text-left text-sm cursor-pointer ${
                        active
                          ? 'text-dream-lavender-deep font-semibold dark:text-[#9DBCD0]'
                          : 'text-plum/85 dark:text-[#C3BFD4]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Search Overlay */}
      <AnimatePresence>
        {searchOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4" role="dialog" aria-modal="true" aria-label="Search sanctuary">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSearchOpen(false)}
              className="absolute inset-0 bg-[#141326]/65"
            />
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="relative w-full max-w-lg rounded-2xl bg-cloud-surface dark:bg-[#1F1E37] border border-midnight/16 dark:border-[#F0EDF6]/18 overflow-hidden shadow-2xl shadow-[#141326]/30"
            >
              <div className="flex items-center gap-3 px-4 py-3.5 border-b border-midnight/10 dark:border-[#F0EDF6]/12">
                <Search className="w-4 h-4 text-mist-muted dark:text-[#9DBCD0]" />
                <input
                  autoFocus
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search habits, tasks, diary notes, books, realms..."
                  className="flex-1 bg-transparent text-sm text-midnight dark:text-[#F0EDF6] placeholder:text-mist-muted/70 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                  aria-label="Close search"
                  className="p-1 text-mist-muted hover:text-midnight dark:text-[#C3BFD4] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto p-3">
                {searchQuery.trim() === '' ? (
                  <p className="p-5 quote-italic text-base text-mist-muted dark:text-[#9893B0] text-center">
                    Search “water”, “journal”, “peace”, or “forest”.
                  </p>
                ) : searchResults.length === 0 ? (
                  <p className="p-5 text-xs text-mist-muted dark:text-[#9893B0] text-center">
                    No entry matched “{searchQuery}”.
                  </p>
                ) : (
                  <ul className="divide-y divide-midnight/8 dark:divide-[#F0EDF6]/10">
                    {searchResults.map((res, idx) => (
                      <li key={`${res.route}-${res.label}-${idx}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setRoute(res.route);
                            setSearchOpen(false);
                            setSearchQuery('');
                          }}
                          className="w-full text-left px-3 py-2.5 flex items-baseline justify-between gap-3 hover:bg-cloud dark:hover:bg-[#2A2847] rounded-lg transition-colors cursor-pointer"
                        >
                          <p className="font-serif-display text-lg text-midnight dark:text-[#F0EDF6] truncate">
                            {res.label}
                          </p>
                          <p className="specimen-label text-[9.5px] text-mist-muted dark:text-[#9DBCD0] shrink-0">
                            {res.meta}
                          </p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Restrained Dreamscape Toast Notifications */}
      <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              className="pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-lg bg-midnight text-cloud-surface border border-dream-lavender/35 dark:bg-[#F0EDF6] dark:text-[#141326] text-xs font-medium shadow-lg"
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
