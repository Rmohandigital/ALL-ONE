import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Circle, Star } from 'lucide-react';
import type { Branch, ProgrammeId, Subject, Topic, TopicProgress } from '../types/academic';

interface ImportantTopicsViewProps {
  activeProgramme: ProgrammeId;
  searchQuery: string;
  branches: Branch[];
  subjects: Subject[];
  topicsBySubject: Record<string, Topic[]>;
  progress: TopicProgress[];
  loading: boolean;
  onProgrammeChange: (programmeId: ProgrammeId) => void;
  onOpenSubject: (subject: Subject) => void;
  onToggleTopicComplete: (subject: Subject, unitId: string, topicId: string, nextCompleted: boolean) => void;
}

export function ImportantTopicsView({
  activeProgramme,
  searchQuery,
  branches,
  subjects,
  topicsBySubject,
  progress,
  loading,
  onProgrammeChange,
  onOpenSubject,
  onToggleTopicComplete,
}: ImportantTopicsViewProps) {
  const [branchFilter, setBranchFilter] = useState('');
  const programmeBranches = branches.filter((b) => b.programmeId === activeProgramme);

  const items = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: { subject: Subject; topic: Topic }[] = [];
    for (const subject of subjects) {
      if (subject.programmeId !== activeProgramme) continue;
      if (branchFilter && subject.branchId !== branchFilter) continue;
      const topics = topicsBySubject[subject.subjectId] || [];
      for (const topic of topics) {
        if (!topic.isImportant) continue;
        if (
          q &&
          !topic.title.toLowerCase().includes(q) &&
          !topic.content.toLowerCase().includes(q) &&
          !subject.name.toLowerCase().includes(q) &&
          !subject.code.toLowerCase().includes(q)
        ) {
          continue;
        }
        list.push({ subject, topic });
      }
    }
    return list;
  }, [activeProgramme, branchFilter, searchQuery, subjects, topicsBySubject]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Important Topics
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            High-priority exam topics flagged inside your{' '}
            {activeProgramme === 'btech' ? 'B.Tech (JNTUH R25)' : 'Degree'} syllabus.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 shrink-0 self-start">
          <button
            type="button"
            onClick={() => {
              setBranchFilter('');
              onProgrammeChange('btech');
            }}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              activeProgramme === 'btech'
                ? 'bg-blue-600 text-white'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            B.Tech
          </button>
          <button
            type="button"
            onClick={() => {
              setBranchFilter('');
              onProgrammeChange('degree');
            }}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              activeProgramme === 'degree'
                ? 'bg-blue-600 text-white'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            Degree
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="w-full sm:w-72">
          <label htmlFor="imp-branch-filter" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Filter by branch
          </label>
          <select
            id="imp-branch-filter"
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
          >
            <option value="">All branches</option>
            {programmeBranches.map((b) => (
              <option key={b.branchId} value={b.branchId}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">
          {items.length} important {items.length === 1 ? 'topic' : 'topics'}
        </p>
      </div>

      {loading ? (
        <div className="h-56 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center shadow-sm">
          <Star className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No important topics available
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Flagged topics will appear here once subjects and units are loaded for this programme.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map(({ subject, topic }) => {
            const done = progress.some(
              (p) => p.subjectId === subject.subjectId && p.topicId === topic.topicId && p.completed
            );
            return (
              <article
                key={`${subject.subjectId}-${topic.unitId}-${topic.topicId}`}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {subject.code} · {subject.name} · {subject.semesterLabel}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {topic.title}
                    </h2>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {topic.content}
                    </p>
                  </div>
                  <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleTopicComplete(subject, topic.unitId, topic.topicId, !done)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                        done
                          ? 'bg-blue-600 text-white hover:bg-blue-700'
                          : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-blue-600'
                      }`}
                    >
                      {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
                      <span>{done ? 'Completed' : 'Mark Done'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenSubject(subject)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 whitespace-nowrap"
                    >
                      <span>Open Subject</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
