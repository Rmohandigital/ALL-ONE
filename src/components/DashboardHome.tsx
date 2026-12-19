import { ArrowRight, Bookmark, BookOpen, CheckCircle2, GraduationCap } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { SubjectSearchBar } from './SubjectSearchBar';
import type {
  Bookmark as BookmarkType,
  Branch,
  NavSection,
  Programme,
  ProgrammeId,
  Subject,
  TopicProgress,
  UserProfile,
} from '../types/academic';

interface DashboardHomeProps {
  profile: UserProfile;
  programmes: Programme[];
  activeProgramme: ProgrammeId;
  btechSubjectCount: number;
  degreeSubjectCount: number;
  btechBranchCount: number;
  degreeBranchCount: number;
  bookmarks: BookmarkType[];
  progress: TopicProgress[];
  allSubjects: Subject[];
  allBranches: Branch[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectProgramme: (programmeId: ProgrammeId, goToSubjects?: boolean) => void;
  onOpenSubject: (subjectId: string, programmeId: ProgrammeId) => void;
  onOpenSubjectObj: (subject: Subject) => void;
  onNavigate: (section: NavSection) => void;
}

export function DashboardHome({
  profile,
  programmes,
  activeProgramme,
  btechSubjectCount,
  degreeSubjectCount,
  btechBranchCount,
  degreeBranchCount,
  bookmarks,
  progress,
  allSubjects,
  allBranches,
  searchQuery,
  onSearchChange,
  onSelectProgramme,
  onOpenSubject,
  onOpenSubjectObj,
  onNavigate,
}: DashboardHomeProps) {
  const completedCount = progress.filter((p) => p.completed).length;
  const btechProg = programmes.find((p) => p.programmeId === 'btech');
  const degreeProg = programmes.find((p) => p.programmeId === 'degree');
  const catalogEmpty = btechSubjectCount === 0 && degreeSubjectCount === 0;

  return (
    <div className="space-y-8">
      {/* Welcome Banner with Quick Instant Subject Search */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex-1 max-w-2xl">
          <p className="text-sm font-medium text-blue-600 dark:text-blue-400">
            Academic Dashboard
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Welcome back, {profile.displayName}
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400">
            Search any subject name below to jump straight into its units and AI Tutor, or choose your academic programme.
          </p>
          <div className="mt-5 max-w-xl">
            <SubjectSearchBar
              id="home-subject-search"
              size="large"
              subjects={allSubjects}
              branches={allBranches}
              activeProgramme={activeProgramme}
              value={searchQuery}
              onChange={onSearchChange}
              onSelectSubject={onOpenSubjectObj}
              placeholder="Search subject name or code (e.g., Data Structures, M1, OS)..."
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('subjects')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap"
            >
              <span>Browse Subjects</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="hidden md:flex shrink-0">
          <BrandLogo size="lg" />
        </div>
      </section>

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
          <p className="text-xs text-slate-500 dark:text-slate-400">B.Tech Subjects</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {btechSubjectCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {btechBranchCount} branches · JNTUH R25
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
          <p className="text-xs text-slate-500 dark:text-slate-400">Degree Subjects</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {degreeSubjectCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {degreeBranchCount} branches · 3-Year UG
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
          <p className="text-xs text-slate-500 dark:text-slate-400">Bookmarked Subjects</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {bookmarks.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Saved to your account
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
          <p className="text-xs text-slate-500 dark:text-slate-400">Completed Topics</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {completedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Synced across sessions
          </p>
        </div>
      </section>

      {/* Separate Academic Programmes */}
      <section>
        <div className="flex items-end justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Academic Programmes
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              B.Tech and Degree data are stored and displayed completely separately.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* B.Tech Card */}
          <div
            className={`bg-white dark:bg-slate-900 rounded-xl p-6 shadow-sm border transition-colors ${
              activeProgramme === 'btech'
                ? 'border-blue-600 dark:border-blue-500'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                <GraduationCap className="w-6 h-6 text-blue-600" />
              </div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {activeProgramme === 'btech' ? 'Selected' : '4 Years · Sem I–VIII'}
              </span>
            </div>
            <h3 className="mt-4 text-xl font-bold text-slate-900 dark:text-slate-100">
              B.Tech Programme
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {btechProg?.university || 'Jawaharlal Nehru Technological University Hyderabad (JNTUH)'} · Regulation {btechProg?.regulation || 'R25'}
            </p>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Four-year engineering curriculum across Semesters I to VIII. Select your branch (CSE, CSE-AIML, CSE-DS, IT, ECE, EEE, Mechanical, Civil) to view only published B.Tech subjects.
            </p>
            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {btechBranchCount} branches · {btechSubjectCount} subjects
              </span>
              <button
                type="button"
                onClick={() => onSelectProgramme('btech', true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap"
              >
                <span>Open B.Tech</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Degree Card */}
          <div
            className={`bg-white dark:bg-slate-900 rounded-xl p-6 shadow-sm border transition-colors ${
              activeProgramme === 'degree'
                ? 'border-blue-600 dark:border-blue-500'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                <BookOpen className="w-6 h-6 text-blue-600" />
              </div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {activeProgramme === 'degree' ? 'Selected' : '3 Years · Sem I–VI'}
              </span>
            </div>
            <h3 className="mt-4 text-xl font-bold text-slate-900 dark:text-slate-100">
              Degree Programme
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {degreeProg?.university || 'Undergraduate Degree Framework'} · {degreeProg?.regulation || 'UG CBCS'}
            </p>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Three-year undergraduate curriculum covering B.Sc Computer Science, B.Sc Mathematics, B.Com, BBA, and BA with isolated subjects and syllabus notes.
            </p>
            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {degreeBranchCount} branches · {degreeSubjectCount} subjects
              </span>
              <button
                type="button"
                onClick={() => onSelectProgramme('degree', true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap"
              >
                <span>Open Degree</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Catalog Empty State Callout */}
      {catalogEmpty && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Syllabus Pending
          </h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Official syllabus documents have not been published for your branch yet. Published B.Tech (JNTUH R25) and Degree subjects will appear here automatically.
          </p>
        </section>
      )}

      {/* Bookmarked Subjects Quick Access */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Your Bookmarks
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('bookmarks')}
            className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
          >
            View all
          </button>
        </div>

        {bookmarks.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400 py-4">
            No subjects bookmarked yet. Open any B.Tech or Degree subject and click Bookmark to pin it here.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {bookmarks.slice(0, 5).map((bm) => {
              const matched = allSubjects.find((s) => s.subjectId === bm.subjectId);
              const done = progress.filter(
                (p) => p.subjectId === bm.subjectId && p.completed
              ).length;
              return (
                <div
                  key={bm.bookmarkId}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {bm.subjectName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {bm.subjectCode} · {bm.programmeId === 'btech' ? 'B.Tech' : 'Degree'} · Sem {bm.semester}
                      {done > 0 ? ` · ${done} topics completed` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenSubject(bm.subjectId, bm.programmeId)}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{matched ? 'Open Subject' : 'View'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
