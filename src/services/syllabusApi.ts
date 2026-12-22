import { auth } from '../firebase/config';
import { buildApiUrl, resolveApiBase } from './apiUrl';
import type {
  AIProviderStatus,
  ProgrammeId,
  SyllabusExtractionResult,
  AIProviderId,
  QuestionDifficulty,
  MathDifficultyMode,
  MathSolutionPayload,
} from '../types/academic';

async function getAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to call the ALL ONE AI backend.');
  }
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

function getPageOrigin(): string | undefined {
  return typeof window !== 'undefined' ? window.location.origin : undefined;
}

function apiUrl(route: string): string {
  return buildApiUrl(route, import.meta.env.VITE_API_BASE_URL, getPageOrigin());
}

async function apiFetch(route: string, init?: RequestInit): Promise<Response> {
  const resolvedUrl = apiUrl(route);
  const usingExternalBase = Boolean(resolveApiBase(import.meta.env.VITE_API_BASE_URL, getPageOrigin()));
  try {
    return await fetch(resolvedUrl, init);
  } catch (err) {
    // If an external VITE_API_BASE_URL fails at network level, fall back cleanly to same-origin /api/*
    if (usingExternalBase && route.startsWith('/api/')) {
      return await fetch(route, init);
    }
    const detail = err instanceof Error ? err.message : 'Network request failed';
    throw new Error(
      `Could not reach the ALL ONE backend (${detail}). Please check your internet connection or ensure the backend server is running.`
    );
  }
}

