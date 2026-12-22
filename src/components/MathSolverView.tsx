import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  FileUp,
  History,
  ImageUp,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { MathText } from './MathText';
import {
  extractMathPdfWithAI,
  recognizeMathImageWithAI,
  solveMathProblemWithAI,
  type MathPdfExtractionResult,
} from '../services/syllabusApi';
import {
  deleteMathHistory,
  fetchMathHistory,
  saveMathHistory,
} from '../firebase/mathHistoryDb';
import type {
  MathDifficultyMode,
  MathHistoryRecord,
  MathSolutionPayload,
  MathSolutionStep,
  ProgrammeId,
  Subject,
  Topic,
} from '../types/academic';

interface MathSolverViewProps {
  uid: string;
  activeProgramme: ProgrammeId;
  subjects: Subject[];
  topicsBySubject: Record<string, Topic[]>;
  initialSubjectId?: string;
  initialQuestion?: string;
  onConsumeInitial?: () => void;
}

interface ConversationTurn {
  id: string;
  question: string;
  isFollowUp: boolean;
  solution: MathSolutionPayload;
}

const MATH_SUBJECT_REGEX =
  /math|calculus|algebra|matrix|matrices|differential|probability|stat|discrete|vector|numerical|complex|engineering m|m1|m2|m3|m4|cos|p&s|mfcs|la&c/i;

const QUICK_EXAMPLES: { label: string; category: string; question: string }[] = [
  { label: 'Linear Eq', category: 'Algebra', question: 'Solve 2x + 5 = 15' },
  { label: 'Quadratic', category: 'Algebra', question: 'Solve x^2 - 5x + 6 = 0' },
  { label: 'Matrix', category: 'Linear Algebra', question: 'Find determinant, trace and eigenvalues of [[2, 1], [1, 2]]' },
  { label: 'Derivative', category: 'Differentiation', question: 'd/dx (x^3 + 2x^2 - 5x + 4)' },
  { label: 'Integral', category: 'Integration', question: 'integrate x^2 from 0 to 3' },
  { label: 'ODE', category: 'Differential Eq', question: "Solve the first-order ODE dy/dx + 2y = e^(-x) with y(0) = 1" },
  { label: 'Probability', category: 'Probability', question: 'Two fair dice are thrown. Find the probability that the sum is 8.' },
  { label: 'Statistics', category: 'Statistics', question: 'Find the mean, variance, and standard deviation of the data: 4, 8, 6, 5, 3, 4.' },
  { label: 'Trig Identity', category: 'Trigonometry', question: 'Prove that (sin x + cos x)^2 = 1 + sin(2x)' },
  { label: 'Eng. Math', category: 'Engineering Math', question: 'Find the Laplace transform of f(t) = t^2 + 3e^(2t) - 5sin(4t)' },
];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPlainSolutionText(question: string, sol: MathSolutionPayload): string {
  const lines: string[] = [
    'ALL ONE Mathematics AI — Step-by-Step Solution',
    `Mode: ${sol.mode.toUpperCase()} | Category: ${sol.topicCategory}`,
    `Question: ${question}`,
    '',
    'Step 1: Understand the Question',
    `Given: ${sol.step1Understand.given.join('; ') || 'See question statement'}`,
    `Required: ${sol.step1Understand.required}`,
    sol.step1Understand.concepts.length ? `Concepts: ${sol.step1Understand.concepts.join(', ')}` : '',
    '',
    'Step 2: Identify the Formula',
    sol.step2Formula.formulaLatex,
    `Why: ${sol.step2Formula.whyUsed}`,
    '',
    'Step 3: Substitute the Values',
    sol.step3Substitution.substitutedLatex,
    sol.step3Substitution.explanation,
    '',
    'Step 4: Solve Step by Step',
    ...sol.step4Steps.flatMap((s) => [
      `Step ${s.stepNumber}: ${s.title}`,
      `  Equation: ${s.equationLatex}`,
      `  Operation: ${s.operation}`,
      `  Why: ${s.why}`,
      `  Result: ${s.resultLatex}`,
    ]),
    '',
    'Step 5: Final Answer',
    `${sol.step5FinalAnswer.plainText}${sol.step5FinalAnswer.units ? ` ${sol.step5FinalAnswer.units}` : ''}`,
    sol.step5FinalAnswer.domainOrRestrictions
      ? `Domain / Restrictions: ${sol.step5FinalAnswer.domainOrRestrictions}`
      : '',
    '',
    'Step 6: Verify the Answer',
    `Method: ${sol.step6Verification.method}`,
    `Status: ${
      sol.step6Verification.verifiedByEngine
        ? 'Verified by Math Engine'
        : sol.step6Verification.passed === false
          ? 'Verification mismatch — please review steps'
          : 'Manual / symbolic review recommended'
    }`,
    sol.step6Verification.note,
    '',
    'Step 7: Easy Explanation',
    sol.step7EasyExplanation,
  ];

  if (sol.alternativeMethod) {
    lines.push(
      '',
      `Alternative Method: ${sol.alternativeMethod.title}`,
      ...sol.alternativeMethod.steps.map((st, idx) => `  ${idx + 1}. ${st}`),
      `Result: ${sol.alternativeMethod.finalAnswerLatex}`,
      `Comparison: ${sol.alternativeMethod.comparison}`
    );
  }

  return lines.filter((l) => l !== '').join('\n');
}

