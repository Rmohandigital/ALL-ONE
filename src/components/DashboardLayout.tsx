import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  Bookmark,
  BookOpen,
  Calculator,
  FileQuestion,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PlayCircle,
  Settings,
  Star,
  Sun,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { SubjectSearchBar } from './SubjectSearchBar';
import { useTheme } from './ThemeProvider';
import type { Branch, NavSection, ProgrammeId, Subject, UserProfile } from '../types/academic';

export interface AppNotification {
  id: string;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface DashboardLayoutProps {
  profile: UserProfile;
  activeSection: NavSection;
  activeProgramme: ProgrammeId;
  searchQuery: string;
  allSubjects: Subject[];
  allBranches: Branch[];
  notifications: AppNotification[];
  onNavigate: (section: NavSection) => void;
  onSearchChange: (q: string) => void;
  onOpenSubject: (subject: Subject) => void;
  onLogout: () => void;
  onReplayIntro?: () => void;
  children: ReactNode;
}

export function DashboardLayout({
  profile,
  activeSection,
  activeProgramme,
  searchQuery,
  allSubjects,
  allBranches,
  notifications,
  onNavigate,
  onSearchChange,
  onOpenSubject,
  onLogout,
  onReplayIntro,
  children,
}: DashboardLayoutProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navItems: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'subjects', label: 'My Subjects', icon: BookOpen },
    { id: 'math-ai', label: 'Mathematics AI', icon: Calculator },
    { id: 'important-topics', label: 'Important Topics', icon: Star },
    { id: 'question-bank', label: 'Question Bank', icon: FileQuestion },
    { id: 'bookmarks', label: 'Bookmarks', icon: Bookmark },
    { id: 'progress', label: 'My Progress', icon: TrendingUp },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const handleNavClick = (section: NavSection) => {
    onNavigate(section);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('dashboard')}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg"
          aria-label="Go to ALL ONE dashboard"
        >
          <BrandLogo size="sm" />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800/80">
        <p className="text-xs text-slate-500 dark:text-slate-400">Active Programme</p>
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
          {activeProgramme === 'btech' ? 'B.Tech · JNTUH R25' : 'Degree · 3-Year UG'}
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap min-h-[42px] ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[42px]"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  const initials = (profile.displayName || profile.email || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full shadow-xl z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center gap-3 sm:gap-6">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden p-2 -ml-1 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="lg:hidden shrink-0">
            <BrandLogo size="sm" />
          </div>

          {/* Instant Autocomplete Subject Search Bar */}
          <div className="flex-1 max-w-lg hidden sm:block">
            <SubjectSearchBar
              id="global-search"
              subjects={allSubjects}
              branches={allBranches}
              activeProgramme={activeProgramme}
              value={searchQuery}
              onChange={onSearchChange}
              onSelectSubject={onOpenSubject}
              enableSlashShortcut
              placeholder="Search subjects (e.g., Data Structures, OS, DBMS, M1)..."
            />
          </div>

          <div className="flex-1 sm:hidden" />

          {/* Right Header Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Theme Toggle (Light <-> Grey Dark) */}
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to grey dark theme'}
              title={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to grey dark mode'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[40px] min-h-[40px] flex items-center justify-center"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>

            {/* Notifications */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setProfileOpen(false);
                }}
                aria-label={`Notifications (${notifications.length})`}
                aria-expanded={notifOpen}
                className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[40px] min-h-[40px] flex items-center justify-center"
              >
                <Bell className="w-5 h-5" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-3 z-40">
                  <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Notifications
                    </h2>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {notifications.length}
                    </span>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                      You are all caught up.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2 max-h-72 overflow-y-auto">
                      {notifications.map((note) => (
                        <li
                          key={note.id}
                          className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 text-sm"
                        >
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {note.title}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                            {note.description}
                          </p>
                          {note.actionLabel && note.onAction && (
                            <button
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                note.onAction?.();
                              }}
                              className="mt-2 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                            >
                              {note.actionLabel}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                aria-expanded={profileOpen}
                aria-label="Open account menu"
                className="flex items-center gap-2.5 pl-1.5 pr-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
              >
                {profile.photoURL ? (
                  <img
                    src={profile.photoURL}
                    alt={profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    {initials}
                  </div>
                )}
                <div className="hidden md:block text-left max-w-[140px]">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {profile.displayName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {profile.role}
                  </p>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-2 z-40">
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {profile.displayName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {profile.email}
                    </p>
                    <p className="text-xs text-blue-600 dark:text-blue-400 mt-0.5 font-medium">
                      {profile.role}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate('settings');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <User className="w-4 h-4" />
                    <span>Account Settings</span>
                  </button>
                  {onReplayIntro && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onReplayIntro();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <PlayCircle className="w-4 h-4" />
                      <span>Replay Welcome Intro</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Instant Subject Search Bar */}
        <div className="sm:hidden px-4 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <SubjectSearchBar
            id="mobile-search"
            subjects={allSubjects}
            branches={allBranches}
            activeProgramme={activeProgramme}
            value={searchQuery}
            onChange={onSearchChange}
            onSelectSubject={onOpenSubject}
            placeholder="Search subjects (e.g., OS, DBMS, M1)..."
          />
        </div>

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
