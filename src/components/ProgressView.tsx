import { ArrowRight, CheckCircle2, TrendingUp } from 'lucide-react';
import { calculateProgressPercent } from '../utils/academicLogic';
import type { ProgrammeId, Subject, Topic, TopicProgress } from '../types/academic';

interface ProgressViewProps {
  subjects: Subject[];
  topicsBySubject: Record<string, Topic[]>;
  progress: TopicProgress[];
  onOpenSubject: (subject: Subject) => void;
}

export function ProgressView({
  subjects,
  topicsBySubject,
  progress,
  onOpenSubject,
}: ProgressViewProps) {
  const completedRows = progress.filter((p) => p.completed);

  const summarizeProgramme = (programmeId: ProgrammeId) => {
    const progSubjects = subjects.filter((s) => s.programmeId === programmeId);
    let totalTopics = 0;
    let doneTopics = 0;
    const rows = progSubjects.map((subj) => {
      const topics = topicsBySubject[subj.subjectId] || [];
      const done = completedRows.filter((p) => p.subjectId === subj.subjectId).length;
      totalTopics += topics.length;
      doneTopics += done;
      return {
        subject: subj,
        total: topics.length,
        done,
        percent: calculateProgressPercent(done, topics.length),
      };
    });
    return {
      rows,
      totalTopics,
      doneTopics,
      percent: calculateProgressPercent(doneTopics, totalTopics),
    };
  };

  const btech = summarizeProgramme('btech');
  const degree = summarizeProgramme('degree');

  const renderTable = (title: string, summary: ReturnType<typeof summarizeProgramme>) => (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
      <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {summary.doneTopics} of {summary.totalTopics} topics completed
          </p>
        </div>
        <div className="w-full sm:w-52">
          <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 tabular-nums mb-1">
            <span>Overall</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {summary.percent}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-blue-600 rounded-full" style={{ width: `${summary.percent}%` }} />
          </div>
        </div>
      </div>

      {summary.rows.length === 0 ? (
        <p className="p-6 text-sm text-slate-500 dark:text-slate-400">
          No subjects available in this programme yet.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {summary.rows.map(({ subject, done, total, percent }) => (
            <div
              key={subject.subjectId}
              className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {subject.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  {subject.code} · {subject.semesterLabel} · {done}/{total} topics
                </p>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <div className="w-32">
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-blue-600 rounded-full" style={{ width: `${percent}%` }} />
                  </div>
                </div>
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 w-9 text-right tabular-nums">
                  {percent}%
                </span>
                <button
                  type="button"
                  onClick={() => onOpenSubject(subject)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 whitespace-nowrap"
                >
                  <span>Resume</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          My Progress
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Track completed syllabus topics saved permanently in your Firestore profile.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="w-4 h-4 text-blue-600" />
            <span>Total Completed Topics</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {completedRows.length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <TrendingUp className="w-4 h-4 text-blue-600" />
            <span>B.Tech Completion</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {btech.percent}%
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <TrendingUp className="w-4 h-4 text-blue-600" />
            <span>Degree Completion</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {degree.percent}%
          </p>
        </div>
      </div>

      {renderTable('B.Tech Progress (JNTUH R25)', btech)}
      {renderTable('Degree Progress (3-Year UG)', degree)}
    </div>
  );
}
