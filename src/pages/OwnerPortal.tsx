import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Database,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PlayCircle,
  RefreshCw,
  Settings,
  Sun,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { auth, FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from '../firebase/config';
import {
  ensureUserProfile,
  formatAuthError,
  logoutUser,
  signInWithEmail,
  signInWithGooglePopup,
  updateOwnProfilePreferences,
} from '../firebase/auth';
import {
  fetchAllUsers,
  fetchBranchesByProgramme,
  fetchProgrammes,
  fetchSubjectsByProgramme,
} from '../firebase/database';
import { fetchAuditLogs, syncCompleteCatalogToFirestore } from '../firebase/syllabusDb';
import { getOfficialSyllabusCatalog } from '../data/officialSyllabusCatalog';
import { fetchAIProviderStatus } from '../services/syllabusApi';
import { extractReadableError } from '../firebase/errors';
import { canAccessOwnerAdmin } from '../utils/academicLogic';
import { validateDisplayName, validateEmail, validatePassword } from '../utils/validation';
import { BrandLogo } from '../components/BrandLogo';
import { LoadingScreen } from '../components/LoadingScreen';
import { WelcomeTitleCard } from '../components/WelcomeTitleCard';
import { useTheme } from '../components/ThemeProvider';
import { OwnerOverviewView } from '../components/owner/OwnerOverviewView';
import { AcademicDatabaseView } from '../components/owner/AcademicDatabaseView';
import { StudentManagementView } from '../components/owner/StudentManagementView';
import type {
  AIProviderStatus,
  AuditLog,
  Branch,
  OwnerNavSection,
  Programme,
  ThemePreference,
  UserProfile,
} from '../types/academic';

interface OwnerPortalProps {
  onGoToStudentPortal: () => void;
}

const OWNER_NAV_ITEMS: { id: OwnerNavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'database', label: 'Academic Catalog', icon: Database },
  { id: 'ai-content', label: 'AI Engine Control', icon: Cpu },
  { id: 'students', label: 'Student Management', icon: Users },
  { id: 'profile', label: 'My Profile', icon: UserIcon },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function OwnerPortal({ onGoToStudentPortal }: OwnerPortalProps) {
  const { theme, setTheme } = useTheme();
  const catalog = useMemo(() => getOfficialSyllabusCatalog(), []);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [showWelcome, setShowWelcome] = useState(false);
  const [activeSection, setActiveSection] = useState<OwnerNavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Separate Owner login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Owner profile editor state
  const [ownerName, setOwnerName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Website Control Panel state
  const [syncStatus, setSyncStatus] = useState<'synced' | 'syncing' | 'error'>('synced');
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [syncProgressLabel, setSyncProgressLabel] = useState('');
  const [syncProgressPercent, setSyncProgressPercent] = useState(0);
  const [checkingAI, setCheckingAI] = useState(false);
  const [aiStatus, setAiStatus] = useState<AIProviderStatus | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [programmes, setProgrammes] = useState<Programme[]>(catalog.programmes);
  const [branches, setBranches] = useState<Branch[]>(catalog.branches);
  const [firestoreSubjectCount, setFirestoreSubjectCount] = useState(0);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const maybeShowWelcome = useCallback((userProfile: UserProfile) => {
    if (!userProfile.isActive) return;
    try {
      const seen = localStorage.getItem(`allone_welcome_v1_${userProfile.uid}`);
      if (!seen) {
        setShowWelcome(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleCompleteWelcome = useCallback(() => {
    if (profile?.uid) {
      try {
        localStorage.setItem(`allone_welcome_v1_${profile.uid}`, '1');
      } catch {
        // Ignore storage errors
      }
    }
    setShowWelcome(false);
  }, [profile?.uid]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setAuthReady(true);
        return;
      }
      try {
        const userProfile = await ensureUserProfile(user);
        setProfile(userProfile);
        setOwnerName(userProfile.displayName);
        if (userProfile.theme) setTheme(userProfile.theme);
        if (canAccessOwnerAdmin(userProfile.role, userProfile.isActive)) {
          maybeShowWelcome(userProfile);
        }
      } catch (err) {
        setErrorMsg(extractReadableError(err, 'Could not verify your Owner profile.'));
        setProfile(null);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [setTheme, maybeShowWelcome]);

  const loadAllOwnerData = useCallback(async () => {
    setSyncStatus('syncing');
    try {
      const [
        allUsers,
        progs,
        bBranches,
        dBranches,
        bSubjects,
        dSubjects,
        logs,
        providerState,
      ] = await Promise.all([
        fetchAllUsers().catch(() => []),
        fetchProgrammes().catch(() => []),
        fetchBranchesByProgramme('btech').catch(() => []),
        fetchBranchesByProgramme('degree').catch(() => []),
        fetchSubjectsByProgramme('btech').catch(() => []),
        fetchSubjectsByProgramme('degree').catch(() => []),
        fetchAuditLogs().catch(() => []),
        fetchAIProviderStatus(),
      ]);

      setUsers(allUsers);
      setProgrammes(progs.length > 0 ? progs : catalog.programmes);
      const mergedBranches = [...bBranches, ...dBranches];
      setBranches(mergedBranches.length > 0 ? mergedBranches : catalog.branches);
      setFirestoreSubjectCount(bSubjects.length + dSubjects.length);
      setAuditLogs(logs);
      setAiStatus(providerState);
      setSyncStatus('synced');
    } catch (err) {
      setSyncStatus('error');
      setErrorMsg(extractReadableError(err, 'Failed to synchronize Website Control Panel data.'));
    }
  }, [catalog.branches, catalog.programmes]);

  useEffect(() => {
    if (!authReady || !profile || !canAccessOwnerAdmin(profile.role, profile.isActive)) return;
    loadAllOwnerData();
  }, [authReady, profile?.uid, profile?.role, profile?.isActive, loadAllOwnerData]);

  const handleSyncCatalog = async () => {
    if (!profile || syncingCatalog) return;
    setSyncingCatalog(true);
    setSyncProgressLabel('Starting complete syllabus sync...');
    setSyncProgressPercent(5);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const result = await syncCompleteCatalogToFirestore(
        profile.uid,
        profile.email,
        (label, percent) => {
          setSyncProgressLabel(label);
          setSyncProgressPercent(percent);
        }
      );
      setStatusMsg(
        `Synced complete catalog to Firestore: ${result.subjects} subjects, ${result.units} units, and ${result.topics} topics across B.Tech (JNTUH) and Degree.`
      );
      await loadAllOwnerData();
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to sync complete syllabus to Firestore.'));
    } finally {
      setSyncingCatalog(false);
    }
  };

  const handleRefreshAIHealth = async () => {
    setCheckingAI(true);
    try {
      const state = await fetchAIProviderStatus();
      setAiStatus(state);
      setStatusMsg('AI engine status refreshed.');
    } finally {
      setCheckingAI(false);
    }
  };

  const handleOwnerEmailSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const eErr = validateEmail(email);
    if (eErr) {
      setErrorMsg(eErr);
      return;
    }
    const pErr = validatePassword(password, false);
    if (pErr) {
      setErrorMsg(pErr);
      return;
    }
    setSubmitting(true);
    try {
      const userProfile = await signInWithEmail(email, password);
      setProfile(userProfile);
      setOwnerName(userProfile.displayName);
      if (canAccessOwnerAdmin(userProfile.role, userProfile.isActive)) {
        maybeShowWelcome(userProfile);
      }
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerGoogleSignIn = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const userProfile = await signInWithGooglePopup();
      setProfile(userProfile);
      setOwnerName(userProfile.displayName);
      if (canAccessOwnerAdmin(userProfile.role, userProfile.isActive)) {
        maybeShowWelcome(userProfile);
      }
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    setProfile(null);
    setFirebaseUser(null);
    setErrorMsg('');
    setStatusMsg('');
  };

  const handleSaveOwnerProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setErrorMsg('');
    setStatusMsg('');
    const nameErr = validateDisplayName(ownerName);
    if (nameErr) {
      setErrorMsg(nameErr);
      return;
    }
    setSavingProfile(true);
    try {
      await updateOwnProfilePreferences(profile.uid, { displayName: ownerName.trim() });
      setProfile((prev) => (prev ? { ...prev, displayName: ownerName.trim() } : prev));
      setStatusMsg('Owner profile updated.');
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Could not update Owner profile.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleThemeSelect = async (next: ThemePreference) => {
    setTheme(next);
    if (!profile) return;
    try {
      await updateOwnProfilePreferences(profile.uid, { theme: next });
      setProfile((prev) => (prev ? { ...prev, theme: next } : prev));
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Theme saved locally, could not sync to Firestore.'));
    }
  };

  if (!authReady) {
    return <LoadingScreen message="Opening Owner Control Panel..." />;
  }

  // Dedicated Owner Sign-In Screen
  if (!firebaseUser || !profile) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm p-8">
          <div className="flex items-center justify-between gap-4 mb-5">
            <BrandLogo size="md" />
            <span className="text-xs font-medium text-blue-600 dark:text-blue-400 shrink-0">
              Owner Portal
            </span>
          </div>

          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Owner Admin Sign In
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Sign in with your authorized Owner account to access the ALL ONE Website Control Panel, student management, AI engine health, and catalog sync.
          </p>

          {errorMsg && (
            <div role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-slate-100">
              <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleOwnerEmailSignIn} className="mt-5 space-y-4" noValidate>
            <div>
              <label htmlFor="owner-email" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Owner email
              </label>
              <input
                id="owner-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@domain.com"
                disabled={submitting}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <div>
              <label htmlFor="owner-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="owner-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  disabled={submitting}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 pr-11 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium transition-colors"
            >
              {submitting ? 'Signing in...' : 'Sign In as Owner'}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            <span className="text-xs text-slate-500">or</span>
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handleOwnerGoogleSignIn}
            className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-medium transition-colors"
          >
            Continue with Google
          </button>

          <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-center">
            <button
              type="button"
              onClick={onGoToStudentPortal}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Return to Student Portal</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Strictly block non-Owner or inactive accounts
  if (!canAccessOwnerAdmin(profile.role, profile.isActive)) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm p-8 text-center">
          <div className="flex justify-center mb-5">
            <BrandLogo size="sm" />
          </div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Owner access required
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Signed in as <strong>{profile.email}</strong> ({profile.role}). This website control panel is restricted strictly to authorized Owner accounts.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onGoToStudentPortal}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
            >
              Open Student Portal
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Sign Out & Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const initials = (profile.displayName || profile.email || 'O')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const selectNav = (section: OwnerNavSection) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
    setStatusMsg('');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <BrandLogo size="sm" />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
        <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
          Website Control Panel
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{profile.email}</p>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Owner menu">
        {OWNER_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectNav(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                active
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

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
        <button
          type="button"
          onClick={onGoToStudentPortal}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Student Portal</span>
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {showWelcome && (
        <WelcomeTitleCard
          displayName={profile.displayName}
          roleLabel="Owner Control Panel"
          onComplete={handleCompleteWelcome}
        />
      )}
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="w-64 max-w-[80vw] bg-white dark:bg-slate-900 h-full shadow-xl">
              {sidebarContent}
            </div>
            <div className="flex-1 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-30 h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open owner menu"
                className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                <Menu className="w-4 h-4" />
              </button>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {OWNER_NAV_ITEMS.find((i) => i.id === activeSection)?.label || 'Website Control Panel'}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
                {syncStatus === 'syncing' ? 'Syncing Firestore...' : 'Firebase: all-one-e3299'}
              </span>
              <button
                type="button"
                onClick={() => selectNav('profile')}
                className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center"
                aria-label="Open Owner Profile"
              >
                {initials}
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-5">
            {errorMsg && (
              <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 text-sm">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
                <button type="button" onClick={() => setErrorMsg('')} className="text-xs font-medium text-blue-600">
                  Dismiss
                </button>
              </div>
            )}

            {statusMsg && (
              <div role="status" className="flex items-start justify-between gap-3 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3.5 text-sm">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <span>{statusMsg}</span>
                </div>
                <button type="button" onClick={() => setStatusMsg('')} className="text-xs font-medium text-blue-600">
                  Dismiss
                </button>
              </div>
            )}

            {activeSection === 'dashboard' && (
              <OwnerOverviewView
                users={users}
                programmes={programmes}
                branches={branches}
                catalogStats={catalog.stats}
                firestoreSubjectCount={firestoreSubjectCount}
                auditLogs={auditLogs}
                aiStatus={aiStatus}
                syncStatus={syncStatus}
                syncingCatalog={syncingCatalog}
                syncProgressLabel={syncProgressLabel}
                syncProgressPercent={syncProgressPercent}
                onSyncCatalog={handleSyncCatalog}
                onNavigate={selectNav}
              />
            )}

            {activeSection === 'database' && (
              <AcademicDatabaseView
                firestoreSubjectCount={firestoreSubjectCount}
                syncingCatalog={syncingCatalog}
                syncProgressLabel={syncProgressLabel}
                syncProgressPercent={syncProgressPercent}
                onSyncCatalog={handleSyncCatalog}
              />
            )}

            {activeSection === 'ai-content' && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                      AI Engine Control
                    </h1>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      Real-time health of server-side AI providers powering instant topic answers, custom student Q&A, and full-unit study guides. No manual content entry needed.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={checkingAI}
                    onClick={handleRefreshAIHealth}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium whitespace-nowrap self-start sm:self-auto"
                  >
                    <RefreshCw className={`w-4 h-4 ${checkingAI ? 'animate-spin' : ''}`} />
                    <span>{checkingAI ? 'Checking...' : 'Check Provider Health'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    {
                      name: 'Groq (Primary)',
                      statusText: aiStatus?.groq ? 'Ready' : 'Offline',
                      detail: `Primary high-speed AI provider (${aiStatus?.models?.groq || 'llama-3.3-70b-versatile'}) used first for all syllabus extraction, topic answers, maths problems, and study guides.`,
                    },
                    {
                      name: 'SambaNova (Backup)',
                      statusText: aiStatus?.sambanova ? 'Ready' : 'Offline',
                      detail: `Automatic failover provider (${aiStatus?.models?.sambanova || 'Meta-Llama-3.3-70B-Instruct'}) called only if Groq encounters an error, rate limit, timeout, or invalid response.`,
                    },
                    {
                      name: 'Gemini (Disabled)',
                      statusText: 'Disabled',
                      detail: 'Completely disabled by configuration. The backend never calls Gemini API or requests Gemini billing.',
                    },
                  ].map((provider) => (
                    <section
                      key={provider.name}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {provider.name}
                        </h2>
                        <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                          {provider.statusText}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {provider.detail}
                      </p>
                    </section>
                  ))}
                </div>

                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-3">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    How Automated AI Answers Work
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Every pre-loaded JNTUH B.Tech and Osmania Degree topic is automatically linked to the authenticated AI endpoints (<span className="font-mono text-xs">/api/ai/topic-answer</span> and <span className="font-mono text-xs">/api/ai/unit-guide</span>). When a student clicks <strong>AI Answer</strong> or asks a follow-up question, the server generates a structured exam answer strictly from the syllabus and caches it locally in their browser for instant repeat loading.
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Status summary: {aiStatus?.statusMessage || 'Checking server AI provider readiness...'}
                  </p>
                </section>
              </div>
            )}

            {activeSection === 'students' && (
              <StudentManagementView
                profile={profile}
                users={users}
                auditLogs={auditLogs}
                onRefresh={loadAllOwnerData}
              />
            )}

            {activeSection === 'profile' && (
              <div className="max-w-2xl space-y-6">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">My Profile</h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Dedicated Master Admin profile for ALL ONE Website Control Panel.
                  </p>
                </div>
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-5">
                  <div className="flex items-center gap-4">
                    {profile.photoURL ? (
                      <img
                        src={profile.photoURL}
                        alt={profile.displayName}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-blue-600 text-white text-lg font-semibold flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                    )}
                    <div>
                      <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                        {profile.displayName}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400">{profile.email}</p>
                      <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mt-0.5">
                        Role: owner (Master Admin) · Active
                      </p>
                    </div>
                  </div>
                  <form onSubmit={handleSaveOwnerProfile} className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <label htmlFor="owner-display-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Owner display name
                      </label>
                      <input
                        id="owner-display-name"
                        type="text"
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        className="w-full max-w-md rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="text-xs text-slate-500 font-mono break-all">UID: {profile.uid}</div>
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium"
                    >
                      {savingProfile ? 'Saving...' : 'Save Profile'}
                    </button>
                  </form>
                </section>
              </div>
            )}

            {activeSection === 'settings' && (
              <div className="max-w-2xl space-y-6">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Settings</h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Appearance, welcome intro playback, and Firebase configuration overview.
                  </p>
                </div>
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">Appearance</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {(
                      [
                        { id: 'light', label: 'Light', icon: Sun },
                        { id: 'dark', label: 'Dark', icon: Moon },
                        { id: 'system', label: 'System', icon: Monitor },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = theme === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleThemeSelect(opt.id)}
                          className={`flex items-center gap-2.5 px-4 py-3 rounded-lg border text-sm font-medium ${
                            active
                              ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-300'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-3">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Welcome Title Card
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    First-time logins play the ALL ONE cinematic welcome intro before launching the workspace.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowWelcome(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
                  >
                    <PlayCircle className="w-4 h-4" />
                    <span>Replay Welcome Intro</span>
                  </button>
                </section>
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-2 text-sm text-slate-600 dark:text-slate-400">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-2">
                    Backend & Firebase Status
                  </h2>
                  <p>Firebase Project: <strong className="text-slate-900 dark:text-slate-100">{FIREBASE_PROJECT_ID}</strong></p>
                  <p>Firestore Database ID: <span className="font-mono text-xs">{FIRESTORE_DATABASE_ID}</span></p>
                  <p>AI Engine: <strong className="text-slate-900 dark:text-slate-100">{aiStatus?.statusMessage || 'Checking...'}</strong></p>
                  <p className="text-xs text-slate-500 pt-2">
                    AI provider API keys are managed strictly on the server via Settings → Secrets and are never exposed in browser code.
                  </p>
                </section>
              </div>
            )}
          </main>
        </div>
      </div>
    </>
  );
}