export async function fetchAIProviderStatus(): Promise<AIProviderStatus> {
  try {
    const res = await apiFetch('/api/health');
    if (!res.ok) {
      throw new Error(`Status check returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as { aiProviders?: AIProviderStatus };
    return (
      data.aiProviders || {
        gemini: false,
        groq: false,
        sambanova: false,
        ollama: false,
        primaryProvider: 'none',
        backupProvider: 'none',
        disabledProviders: ['gemini', 'openai'],
        statusMessage: 'Unable to determine AI provider status.',
      }
    );
  } catch (err) {
    return {
      gemini: false,
      groq: false,
      sambanova: false,
      ollama: false,
      primaryProvider: 'none',
      backupProvider: 'none',
      disabledProviders: ['gemini', 'openai'],
      statusMessage: err instanceof Error ? err.message : 'Backend API unreachable.',
    };
  }
}

export async function extractSyllabusWithAI(params: {
  file: File;
  programmeId: ProgrammeId;
  university: string;
  regulation: string;
  branchName: string;
  semester: number;
  academicYear: number;
}): Promise<{ contentHash: string; fileSizeBytes: number; extraction: SyllabusExtractionResult }> {
  const headers = await getAuthHeader();
  const formData = new FormData();
  formData.append('pdf', params.file);
  formData.append('programmeId', params.programmeId);
  formData.append('university', params.university);
  formData.append('regulation', params.regulation);
  formData.append('branchName', params.branchName);
  formData.append('semester', String(params.semester));
  formData.append('academicYear', String(params.academicYear));

  const res = await apiFetch('/api/syllabus/extract', {
    method: 'POST',
    headers,
    body: formData,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    contentHash?: string;
    fileSizeBytes?: number;
    extraction?: SyllabusExtractionResult;
  };

  if (!res.ok || !payload.extraction) {
    throw new Error(payload.error || `AI extraction failed (HTTP ${res.status}).`);
  }

  return {
    contentHash: payload.contentHash || '',
    fileSizeBytes: payload.fileSizeBytes || params.file.size,
    extraction: payload.extraction,
  };
}

export interface GeneratedStudyMaterialResponse {
  simpleExplanation: string;
  detailedExplanation: string;
  importantExamTopics: string[];
  revisionNotes: string;
  shortAnswerQuestions: { question: string; answer: string; marks: number }[];
  longAnswerQuestions: { question: string; answerOutline: string; marks: number }[];
  practiceQuestions: { question: string; hint: string; difficulty: QuestionDifficulty }[];
  providerUsed: AIProviderId;
  elapsedMs?: number;
}

export async function generateUnitStudyContentWithAI(input: {
  programmeName: string;
  subjectName: string;
  subjectCode: string;
  regulation: string;
  unitNumber: number;
  unitTitle: string;
  syllabusSummary: string;
  topics: { title: string; content: string; subtopics?: string[] }[];
}): Promise<GeneratedStudyMaterialResponse> {
  const authHeaders = await getAuthHeader();
  const res = await apiFetch('/api/syllabus/generate-study-content', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(input),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    generated?: GeneratedStudyMaterialResponse;
  };

  if (!res.ok || !payload.generated) {
    throw new Error(payload.error || `AI study content generation failed (HTTP ${res.status}).`);
  }

  return payload.generated;
}

export interface TopicAnswerResponse {
  directAnswer: string;
  simpleExplanation: string;
  detailedAnswer: string;
  keyPoints: string[];
  shortQA: { question: string; answer: string; marks: number }[];
  longQA: { question: string; answerOutline: string; marks: number }[];
  providerUsed: AIProviderId;
  elapsedMs?: number;
}

const TOPIC_CACHE_PREFIX = 'allone_topic_ai_v1:';
const UNIT_CACHE_PREFIX = 'allone_unit_ai_v1:';

export function getCachedTopicAnswer(topicId: string): TopicAnswerResponse | null {
  try {
    const raw = localStorage.getItem(`${TOPIC_CACHE_PREFIX}${topicId}`);
    return raw ? (JSON.parse(raw) as TopicAnswerResponse) : null;
  } catch {
    return null;
  }
}

export function getCachedUnitGuide(unitId: string): GeneratedStudyMaterialResponse | null {
  try {
    const raw = localStorage.getItem(`${UNIT_CACHE_PREFIX}${unitId}`);
    return raw ? (JSON.parse(raw) as GeneratedStudyMaterialResponse) : null;
  } catch {
    return null;
  }
}

export async function askAITopicAnswer(input: {
  topicId: string;
  programmeName: string;
  subjectName: string;
  subjectCode: string;
  unitNumber: number;
  unitTitle: string;
  topicTitle: string;
  topicContent: string;
  subtopics?: string[];
  question?: string;
}): Promise<TopicAnswerResponse> {
  const isCustomQuestion = Boolean(input.question && input.question.trim());
  if (!isCustomQuestion) {
    const cached = getCachedTopicAnswer(input.topicId);
    if (cached) return { ...cached, elapsedMs: 0 };
  }

  const authHeaders = await getAuthHeader();
  const res = await apiFetch('/api/ai/topic-answer', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(input),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    answer?: TopicAnswerResponse;
  };

  if (!res.ok || !payload.answer) {
    throw new Error(payload.error || `AI answer request failed (HTTP ${res.status}).`);
  }

  if (!isCustomQuestion) {
    try {
      localStorage.setItem(`${TOPIC_CACHE_PREFIX}${input.topicId}`, JSON.stringify(payload.answer));
    } catch {
      // Cache quota exceeded — safe to skip
    }
  }

  return payload.answer;
}

export async function generateUnitGuideForStudent(input: {
  unitId: string;
  programmeName: string;
  subjectName: string;
  subjectCode: string;
  regulation: string;
  unitNumber: number;
  unitTitle: string;
  syllabusSummary: string;
  topics: { title: string; content: string; subtopics?: string[] }[];
}): Promise<GeneratedStudyMaterialResponse> {
  const cached = getCachedUnitGuide(input.unitId);
  if (cached) return { ...cached, elapsedMs: 0 };

  const authHeaders = await getAuthHeader();
  const res = await apiFetch('/api/ai/unit-guide', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(input),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    generated?: GeneratedStudyMaterialResponse;
  };

  if (!res.ok || !payload.generated) {
    throw new Error(payload.error || `AI unit guide generation failed (HTTP ${res.status}).`);
  }

  try {
    localStorage.setItem(`${UNIT_CACHE_PREFIX}${input.unitId}`, JSON.stringify(payload.generated));
  } catch {
    // Cache quota exceeded — safe to skip
  }

  return payload.generated;
}

export interface MathPdfExtractionResult {
  pageCount: number;
  rawTextPreview: string;
  questions: string[];
}

export interface MathImageRecognitionResult {
  supported: boolean;
  recognizedQuestion: string;
  unclearNote: string;
  providerUsed: AIProviderId;
}

export async function solveMathProblemWithAI(input: {
  question: string;
  mode: MathDifficultyMode;
  programmeName?: string;
  subjectName?: string;
  subjectCode?: string;
  unitTitle?: string;
  syllabusScope?: string;
  followUpContext?: string;
}): Promise<MathSolutionPayload> {
  const authHeaders = await getAuthHeader();
  const res = await apiFetch('/api/math/solve', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(input),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    solution?: MathSolutionPayload;
  };

  if (!res.ok || !payload.solution) {
    throw new Error(payload.error || `Mathematics AI failed (HTTP ${res.status}).`);
  }

  return payload.solution;
}

export async function extractMathPdfWithAI(file: File): Promise<MathPdfExtractionResult> {
  const authHeaders = await getAuthHeader();
  const formData = new FormData();
  formData.append('pdf', file);

  const res = await apiFetch('/api/math/extract-pdf', {
    method: 'POST',
    headers: authHeaders,
    body: formData,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    extracted?: MathPdfExtractionResult;
  };

  if (!res.ok || !payload.extracted) {
    throw new Error(payload.error || `Could not read math PDF (HTTP ${res.status}).`);
  }

  return payload.extracted;
}

export async function recognizeMathImageWithAI(file: File): Promise<MathImageRecognitionResult> {
  const authHeaders = await getAuthHeader();
  const formData = new FormData();
  formData.append('image', file);

  const res = await apiFetch('/api/math/recognize-image', {
    method: 'POST',
    headers: authHeaders,
    body: formData,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
    result?: MathImageRecognitionResult;
  };

  if (!res.ok || !payload.result) {
    throw new Error(payload.error || `Image recognition failed (HTTP ${res.status}).`);
  }

  return payload.result;
}

