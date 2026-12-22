import {
  executeWithFailover,
  extractPdfTextAndPages,
  probeLiveProviders,
  type AIProviderId,
} from './aiProviders.js';
import { verifyMathProblem, type DeterministicVerification } from './mathVerifier.js';

export type MathDifficultyMode = 'beginner' | 'student' | 'expert';

export interface MathSolutionStep {
  stepNumber: number;
  title: string;
  equationLatex: string;
  operation: string;
  why: string;
  resultLatex: string;
}

export interface MathSolutionPayload {
  needsClarification: boolean;
  clarificationMessage: string;
  interpretedQuestion: string;
  topicCategory: string;
  step1Understand: {
    given: string[];
    required: string;
    conditions: string[];
    concepts: string[];
  };
  step2Formula: {
    formulaLatex: string;
    whyUsed: string;
    symbols: string[];
    applicability: string;
  };
  step3Substitution: {
    substitutedLatex: string;
    explanation: string;
  };
  step4Steps: MathSolutionStep[];
  step5FinalAnswer: {
    answerLatex: string;
    plainText: string;
    units: string;
    domainOrRestrictions: string;
  };
  step6Verification: {
    method: string;
    checkLatex: string;
    passed: boolean | null;
    verifiedByEngine: boolean;
    note: string;
  };
  step7EasyExplanation: string;
  alternativeMethod: {
    title: string;
    steps: string[];
    finalAnswerLatex: string;
    comparison: string;
  } | null;
  engineVerification: DeterministicVerification;
  mode: MathDifficultyMode;
  providerUsed: AIProviderId;
  failoverUsed?: boolean;
  elapsedMs: number;
}

const MODE_INSTRUCTIONS: Record<MathDifficultyMode, string> = {
  beginner:
    'BEGINNER MODE: Use very simple, everyday English. Break EVERY algebraic step down into tiny atomic steps (even moving a term or dividing both sides). Explain what every operation means and why we do it.',
  student:
    'STUDENT MODE: University-level exam-ready solution. Show exact formulas, clear substitutions, ALL intermediate calculations, neat step numbering, and concise explanations suitable for B.Tech / Degree exams.',
  expert:
    'EXPERT MODE: Rigorous mathematical notation, concise formal derivations, edge-case/domain analysis, optimal solution technique, and an alternative verification or proof method when genuinely valuable.',
};

const MATH_SOLVER_SYSTEM_PROMPT = `You are "ALL ONE Mathematics AI" — an expert university mathematics professor and engineering mathematics tutor.
Your #1 priority is MATHEMATICAL ACCURACY and NEVER SKIPPING CALCULATION STEPS.

STRICT PEDAGOGICAL & ACCURACY RULES:
1. NEVER jump directly from the question to the final answer. Show EVERY intermediate algebraic, matrix, calculus, probability, or numerical step in exact order.
2. Preserve exact fractions when appropriate, signs, brackets, powers, domains, restrictions, and units.
3. NEVER invent missing values or guess unreadable symbols. If the question is genuinely ambiguous, incomplete, or unreadable, set needsClarification=true and explain clearly in clarificationMessage what the student should clarify.
4. Format ALL mathematical expressions in valid LaTeX:
   - Inline math: $...$
   - Display equations: $$...$$
   - Matrices: $$\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}$$
   - Fractions: \\frac{a}{b}, Integrals: \\int_{a}^{b} f(x)\\,dx
   - Double-escape every backslash inside JSON strings (e.g., \\\\frac, \\\\begin{bmatrix}).
5. If a deterministic Math Engine verification result is supplied in the prompt, CHECK your final answer against it carefully and fix any arithmetic discrepancy before responding.
6. Provide alternativeMethod ONLY when a genuinely distinct, practical second method exists (otherwise set alternativeMethod to null).
7. Return ONLY valid JSON matching the exact schema requested.`;

function normalizeStringArray(val: unknown, maxLen: number): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => String(item ?? '').trim())
    .filter(Boolean)
    .slice(0, maxLen);
}

