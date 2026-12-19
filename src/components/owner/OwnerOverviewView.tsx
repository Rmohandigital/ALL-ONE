import {
  Activity,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  FolderTree,
  GraduationCap,
  Layers,
  Loader2,
  RefreshCw,
  Users,
} from 'lucide-react';
import type {
  AIProviderStatus,
  AuditLog,
  Branch,
  OwnerNavSection,
  Programme,
  UserProfile,
} from '../../types/academic';

interface OwnerOverviewViewProps {
  users: UserProfile[];
  programmes: Programme[];
  branches: Branch[];
  catalogStats: {
    btechSubjects: number;
    degreeSubjects: number;
    totalUnits: number;
    totalTopics: number;
  };
  firestoreSubjectCount: number;
  auditLogs: AuditLog[];
  aiStatus: AIProviderStatus | null;
  syncStatus: 'synced' | 'syncing' | 'error';
  syncingCatalog: boolean;
  syncProgressLabel: string;
  syncProgressPercent: number;
  onSyncCatalog: () => void;
  onNavigate: (section: OwnerNavSection) => void;
}

export function OwnerOverviewView({
  users,
  programmes,
  branches,
  catalogStats,
  firestoreSubjectCount,
  auditLogs,
  aiStatus,
  syncStatus,
  syncingCatalog,
  syncProgressLabel,
  syncProgressPercent,
  onSyncCatalog,
  onNavigate,
}: OwnerOverviewViewProps) {
  const studentCount = users.filter((u) => u.role === 'Student').length;
  const activeStudents = users.filter((u) => u.role === 'Student' && u.isActive).length;
  const totalCatalogSubjects = catalogStats.btechSubjects + catalogStats.degreeSubjects;
  const isCatalogSynced = firestoreSubjectCount >= totalCatalogSubjects && totalCatalogSubjects > 0;

  const kpis = [
    { label: 'Registered Students', value: studentCount, icon: Users },
    { label: 'Active Programmes', value: programmes.length || 2, icon: GraduationCap },
    { label: 'Academic Branches', value: branches.length || 16, icon: FolderTree },
    { label: 'B.Tech Subjects (JNTUH)', value: catalogStats.btechSubjects, icon: BookOpen },
    { label: 'Degree Subjects (CBCS)', value: catalogStats.degreeSubjects, icon: BookOpen },
    { label: 'Pre-loaded Units', value: catalogStats.totalUnits, icon: Layers },
    { label: 'Pre-loaded Topics', value: catalogStats.totalTopics, icon: Database },
    {
      label: 'AI Providers Ready',
      value: [aiStatus?.gemini, aiStatus?.groq, aiStatus?.sambanova].filter(Boolean).length,
      icon: Cpu,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Website Control Panel
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Monitor students, complete pre-loaded B.Tech (JNTUH) and Degree syllabi, AI engine health, and Firestore cloud sync. No manual syllabus or unit entry required.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('database')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-blue-600 bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-sm font-medium whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4" />
            <span>View Academic Catalog</span>
          </button>
          <button
            type="button"
            disabled={syncingCatalog}
            onClick={onSyncCatalog}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium whitespace-nowrap"
          >
            {syncingCatalog ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>
              {syncingCatalog ? 'Syncing Catalog...' : 'Sync Complete Syllabus to Firestore'}
            </span>
          </button>
        </div>
      </div>

      {/* Live Sync Progress Bar */}
      {syncingCatalog && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-800 dark:text-slate-200">
            <span>{syncProgressLabel || 'Synchronizing complete syllabus catalog to Firestore...'}</span>
            <span className="tabular-nums">{syncProgressPercent}%</span>
          </div>
          <div className="h-2 rounded-full bg-blue-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full transition-all duration-300"
              style={{ width: `${syncProgressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* KPI Metrics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.label}</p>
                <Icon className="w-4 h-4 text-blue-600 shrink-0" />
              </div>
              <p className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {item.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Status Row: AI Engine Readiness + Firestore Sync */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-600" />
              <span>AI Answer Engine Status</span>
            </h2>
            <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
              {aiStatus?.primaryProvider && aiStatus.primaryProvider !== 'none'
                ? `Primary: ${aiStatus.primaryProvider.toUpperCase()}`
                : 'Checking...'}
            </span>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Students receive instant AI explanations, Q&A, and unit study guides on every pre-loaded topic automatically — no manual content authoring required.
          </p>
          <div className="grid grid-cols-3 gap-2.5 pt-2">
            {[
              { name: 'Gemini', active: Boolean(aiStatus?.gemini), role: 'Primary' },
              { name: 'Groq', active: Boolean(aiStatus?.groq), role: 'Backup' },
              { name: 'SambaNova', active: Boolean(aiStatus?.sambanova), role: 'Fallback' },
            ].map((p) => (
              <div
                key={p.name}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3"
              >
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{p.name}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {p.role} · {p.active ? 'Ready' : 'Offline'}
                </p>
              </div>
            ))}
          </div>
          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={() => onNavigate('ai-content')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
            >
              Open AI Engine Control
            </button>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-600" />
              <span>Website & Firestore Sync</span>
            </h2>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {syncStatus === 'syncing'
                  ? 'Syncing...'
                  : syncStatus === 'error'
                    ? 'Needs attention'
                    : isCatalogSynced
                      ? 'Cloud Synced'
                      : 'Live (Built-in)'}
              </span>
            </span>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Connected to <strong>all-one-e3299</strong>. All {totalCatalogSubjects} subjects are already live for students immediately; click Sync anytime to mirror them into Firestore.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Firestore Mirror</p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
                {firestoreSubjectCount} / {totalCatalogSubjects} subjects stored in cloud
              </p>
              <div className="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full transition-all duration-300"
                  style={{
                    width: `${totalCatalogSubjects ? Math.min(100, Math.round((firestoreSubjectCount / totalCatalogSubjects) * 100)) : 0}%`,
                  }}
                />
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">Student Accounts</p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
                {activeStudents} / {studentCount} active students
              </p>
              <div className="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full transition-all duration-300"
                  style={{
                    width: `${studentCount ? Math.round((activeStudents / studentCount) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Quick Control Links & Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Control Panel Shortcuts
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                title: 'Academic Catalog',
                desc: 'Inspect all B.Tech (JNTUH) and Degree subjects, units, and topics.',
                target: 'database' as OwnerNavSection,
              },
              {
                title: 'AI Engine Control',
                desc: 'Monitor Gemini, Groq, and SambaNova readiness and speed.',
                target: 'ai-content' as OwnerNavSection,
              },
              {
                title: 'Student Management',
                desc: 'Review registered accounts, activate or disable access.',
                target: 'students' as OwnerNavSection,
              },
              {
                title: 'Settings & Theme',
                desc: 'Manage appearance, replay intro video, and project info.',
                target: 'settings' as OwnerNavSection,
              },
            ].map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => onNavigate(item.target)}
                className="text-left rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 hover:border-blue-400 transition-colors"
              >
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {item.title}
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.desc}
                </p>
              </button>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600" />
              <span>Owner Audit Log</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
            >
              View full log
            </button>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              Catalog syncs and student access updates will be recorded here automatically.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.slice(0, 5).map((log) => (
                <div key={log.logId} className="py-3">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {log.action.replace(/_/g, ' ')}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                    {log.summary}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
