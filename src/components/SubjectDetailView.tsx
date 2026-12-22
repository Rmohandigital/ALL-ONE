import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Calculator,
  CheckCircle2,
  Circle,
  ExternalLink,
  FileText,
  HelpCircle,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Send,
  Sparkles,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { MathText } from './MathText';
import { useTheme } from './ThemeProvider';
import { calculateProgressPercent } from '../utils/academicLogic';
import {
  askAITopicAnswer,
  generateUnitGuideForStudent,
  getCachedTopicAnswer,
  getCachedUnitGuide,
  type GeneratedStudyMaterialResponse,
  type TopicAnswerResponse,
} from '../services/syllabusApi';
import type {
  AIStudyContent,
  Branch,
  ImportantQuestion,
  QuestionBankEntry,
  QuestionPaper,
  StudyMaterial,
  Subject,
  Topic,
  TopicProgress,
  Unit,
} from '../types/academic';

type SubjectTab = 'syllabus' | 'ai-guide' | 'important-topics' | 'questions' | 'papers' | 'materials';
type AIPanelMode = 'closed' | 'compact' | 'minimized' | 'expanded';
type AIPanelTarget =
  | { kind: 'topic'; unit: Unit; topic: Topic }
  | { kind: 'unit'; unit: Unit };

interface AIMessageCard {
  id: string;
  kind: 'topic' | 'custom' | 'unit';
  subjectId: string;
  unitId: string;
  unitNumber: number;
  unitTitle: string;
  topicId?: string;
  topicTitle?: string;
  questionText?: string;
  loading: boolean;
  error?: string;
  topicData?: TopicAnswerResponse;
  unitData?: GeneratedStudyMaterialResponse;
}

interface SubjectDetailViewProps {
  subject: Subject;
  branch?: Branch;
  units: Unit[];
  topicsByUnit: Record<string, Topic[]>;
  materials: StudyMaterial[];
  questionPapers: QuestionPaper[];
  importantQuestions: ImportantQuestion[];
  aiStudyContents?: AIStudyContent[];
  questionBankEntries?: QuestionBankEntry[];
  progress: TopicProgress[];
  isBookmarked: boolean;
  loading: boolean;
  onBack: () => void;
  onToggleBookmark: (subject: Subject) => void;
  onToggleTopicComplete: (subject: Subject, unitId: string, topicId: string, nextCompleted: boolean) => void;
  onOpenMathAI?: (subject: Subject, question?: string) => void;
}