function normalizeMathSolution(
  parsed: Record<string, unknown>,
  mode: MathDifficultyMode,
  engine: DeterministicVerification,
  fallbackQuestion: string
): Omit<MathSolutionPayload, 'providerUsed' | 'failoverUsed' | 'elapsedMs'> {
  const needsClarification = Boolean(parsed.needsClarification);
  const clarificationMessage = String(parsed.clarificationMessage || '').trim().slice(0, 1000);
  const s1 = (parsed.step1Understand && typeof parsed.step1Understand === 'object'
    ? parsed.step1Understand
    : {}) as Record<string, unknown>;
  const s2 = (parsed.step2Formula && typeof parsed.step2Formula === 'object'
    ? parsed.step2Formula
    : {}) as Record<string, unknown>;
  const s3 = (parsed.step3Substitution && typeof parsed.step3Substitution === 'object'
    ? parsed.step3Substitution
    : {}) as Record<string, unknown>;
  const s5 = (parsed.step5FinalAnswer && typeof parsed.step5FinalAnswer === 'object'
    ? parsed.step5FinalAnswer
    : {}) as Record<string, unknown>;
  const s6 = (parsed.step6Verification && typeof parsed.step6Verification === 'object'
    ? parsed.step6Verification
    : {}) as Record<string, unknown>;

  const rawSteps = Array.isArray(parsed.step4Steps) ? parsed.step4Steps : [];
  const step4Steps: MathSolutionStep[] = rawSteps
    .map((entry, idx) => {
      const st = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      return {
        stepNumber: Number.isFinite(Number(st.stepNumber)) && Number(st.stepNumber) > 0
          ? Math.round(Number(st.stepNumber))
          : idx + 1,
        title: String(st.title || `Step ${idx + 1}`).trim().slice(0, 140),
        equationLatex: String(st.equationLatex || '').trim().slice(0, 1500),
        operation: String(st.operation || '').trim().slice(0, 600),
        why: String(st.why || '').trim().slice(0, 600),
        resultLatex: String(st.resultLatex || '').trim().slice(0, 1000),
      };
    })
    .filter((s) => s.equationLatex || s.operation || s.resultLatex)
    .slice(0, 30);

  let alternativeMethod: MathSolutionPayload['alternativeMethod'] = null;
  if (parsed.alternativeMethod && typeof parsed.alternativeMethod === 'object') {
    const alt = parsed.alternativeMethod as Record<string, unknown>;
    const altTitle = String(alt.title || '').trim().slice(0, 160);
    const altSteps = normalizeStringArray(alt.steps, 15);
    if (altTitle && altSteps.length > 0) {
      alternativeMethod = {
        title: altTitle,
        steps: altSteps,
        finalAnswerLatex: String(alt.finalAnswerLatex || '').trim().slice(0, 600),
        comparison: String(alt.comparison || '').trim().slice(0, 700),
      };
    }
  }

  const finalPlain = String(s5.plainText || s5.answerLatex || '').trim().slice(0, 600);
  if (!needsClarification && step4Steps.length === 0 && !finalPlain) {
    throw new Error('AI returned an incomplete mathematics solution.');
  }

  // Truthful verification: ONLY mark verifiedByEngine=true when our deterministic mathjs verifier actually ran!
  const verifiedByEngine = engine.checked && engine.passed === true;
  const verificationPassed = engine.checked ? engine.passed : null;
  const verificationMethod = engine.checked
    ? engine.method
    : String(s6.method || 'Symbolic / manual review').trim().slice(0, 240);
  const verificationNote = engine.checked
    ? engine.checkDetails
    : String(
        s6.note ||
          'No automated numeric verification ran for this problem type. Double-check the algebraic steps independently.'
      )
        .trim()
        .slice(0, 1000);

  return {
    needsClarification,
    clarificationMessage,
    interpretedQuestion: String(parsed.interpretedQuestion || fallbackQuestion).trim().slice(0, 1200),
    topicCategory: String(parsed.topicCategory || 'Mathematics').trim().slice(0, 80),
    step1Understand: {
      given: normalizeStringArray(s1.given, 12),
      required: String(s1.required || '').trim().slice(0, 500),
      conditions: normalizeStringArray(s1.conditions, 8),
      concepts: normalizeStringArray(s1.concepts, 10),
    },
    step2Formula: {
      formulaLatex: String(s2.formulaLatex || '').trim().slice(0, 1200),
      whyUsed: String(s2.whyUsed || '').trim().slice(0, 800),
      symbols: normalizeStringArray(s2.symbols, 12),
      applicability: String(s2.applicability || '').trim().slice(0, 600),
    },
    step3Substitution: {
      substitutedLatex: String(s3.substitutedLatex || '').trim().slice(0, 1500),
      explanation: String(s3.explanation || '').trim().slice(0, 800),
    },
    step4Steps,
    step5FinalAnswer: {
      answerLatex: String(s5.answerLatex || finalPlain).trim().slice(0, 1000),
      plainText: finalPlain,
      units: String(s5.units || '').trim().slice(0, 80),
      domainOrRestrictions: String(s5.domainOrRestrictions || '').trim().slice(0, 300),
    },
    step6Verification: {
      method: verificationMethod,
      checkLatex: String(s6.checkLatex || '').trim().slice(0, 1500),
      passed: verificationPassed,
      verifiedByEngine,
      note: verificationNote,
    },
    step7EasyExplanation: String(parsed.step7EasyExplanation || '').trim().slice(0, 1800),
    alternativeMethod,
    engineVerification: engine,
    mode,
  };
}

