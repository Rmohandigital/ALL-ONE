import { useState } from 'react';
import { ExternalLink, FileQuestion, FileText } from 'lucide-react';
import type {
  ImportantQuestion,
  ProgrammeId,
  QuestionBankEntry,
  QuestionPaper,
  Subject,
} from '../types/academic';

interface QuestionBankViewProps {
  activeProgramme: ProgrammeId;
  searchQuery: string;
  subjects: Subject[];
  importantQuestions: ImportantQuestion[];
  questionBankEntries?: QuestionBankEntry[];
  questionPapers: QuestionPaper[];
  onProgrammeChange: (programmeId: ProgrammeId) => void;
}

type SourceFilter = 'all' | 'syllabus' | 'ai_generated' | 'curated';

export function QuestionBankView({
  activeProgramme,
  searchQuery,
  subjects,
  importantQuestions,
  questionBankEntries = [],
  questionPapers,
  onProgrammeChange,
}: QuestionBankViewProps) {
  const [tab, setTab] = useState<'questions' | 'papers'>('questions');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const q = searchQuery.trim().toLowerCase();

  const matchesSearch = (subjectId: string, textA: string, textB: string) => {
    if (!q) return true;
    const subj = subjects.find((s) => s.subjectId === subjectId);
    return (
      textA.toLowerCase().includes(q) ||
      textB.toLowerCase().includes(q) ||
      (subj?.name.toLowerCase().includes(q) ?? false) ||
      (subj?.code.toLowerCase().includes(q) ?? false)
    );
  };

  const filteredCurated = importantQuestions.filter((item) => {
    if (item.programmeId !== activeProgramme) return false;
    if (sourceFilter !== 'all' && sourceFilter !== 'curated') return false;
    return matchesSearch(item.subjectId, item.question, item.answerHint);
  });

  const filteredBank = questionBankEntries.filter((item) => {
    if (item.programmeId !== activeProgramme) return false;
    if (sourceFilter === 'curated') return false;
    if (sourceFilter === 'syllabus' && item.sourceType !== 'syllabus') return false;
    if (sourceFilter === 'ai_generated' && item.sourceType !== 'ai_generated') return false;
    return matchesSearch(item.subjectId, item.question, item.answerOutline);
  });

  const totalQuestionCount = filteredCurated.length + filteredBank.length;

  const filteredPapers = questionPapers.filter((item) => {
    if (item.programmeId !== activeProgramme) return false;
    return matchesSearch(item.subjectId, item.title, item.examYear);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Question Bank
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Syllabus questions, AI-generated revision questions (clearly labelled), and previous papers for{' '}
            {activeProgramme === 'btech' ? 'B.Tech (JNTUH R25)' : 'Degree (3-Year UG)'}.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 shrink-0 self-start">
          <button
            type="button"
            onClick={() => onProgrammeChange('btech')}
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
            onClick={() => onProgrammeChange('degree')}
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

      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        <button
          type="button"
          onClick={() => setTab('questions')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
            tab === 'questions'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-600 dark:text-slate-400'
          }`}
        >
          All Questions ({totalQuestionCount})
        </button>
        <button
          type="button"
          onClick={() => setTab('papers')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
            tab === 'papers'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-600 dark:text-slate-400'
          }`}
        >
          Previous Question Papers ({filteredPapers.length})
        </button>
      </div>

      {tab === 'questions' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'All Sources' },
                { id: 'syllabus', label: 'Listed in Syllabus PDF' },
                { id: 'ai_generated', label: 'AI-Generated Revision' },
                { id: 'curated', label: 'Curated Exam Questions' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSourceFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                  sourceFilter === opt.id
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {totalQuestionCount === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center shadow-sm">
              <FileQuestion className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No published questions available for this filter yet.
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Syllabus-listed and AI-generated revision questions appear here once published.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredBank.map((qb) => {
                const subj = subjects.find((s) => s.subjectId === qb.subjectId);
                const isOpen = Boolean(revealed[qb.questionBankId]);
                const sourceLabel =
                  qb.sourceType === 'syllabus'
                    ? 'Listed in Syllabus PDF'
                    : qb.sourceType === 'ai_generated'
                      ? 'AI-Generated Revision Question'
                      : 'Curated Question';
                return (
                  <article
                    key={qb.questionBankId}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {subj ? `${subj.code} · ${subj.name}` : qb.subjectId} · {qb.marks} marks ·{' '}
                        <span className="capitalize">{qb.difficulty}</span>
                      </p>
                      <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                        {sourceLabel}
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                      {qb.question}
                    </h2>
                    {qb.answerOutline && (
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealed((prev) => ({ ...prev, [qb.questionBankId]: !isOpen }))
                          }
                          className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                        >
                          {isOpen ? 'Hide answer outline' : 'Show answer outline'}
                        </button>
                        {isOpen && (
                          <p className="mt-2 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                            {qb.answerOutline}
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}

              {filteredCurated.map((iq) => {
                const subj = subjects.find((s) => s.subjectId === iq.subjectId);
                const isOpen = Boolean(revealed[iq.questionId]);
                return (
                  <article
                    key={iq.questionId}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {subj ? `${subj.code} · ${subj.name}` : iq.subjectId} · {iq.marks} marks ·{' '}
                        <span className="capitalize">{iq.difficulty}</span>
                      </p>
                      <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                        {iq.sourceType === 'ai_generated' ? 'AI-Generated Revision' : 'Curated Exam Question'}
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                      {iq.question}
                    </h2>
                    {iq.answerHint && (
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealed((prev) => ({ ...prev, [iq.questionId]: !isOpen }))
                          }
                          className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                        >
                          {isOpen ? 'Hide answer outline' : 'Show answer outline'}
                        </button>
                        {isOpen && (
                          <p className="mt-2 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                            {iq.answerHint}
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : filteredPapers.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center shadow-sm">
          <FileText className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No previous question papers found for this programme yet.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 shadow-sm">
          {filteredPapers.map((paper) => {
            const subj = subjects.find((s) => s.subjectId === paper.subjectId);
            return (
              <div
                key={paper.paperId}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums capitalize">
                    {subj ? `${subj.code} · ${subj.name}` : paper.subjectId} · {paper.examYear} · {paper.examType}
                  </p>
                  <h2 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                    {paper.title}
                  </h2>
                </div>
                {paper.url ? (
                  <a
                    href={paper.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium whitespace-nowrap self-start sm:self-auto"
                  >
                    <span>Open Paper</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                ) : (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    File upload pending
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