export function SubjectDetailView({
  subject,
  branch,
  units,
  topicsByUnit,
  materials,
  questionPapers,
  importantQuestions,
  aiStudyContents = [],
  questionBankEntries = [],
  progress,
  isBookmarked,
  loading,
  onBack,
  onToggleBookmark,
  onToggleTopicComplete,
  onOpenMathAI,
}: SubjectDetailViewProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<SubjectTab>('syllabus');
  const [selectedUnitId, setSelectedUnitId] = useState<string>('');
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});

  // Compact floating Ask AI panel state — MUST default to 'closed' (never auto-open full screen)
  const [aiPanelMode, setAiPanelMode] = useState<AIPanelMode>('closed');
  const [aiTarget, setAiTarget] = useState<AIPanelTarget | null>(null);
  const [aiInput, setAiInput] = useState('');
  const [aiMessages, setAiMessages] = useState<AIMessageCard[]>([]);
  const aiScrollRef = useRef<HTMLDivElement>(null);
  const aiInputRef = useRef<HTMLInputElement>(null);
  const messageSeqRef = useRef(0);

  // Unit guide generation state (independent from chat history)
  const [localUnitGuides, setLocalUnitGuides] = useState<Record<string, GeneratedStudyMaterialResponse>>({});
  const [unitGuideLoading, setUnitGuideLoading] = useState<Record<string, boolean>>({});
  const [unitGuideError, setUnitGuideError] = useState<Record<string, string>>({});

  // Reset AI target/context safely when switching to a different subject
  useEffect(() => {
    setAiTarget(null);
    setAiInput('');
    setAiMessages([]);
    setAiPanelMode('closed');
  }, [subject.subjectId]);

  const isUnitTab =
    activeTab === 'syllabus' ||
    activeTab === 'ai-guide' ||
    activeTab === 'important-topics' ||
    activeTab === 'questions';

  const isAllUnitsSelected = activeTab !== 'syllabus' && selectedUnitId === 'all';
  const currentUnitId =
    selectedUnitId && selectedUnitId !== 'all' && units.some((u) => u.unitId === selectedUnitId)
      ? selectedUnitId
      : units[0]?.unitId || '';
  const activeUnit = isAllUnitsSelected ? undefined : units.find((u) => u.unitId === currentUnitId);
  const activeTopics = currentUnitId ? topicsByUnit[currentUnitId] || [] : [];

  const allSubjectTopics = useMemo(
    () => units.flatMap((u) => (topicsByUnit[u.unitId] || []).map((t) => ({ unit: u, topic: t }))),
    [units, topicsByUnit]
  );
  const allImportantTopics = useMemo(
    () => allSubjectTopics.filter((item) => item.topic.isImportant),
    [allSubjectTopics]
  );
  const filteredImportantTopics = isAllUnitsSelected
    ? allImportantTopics
    : allImportantTopics.filter((item) => item.unit.unitId === currentUnitId);
  const filteredQuestionBank = isAllUnitsSelected
    ? questionBankEntries
    : questionBankEntries.filter((q) => q.unitId === currentUnitId);
  const filteredImportantQuestions = isAllUnitsSelected
    ? importantQuestions
    : importantQuestions.filter((q) => q.unitId === currentUnitId);

  const completedSet = useMemo(
    () =>
      new Set(
        progress
          .filter((p) => p.subjectId === subject.subjectId && p.completed)
          .map((p) => p.topicId)
      ),
    [progress, subject.subjectId]
  );
  const completedCount = allSubjectTopics.filter((item) => completedSet.has(item.topic.topicId)).length;
  const percent = calculateProgressPercent(completedCount, allSubjectTopics.length);

  const mergedUnitGuides: AIStudyContent[] = useMemo(() => {
    const existingIds = new Set(aiStudyContents.map((g) => g.unitId));
    const extras: AIStudyContent[] = [];
    for (const u of units) {
      const g = localUnitGuides[u.unitId] || getCachedUnitGuide(u.unitId);
      if (g && !existingIds.has(u.unitId)) {
        extras.push({
          contentId: `local-${u.unitId}`,
          programmeId: subject.programmeId,
          branchId: subject.branchId,
          subjectId: subject.subjectId,
          unitId: u.unitId,
          syllabusId: 'catalog',
          unitTitle: `Unit ${u.unitNumber}: ${u.title}`,
          simpleExplanation: g.simpleExplanation,
          detailedExplanation: g.detailedExplanation,
          importantExamTopics: g.importantExamTopics,
          revisionNotes: g.revisionNotes,
          shortAnswerQuestions: g.shortAnswerQuestions,
          longAnswerQuestions: g.longAnswerQuestions,
          practiceQuestions: g.practiceQuestions,
          sourceType: 'ai_generated',
          aiProvider: g.providerUsed,
          publicationStatus: 'published',
          generatedBy: 'student-on-demand',
        });
      }
    }
    return [...aiStudyContents, ...extras];
  }, [aiStudyContents, localUnitGuides, units, subject.programmeId, subject.branchId, subject.subjectId]);

  const filteredMergedGuides = isAllUnitsSelected
    ? mergedUnitGuides
    : mergedUnitGuides.filter((g) => g.unitId === currentUnitId);

  const formatElapsed = (ms?: number) => {
    if (ms === undefined) return '';
    if (ms === 0) return '0ms (cached)';
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  const nextMessageId = (prefix: string) => {
    messageSeqRef.current += 1;
    return `${prefix}-${subject.subjectId}-${messageSeqRef.current}-${Date.now()}`;
  };

  const scrollAIToBottom = () => {
    requestAnimationFrame(() => {
      const el = aiScrollRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    });
  };

  const openFloatingPanel = () => {
    setAiPanelMode((prev) => (prev === 'expanded' ? 'expanded' : 'compact'));
    requestAnimationFrame(() => aiInputRef.current?.focus());
  };

  const openTopicInAIPanel = async (unit: Unit, topic: Topic) => {
    setAiTarget({ kind: 'topic', unit, topic });
    openFloatingPanel();

    const tid = topic.topicId;
    const existing = aiMessages.find((m) => m.kind === 'topic' && m.topicId === tid && !m.error);
    if (existing) {
      requestAnimationFrame(() => {
        const node = document.getElementById(`ai-card-${existing.id}`);
        node?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      return;
    }

    const cached = getCachedTopicAnswer(tid);
    const cardId = nextMessageId('topic');
    if (cached) {
      setAiMessages((prev) => [
        ...prev,
        {
          id: cardId,
          kind: 'topic',
          subjectId: subject.subjectId,
          unitId: unit.unitId,
          unitNumber: unit.unitNumber,
          unitTitle: unit.title,
          topicId: tid,
          topicTitle: topic.title,
          loading: false,
          topicData: { ...cached, elapsedMs: 0 },
        },
      ]);
      scrollAIToBottom();
      return;
    }

    setAiMessages((prev) => [
      ...prev,
      {
        id: cardId,
        kind: 'topic',
        subjectId: subject.subjectId,
        unitId: unit.unitId,
        unitNumber: unit.unitNumber,
        unitTitle: unit.title,
        topicId: tid,
        topicTitle: topic.title,
        loading: true,
      },
    ]);
    scrollAIToBottom();

    try {
      const answer = await askAITopicAnswer({
        topicId: tid,
        programmeName: subject.programmeId === 'btech' ? 'B.Tech (JNTUH)' : 'Degree (Osmania CBCS)',
        subjectName: subject.name,
        subjectCode: subject.code,
        unitNumber: unit.unitNumber,
        unitTitle: unit.title,
        topicTitle: topic.title,
        topicContent: topic.content,
        subtopics: topic.subtopics,
      });
      setAiMessages((prev) =>
        prev.map((m) => (m.id === cardId ? { ...m, loading: false, topicData: answer } : m))
      );
      scrollAIToBottom();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not fetch AI answer. Please try again.';
      setAiMessages((prev) =>
        prev.map((m) => (m.id === cardId ? { ...m, loading: false, error: message } : m))
      );
      scrollAIToBottom();
    }
  };

  const askCustomAIQuestion = async (customText?: string) => {
    const q = (customText ?? aiInput).trim();
    if (!q) return;
    if (customText === undefined) setAiInput('');

    const targetUnit = aiTarget?.unit || activeUnit || units[0];
    if (!targetUnit) return;
    const targetTopic: Topic =
      aiTarget?.kind === 'topic' && aiTarget.unit.unitId === targetUnit.unitId
        ? aiTarget.topic
        : (topicsByUnit[targetUnit.unitId] || [])[0] || {
            topicId: `${targetUnit.unitId}-general`,
            subjectId: subject.subjectId,
            unitId: targetUnit.unitId,
            programmeId: subject.programmeId,
            title: targetUnit.title,
            content: targetUnit.syllabusSummary,
            isImportant: false,
            orderIndex: 0,
          };

    setAiTarget({ kind: 'topic', unit: targetUnit, topic: targetTopic });
    openFloatingPanel();

    const cardId = nextMessageId('custom');
    setAiMessages((prev) => [
      ...prev,
      {
        id: cardId,
        kind: 'custom',
        subjectId: subject.subjectId,
        unitId: targetUnit.unitId,
        unitNumber: targetUnit.unitNumber,
        unitTitle: targetUnit.title,
        topicId: targetTopic.topicId,
        topicTitle: targetTopic.title,
        questionText: q,
        loading: true,
      },
    ]);
    scrollAIToBottom();

    try {
      const answer = await askAITopicAnswer({
        topicId: targetTopic.topicId,
        programmeName: subject.programmeId === 'btech' ? 'B.Tech (JNTUH)' : 'Degree (Osmania CBCS)',
        subjectName: subject.name,
        subjectCode: subject.code,
        unitNumber: targetUnit.unitNumber,
        unitTitle: targetUnit.title,
        topicTitle: targetTopic.title,
        topicContent: targetTopic.content,
        subtopics: targetTopic.subtopics,
        question: q,
      });
      setAiMessages((prev) =>
        prev.map((m) => (m.id === cardId ? { ...m, loading: false, topicData: answer } : m))
      );
      scrollAIToBottom();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not answer your question right now.';
      setAiMessages((prev) =>
        prev.map((m) => (m.id === cardId ? { ...m, loading: false, error: message } : m))
      );
      scrollAIToBottom();
    }
  };

  const handleGenerateUnitGuide = async (unit: Unit) => {
    setAiTarget({ kind: 'unit', unit });
    openFloatingPanel();

    const uid = unit.unitId;
    setUnitGuideError((prev) => ({ ...prev, [uid]: '' }));
    const cached = getCachedUnitGuide(uid);
    const cardId = nextMessageId('unit');

    if (cached) {
      setLocalUnitGuides((prev) => ({ ...prev, [uid]: { ...cached, elapsedMs: 0 } }));
      setAiMessages((prev) => [
        ...prev,
        {
          id: cardId,
          kind: 'unit',
          subjectId: subject.subjectId,
          unitId: uid,
          unitNumber: unit.unitNumber,
          unitTitle: unit.title,
          loading: false,
          unitData: { ...cached, elapsedMs: 0 },
        },
      ]);
      scrollAIToBottom();
      return;
    }

    setUnitGuideLoading((prev) => ({ ...prev, [uid]: true }));
    setAiMessages((prev) => [
      ...prev,
      {
        id: cardId,
        kind: 'unit',
        subjectId: subject.subjectId,
        unitId: uid,
        unitNumber: unit.unitNumber,
        unitTitle: unit.title,
        loading: true,
      },
    ]);
    scrollAIToBottom();

    try {
      const topics = topicsByUnit[uid] || [];
      const generated = await generateUnitGuideForStudent({
        unitId: uid,
        programmeName: subject.programmeId === 'btech' ? 'B.Tech (JNTUH)' : 'Degree (Osmania CBCS)',
        subjectName: subject.name,
        subjectCode: subject.code,
        regulation: subject.regulation,
        unitNumber: unit.unitNumber,
        unitTitle: unit.title,
        syllabusSummary: unit.syllabusSummary,
        topics: topics.map((t) => ({
          title: t.title,
          content: t.content,
          subtopics: t.subtopics,
        })),
      });
      setLocalUnitGuides((prev) => ({ ...prev, [uid]: generated }));
      setAiMessages((prev) =>
        prev.map((m) => (m.id === cardId ? { ...m, loading: false, unitData: generated } : m))
      );
      scrollAIToBottom();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not generate AI unit guide.';
      setUnitGuideError((prev) => ({ ...prev, [uid]: msg }));
      setAiMessages((prev) =>
        prev.map((m) => (m.id === cardId ? { ...m, loading: false, error: msg } : m))
      );
      scrollAIToBottom();
    } finally {
      setUnitGuideLoading((prev) => ({ ...prev, [uid]: false }));
    }
  };

  const anyAIMessageLoading = aiMessages.some((m) => m.loading);
  const currentAIContextLabel =
    aiTarget?.kind === 'topic'
      ? `Unit ${aiTarget.unit.unitNumber} · ${aiTarget.topic.title}`
      : aiTarget?.kind === 'unit'
        ? `Unit ${aiTarget.unit.unitNumber}: ${aiTarget.unit.title}`
        : activeUnit
          ? `Unit ${activeUnit.unitNumber}: ${activeUnit.title}`
          : subject.name;

  const tabs: { id: SubjectTab; label: string; count?: number }[] = [
    { id: 'syllabus', label: 'Units & Syllabus', count: units.length },
    { id: 'ai-guide', label: 'AI Study Guide', count: mergedUnitGuides.length },
    { id: 'important-topics', label: 'Important Topics', count: allImportantTopics.length },
    { id: 'questions', label: 'Questions', count: importantQuestions.length + questionBankEntries.length },
    { id: 'papers', label: 'Question Papers', count: questionPapers.length },
    { id: 'materials', label: 'Study Materials', count: materials.length },
  ];

  const isAIPanelOpen = aiPanelMode === 'compact' || aiPanelMode === 'expanded';
  const showAIPanel = aiPanelMode !== 'closed';
  const showContentPane = true;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Full-Screen Top Header Bar */}
      <header className="shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 px-3 sm:px-5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Subjects</span>
            </button>

            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {subject.programmeId === 'btech' ? 'B.Tech' : 'Degree'} · {subject.regulation} ·{' '}
                {subject.code} · {subject.semesterLabel} · {branch?.code || subject.branchId}
              </p>
              <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                {subject.name}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Compact Progress Meter */}
            <div className="hidden xl:flex items-center gap-2.5 pr-2">
              <div className="w-28 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full transition-all duration-300"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                {percent}% ({completedCount}/{allSubjectTopics.length})
              </span>
            </div>

            {/* Theme Quick Toggle (Light <-> Grey Dark) */}
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to grey dark theme'}
              title={resolvedTheme === 'dark' ? 'Light theme' : 'Dark grey theme'}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
            >
              {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => onToggleBookmark(subject)}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark subject'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                isBookmarked
                  ? 'bg-blue-600 hover:bg-blue-700 text-white'
                  : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100'
              }`}
            >
              {isBookmarked ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isBookmarked ? 'Saved' : 'Save'}</span>
            </button>

            {onOpenMathAI && /math|calculus|algebra|matrix|matrices|differential|probability|stat|discrete|vector|numerical|complex|m1|m2|m3|m4|cos|p&s|mfcs|la&c/i.test(`${subject.name} ${subject.code}`) && (
              <button
                type="button"
                onClick={() => onOpenMathAI(subject)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Math AI</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setAiPanelMode((m) => (m === 'closed' || m === 'minimized' ? 'compact' : 'closed'))
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                isAIPanelOpen
                  ? 'bg-blue-700 hover:bg-blue-800 text-white'
                  : 'bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isAIPanelOpen ? 'Hide AI' : 'Ask AI'}</span>
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div
          className="mt-2 -mb-2.5 flex items-center gap-1 overflow-x-auto"
          role="tablist"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 text-xs font-medium rounded-t-lg whitespace-nowrap transition-colors border-b-2 ${
                  active
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
                {tab.count !== undefined ? ` (${tab.count})` : ''}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Full-Screen Workspace Body */}
      {loading ? (
        <div className="flex-1 p-6">
          <div className="h-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 animate-pulse" />
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left-Side Full-Height Units Sidebar (Desktop) */}
          {isUnitTab && (
            <aside
              className="hidden lg:flex lg:flex-col w-64 xl:w-72 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 h-full overflow-hidden"
              aria-label="Unit navigation"
            >
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 shrink-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Units ({units.length})
                </p>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
                {units.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 p-2">
                    No units published yet.
                  </p>
                ) : (
                  <>
                    {activeTab !== 'syllabus' && (
                      <button
                        type="button"
                        onClick={() => setSelectedUnitId('all')}
                        className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors ${
                          isAllUnitsSelected
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:border-blue-500'
                        }`}
                      >
                        <p className={`text-[11px] tabular-nums ${isAllUnitsSelected ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
                          Overview
                        </p>
                        <p className="mt-0.5 text-xs font-semibold">All Units ({units.length})</p>
                      </button>
                    )}
                    {units.map((unit) => {
                      const unitTopics = topicsByUnit[unit.unitId] || [];
                      const unitDone = unitTopics.filter((t) => completedSet.has(t.topicId)).length;
                      const selected = !isAllUnitsSelected && unit.unitId === currentUnitId;
                      return (
                        <button
                          key={unit.unitId}
                          type="button"
                          onClick={() => setSelectedUnitId(unit.unitId)}
                          className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors ${
                            selected
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:border-blue-500'
                          }`}
                        >
                          <p
                            className={`text-[11px] tabular-nums ${
                              selected ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Unit {unit.unitNumber} · {unitDone}/{unitTopics.length} done
                          </p>
                          <p className="mt-0.5 text-xs font-semibold leading-snug break-words">
                            {unit.title}
                          </p>
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            </aside>
          )}

          {/* Split Area: Content Half (Left) + AI Tutor Half (Right) */}
          <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden relative">
            {/* Content Scrollable Pane — ALWAYS full width so subject & unit stay visible underneath floating Ask AI */}
            {showContentPane && (
              <div className="min-w-0 w-full h-full overflow-y-auto p-4 sm:p-5 pb-24 space-y-4">
                {/* Mobile Unit Selector Pills */}
                {isUnitTab && units.length > 0 && (
                  <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1">
                    {units.map((u) => {
                      const selected = !isAllUnitsSelected && u.unitId === currentUnitId;
                      return (
                        <button
                          key={u.unitId}
                          type="button"
                          onClick={() => setSelectedUnitId(u.unitId)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border ${
                            selected
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          Unit {u.unitNumber}: {u.title}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Tab 1: Units & Syllabus */}
                {activeTab === 'syllabus' && (
                  units.length === 0 ? (
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-10 text-center">
                      <BookOpen className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        No units have been added to this subject yet.
                      </p>
                    </div>
                  ) : activeUnit ? (
                    <div className="space-y-4">
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                              Unit {activeUnit.unitNumber}
                              {activeUnit.sourcePage ? ` · Page ${activeUnit.sourcePage}` : ''}
                            </p>
                            <h2 className="mt-0.5 text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                              {activeUnit.title}
                            </h2>
                          </div>
                          <button
                            type="button"
                            disabled={Boolean(unitGuideLoading[activeUnit.unitId])}
                            onClick={() => handleGenerateUnitGuide(activeUnit)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-xs font-medium whitespace-nowrap shrink-0"
                          >
                            {unitGuideLoading[activeUnit.unitId] ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" />
                            )}
                            <span>Full Unit AI Guide</span>
                          </button>
                        </div>
                        <MathText
                          text={activeUnit.syllabusSummary}
                          className="text-sm text-slate-600 dark:text-slate-300"
                        />
                        {activeUnit.learningObjectives && activeUnit.learningObjectives.length > 0 && (
                          <div className="rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
                              Learning Objectives
                            </p>
                            <ul className="list-disc pl-4 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                              {activeUnit.learningObjectives.map((obj, idx) => (
                                <li key={idx}>{obj}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      <div className="space-y-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
                          Topics ({activeTopics.length}) — Click AI Answer to open the floating Ask AI assistant
                        </p>
                        {activeTopics.map((topic) => {
                          const done = completedSet.has(topic.topicId);
                          const isSelectedInAI =
                            aiTarget?.kind === 'topic' && aiTarget.topic.topicId === topic.topicId && showAIPanel;
                          const isCached = Boolean(getCachedTopicAnswer(topic.topicId));
                          return (
                            <div
                              key={topic.topicId}
                              className={`rounded-xl border bg-white dark:bg-slate-900 p-4 shadow-sm transition-colors ${
                                isSelectedInAI
                                  ? 'border-blue-600 ring-1 ring-blue-600/30'
                                  : 'border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                                      {topic.title}
                                    </h3>
                                    {topic.isImportant && (
                                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                                        · Important
                                      </span>
                                    )}
                                  </div>
                                  <MathText
                                    text={topic.content}
                                    className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300"
                                  />
                                  {topic.subtopics && topic.subtopics.length > 0 && (
                                    <ul className="mt-2 list-disc pl-4 text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                                      {topic.subtopics.map((st, sIdx) => (
                                        <li key={sIdx}>{st}</li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                                <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openTopicInAIPanel(activeUnit, topic)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
                                  >
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>{isCached ? 'View AI Answer' : 'AI Answer'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onToggleTopicComplete(subject, activeUnit.unitId, topic.topicId, !done)
                                    }
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                                      done
                                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                                        : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-600'
                                    }`}
                                  >
                                    {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
                                    <span>{done ? 'Done' : 'Mark Done'}</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null
                )}

                {/* Tab 2: AI Study Guide */}
                {activeTab === 'ai-guide' && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-slate-700 dark:text-slate-300">
                        <strong>Instant AI Study Guides:</strong> Generate complete unit notes, verified math solutions, and exam Q&A inside the floating Ask AI panel.
                      </p>
                      {activeUnit && (
                        <button
                          type="button"
                          disabled={Boolean(unitGuideLoading[activeUnit.unitId])}
                          onClick={() => handleGenerateUnitGuide(activeUnit)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-xs font-medium whitespace-nowrap shrink-0"
                        >
                          {unitGuideLoading[activeUnit.unitId] ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {unitGuideLoading[activeUnit.unitId]
                              ? 'Generating...'
                              : getCachedUnitGuide(activeUnit.unitId)
                                ? `Open Unit ${activeUnit.unitNumber} Guide`
                                : `Generate Unit ${activeUnit.unitNumber} Guide`}
                          </span>
                        </button>
                      )}
                    </div>

                    {filteredMergedGuides.length === 0 ? (
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-10 text-center space-y-3">
                        <BookOpen className="w-8 h-8 text-blue-600 mx-auto" />
                        <p className="text-sm font-semibold">
                          {isAllUnitsSelected
                            ? 'Select a unit on the left to generate a study guide'
                            : `No AI study guide generated yet for Unit ${activeUnit?.unitNumber ?? ''}`}
                        </p>
                        {activeUnit && (
                          <button
                            type="button"
                            onClick={() => handleGenerateUnitGuide(activeUnit)}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Generate Unit {activeUnit.unitNumber} AI Guide</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      filteredMergedGuides.map((guide) => (
                        <article
                          key={guide.contentId}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-4"
                        >
                          <div className="border-b border-slate-200 dark:border-slate-700 pb-2.5">
                            <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                              AI-Generated Study Guide · {guide.aiProvider.toUpperCase()}
                            </p>
                            <h3 className="text-base font-bold mt-0.5">{guide.unitTitle}</h3>
                          </div>
                          {guide.simpleExplanation && (
                            <div>
                              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                                Simple Explanation
                              </h4>
                              <MathText text={guide.simpleExplanation} className="text-sm text-slate-700 dark:text-slate-200" />
                            </div>
                          )}
                          {guide.detailedExplanation && (
                            <div>
                              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                                Detailed Explanation
                              </h4>
                              <MathText text={guide.detailedExplanation} className="text-sm text-slate-700 dark:text-slate-200" />
                            </div>
                          )}
                          {guide.revisionNotes && (
                            <div className="rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3.5">
                              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                                Revision Notes
                              </h4>
                              <MathText text={guide.revisionNotes} className="text-xs sm:text-sm text-slate-700 dark:text-slate-200" />
                            </div>
                          )}
                          {guide.shortAnswerQuestions.length > 0 && (
                            <div className="space-y-2">
                              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Short Q&A
                              </h4>
                              {guide.shortAnswerQuestions.map((q, idx) => (
                                <div key={idx} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3">
                                  <MathText text={`**${idx + 1}. ${q.question}** (${q.marks}M)`} className="text-xs font-medium" />
                                  <MathText text={q.answer} className="mt-1 text-xs text-slate-600 dark:text-slate-300" />
                                </div>
                              ))}
                            </div>
                          )}
                          {guide.longAnswerQuestions.length > 0 && (
                            <div className="space-y-2">
                              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Long Q&A
                              </h4>
                              {guide.longAnswerQuestions.map((q, idx) => (
                                <div key={idx} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3">
                                  <MathText text={`**${idx + 1}. ${q.question}** (${q.marks}M)`} className="text-xs font-medium" />
                                  <MathText text={q.answerOutline} className="mt-1 text-xs text-slate-600 dark:text-slate-300" />
                                </div>
                              ))}
                            </div>
                          )}
                        </article>
                      ))
                    )}
                  </div>
                )}

                {/* Tab 3: Important Topics */}
                {activeTab === 'important-topics' && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm">
                    {filteredImportantTopics.length === 0 ? (
                      <div className="text-center py-8">
                        <Star className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          No important topics flagged for this selection.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-slate-700">
                        {filteredImportantTopics.map(({ unit, topic }) => {
                          const done = completedSet.has(topic.topicId);
                          return (
                            <div key={`${unit.unitId}-${topic.topicId}`} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  Unit {unit.unitNumber}: {unit.title}
                                </p>
                                <h3 className="mt-0.5 text-sm font-semibold">{topic.title}</h3>
                                <MathText text={topic.content} className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300" />
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openTopicInAIPanel(unit, topic)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  <span>AI Answer</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onToggleTopicComplete(subject, unit.unitId, topic.topicId, !done)}
                                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                                    done
                                      ? 'bg-blue-600 text-white'
                                      : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
                                  <span>{done ? 'Done' : 'Mark'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 4: Questions */}
                {activeTab === 'questions' && (
                  <div className="space-y-4">
                    {filteredQuestionBank.length > 0 && (
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm">
                        <h3 className="text-sm font-semibold mb-3">
                          Question Bank ({filteredQuestionBank.length})
                        </h3>
                        <div className="divide-y divide-slate-200 dark:divide-slate-700">
                          {filteredQuestionBank.map((qb, idx) => (
                            <div key={qb.questionBankId} className="py-3">
                              <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium tabular-nums">
                                Q{idx + 1} · {qb.marks}M · {qb.difficulty}
                              </p>
                              <MathText text={qb.question} className="mt-1 text-sm font-medium" />
                              {qb.answerOutline && (
                                <MathText text={qb.answerOutline} className="mt-1 text-xs text-slate-600 dark:text-slate-300" />
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm">
                      {filteredImportantQuestions.length === 0 && filteredQuestionBank.length === 0 ? (
                        <div className="text-center py-8">
                          <HelpCircle className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                          <p className="text-sm text-slate-600 dark:text-slate-300">
                            Click Ask AI in the bottom-right corner to generate exam questions and solved math problems anytime.
                          </p>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-200 dark:divide-slate-700">
                          {filteredImportantQuestions.map((iq, idx) => {
                            const revealed = Boolean(revealedAnswers[iq.questionId]);
                            return (
                              <div key={iq.questionId} className="py-3.5">
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  Q{idx + 1} · {iq.marks} marks · {iq.difficulty}
                                </p>
                                <MathText text={iq.question} className="mt-1 text-sm font-medium" />
                                {iq.answerHint && (
                                  <div className="mt-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRevealedAnswers((prev) => ({
                                          ...prev,
                                          [iq.questionId]: !revealed,
                                        }))
                                      }
                                      className="text-xs font-medium text-blue-600 dark:text-blue-400"
                                    >
                                      {revealed ? 'Hide answer outline' : 'Show answer outline'}
                                    </button>
                                    {revealed && (
                                      <div className="mt-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                        <MathText text={iq.answerHint} className="text-xs sm:text-sm" />
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Tab 5: Question Papers */}
                {activeTab === 'papers' && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm">
                    {questionPapers.length === 0 ? (
                      <div className="text-center py-8">
                        <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          No previous question papers attached yet.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-slate-700">
                        {questionPapers.map((paper) => (
                          <div key={paper.paperId} className="py-3.5 flex items-center justify-between gap-3">
                            <div>
                              <h3 className="text-sm font-semibold">{paper.title}</h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                                {paper.examYear} · {paper.examType}
                              </p>
                            </div>
                            {paper.url && (
                              <a
                                href={paper.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                              >
                                <span>Open</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab 6: Study Materials */}
                {activeTab === 'materials' && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm">
                    {materials.length === 0 ? (
                      <div className="text-center py-8">
                        <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          No extra study materials attached yet.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-slate-700">
                        {materials.map((mat) => (
                          <div key={mat.materialId} className="py-3.5 flex items-center justify-between gap-3">
                            <div>
                              <h3 className="text-sm font-semibold">{mat.title}</h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400">{mat.description}</p>
                            </div>
                            {mat.url && (
                              <a
                                href={mat.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                              >
                                <span>Open</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Floating Ask AI Launcher (when closed) */}
            {!showAIPanel && (
              <button
                type="button"
                onClick={openFloatingPanel}
                aria-label="Open Ask AI assistant"
                className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-sm font-semibold shadow-lg transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>Ask AI</span>
              </button>
            )}

            {/* Minimized Ask AI Bar */}
            {aiPanelMode === 'minimized' && (
              <div
                role="region"
                aria-label="Minimized Ask AI assistant"
                className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 shadow-xl max-w-[calc(100vw-2rem)]"
              >
                <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                <button
                  type="button"
                  onClick={openFloatingPanel}
                  className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[200px] text-left"
                >
                  Ask AI · {currentAIContextLabel}
                </button>
                <button
                  type="button"
                  onClick={openFloatingPanel}
                  aria-label="Restore Ask AI panel"
                  title="Restore Ask AI"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setAiPanelMode('closed')}
                  aria-label="Close Ask AI panel"
                  title="Close Ask AI"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Compact Floating Ask AI Assistant Panel (never auto-opens full screen) */}
            {isAIPanelOpen && (
              <section
                aria-label="Ask AI Assistant"
                className={`fixed z-50 flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden ${
                  aiPanelMode === 'expanded'
                    ? 'inset-3 sm:inset-6'
                    : 'inset-x-2 bottom-2 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[400px] sm:max-w-[calc(100vw-2rem)] h-[min(560px,82dvh)] sm:h-[min(580px,calc(100dvh-5rem))] max-h-[82dvh] sm:max-h-[600px]'
                }`}
              >
                {/* Header */}
                <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Ask AI · {subject.code || subject.name}</span>
                    </p>
                    <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {currentAIContextLabel}
                    </h2>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {aiMessages.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAiMessages([])}
                        aria-label="Clear conversation"
                        title="Clear conversation"
                        className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAiPanelMode('minimized')}
                      aria-label="Minimize AI panel"
                      title="Minimize"
                      className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiPanelMode((m) => (m === 'expanded' ? 'compact' : 'expanded'))}
                      aria-label={aiPanelMode === 'expanded' ? 'Restore compact size' : 'Expand AI panel'}
                      title={aiPanelMode === 'expanded' ? 'Compact size' : 'Expand'}
                      className="hidden sm:inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                    >
                      {aiPanelMode === 'expanded' ? (
                        <Minimize2 className="w-3.5 h-3.5" />
                      ) : (
                        <Maximize2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiPanelMode('closed')}
                      aria-label="Close AI panel"
                      title="Close"
                      className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Scrollable Independent Message / Answer Cards */}
                <div ref={aiScrollRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3.5 space-y-4">
                  {aiMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center py-6 px-3 space-y-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center">
                        <Sparkles className="w-5 h-5" />
                      </div>
                      <div className="space-y-1 max-w-xs">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          ALL ONE Study Assistant
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          Ask a doubt or paste any maths problem for step-by-step LaTeX solutions tied to{' '}
                          <strong>{currentAIContextLabel}</strong>.
                        </p>
                      </div>
                      <div className="flex flex-wrap justify-center gap-1.5 max-w-sm">
                        {[
                          'Explain this unit simply',
                          'Solve a sample exam problem',
                          'List key formulas',
                        ].map((promptText) => (
                          <button
                            key={promptText}
                            type="button"
                            onClick={() => askCustomAIQuestion(promptText)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 hover:border-blue-600 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                          >
                            {promptText}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    aiMessages.map((msg) => (
                      <article
                        key={msg.id}
                        id={`ai-card-${msg.id}`}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 overflow-hidden"
                      >
                        {/* Independent Question / Context Header */}
                        <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400 truncate">
                              Unit {msg.unitNumber}
                              {msg.topicTitle ? ` · ${msg.topicTitle}` : ` · ${msg.unitTitle}`}
                            </p>
                            {msg.questionText && (
                              <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100 break-words">
                                {msg.questionText}
                              </p>
                            )}
                          </div>
                          {(msg.topicData || msg.unitData) && (
                            <span className="text-[10px] uppercase font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                              {(msg.topicData?.providerUsed || msg.unitData?.providerUsed)}
                              {(msg.topicData?.elapsedMs ?? msg.unitData?.elapsedMs) !== undefined
                                ? ` · ${formatElapsed(msg.topicData?.elapsedMs ?? msg.unitData?.elapsedMs)}`
                                : ''}
                            </span>
                          )}
                        </div>

                        <div className="p-3 space-y-3 min-w-0 overflow-x-hidden">
                          {msg.loading && (
                            <div className="flex items-center gap-2.5 py-2">
                              <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                              <p className="text-xs text-slate-700 dark:text-slate-200">
                                Preparing step-by-step solution...
                              </p>
                            </div>
                          )}

                          {!msg.loading && msg.error && (
                            <div className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-2.5 text-xs text-slate-800 dark:text-slate-200 break-words">
                              {msg.error}
                            </div>
                          )}

                          {!msg.loading && msg.topicData && (
                            <div className="space-y-3">
                              {msg.kind === 'custom' && msg.topicData.directAnswer && (
                                <div className="rounded-lg border border-blue-200 dark:border-blue-700 bg-blue-50/70 dark:bg-slate-900 p-3 space-y-1">
                                  <MathText
                                    text={msg.topicData.directAnswer}
                                    className="text-xs sm:text-sm text-slate-900 dark:text-slate-100"
                                  />
                                </div>
                              )}

                              {msg.topicData.simpleExplanation && (
                                <div className="space-y-1">
                                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    Simple Explanation
                                  </h3>
                                  <MathText
                                    text={msg.topicData.simpleExplanation}
                                    className="text-xs sm:text-sm text-slate-800 dark:text-slate-200"
                                  />
                                </div>
                              )}

                              {msg.topicData.detailedAnswer && (
                                <div className="space-y-1">
                                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    Detailed Answer
                                  </h3>
                                  <MathText
                                    text={msg.topicData.detailedAnswer}
                                    className="text-xs sm:text-sm text-slate-800 dark:text-slate-200"
                                  />
                                </div>
                              )}

                              {msg.topicData.keyPoints.length > 0 && (
                                <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-2.5">
                                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                                    Key Formulae & Points
                                  </h3>
                                  <ul className="space-y-1 text-xs text-slate-800 dark:text-slate-200 list-disc pl-4">
                                    {msg.topicData.keyPoints.map((kp, idx) => (
                                      <li key={idx}>
                                        <MathText text={kp} />
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {msg.topicData.shortQA.length > 0 && (
                                <div className="space-y-2">
                                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    Short Q&A
                                  </h3>
                                  {msg.topicData.shortQA.map((qa, idx) => (
                                    <div
                                      key={idx}
                                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 space-y-1"
                                    >
                                      <MathText text={`**Q${idx + 1}. ${qa.question}** (${qa.marks}M)`} className="text-xs" />
                                      <MathText text={qa.answer} className="text-xs text-slate-700 dark:text-slate-300" />
                                    </div>
                                  ))}
                                </div>
                              )}

                              {msg.topicData.longQA.length > 0 && (
                                <div className="space-y-2">
                                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                    Long Q&A
                                  </h3>
                                  {msg.topicData.longQA.map((qa, idx) => (
                                    <div
                                      key={idx}
                                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 space-y-1"
                                    >
                                      <MathText text={`**Q${idx + 1}. ${qa.question}** (${qa.marks}M)`} className="text-xs" />
                                      <MathText text={qa.answerOutline} className="text-xs text-slate-700 dark:text-slate-300" />
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {!msg.loading && msg.unitData && (
                            <div className="space-y-3">
                              {msg.unitData.simpleExplanation && (
                                <div>
                                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                                    Simple Overview
                                  </h3>
                                  <MathText text={msg.unitData.simpleExplanation} className="text-xs sm:text-sm" />
                                </div>
                              )}
                              {msg.unitData.detailedExplanation && (
                                <div>
                                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                                    Detailed Notes
                                  </h3>
                                  <MathText text={msg.unitData.detailedExplanation} className="text-xs sm:text-sm" />
                                </div>
                              )}
                              {msg.unitData.revisionNotes && (
                                <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-2.5">
                                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                                    Revision Notes
                                  </h3>
                                  <MathText text={msg.unitData.revisionNotes} className="text-xs" />
                                </div>
                              )}
                              {msg.unitData.shortAnswerQuestions.map((qa, idx) => (
                                <div
                                  key={`us-${idx}`}
                                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 space-y-1"
                                >
                                  <MathText text={`**Q${idx + 1}. ${qa.question}** (${qa.marks}M)`} className="text-xs" />
                                  <MathText text={qa.answer} className="text-xs text-slate-700 dark:text-slate-300" />
                                </div>
                              ))}
                              {msg.unitData.longAnswerQuestions.map((qa, idx) => (
                                <div
                                  key={`ul-${idx}`}
                                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 space-y-1"
                                >
                                  <MathText text={`**L${idx + 1}. ${qa.question}** (${qa.marks}M)`} className="text-xs" />
                                  <MathText text={qa.answerOutline} className="text-xs text-slate-700 dark:text-slate-300" />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </article>
                    ))
                  )}
                </div>

                {/* Pinned Input Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    askCustomAIQuestion();
                  }}
                  className="shrink-0 p-3 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center gap-2"
                >
                  <input
                    ref={aiInputRef}
                    type="text"
                    value={aiInput}
                    onChange={(e) => setAiInput(e.target.value)}
                    placeholder="Ask a doubt or paste a maths problem..."
                    disabled={anyAIMessageLoading}
                    className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                  <button
                    type="submit"
                    disabled={anyAIMessageLoading || !aiInput.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-xs sm:text-sm font-medium whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </form>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