export async function runMathSolver(input: {
  question: string;
  mode: MathDifficultyMode;
  programmeName?: string;
  subjectName?: string;
  subjectCode?: string;
  unitTitle?: string;
  syllabusScope?: string;
  followUpContext?: string;
}): Promise<MathSolutionPayload> {
  const mode: MathDifficultyMode =
    input.mode === 'beginner' || input.mode === 'expert' ? input.mode : 'student';

  // Run independent deterministic math verification BEFORE asking the AI (so arithmetic is grounded!)
  const engine = verifyMathProblem(input.followUpContext ? '' : input.question);

  const contextLines = [
    input.programmeName ? `Programme: ${input.programmeName}` : '',
    input.subjectName ? `Subject: ${input.subjectName}${input.subjectCode ? ` (${input.subjectCode})` : ''}` : '',
    input.unitTitle ? `Unit: ${input.unitTitle}` : '',
    input.syllabusScope ? `Syllabus Scope: ${input.syllabusScope.slice(0, 800)}` : '',
    input.followUpContext ? `Previous Solution Context (follow-up question):\n${input.followUpContext.slice(0, 2200)}` : '',
    engine.checked
      ? `\nINDEPENDENT MATH ENGINE VERIFICATION (mathjs):\n- Category: ${engine.category}\n- Computed Result: ${engine.computedResult}\n- Details: ${engine.checkDetails}\n- Hints: ${engine.stepsHint.join(' | ')}\nMake sure your final answer matches this verified result.`
      : '',
  ].filter(Boolean);

  const userPrompt = [
    MODE_INSTRUCTIONS[mode],
    ...contextLines,
    '',
    `MATHEMATICAL QUESTION: ${input.question}`,
    '',
    'Return ONLY valid JSON with exact keys:',
    '{',
    '  "needsClarification": false,',
    '  "clarificationMessage": "",',
    '  "interpretedQuestion": "clear LaTeX restatement",',
    '  "topicCategory": "e.g., Linear Algebra / Calculus / Algebra / Probability / Differential Equations / Trigonometry",',
    '  "step1Understand": { "given": ["..."], "required": "...", "conditions": ["..."], "concepts": ["..."] },',
    '  "step2Formula": { "formulaLatex": "$$...$$", "whyUsed": "...", "symbols": ["symbol: meaning"], "applicability": "..." },',
    '  "step3Substitution": { "substitutedLatex": "$$...$$", "explanation": "..." },',
    '  "step4Steps": [ { "stepNumber": 1, "title": "...", "equationLatex": "$$...$$", "operation": "...", "why": "...", "resultLatex": "$...$" } ],',
    '  "step5FinalAnswer": { "answerLatex": "$$...$$", "plainText": "short plain answer", "units": "", "domainOrRestrictions": "" },',
    '  "step6Verification": { "method": "...", "checkLatex": "$$...$$", "note": "..." },',
    '  "step7EasyExplanation": "plain student-friendly explanation of the whole solution",',
    '  "alternativeMethod": null  // or { "title": "...", "steps": ["..."], "finalAnswerLatex": "$...$", "comparison": "..." } ONLY when genuinely useful',
    '}',
  ].join('\n');

  const result = await executeWithFailover({
    operationLabel: 'ALL ONE Mathematics AI',
    systemPrompt: MATH_SOLVER_SYSTEM_PROMPT,
    userPrompt,
    mode: 'accurate',
    temperature: 0.05,
    timeoutMs: 28000,
    maxTokens: 4200,
    validate: (parsed) => normalizeMathSolution(parsed, mode, engine, input.question),
  });

  return {
    ...result.data,
    providerUsed: result.providerUsed,
    failoverUsed: result.failoverUsed,
    elapsedMs: result.elapsedMs,
  };
}

