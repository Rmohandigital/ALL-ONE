import { Bookmark, BookmarkCheck, BookOpen, ArrowRight, Info } from 'lucide-react';
import { SubjectSearchBar } from './SubjectSearchBar';
import {
  filterBranchesByProgramme,
  getSemesterLabel,
  getSemestersForProgramme,
} from '../utils/academicLogic';
import { searchSubjectsInstant } from '../utils/subjectSearch';
import type { Bookmark as BookmarkType, Branch, ProgrammeId, Subject, TopicProgress } from '../types/academic';

interface SubjectsViewProps {
  activeProgramme: ProgrammeId;
  selectedBranchId: string;
  selectedSemester: number | 'all';
  searchQuery: string;
  branches: Branch[];
  subjects: Subject[];
  allSubjects: Subject[];
  allBranches: Branch[];
  bookmarks: BookmarkType[];
  progress: TopicProgress[];
  loading: boolean;
  onProgrammeChange: (programmeId: ProgrammeId) => void;
  onBranchChange: (branchId: string) => void;
  onSemesterChange: (sem: number | 'all') => void;
  onSearchChange: (q: string) => void;
  onOpenSubject: (subject: Subject) => void;
  onToggleBookmark: (subject: Subject) => void;
}

export function SubjectsView({
  activeProgramme,
  selectedBranchId,
  selectedSemester,
  searchQuery,
  branches,
  subjects,
  allSubjects,
  allBranches,
  bookmarks,
  progress,
  loading,
  onProgrammeChange,
  onBranchChange,
  onSemesterChange,
  onSearchChange,
  onOpenSubject,
  onToggleBookmark,
}: SubjectsViewProps) {
  const programmeBranches = filterBranchesByProgramme(branches, activeProgramme);
  const semesters = getSemestersForProgramme(activeProgramme);

  // When searching by name, automatically search across all branches & semesters in the programme
  // unless a match exists strictly inside the active filter — no dead ends!
  const trimmedSearch = searchQuery.trim();
  const baseSubjects = subjects.filter((s) => {
    if (s.programmeId !== activeProgramme) return false;
    if (s.publicationStatus && s.publicationStatus !== 'published') return false;
    if (!trimmedSearch && selectedBranchId && s.branchId !== selectedBranchId) return false;
    if (!trimmedSearch && selectedSemester !== 'all' && s.semester !== selectedSemester) return false;
    return true;
  });

  const filteredSubjects = trimmedSearch
    ? searchSubjectsInstant(baseSubjects, programmeBranches, trimmedSearch, {
        activeProgramme,
        limit: 200,
        includeOtherProgramme: false,
      }).map((m) => m.subject)
    : baseSubjects;
  const hasSampleData = filteredSubjects.some((s) => s.dataStatus === 'sample');

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            My Subjects
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {activeProgramme === 'btech'
              ? 'JNTUH R25 · Four-year B.Tech curriculum (Semesters I to VIII)'
              : 'Three-year undergraduate Degree curriculum (Semesters I to VI)'}
          </p>
        </div>

        {/* Strict Programme Switcher */}
        <div
          className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 shrink-0 self-start"
          role="tablist"
          aria-label="Academic programme"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeProgramme === 'btech'}
            onClick={() => onProgrammeChange('btech')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              activeProgramme === 'btech'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            B.Tech (JNTUH R25)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeProgramme === 'degree'}
            onClick={() => onProgrammeChange('degree')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              activeProgramme === 'degree'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Degree (3-Year)
          </button>
        </div>
      </div>

      {/* Filters & Instant Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm space-y-4">
        <div>
          <label
            htmlFor="subjects-page-search"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
          >
            Quick Search Any Subject
          </label>
          <SubjectSearchBar
            id="subjects-page-search"
            size="large"
            subjects={allSubjects}
            branches={allBranches}
            activeProgramme={activeProgramme}
            value={searchQuery}
            onChange={onSearchChange}
            onSelectSubject={onOpenSubject}
            placeholder="Start typing a subject name, code, or short form (e.g., Data Structures, OS, DBMS, M1)..."
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="branch-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              {activeProgramme === 'btech' ? 'B.Tech Branch' : 'Degree Branch / Stream'}
            </label>
            <select
              id="branch-select"
              value={selectedBranchId}
              onChange={(e) => onBranchChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="">All {activeProgramme === 'btech' ? 'B.Tech' : 'Degree'} Branches</option>
              {programmeBranches.map((branch) => (
                <option key={branch.branchId} value={branch.branchId}>
                  {branch.name} ({branch.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="semester-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
            >
              Year & Semester
            </label>
            <select
              id="semester-select"
              value={selectedSemester === 'all' ? 'all' : String(selectedSemester)}
              onChange={(e) =>
                onSemesterChange(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="all">
                All Semesters ({activeProgramme === 'btech' ? 'I–VIII' : 'I–VI'})
              </option>
              {semesters.map((sem) => (
                <option key={sem} value={String(sem)}>
                  {getSemesterLabel(sem, activeProgramme)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col justify-end">
            <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums py-2.5">
              Showing <strong className="text-slate-900 dark:text-slate-100">{filteredSubjects.length}</strong>{' '}
              {filteredSubjects.length === 1 ? 'subject' : 'subjects'}
              {trimmedSearch ? ` matching “${trimmedSearch}” across all branches & semesters` : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Clear Sample Data Transparency Notice */}
      {hasSampleData && (
        <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-xs text-slate-600 dark:text-slate-400">
          <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <p>
            Subjects labeled <span className="font-semibold text-slate-900 dark:text-slate-100">Sample</span> contain starter outline structure only and do not represent official published university syllabus PDFs. They are updated periodically with verified syllabus content.
          </p>
        </div>
      )}

      {/* Subject Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-52 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : filteredSubjects.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center shadow-sm">
          <BookOpen className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Syllabus Pending
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            No published {activeProgramme === 'btech' ? 'B.Tech' : 'Degree'} syllabus subjects are available for this branch and semester yet. Published official subjects will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredSubjects.map((subject) => {
            const branch = programmeBranches.find((b) => b.branchId === subject.branchId);
            const isBookmarked = bookmarks.some((b) => b.subjectId === subject.subjectId);
            const completed = progress.filter(
              (p) => p.subjectId === subject.subjectId && p.completed
            ).length;

            return (
              <article
                key={subject.subjectId}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm flex flex-col justify-between gap-4 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {subject.code} · {subject.regulation} · {subject.credits} credits
                    </p>
                    <button
                      type="button"
                      onClick={() => onToggleBookmark(subject)}
                      aria-label={isBookmarked ? `Remove bookmark for ${subject.name}` : `Bookmark ${subject.name}`}
                      className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                        isBookmarked
                          ? 'text-blue-600 bg-blue-50 dark:bg-blue-950/60'
                          : 'text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isBookmarked ? (
                        <BookmarkCheck className="w-4 h-4" />
                      ) : (
                        <Bookmark className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <h2 className="mt-2 text-lg font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {subject.name}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {branch?.code || subject.branchId} · {subject.semesterLabel} ·{' '}
                    {subject.dataStatus === 'verified' ? 'Verified syllabus' : 'Sample outline'}
                  </p>
                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 line-clamp-3 leading-relaxed">
                    {subject.description}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {completed} topics completed
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenSubject(subject)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap"
                  >
                    <span>Open Subject</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
