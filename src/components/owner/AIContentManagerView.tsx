import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Cpu, Loader2, Pencil, Trash2 } from 'lucide-react';
import { fetchTopicsForUnit, fetchUnitsForSubject } from '../../firebase/database';
import {
  deleteAIStudyContent,
  saveAIStudyContent,
  updateAIStudyContentStatus,
} from '../../firebase/syllabusDb';
import { extractReadableError } from '../../firebase/errors';
import { generateUnitStudyContentWithAI } from '../../services/syllabusApi';
import { sanitizeFirestoreId } from '../../utils/academicLogic';
import type {
  AIStudyContent,
  ProgrammeId,
  Subject,
  Topic,
  Unit,
  UserProfile,
} from '../../types/academic';

interface AIContentManagerViewProps {
  profile: UserProfile;
  subjects: Subject[];
  aiContents: AIStudyContent[];
  onRefresh: () => Promise<void>;
}

export function AIContentManagerView({
  profile,
  subjects,
  aiContents,
  onRefresh,
}: AIContentManagerViewProps) {
  const [programmeId, setProgrammeId] = useState<ProgrammeId>('btech');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [units, setUnits] = useState<Unit[]>([]);
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [unitTopics, setUnitTopics] = useState<Topic[]>([]);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [draft, setDraft] = useState<Omit<AIStudyContent, 'createdAt' | 'updatedAt'> | null>(null);

  const filteredSubjects = subjects.filter((s) => s.programmeId === programmeId);
  const activeSubject = filteredSubjects.find((s) => s.subjectId === selectedSubjectId) || null;
  const activeUnit = units.find((u) => u.unitId === selectedUnitId) || null;

  useEffect(() => {
    setSelectedSubjectId('');
    setUnits([]);
    setSelectedUnitId('');
    setUnitTopics([]);
    setDraft(null);
  }, [programmeId]);

  useEffect(() => {
    if (!activeSubject) {
      setUnits([]);
      setSelectedUnitId('');
      return;
    }
    fetchUnitsForSubject(activeSubject.subjectId, activeSubject.programmeId)
      .then((list) => {
        setUnits(list);
        setSelectedUnitId(list[0]?.unitId || '');
      })
      .catch((err) => setErrorMsg(extractReadableError(err, 'Failed to load units.')));
  }, [activeSubject?.subjectId, activeSubject?.programmeId]);

  useEffect(() => {
    if (!activeSubject || !selectedUnitId) {
      setUnitTopics([]);
      return;
    }
    fetchTopicsForUnit(activeSubject.subjectId, selectedUnitId, activeSubject.programmeId)
      .then(setUnitTopics)
      .catch(() => setUnitTopics([]));
  }, [activeSubject?.subjectId, selectedUnitId, activeSubject?.programmeId]);

  const handleGenerate = async () => {
    if (!activeSubject || !activeUnit) return;
    setErrorMsg('');
    setStatusMsg('');
    setGenerating(true);
    try {
      const result = await generateUnitStudyContentWithAI({
        programmeName: activeSubject.programmeId === 'btech' ? 'B.Tech' : 'Degree',
        subjectName: activeSubject.name,
        subjectCode: activeSubject.code,
        regulation: activeSubject.regulation,
        unitNumber: activeUnit.unitNumber,
        unitTitle: activeUnit.title,
        syllabusSummary: activeUnit.syllabusSummary,
        topics: unitTopics.map((t) => ({
          title: t.title,
          content: t.content,
          subtopics: t.subtopics,
        })),
      });

      const contentId = sanitizeFirestoreId(`ai-${activeSubject.subjectId}-${activeUnit.unitId}`);
      setDraft({
        contentId,
        programmeId: activeSubject.programmeId,
        branchId: activeSubject.branchId,
        subjectId: activeSubject.subjectId,
        unitId: activeUnit.unitId,
        syllabusId: activeSubject.syllabusId || '',
        unitTitle: activeUnit.title,
        simpleExplanation: result.simpleExplanation,
        detailedExplanation: result.detailedExplanation,
        importantExamTopics: result.importantExamTopics,
        revisionNotes: result.revisionNotes,
        shortAnswerQuestions: result.shortAnswerQuestions,
        longAnswerQuestions: result.longAnswerQuestions,
        practiceQuestions: result.practiceQuestions,
        sourceType: 'ai_generated',
        aiProvider: result.providerUsed,
        publicationStatus: 'draft',
        generatedBy: profile.uid,
      });
      const speedLabel = result.elapsedMs ? ` in ${(result.elapsedMs / 1000).toFixed(1)}s` : '';
      setStatusMsg(
        `AI study content generated${speedLabel} via ${result.providerUsed.toUpperCase()}. Review carefully before publishing to students.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate AI study content.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async (publicationStatus: 'draft' | 'published') => {
    if (!draft) return;
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await saveAIStudyContent({ ...draft, publicationStatus }, profile.email);
      setStatusMsg(
        publicationStatus === 'published'
          ? 'AI-generated study material published to students.'
          : 'AI study material saved as draft.'
      );
      setDraft(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Failed to save AI study material.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          AI Content Management
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Generate simple/detailed explanations, revision notes, important exam topics, and practice questions strictly from approved syllabus units. All outputs are clearly labelled AI-generated.
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 text-sm text-slate-900 dark:text-slate-100">
          <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div role="status" className="flex items-start gap-2 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3.5 text-sm text-slate-900 dark:text-slate-100">
          <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Generator Controls */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Programme
            </label>
            <select
              value={programmeId}
              onChange={(e) => setProgrammeId(e.target.value as ProgrammeId)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="btech">B.Tech (JNTUH R25)</option>
              <option value="degree">Degree (3-Year UG)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Subject
            </label>
            <select
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="">Select subject...</option>
              {filteredSubjects.map((s) => (
                <option key={s.subjectId} value={s.subjectId}>
                  {s.code} — {s.name} (Sem {s.semester})
                </option>
              ))}
            </select>
          </div>
        </div>

        {activeSubject && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start pt-4 border-t border-slate-100 dark:border-slate-800">
            {/* Left-Side Unit Names List */}
            <aside className="lg:col-span-4 space-y-1.5" aria-label="Subject unit names">
              <p className="px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Unit Names ({units.length})
              </p>
              {units.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-500 dark:text-slate-400">
                  No units published for this subject yet.
                </p>
              ) : (
                units.map((u) => {
                  const selected = u.unitId === selectedUnitId;
                  const savedGuide = aiContents.find(
                    (g) => g.subjectId === activeSubject.subjectId && g.unitId === u.unitId
                  );
                  return (
                    <button
                      key={u.unitId}
                      type="button"
                      onClick={() => {
                        setSelectedUnitId(u.unitId);
                        if (savedGuide) {
                          setStatusMsg(
                            `Selected Unit ${u.unitNumber} (has saved ${savedGuide.publicationStatus} guide). Click Generate to regenerate or Edit in table below.`
                          );
                        }
                      }}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors ${
                        selected
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-slate-50/70 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 hover:border-blue-300 dark:hover:border-blue-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] tabular-nums ${
                            selected ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          Unit {u.unitNumber}
                        </span>
                        <span
                          className={`text-[11px] font-medium capitalize ${
                            selected
                              ? 'text-white'
                              : savedGuide
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {savedGuide ? savedGuide.publicationStatus : 'Not generated'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-sm font-semibold leading-snug break-words">
                        {u.title}
                      </p>
                    </button>
                  );
                })
              )}
            </aside>

            {/* Right-Side Active Unit Generator Panel */}
            <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950 p-5 space-y-4">
              {activeUnit ? (
                <>
                  <div>
                    <p className="text-xs font-medium text-blue-600 dark:text-blue-400 tabular-nums">
                      Unit {activeUnit.unitNumber} · {activeSubject.code}
                    </p>
                    <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                      {activeUnit.title}
                    </h3>
                    {activeUnit.syllabusSummary && (
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {activeUnit.syllabusSummary}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Source of truth: {unitTopics.length} syllabus topic{unitTopics.length === 1 ? '' : 's'} in Unit {activeUnit.unitNumber}
                    </p>
                    <button
                      type="button"
                      disabled={generating}
                      onClick={handleGenerate}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium whitespace-nowrap"
                    >
                      {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cpu className="w-4 h-4" />}
                      <span>{generating ? 'Generating with AI...' : 'Generate AI Study Material'}</span>
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Select a unit from the left side to generate AI study notes and revision questions.
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Review & Edit Generated Draft */}
      {draft && (
        <section className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                AI-Generated Study Content · Provider: {draft.aiProvider.toUpperCase()} · Not an official university document
              </p>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                Review Draft: {draft.unitTitle}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('draft')}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('published')}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
              >
                {saving ? 'Saving...' : 'Publish to Students'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Simple Explanation
              </label>
              <textarea
                rows={4}
                value={draft.simpleExplanation}
                onChange={(e) => setDraft({ ...draft, simpleExplanation: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Detailed Explanation
              </label>
              <textarea
                rows={6}
                value={draft.detailedExplanation}
                onChange={(e) => setDraft({ ...draft, detailedExplanation: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Revision Notes
              </label>
              <textarea
                rows={4}
                value={draft.revisionNotes}
                onChange={(e) => setDraft({ ...draft, revisionNotes: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Important Exam Topics (one per line)
                </label>
                <textarea
                  rows={4}
                  value={draft.importantExamTopics.join('\n')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      importantExamTopics: e.target.value
                        .split('\n')
                        .map((line) => line.trim())
                        .filter(Boolean),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Short-Answer Questions — AI-Generated ({draft.shortAnswerQuestions.length})
                </h3>
                {draft.shortAnswerQuestions.map((q, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                    <input
                      type="text"
                      value={q.question}
                      onChange={(e) => {
                        const list = [...draft.shortAnswerQuestions];
                        list[idx] = { ...q, question: e.target.value };
                        setDraft({ ...draft, shortAnswerQuestions: list });
                      }}
                      className="sm:col-span-5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={q.answer}
                      onChange={(e) => {
                        const list = [...draft.shortAnswerQuestions];
                        list[idx] = { ...q, answer: e.target.value };
                        setDraft({ ...draft, shortAnswerQuestions: list });
                      }}
                      className="sm:col-span-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          shortAnswerQuestions: draft.shortAnswerQuestions.filter((_, i) => i !== idx),
                        })
                      }
                      className="sm:col-span-1 text-xs text-slate-500 hover:text-slate-900 py-1"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Long-Answer Questions — AI-Generated ({draft.longAnswerQuestions.length})
                </h3>
                {draft.longAnswerQuestions.map((q, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                    <input
                      type="text"
                      value={q.question}
                      onChange={(e) => {
                        const list = [...draft.longAnswerQuestions];
                        list[idx] = { ...q, question: e.target.value };
                        setDraft({ ...draft, longAnswerQuestions: list });
                      }}
                      className="sm:col-span-5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={q.answerOutline}
                      onChange={(e) => {
                        const list = [...draft.longAnswerQuestions];
                        list[idx] = { ...q, answerOutline: e.target.value };
                        setDraft({ ...draft, longAnswerQuestions: list });
                      }}
                      className="sm:col-span-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          longAnswerQuestions: draft.longAnswerQuestions.filter((_, i) => i !== idx),
                        })
                      }
                      className="sm:col-span-1 text-xs text-slate-500 hover:text-slate-900 py-1"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Practice Questions — AI-Generated ({draft.practiceQuestions.length})
                </h3>
                {draft.practiceQuestions.map((q, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                    <input
                      type="text"
                      value={q.question}
                      onChange={(e) => {
                        const list = [...draft.practiceQuestions];
                        list[idx] = { ...q, question: e.target.value };
                        setDraft({ ...draft, practiceQuestions: list });
                      }}
                      className="sm:col-span-5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={q.hint}
                      onChange={(e) => {
                        const list = [...draft.practiceQuestions];
                        list[idx] = { ...q, hint: e.target.value };
                        setDraft({ ...draft, practiceQuestions: list });
                      }}
                      className="sm:col-span-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          practiceQuestions: draft.practiceQuestions.filter((_, i) => i !== idx),
                        })
                      }
                      className="sm:col-span-1 text-xs text-slate-500 hover:text-slate-900 py-1"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Existing AI Study Guides Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">
          Saved AI Study Guides ({aiContents.length})
        </h2>
        {aiContents.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
            No AI study guides generated yet. Select a subject unit above to generate study notes and revision questions.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Unit Title</th>
                  <th className="py-2.5 pr-4 font-medium">Programme</th>
                  <th className="py-2.5 pr-4 font-medium">Provider</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {aiContents.map((item) => (
                  <tr key={item.contentId}>
                    <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100">
                      {item.unitTitle}
                    </td>
                    <td className="py-3 pr-4 text-slate-600 dark:text-slate-400">
                      {item.programmeId === 'btech' ? 'B.Tech' : 'Degree'}
                    </td>
                    <td className="py-3 pr-4 text-slate-600 dark:text-slate-400 uppercase text-xs">
                      {item.aiProvider}
                    </td>
                    <td className="py-3 pr-4 text-xs font-medium text-blue-600 dark:text-blue-400 capitalize">
                      {item.publicationStatus}
                    </td>
                    <td className="py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setDraft({
                            contentId: item.contentId,
                            programmeId: item.programmeId,
                            branchId: item.branchId,
                            subjectId: item.subjectId,
                            unitId: item.unitId,
                            syllabusId: item.syllabusId,
                            unitTitle: item.unitTitle,
                            simpleExplanation: item.simpleExplanation,
                            detailedExplanation: item.detailedExplanation,
                            importantExamTopics: [...(item.importantExamTopics || [])],
                            revisionNotes: item.revisionNotes,
                            shortAnswerQuestions: [...(item.shortAnswerQuestions || [])],
                            longAnswerQuestions: [...(item.longAnswerQuestions || [])],
                            practiceQuestions: [...(item.practiceQuestions || [])],
                            sourceType: 'ai_generated',
                            aiProvider: item.aiProvider,
                            publicationStatus: item.publicationStatus,
                            generatedBy: item.generatedBy,
                          });
                          setStatusMsg(`Editing AI study guide for "${item.unitTitle}".`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-600"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await updateAIStudyContentStatus(
                            item.contentId,
                            item.publicationStatus === 'published' ? 'draft' : 'published',
                            profile.uid,
                            profile.email
                          );
                          await onRefresh();
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-600"
                      >
                        {item.publicationStatus === 'published' ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete AI study guide for ${item.unitTitle}`}
                        onClick={async () => {
                          await deleteAIStudyContent(item.contentId, profile.uid, profile.email);
                          await onRefresh();
                        }}
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 hover:text-slate-900 dark:text-slate-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