/**
 * Extracts readable math questions from an uploaded text-based PDF (100% free via unpdf).
 */
export async function extractMathQuestionsFromPdf(pdfBuffer: Buffer): Promise<{
  pageCount: number;
  rawTextPreview: string;
  questions: string[];
}> {
  const { text, pageCount } = await extractPdfTextAndPages(pdfBuffer);
  const cleaned = text.replace(/\r/g, '\n').trim();
  if (cleaned.length < 15) {
    throw new Error(
      'No selectable text was found in this PDF. Please upload a text-based PDF or type/paste the math expression directly.'
    );
  }

  // Extract numbered questions heuristically without burning an AI call (zero cost & instant!)
  const lines = cleaned
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 6 && l.length <= 400);

  const numbered: string[] = [];
  for (const line of lines) {
    if (/^(Q?\s*\d{1,2}[\.\):]|[\(\[]?[a-z][\)\]]\s+|\d+\s*[\.\)])/i.test(line)) {
      const q = line.replace(/^(Q?\s*\d{1,2}[\.\):]\s*)/i, '').trim();
      if (q.length >= 8 && /[0-9=+\-*/^∫∑√]|solve|find|evaluate|prove|differentiate|integrate|matrix|probability|eigen/i.test(q)) {
        numbered.push(q);
      }
    }
    if (numbered.length >= 20) break;
  }

  // Fallback: take math-looking lines if PDF wasn't numbered
  const questions =
    numbered.length > 0
      ? numbered
      : lines
          .filter((l) => /[=+\-*/^]|solve|find|evaluate|prove|differentiate|integrate|matrix|probability|eigen/i.test(l))
          .slice(0, 12);

  return {
    pageCount,
    rawTextPreview: cleaned.slice(0, 2000),
    questions,
  };
}

/**
 * Attempts zero-cost image math recognition ONLY if a vision-capable model is available on the active Groq free-tier key.
 * Never calls paid Gemini/OpenAI services.
 */
export async function recognizeMathFromImage(
  imageBase64: string,
  mimeType: string
): Promise<{
  supported: boolean;
  recognizedQuestion: string;
  unclearNote: string;
  providerUsed: AIProviderId;
}> {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey) {
    return {
      supported: false,
      recognizedQuestion: '',
      unclearNote:
        'Image recognition requires a free Groq API key with a vision model. Please type or paste the math question below, or upload a text-based PDF.',
      providerUsed: 'none',
    };
  }

  const probe = await probeLiveProviders();
  const visionModel = probe.groq.availableModels.find((id) =>
    /(vision|llama-4-scout|llama-4-maverick|llava|vl|pixtral|qwen3\.8)/i.test(id)
  );

  if (!visionModel) {
    return {
      supported: false,
      recognizedQuestion: '',
      unclearNote:
        'Your current free Groq account does not include an image-reading (vision) model. Under ALL ONE’s zero-cost policy, paid vision APIs are disabled—please type/paste the equation or upload a text-based PDF.',
      providerUsed: 'none',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${groqKey}`,
      },
      body: JSON.stringify({
        model: visionModel,
        temperature: 0.1,
        max_tokens: 1000,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Transcribe the mathematical problem shown in this image accurately using plain text and LaTeX ($...$). Do NOT solve it. If any symbol, exponent, sign, or number is unclear, explicitly mark it as [UNCLEAR: ...] and add a short warning. Output ONLY the transcribed question.',
              },
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType};base64,${imageBase64}` },
              },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        supported: false,
        recognizedQuestion: '',
        unclearNote:
          'The free Groq vision model could not process this image right now. Please double-check the image or type/paste the math problem manually.',
        providerUsed: 'groq',
      };
    }

    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content?.trim() || '';
    const hasUnclear = /\[UNCLEAR/i.test(text);
    return {
      supported: true,
      recognizedQuestion: text.slice(0, 1500),
      unclearNote: hasUnclear
        ? 'Some symbols were marked unclear — please verify and edit the recognized question before solving.'
        : 'Please review the recognized equation carefully before clicking Solve Step-by-Step.',
      providerUsed: 'groq',
    };
  } catch {
    return {
      supported: false,
      recognizedQuestion: '',
      unclearNote:
        'Image recognition timed out on the free provider. Please type/paste the question directly or try a clearer image.',
      providerUsed: 'none',
    };
  } finally {
    clearTimeout(timeout);
  }
}