export function MathSolverView({
  uid,
  activeProgramme,
  subjects,
  topicsBySubject,
  initialSubjectId,
  initialQuestion,
  onConsumeInitial,
}: MathSolverViewProps) {
  const [mode, setMode] = useState<MathDifficultyMode>('student');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [question, setQuestion] = useState('');
  const [followUpInput, setFollowUpInput] = useState('');
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [solving, setSolving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  // Upload states
  const [pdfUploading, setPdfUploading] = useState(false);
  const [pdfExtracted, setPdfExtracted] = useState<MathPdfExtractionResult | null>(null);
  const [imgUploading, setImgUploading] = useState(false);
  const [ocrNote, setOcrNote] = useState('');
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  // Copy states
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // History states
  const [showHistory, setShowHistory] = useState(false);
  const [historyItems, setHistoryItems] = useState<MathHistoryRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [savingHistory, setSavingHistory] = useState(false);
  const [savedTurnIds, setSavedTurnIds] = useState<Record<string, boolean>>({});

  // Strictly scope syllabus selector to active programme (B.Tech vs Degree never mixed)
  const programmeSubjects = useMemo(() => {
    const filtered = subjects.filter((s) => s.programmeId === activeProgramme);
    const mathFirst = filtered.filter((s) => MATH_SUBJECT_REGEX.test(`${s.name} ${s.code}`));
    const others = filtered.filter((s) => !MATH_SUBJECT_REGEX.test(`${s.name} ${s.code}`));
    return [...mathFirst, ...others];
  }, [subjects, activeProgramme]);

  const selectedSubject = useMemo(
    () => programmeSubjects.find((s) => s.subjectId === selectedSubjectId) || null,
    [programmeSubjects, selectedSubjectId]
  );

  const subjectTopics = useMemo(
    () => (selectedSubject ? topicsBySubject[selectedSubject.subjectId] || [] : []),
    [selectedSubject, topicsBySubject]
  );

  // Apply pre-filled subject/question when launched from SubjectDetailView
  useEffect(() => {
    if (initialSubjectId || initialQuestion) {
      if (initialSubjectId) setSelectedSubjectId(initialSubjectId);
      if (initialQuestion) setQuestion(initialQuestion);
      onConsumeInitial?.();
    }
  }, [initialSubjectId, initialQuestion, onConsumeInitial]);

  // Reset selected subject if active programme switched to prevent mixing
  useEffect(() => {
    if (selectedSubjectId && !programmeSubjects.some((s) => s.subjectId === selectedSubjectId)) {
      setSelectedSubjectId('');
    }
  }, [activeProgramme, programmeSubjects, selectedSubjectId]);

  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const items = await fetchMathHistory(uid);
      setHistoryItems(items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load saved history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (showHistory) {
      void loadHistory();
    }
  }, [showHistory]);

  const markCopied = (id: string) => {
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      markCopied(id);
    } catch {
      setErrorMsg('Clipboard copy was blocked by the browser. Please select and copy manually.');
    }
  };

  const copyStep = (step: MathSolutionStep, turnId: string) => {
    const txt = [
      `Step ${step.stepNumber}: ${step.title}`,
      step.equationLatex,
      `Operation: ${step.operation}`,
      `Why: ${step.why}`,
      `Result: ${step.resultLatex}`,
    ]
      .filter(Boolean)
      .join('\n');
    void copyText(txt, `${turnId}-s${step.stepNumber}`);
  };

  const runSolve = async (promptText: string, isFollowUp: boolean) => {
    const cleanQ = promptText.trim();
    if (!cleanQ) {
      setErrorMsg('Please enter or paste a mathematics question first.');
      return;
    }

    setErrorMsg('');
    setNoticeMsg('');
    setSolving(true);

    try {
      const latestTurn = turns[turns.length - 1];
      const followUpContext =
        isFollowUp && latestTurn
          ? `Original Question: ${latestTurn.question}\nPrevious Final Answer: ${latestTurn.solution.step5FinalAnswer.plainText}\nPrevious Steps:\n${latestTurn.solution.step4Steps
              .map((s) => `Step ${s.stepNumber} (${s.title}): ${s.equationLatex} -> ${s.resultLatex}`)
              .join('\n')}`
          : undefined;

      const programmeLabel =
        activeProgramme === 'btech' ? 'B.Tech (JNTUH)' : 'Degree (3-Year UG)';
      const syllabusScope =
        subjectTopics.length > 0
          ? subjectTopics
              .slice(0, 10)
              .map((t) => t.title)
              .join(', ')
          : undefined;

      const solution = await solveMathProblemWithAI({
        question: cleanQ,
        mode,
        programmeName: programmeLabel,
        subjectName: selectedSubject?.name,
        subjectCode: selectedSubject?.code,
        syllabusScope,
        followUpContext,
      });

      const newTurn: ConversationTurn = {
        id: `t-${Date.now().toString(36)}`,
        question: cleanQ,
        isFollowUp,
        solution,
      };
      setTurns((prev) => (isFollowUp ? [...prev, newTurn] : [newTurn]));
      if (isFollowUp) setFollowUpInput('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'ALL ONE Mathematics AI could not complete the solution. Please retry.'
      );
    } finally {
      setSolving(false);
    }
  };

  const handlePdfUpload = async (file: File | null) => {
    if (!file) return;
    setErrorMsg('');
    setNoticeMsg('');
    setPdfExtracted(null);
    setPdfUploading(true);
    try {
      const extracted = await extractMathPdfWithAI(file);
      setPdfExtracted(extracted);
      if (extracted.questions.length === 0) {
        setNoticeMsg(
          `Read ${extracted.pageCount} page(s), but no numbered math equations stood out. Review the text preview or paste your question below.`
        );
      } else {
        setNoticeMsg(
          `Found ${extracted.questions.length} question(s) in ${extracted.pageCount} page(s). Click any question below to solve.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to extract math questions from PDF.');
    } finally {
      setPdfUploading(false);
      if (pdfInputRef.current) pdfInputRef.current.value = '';
    }
  };

  const handleImageUpload = async (file: File | null) => {
    if (!file) return;
    setErrorMsg('');
    setNoticeMsg('');
    setOcrNote('');
    setImgUploading(true);
    try {
      const result = await recognizeMathImageWithAI(file);
      if (result.supported && result.recognizedQuestion) {
        setQuestion(result.recognizedQuestion);
        setOcrNote(result.unclearNote);
      } else {
        setOcrNote(result.unclearNote);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image recognition failed.');
    } finally {
      setImgUploading(false);
      if (imgInputRef.current) imgInputRef.current.value = '';
    }
  };

  const handleSaveTurn = async (turn: ConversationTurn) => {
    if (savingHistory || savedTurnIds[turn.id]) return;
    setSavingHistory(true);
    setErrorMsg('');
    try {
      await saveMathHistory(uid, {
        question: turn.question,
        solution: turn.solution,
        programmeId: activeProgramme,
        subjectId: selectedSubject?.subjectId || '',
        subjectName: selectedSubject?.name || '',
      });
      setSavedTurnIds((prev) => ({ ...prev, [turn.id]: true }));
      setNoticeMsg('Solution saved to your private Math History.');
      if (showHistory) void loadHistory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save this solution.');
    } finally {
      setSavingHistory(false);
    }
  };

  const handleLoadHistoryItem = (item: MathHistoryRecord) => {
    try {
      const parsed = JSON.parse(item.solutionJson) as MathSolutionPayload;
      setQuestion(item.question);
      setMode(parsed.mode || item.mode);
      setTurns([
        {
          id: `hist-${item.historyId}`,
          question: item.question,
          isFollowUp: false,
          solution: parsed,
        },
      ]);
      setSavedTurnIds((prev) => ({ ...prev, [`hist-${item.historyId}`]: true }));
      setShowHistory(false);
      setNoticeMsg('Loaded saved solution from your history.');
    } catch {
      setErrorMsg('This saved record could not be opened.');
    }
  };

  const handleDeleteHistoryItem = async (historyId: string) => {
    try {
      await deleteMathHistory(uid, historyId);
      setHistoryItems((prev) => prev.filter((item) => item.historyId !== historyId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete saved solution.');
    }
  };

  // Zero-cost printable PDF export using a hidden iframe (no popups, no paid API)
  const handleDownloadPdf = (turn: ConversationTurn) => {
    const s = turn.solution;
    const stepsHtml = s.step4Steps
      .map(
        (st) => `
        <div class="step">
          <div class="step-head">Step ${st.stepNumber}: ${escapeHtml(st.title)}</div>
          ${st.equationLatex ? `<pre class="eq">${escapeHtml(st.equationLatex)}</pre>` : ''}
          ${st.operation ? `<p><strong>Operation:</strong> ${escapeHtml(st.operation)}</p>` : ''}
          ${st.why ? `<p><strong>Why:</strong> ${escapeHtml(st.why)}</p>` : ''}
          ${st.resultLatex ? `<p><strong>Intermediate Result:</strong> ${escapeHtml(st.resultLatex)}</p>` : ''}
        </div>`
      )
      .join('');

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>ALL ONE Mathematics AI Solution</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 28px; line-height: 1.5; }
    h1 { color: #2563eb; margin: 0 0 4px; font-size: 20px; }
    .meta { color: #475569; font-size: 12px; margin-bottom: 18px; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin-bottom: 12px; }
    .card h2 { font-size: 13px; text-transform: uppercase; color: #1d4ed8; margin: 0 0 6px; }
    .step { border-left: 3px solid #2563eb; padding: 6px 12px; margin-bottom: 10px; background: #f8fafc; }
    .step-head { font-weight: bold; font-size: 13px; margin-bottom: 4px; }
    .eq { font-family: Consolas, monospace; font-size: 12px; background: #fff; border: 1px solid #e2e8f0; padding: 6px 8px; white-space: pre-wrap; margin: 4px 0; }
    .final { background: #eff6ff; border: 2px solid #2563eb; }
    p { margin: 4px 0; font-size: 13px; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <h1>ALL ONE Mathematics AI</h1>
  <div class="meta">Mode: ${escapeHtml(s.mode.toUpperCase())} | Category: ${escapeHtml(s.topicCategory)} | Provider: ${escapeHtml(s.providerUsed.toUpperCase())}</div>
  <div class="card"><h2>Question</h2><p>${escapeHtml(turn.question)}</p></div>
  <div class="card">
    <h2>Step 1: Understand the Question</h2>
    <p><strong>Given:</strong> ${escapeHtml(s.step1Understand.given.join('; ') || 'See question')}</p>
    <p><strong>Required:</strong> ${escapeHtml(s.step1Understand.required)}</p>
    ${s.step1Understand.concepts.length ? `<p><strong>Concepts:</strong> ${escapeHtml(s.step1Understand.concepts.join(', '))}</p>` : ''}
  </div>
  <div class="card">
    <h2>Step 2: Identify the Formula</h2>
    <pre class="eq">${escapeHtml(s.step2Formula.formulaLatex)}</pre>
    <p>${escapeHtml(s.step2Formula.whyUsed)}</p>
  </div>
  <div class="card">
    <h2>Step 3: Substitute the Values</h2>
    <pre class="eq">${escapeHtml(s.step3Substitution.substitutedLatex)}</pre>
    <p>${escapeHtml(s.step3Substitution.explanation)}</p>
  </div>
  <div class="card"><h2>Step 4: Solve Step by Step</h2>${stepsHtml}</div>
  <div class="card final">
    <h2>Step 5: Final Answer</h2>
    <p><strong>${escapeHtml(s.step5FinalAnswer.plainText)} ${escapeHtml(s.step5FinalAnswer.units)}</strong></p>
    ${s.step5FinalAnswer.domainOrRestrictions ? `<p>Domain / Restrictions: ${escapeHtml(s.step5FinalAnswer.domainOrRestrictions)}</p>` : ''}
  </div>
  <div class="card">
    <h2>Step 6: Verification</h2>
    <p><strong>${
      s.step6Verification.verifiedByEngine
        ? 'Verified by Math Engine'
        : s.step6Verification.passed === false
          ? 'Verification mismatch — review steps'
          : 'Manual / symbolic review recommended'
    }</strong> (${escapeHtml(s.step6Verification.method)})</p>
    <p>${escapeHtml(s.step6Verification.note)}</p>
  </div>
  <div class="card"><h2>Step 7: Easy Explanation</h2><p>${escapeHtml(s.step7EasyExplanation)}</p></div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('title', 'Printable math solution');
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      window.setTimeout(() => {
        win.focus();
        win.print();
        window.setTimeout(() => iframe.remove(), 1500);
      }, 250);
    } else {
      iframe.remove();
      setErrorMsg('Print view could not be opened in this browser.');
    }
  };

  const clearConversation = () => {
    setTurns([]);
    setQuestion('');
    setFollowUpInput('');
    setPdfExtracted(null);
    setOcrNote('');
    setErrorMsg('');
    setNoticeMsg('');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                <Calculator className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                  ALL ONE Mathematics AI
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  7-step verified solver for {activeProgramme === 'btech' ? 'B.Tech (JNTUH)' : 'Degree (3-Year UG)'} · Zero-cost engine + free AI providers
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switcher */}
            <div
              className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-1"
              role="group"
              aria-label="Solution detail mode"
            >
              {(['beginner', 'student', 'expert'] as MathDifficultyMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                    mode === m
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowHistory((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <History className="w-4 h-4" />
              <span>History</span>
            </button>
          </div>
        </div>
      </div>

      {/* Private History Panel */}
      {showHistory && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Saved Mathematics History (Private)
            </h2>
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close history"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {historyLoading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading saved solutions...</span>
            </div>
          ) : historyItems.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No saved solutions yet. Solve any problem and click <strong>Save to History</strong>.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-700 max-h-72 overflow-y-auto">
              {historyItems.map((item) => (
                <li key={item.historyId} className="py-3 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleLoadHistoryItem(item)}
                    className="text-left flex-1 min-w-0 group"
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate">
                      {item.question}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {item.topicCategory} · {item.mode} ·{' '}
                      {item.verifiedByEngine ? 'Verified by Math Engine' : 'Manual check recommended'}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteHistoryItem(item.historyId)}
                    aria-label="Delete saved solution"
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Alerts */}
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-4 text-sm text-slate-900 dark:text-slate-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {noticeMsg && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-slate-800 p-3.5 text-xs sm:text-sm text-slate-800 dark:text-slate-100"
        >
          <span>{noticeMsg}</span>
          <button
            type="button"
            onClick={() => setNoticeMsg('')}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Composer Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 sm:p-6 shadow-sm space-y-4">
        {/* Syllabus Link (Strictly scoped to active programme) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="math-subject-select"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
            >
              Link to {activeProgramme === 'btech' ? 'B.Tech' : 'Degree'} Subject (Optional)
            </label>
            <select
              id="math-subject-select"
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              <option value="">General Mathematics (Any Topic)</option>
              {programmeSubjects.map((subj) => (
                <option key={subj.subjectId} value={subj.subjectId}>
                  {subj.code} — {subj.name} ({subj.semesterLabel})
                </option>
              ))}
            </select>
          </div>

          {subjectTopics.length > 0 && (
            <div>
              <label
                htmlFor="math-topic-pick"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                Pick a Syllabus Topic to Practice
              </label>
              <select
                id="math-topic-pick"
                defaultValue=""
                onChange={(e) => {
                  const chosen = subjectTopics.find((t) => t.topicId === e.target.value);
                  if (chosen) {
                    setQuestion(
                      `Give a solved university exam problem with full step-by-step calculation on: ${chosen.title} (${selectedSubject?.name || ''}).`
                    );
                  }
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              >
                <option value="">Choose a topic from this subject...</option>
                {subjectTopics.map((t) => (
                  <option key={t.topicId} value={t.topicId}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Question Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSolve(question, false);
          }}
          className="space-y-3"
        >
          <div>
            <label
              htmlFor="math-question-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Type or Paste Your Mathematics Problem
            </label>
            <textarea
              id="math-question-input"
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g., Solve 2x + 5 = 15, Find eigenvalues of [[2,1],[1,2]], integrate x^2 from 0 to 3, or paste any engineering mathematics question..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {ocrNote && (
            <p className="text-xs text-slate-700 dark:text-slate-300 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2">
              {ocrNote}
            </p>
          )}

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={imgInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void handleImageUpload(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                disabled={imgUploading}
                onClick={() => imgInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100"
              >
                {imgUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageUp className="w-3.5 h-3.5" />}
                <span>Upload Image</span>
              </button>

              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => void handlePdfUpload(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                disabled={pdfUploading}
                onClick={() => pdfInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100"
              >
                {pdfUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
                <span>Upload PDF</span>
              </button>

              {turns.length > 0 && (
                <button
                  type="button"
                  onClick={clearConversation}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={solving || !question.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium transition-colors"
            >
              {solving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{solving ? 'Solving & Verifying...' : 'Solve Step-by-Step'}</span>
            </button>
          </div>
        </form>

        {/* Extracted PDF Questions */}
        {pdfExtracted && pdfExtracted.questions.length > 0 && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Extracted PDF Questions ({pdfExtracted.questions.length}) — Click to Solve
              </p>
              <button
                type="button"
                onClick={() => setPdfExtracted(null)}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Hide
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
              {pdfExtracted.questions.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setQuestion(q);
                    void runSolve(q, false);
                  }}
                  className="text-left p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-600 text-xs text-slate-800 dark:text-slate-100"
                >
                  <span className="font-semibold text-blue-600 dark:text-blue-400 mr-1.5">
                    {idx + 1}.
                  </span>
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Quick 10-Category Sample Prompts */}
        <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">
            Quick examples across university mathematics topics:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => setQuestion(ex.question)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-blue-600 text-xs text-slate-700 dark:text-slate-200 transition-colors"
                title={ex.question}
              >
                {ex.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Solution Conversation Stream */}
      {turns.map((turn) => {
        const s = turn.solution;
        const isSaved = Boolean(savedTurnIds[turn.id]);

        return (
          <article
            key={turn.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 sm:p-6 shadow-sm space-y-5"
          >
            {/* Turn Header & Actions */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                  {turn.isFollowUp ? 'Follow-Up Explanation' : s.topicCategory} · {s.mode.toUpperCase()} Mode ·{' '}
                  {s.providerUsed.toUpperCase()}
                  {s.elapsedMs ? ` · ${(s.elapsedMs / 1000).toFixed(1)}s` : ''}
                </p>
                <div className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                  <MathText text={s.interpretedQuestion || turn.question} />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void copyText(buildPlainSolutionText(turn.question, s), `${turn.id}-all`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100"
                >
                  {copiedId === `${turn.id}-all` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === `${turn.id}-all` ? 'Copied' : 'Copy Solution'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadPdf(turn)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>

                <button
                  type="button"
                  disabled={savingHistory || isSaved}
                  onClick={() => void handleSaveTurn(turn)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-xs font-medium"
                >
                  {isSaved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                  <span>{isSaved ? 'Saved' : 'Save to History'}</span>
                </button>
              </div>
            </div>

            {s.needsClarification ? (
              <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-slate-800 p-4 text-sm text-slate-800 dark:text-slate-100">
                <p className="font-semibold mb-1">Please clarify your question</p>
                <p>{s.clarificationMessage || 'Some details or symbols appear missing. Please re-enter the complete problem.'}</p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Step 1: Understand */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                    Step 1 · Understand the Question
                  </h2>
                  {s.step1Understand.given.length > 0 && (
                    <div className="text-sm">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">Given: </span>
                      <MathText text={s.step1Understand.given.join('; ')} />
                    </div>
                  )}
                  {s.step1Understand.required && (
                    <div className="text-sm">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">Find / Required: </span>
                      <MathText text={s.step1Understand.required} />
                    </div>
                  )}
                  {s.step1Understand.conditions.length > 0 && (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold">Conditions: </span>
                      {s.step1Understand.conditions.join('; ')}
                    </div>
                  )}
                  {s.step1Understand.concepts.length > 0 && (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold">Concepts: </span>
                      {s.step1Understand.concepts.join(' · ')}
                    </div>
                  )}
                </div>

                {/* Step 2: Formula */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                    Step 2 · Identify the Formula
                  </h2>
                  {s.step2Formula.formulaLatex && (
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 overflow-x-auto">
                      <MathText text={s.step2Formula.formulaLatex} className="text-sm" />
                    </div>
                  )}
                  {s.step2Formula.whyUsed && (
                    <MathText text={`**Why used:** ${s.step2Formula.whyUsed}`} className="text-sm text-slate-700 dark:text-slate-200" />
                  )}
                  {s.step2Formula.symbols.length > 0 && (
                    <ul className="list-disc pl-5 text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                      {s.step2Formula.symbols.map((sym, idx) => (
                        <li key={idx}>
                          <MathText text={sym} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {s.step2Formula.applicability && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      <strong>When valid:</strong> {s.step2Formula.applicability}
                    </p>
                  )}
                </div>

                {/* Step 3: Substitution */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                    Step 3 · Substitute the Values
                  </h2>
                  {s.step3Substitution.substitutedLatex && (
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 overflow-x-auto">
                      <MathText text={s.step3Substitution.substitutedLatex} className="text-sm" />
                    </div>
                  )}
                  {s.step3Substitution.explanation && (
                    <MathText text={s.step3Substitution.explanation} className="text-sm text-slate-700 dark:text-slate-200" />
                  )}
                </div>

                {/* Step 4: Detailed Steps */}
                <div className="space-y-2.5">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400 px-1">
                    Step 4 · Solve Step by Step ({s.step4Steps.length} steps)
                  </h2>
                  {s.step4Steps.map((st) => {
                    const stepCopyId = `${turn.id}-s${st.stepNumber}`;
                    return (
                      <div
                        key={stepCopyId}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {st.stepNumber}. {st.title}
                          </h3>
                          <button
                            type="button"
                            onClick={() => copyStep(st, turn.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:border-blue-600 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                          >
                            {copiedId === stepCopyId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedId === stepCopyId ? 'Copied' : 'Copy Step'}</span>
                          </button>
                        </div>
                        {st.equationLatex && (
                          <div className="rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 overflow-x-auto">
                            <MathText text={st.equationLatex} className="text-sm" />
                          </div>
                        )}
                        {st.operation && (
                          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                            <strong>Operation:</strong> {st.operation}
                          </p>
                        )}
                        {st.why && (
                          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                            <strong>Why:</strong> {st.why}
                          </p>
                        )}
                        {st.resultLatex && (
                          <div className="text-xs sm:text-sm text-slate-900 dark:text-slate-100 pt-1 border-t border-slate-100 dark:border-slate-800">
                            <span className="font-semibold text-blue-600 dark:text-blue-400">Result: </span>
                            <MathText text={st.resultLatex} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Step 5: Final Answer */}
                <div className="rounded-xl border-2 border-blue-600 bg-blue-50/70 dark:bg-slate-800 p-4 sm:p-5 space-y-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400">
                    Step 5 · Final Answer
                  </h2>
                  <div className="overflow-x-auto text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                    <MathText text={s.step5FinalAnswer.answerLatex || s.step5FinalAnswer.plainText} />
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
                    {s.step5FinalAnswer.units && (
                      <span>
                        <strong>Units:</strong> {s.step5FinalAnswer.units}
                      </span>
                    )}
                    {s.step5FinalAnswer.domainOrRestrictions && (
                      <span>
                        <strong>Domain / Restrictions:</strong> {s.step5FinalAnswer.domainOrRestrictions}
                      </span>
                    )}
                  </div>
                </div>

                {/* Step 6: Verification (Strictly Honest) */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                      Step 6 · Verify the Answer
                    </h2>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {s.step6Verification.verifiedByEngine ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          <span>Verified by Math Engine</span>
                        </>
                      ) : s.step6Verification.passed === false ? (
                        <>
                          <AlertCircle className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                          <span>Check Mismatch — Review Steps</span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                          <span>Manual Check Recommended</span>
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>Method:</strong> {s.step6Verification.method}
                  </p>
                  {s.step6Verification.checkLatex && (
                    <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 overflow-x-auto">
                      <MathText text={s.step6Verification.checkLatex} className="text-sm" />
                    </div>
                  )}
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                    {s.step6Verification.note}
                  </p>
                </div>

                {/* Step 7: Easy Explanation */}
                {s.step7EasyExplanation && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-1.5">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                      Step 7 · Easy Explanation
                    </h2>
                    <MathText text={s.step7EasyExplanation} className="text-sm text-slate-700 dark:text-slate-200" />
                  </div>
                )}

                {/* Optional Alternative Method */}
                {s.alternativeMethod && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                      Alternative Method · {s.alternativeMethod.title}
                    </h2>
                    <ol className="list-decimal pl-5 space-y-1 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                      {s.alternativeMethod.steps.map((stepLine, idx) => (
                        <li key={idx}>
                          <MathText text={stepLine} />
                        </li>
                      ))}
                    </ol>
                    {s.alternativeMethod.finalAnswerLatex && (
                      <div className="text-xs sm:text-sm">
                        <strong>Result: </strong>
                        <MathText text={s.alternativeMethod.finalAnswerLatex} />
                      </div>
                    )}
                    {s.alternativeMethod.comparison && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        <strong>Comparison:</strong> {s.alternativeMethod.comparison}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </article>
        );
      })}

      {/* Follow-Up Question Input */}
      {turns.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSolve(followUpInput, true);
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <MessageSquarePlus className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <input
              type="text"
              value={followUpInput}
              onChange={(e) => setFollowUpInput(e.target.value)}
              disabled={solving}
              placeholder="Ask a follow-up about any step (e.g., 'Explain Step 3 more simply')..."
              className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <button
            type="submit"
            disabled={solving || !followUpInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium shrink-0"
          >
            {solving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>Ask Follow-Up</span>
          </button>
        </form>
      )}
    </div>
  );
}
