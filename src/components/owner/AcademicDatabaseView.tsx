import { useMemo, useState } from 'react';
import { CheckCircle2, Loader2, RefreshCw, Search } from 'lucide-react';
import { getOfficialSyllabusCatalog } from '../../data/officialSyllabusCatalog';
import { getSemesterLabel } from '../../utils/academicLogic';
import type { ProgrammeId } from '../../types/academic';

interface AcademicDatabaseViewProps {
  firestoreSubjectCount: number;
  syncingCatalog: boolean;
  syncProgressLabel: string;
  syncProgressPercent: number;
  onSyncCatalog: () => void;
}

export function AcademicDatabaseView({
  firestoreSubjectCount,
  syncingCatalog,
  syncProgressLabel,
  syncProgressPercent,
  onSyncCatalog,
}: AcademicDatabaseViewProps) {
  const [programmeFilter, setProgrammeFilter] = useState<ProgrammeId>('btech');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [queryText, setQueryText] = useState('');

  const catalog = useMemo(() => getOfficialSyllabusCatalog(), []);
  const scopedBranches = useMemo(
    () => catalog.branches.filter((b) => b.programmeId === programmeFilter),
    [catalog.branches, programmeFilter]
  );

  const scopedSubjects = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return catalog.subjects.filter((s) => {
      if (s.programmeId !== programmeFilter) return false;
      if (selectedBranchId !== 'all' && s.branchId !== selectedBranchId) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.regulation.toLowerCase().includes(q)
      );
    });
  }, [catalog.subjects, programmeFilter, selectedBranchId, queryText]);

  const maxSemesters = programmeFilter === 'btech' ? 8 : 6;
  const totalCatalogSubjects = catalog.subjects.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Academic Catalog (Read-Only)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Complete pre-loaded curriculum for B.Tech (JNTUH R25/R22, 8 branches × 8 semesters) and Degree (Osmania CBCS, 8 branches × 6 semesters). Students automatically receive instant AI answers for every topic.
          </p>
        </div>
        <button
          type="button"
          disabled={syncingCatalog}
          onClick={onSyncCatalog}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium whitespace-nowrap self-start lg:self-auto"
        >
          {syncingCatalog ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <RefreshCw className="w-4 h-4" />
          )}
          <span>{syncingCatalog ? 'Syncing to Firestore...' : 'Sync All to Firestore'}</span>
        </button>
      </div>

      {syncingCatalog && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-800 dark:text-slate-200">
            <span>{syncProgressLabel || 'Mirroring complete catalog into Firestore...'}</span>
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

      {/* Summary Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Catalog Subjects', value: totalCatalogSubjects },
          { label: 'Pre-loaded Units', value: catalog.stats.totalUnits },
          { label: 'Pre-loaded Topics', value: catalog.stats.totalTopics },
          { label: 'Mirrored in Firestore', value: firestoreSubjectCount },
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</p>
            <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Coverage Matrix */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setProgrammeFilter('btech');
                setSelectedBranchId('all');
              }}
              className={`px-4 py-1.5 rounded-md text-xs font-medium ${
                programmeFilter === 'btech' ? 'bg-blue-600 text-white' : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              B.Tech — JNTUH ({catalog.stats.btechSubjects} subjects)
            </button>
            <button
              type="button"
              onClick={() => {
                setProgrammeFilter('degree');
                setSelectedBranchId('all');
              }}
              className={`px-4 py-1.5 rounded-md text-xs font-medium ${
                programmeFilter === 'degree' ? 'bg-blue-600 text-white' : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              Degree — CBCS ({catalog.stats.degreeSubjects} subjects)
            </button>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {scopedBranches.length} branches · {maxSemesters} semesters each
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-semibold min-w-[200px]">Branch</th>
                {Array.from({ length: maxSemesters }, (_, i) => i + 1).map((sem) => (
                  <th key={sem} className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                    {getSemesterLabel(sem, programmeFilter).split(' · ')[1]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {scopedBranches.map((branch) => (
                <tr key={branch.branchId}>
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{branch.name}</p>
                    <p className="text-[11px] text-slate-500">{branch.code}</p>
                  </td>
                  {Array.from({ length: maxSemesters }, (_, i) => i + 1).map((sem) => {
                    const subjectCount = catalog.subjects.filter(
                      (s) =>
                        s.programmeId === programmeFilter &&
                        s.branchId === branch.branchId &&
                        s.semester === sem
                    ).length;
                    return (
                      <td key={sem} className="py-3 px-2 text-center">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded font-medium whitespace-nowrap bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 tabular-nums">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{subjectCount}</span>
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Searchable Pre-Loaded Subject Directory */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Subject Directory ({scopedSubjects.length})
          </h2>
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              aria-label="Filter by branch"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Branches</option>
              {scopedBranches.map((b) => (
                <option key={b.branchId} value={b.branchId}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search subject or code..."
                className="w-full sm:w-56 pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
          {scopedSubjects.map((s) => {
            const units = catalog.unitsBySubject[s.subjectId] || [];
            const topicCount = (catalog.topicsBySubject[s.subjectId] || []).length;
            return (
              <div key={s.subjectId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {s.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {s.code} · {s.regulation} · {s.semesterLabel} · {s.credits} credits
                  </p>
                </div>
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap tabular-nums">
                  {units.length} units · {topicCount} topics
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
