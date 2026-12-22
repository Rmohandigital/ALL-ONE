import { extractText, getDocumentProxy } from 'unpdf';
import { cleanEscapedWhitespace, normalizeMathMarkdown } from '../src/utils/mathFormat.js';

export type AIProviderId = 'groq' | 'sambanova' | 'ollama' | 'gemini' | 'none';
export type ActiveProviderId = 'groq' | 'sambanova' | 'ollama';

export interface ProviderStatus {
  gemini: false; // Completely disabled by policy — never called
  groq: boolean;
  sambanova: boolean;
  ollama: boolean;
  primaryProvider: AIProviderId;
  backupProvider: AIProviderId;
  disabledProviders: string[];
  models: {
    groq: string;
    sambanova: string;
    ollama: string;
  };
  statusMessage: string;
}

export interface ExtractedTopicPayload {
  title: string;
  content: string;
  subtopics: string[];
  isImportant: boolean;
  needsReview: boolean;
  reviewNote: string;
}

export interface ExtractedUnitPayload {
  unitNumber: number;
  unitTitle: string;
  syllabusSummary: string;
  learningObjectives: string[];
  sourcePage: string;
  topics: ExtractedTopicPayload[];
  needsReview: boolean;
  reviewNote: string;
}

export interface ExtractedQuestionPayload {
  question: string;
  answerHint: string;
  marks: number;
  difficulty: 'easy' | 'medium' | 'hard';
  sourceType: 'syllabus' | 'ai_generated';
  unitNumber?: number;
}

export interface ExtractedSubjectPayload {
  subjectName: string;
  subjectCode: string;
  credits: number;
  description: string;
  semester: number;
  units: ExtractedUnitPayload[];
  syllabusQuestions: ExtractedQuestionPayload[];
  aiRevisionQuestions: ExtractedQuestionPayload[];
  needsReview: boolean;
  reviewNote: string;
}

export interface SyllabusExtractionPayload {
  programmeName: string;
  university: string;
  regulation: string;
  branchName: string;
  semester: number;
  academicYear: number;
  subjects: ExtractedSubjectPayload[];
  warnings: string[];
  pageCount: number;
  providerUsed: AIProviderId;
  failoverUsed?: boolean;
  elapsedMs: number;
  extractedAtIso: string;
}

export interface StudyContentPayload {
  simpleExplanation: string;
  detailedExplanation: string;
  importantExamTopics: string[];
  revisionNotes: string;
  shortAnswerQuestions: { question: string; answer: string; marks: number }[];
  longAnswerQuestions: { question: string; answerOutline: string; marks: number }[];
  practiceQuestions: { question: string; hint: string; difficulty: 'easy' | 'medium' | 'hard' }[];
  providerUsed: AIProviderId;
  failoverUsed?: boolean;
  elapsedMs: number;
}

export interface TopicAnswerPayload {
  directAnswer: string;
  simpleExplanation: string;
  detailedAnswer: string;
  keyPoints: string[];
  shortQA: { question: string; answer: string; marks: number }[];
  longQA: { question: string; answerOutline: string; marks: number }[];
  providerUsed: AIProviderId;
  failoverUsed?: boolean;
  elapsedMs: number;
}

interface ProviderConfig {
  id: ActiveProviderId;
  label: string;
  endpoint: string;
  model: string;
  getApiKey: () => string | null;
}

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS_ENDPOINT = 'https://api.groq.com/openai/v1/models';
const SAMBANOVA_ENDPOINT = 'https://api.sambanova.ai/v1/chat/completions';
const SAMBANOVA_MODELS_ENDPOINT = 'https://api.sambanova.ai/v1/models';
const PROVIDER_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 20000;
const FAST_PROVIDER_TIMEOUT_MS = Number(process.env.AI_FAST_TIMEOUT_MS) || 14000;
const MODEL_DISCOVERY_TTL_MS = 10 * 60 * 1000;

const FAST_MODEL_PREFERENCE = [
  'llama-3.1-8b-instant',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'qwen/qwen3-32b',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'llama-3.3-70b-versatile',
  'openai/gpt-oss-120b',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'gemma2-9b-it',
  'llama3-8b-8192',
];

const ACCURATE_MODEL_PREFERENCE = [
  'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile',
  'qwen/qwen3.8-27b',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'qwen/qwen3-32b',
  'qwen-qwq-32b',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'openai/gpt-oss-20b',
  'llama-3.1-8b-instant',
  'Meta-Llama-3.3-70B-Instruct',
  'Meta-Llama-3.1-70B-Instruct',
  'Meta-Llama-3.1-8B-Instruct',
];

const NON_CHAT_MODEL_REGEX =
  /(whisper|tts|orpheus|playai|guard|moderation|embed|rerank|safeguard|transcri|audio|image|flux|dall-e|sora|compound-beta)/i;

const discoveredModelsCache = new Map<string, { models: string[]; expiresAt: number }>();
const unavailableModels = new Map<string, number>(); // key: `${endpoint}::${model}` -> expiresAt

export function isUsableChatModel(modelId: string): boolean {
  const clean = modelId.trim();
  if (!clean) return false;
  if (NON_CHAT_MODEL_REGEX.test(clean)) return false;
  return true;
}

export function rankChatModels(
  availableIds: string[],
  mode: 'fast' | 'accurate',
  preferredFirst: string[] = []
): string[] {
  const unique = Array.from(new Set(availableIds.filter(isUsableChatModel)));
  const prefs = [
    ...preferredFirst.filter(Boolean),
    ...(mode === 'fast' ? FAST_MODEL_PREFERENCE : ACCURATE_MODEL_PREFERENCE),
  ];

  const score = (id: string): number => {
    const lower = id.toLowerCase();
    const idx = prefs.findIndex((p) => p.toLowerCase() === lower);
    if (idx !== -1) return idx;
    // Slightly prefer instruct/versatile/instant/oss/llama/qwen chat models over unknown experimental ids
    if (/llama|qwen|gpt-oss|gemma|deepseek|mixtral|mistral/i.test(lower)) return prefs.length + 10;
    return prefs.length + 50;
  };

  return unique.sort((a, b) => score(a) - score(b));
}

function isModelMarkedUnavailable(endpoint: string, model: string): boolean {
  const exp = unavailableModels.get(`${endpoint}::${model}`);
  if (!exp) return false;
  if (Date.now() > exp) {
    unavailableModels.delete(`${endpoint}::${model}`);
    return false;
  }
  return true;
}

function markModelUnavailable(endpoint: string, model: string, ttlMs = 15 * 60 * 1000): void {
  unavailableModels.set(`${endpoint}::${model}`, Date.now() + ttlMs);
}

async function fetchLiveModelIds(modelsEndpoint: string, apiKey: string): Promise<string[]> {
  const cached = discoveredModelsCache.get(modelsEndpoint);
  if (cached && Date.now() < cached.expiresAt) return cached.models;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(modelsEndpoint, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: { id?: string; active?: boolean }[] };
    const ids = (Array.isArray(data.data) ? data.data : [])
      .filter((entry) => entry && typeof entry.id === 'string' && entry.active !== false)
      .map((entry) => entry.id!.trim())
      .filter(isUsableChatModel);
    if (ids.length > 0) {
      discoveredModelsCache.set(modelsEndpoint, {
        models: ids,
        expiresAt: Date.now() + MODEL_DISCOVERY_TTL_MS,
      });
    }
    return ids;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

function readSecret(name: string, placeholder: string): string | null {
  const val = process.env[name]?.trim();
  if (!val || val === placeholder) return null;
  return val;
}

function sanitizeModelOverride(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  // Never treat an API key, bearer token, or UUID pasted into a *_MODEL env var as a model name
  if (
    /^(gsk_|sk-|AIza|sambanova_|pk_|rk_)/i.test(trimmed) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed) ||
    trimmed.length > 64 ||
    !/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

function getGroqFastModel(): string {
  return sanitizeModelOverride(process.env.GROQ_FAST_MODEL, 'llama-3.1-8b-instant');
}

function getGroqModel(): string {
  return sanitizeModelOverride(process.env.GROQ_MODEL, 'llama-3.3-70b-versatile');
}

function getSambaNovaModel(): string {
  return sanitizeModelOverride(process.env.SAMBANOVA_MODEL, 'Meta-Llama-3.3-70B-Instruct');
}

function getGroqKey(): string | null {
  return readSecret('GROQ_API_KEY', 'MY_GROQ_API_KEY');
}

function getSambaNovaKey(): string | null {
  return readSecret('SAMBANOVA_API_KEY', 'MY_SAMBANOVA_API_KEY');
}

/**
 * Resolves the live provider failover chain:
 * 1. Groq discovered/available chat models (ranked for fast vs accurate mode, max 3 tries)
 * 2. SambaNova backup model(s) (if configured)
 * Gemini is COMPLETELY DISABLED and never added to this chain.
 */
async function buildResolvedProviderChain(mode: 'fast' | 'accurate'): Promise<ProviderConfig[]> {
  const chain: ProviderConfig[] = [];
  const groqKey = getGroqKey();
  if (groqKey) {
    const preferred =
      mode === 'fast'
        ? [getGroqFastModel(), getGroqModel()]
        : [getGroqModel(), getGroqFastModel()];
    const liveIds = await fetchLiveModelIds(GROQ_MODELS_ENDPOINT, groqKey);
    const ranked = rankChatModels(
      liveIds.length > 0 ? liveIds : [...preferred, ...FAST_MODEL_PREFERENCE, ...ACCURATE_MODEL_PREFERENCE],
      mode,
      liveIds.length > 0 ? preferred.filter((m) => liveIds.includes(m)) : preferred
    );
    const usable = ranked.filter((m) => !isModelMarkedUnavailable(GROQ_ENDPOINT, m));
    const chosen = (usable.length > 0 ? usable : ranked).slice(0, 3);
    for (const model of chosen) {
      chain.push({
        id: 'groq',
        label: 'Groq',
        endpoint: GROQ_ENDPOINT,
        model,
        getApiKey: getGroqKey,
      });
    }
  }

  const sambaKey = getSambaNovaKey();
  if (sambaKey) {
    const liveSamba = await fetchLiveModelIds(SAMBANOVA_MODELS_ENDPOINT, sambaKey);
    const sambaPref = getSambaNovaModel();
    const rankedSamba = rankChatModels(
      liveSamba.length > 0 ? liveSamba : [sambaPref],
      mode,
      liveSamba.includes(sambaPref) ? [sambaPref] : []
    );
    const model = rankedSamba.find((m) => !isModelMarkedUnavailable(SAMBANOVA_ENDPOINT, m)) || sambaPref;
    chain.push({
      id: 'sambanova',
      label: 'SambaNova',
      endpoint: SAMBANOVA_ENDPOINT,
      model,
      getApiKey: getSambaNovaKey,
    });
  }

  const ollamaEnabled = process.env.ENABLE_OLLAMA === 'true';
  if (ollamaEnabled) {
    const rawOllamaUrl = (process.env.OLLAMA_BASE_URL || 'http://localhost:11434').trim().replace(/\/+$/, '');
    const ollamaModel = sanitizeModelOverride(process.env.OLLAMA_MODEL, 'llama3.2:3b');
    chain.push({
      id: 'ollama',
      label: 'Local Ollama',
      endpoint: `${rawOllamaUrl}/v1/chat/completions`,
      model: ollamaModel,
      getApiKey: () => 'ollama-local',
    });
  }

  return chain;
}

export async function probeLiveProviders(): Promise<{
  groq: { configured: boolean; availableModels: string[]; selectedFast?: string; selectedAccurate?: string; error?: string };
  sambanova: { configured: boolean; availableModels: string[]; error?: string };
  gemini: false;
}> {
  const groqKey = getGroqKey();
  const sambaKey = getSambaNovaKey();

  const groqIds = groqKey ? await fetchLiveModelIds(GROQ_MODELS_ENDPOINT, groqKey) : [];
  const groqFast = groqIds.length > 0 ? rankChatModels(groqIds, 'fast')[0] : undefined;
  const groqAcc = groqIds.length > 0 ? rankChatModels(groqIds, 'accurate')[0] : undefined;

  const sambaIds = sambaKey ? await fetchLiveModelIds(SAMBANOVA_MODELS_ENDPOINT, sambaKey) : [];

  return {
    groq: {
      configured: Boolean(groqKey),
      availableModels: groqIds.slice(0, 12),
      selectedFast: groqFast,
      selectedAccurate: groqAcc,
      ...(groqKey && groqIds.length === 0 ? { error: 'Could not list Groq models' } : {}),
    },
    sambanova: {
      configured: Boolean(sambaKey),
      availableModels: sambaIds.slice(0, 6),
    },
    gemini: false,
  };
}

// Bounded in-memory LRU-style cache (24h TTL, max 250 entries) for instant repeat responses
const AI_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const AI_CACHE_MAX_ENTRIES = 250;
const responseCache = new Map<string, { value: unknown; expiresAt: number }>();
const inflightRequests = new Map<string, Promise<unknown>>();

function getCachedValue<T>(key: string): T | undefined {
  const entry = responseCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return undefined;
  }
  // Refresh insertion order for simple LRU behavior
  responseCache.delete(key);
  responseCache.set(key, entry);
  return entry.value as T;
}

function setCachedValue(key: string, value: unknown): void {
  if (responseCache.size >= AI_CACHE_MAX_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + AI_CACHE_TTL_MS });
}

function buildCacheKey(prefix: string, parts: (string | number | undefined)[]): string {
  return `${prefix}:${parts.map((p) => String(p ?? '').trim().toLowerCase().replace(/\s+/g, ' ')).join('|')}`;
}

export function getAIProviderStatus(): ProviderStatus {
  const groq = Boolean(getGroqKey());
  const sambanova = Boolean(getSambaNovaKey());
  const ollama = process.env.ENABLE_OLLAMA === 'true';

  const primaryProvider: AIProviderId = groq
    ? 'groq'
    : sambanova
      ? 'sambanova'
      : ollama
        ? 'ollama'
        : 'none';
  const backupProvider: AIProviderId =
    groq && sambanova ? 'sambanova' : (groq || sambanova) && ollama ? 'ollama' : 'none';

  const cachedGroq = discoveredModelsCache.get(GROQ_MODELS_ENDPOINT)?.models;
  const groqFastLabel = cachedGroq?.length ? rankChatModels(cachedGroq, 'fast')[0] : getGroqFastModel();
  const groqAccLabel = cachedGroq?.length ? rankChatModels(cachedGroq, 'accurate')[0] : getGroqModel();
  const cachedSamba = discoveredModelsCache.get(SAMBANOVA_MODELS_ENDPOINT)?.models;
  const sambaLabel = cachedSamba?.length ? rankChatModels(cachedSamba, 'accurate')[0] : getSambaNovaModel();
  const ollamaLabel = ollama ? sanitizeModelOverride(process.env.OLLAMA_MODEL, 'llama3.2:3b') : 'disabled';

  let statusMessage =
    'No active free AI provider configured. Set GROQ_API_KEY (primary), optional SAMBANOVA_API_KEY, or ENABLE_OLLAMA=true.';
  if (groq && sambanova) {
    statusMessage = `Groq primary ready (${groqFastLabel} fast / ${groqAccLabel} math & PDF) · SambaNova backup (${sambaLabel})${ollama ? ` · Local Ollama (${ollamaLabel})` : ''} · Gemini & OpenAI disabled.`;
  } else if (groq) {
    statusMessage = `Groq primary ready (${groqFastLabel} fast / ${groqAccLabel} math & PDF)${ollama ? ` · Local Ollama (${ollamaLabel})` : ' · SambaNova backup not configured'} · Gemini & OpenAI disabled.`;
  } else if (sambanova) {
    statusMessage = `Groq key missing — SambaNova active as backup (${sambaLabel}) · Gemini & OpenAI disabled.`;
  } else if (ollama) {
    statusMessage = `Local Ollama active (${ollamaLabel}) — zero-cost offline mode · Gemini & OpenAI disabled.`;
  }

  return {
    gemini: false,
    groq,
    sambanova,
    ollama,
    primaryProvider,
    backupProvider,
    disabledProviders: ['gemini', 'openai'],
    models: {
      groq: `${groqFastLabel} / ${groqAccLabel}`,
      sambanova: sambaLabel,
      ollama: ollamaLabel,
    },
    statusMessage,
  };
}

function redactSecrets(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/gsk_[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/AIza[A-Za-z0-9_-]+/g, '[REDACTED]')
    .slice(0, 260);
}

const MATH_DETECTION_REGEX =
  /\b(math|maths|mathematics|matrix|matrices|eigenvalue|eigenvector|determinant|rank|echelon|cayley|hamilton|quadratic|diagonaliz|jacobian|calculus|derivative|differenti|integral|integration|partial|taylor|maclaurin|beta|gamma|mean\s+value|rolle|lagrange|cauchy|laplace|fourier|z-transform|convolution|ode|pde|differential\s+equation|vector|curl|divergence|gradient|stokes|gauss|green'?s?\s+theorem|complex|residue|analytic|euler|runge|newton|raphson|simpson|trapezoidal|interpolation|probability|bayes|poisson|binomial|normal\s+distribution|variance|standard\s+deviation|correlation|regression|statistics|algebra|trigonometr|logarithm|polynomial|limit|series|convergen|solve|evaluate|compute|calculate|simplify|prove|verify|find\s+the\s+value|kvl|kcl|ohm|impedance|phasor|torque|stress|strain|deflection|entropy|efficiency|big[- ]o|time\s+complexity|recurrence|master\s+theorem|modulus|gcd|discrete)\b|[=+^]|\\frac|\\int|\\sum|\\lim|d\/dx|dy\/dx/i;

function isMathOrNumericalQuery(...parts: (string | undefined)[]): boolean {
  const combined = parts.filter(Boolean).join(' ');
  return MATH_DETECTION_REGEX.test(combined);
}

export async function extractPdfTextAndPages(buffer: Buffer): Promise<{ text: string; pageCount: number }> {
  const uint8 = new Uint8Array(buffer);
  const pdf = await getDocumentProxy(uint8);
  const pageCount = pdf.numPages || 0;
  const result = await extractText(pdf, { mergePages: true });
  const text = typeof result.text === 'string' ? result.text.trim() : '';
  return { text, pageCount };
}

export function safeJsonParse(raw: string): Record<string, unknown> {
  // Strip <think>...</think> reasoning blocks emitted by reasoning models (e.g. Qwen3 / DeepSeek)
  const stripped = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fencedMatch = stripped.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : stripped;
  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
    }
    throw new Error('AI response could not be parsed as valid structured JSON.');
  }
}

async function callOpenAICompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  options?: {
    temperature?: number;
    timeoutMs?: number;
    maxTokens?: number;
    useJsonMode?: boolean;
    mode?: 'fast' | 'accurate';
    useReasoningEffort?: boolean;
  }
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options?.timeoutMs ?? PROVIDER_TIMEOUT_MS);
  const useJsonMode = options?.useJsonMode !== false;
  const isGptOss = /gpt-oss/i.test(model);
  const isReasoningModel = /gpt-oss|qwen3|qwq|deepseek-r1/i.test(model);
  const useReasoningEffort = options?.useReasoningEffort !== false && isGptOss;
  const effectiveMaxTokens = isReasoningModel
    ? Math.max(options?.maxTokens ?? 0, options?.mode === 'fast' ? 3000 : 4500)
    : options?.maxTokens;
  try {
    const bodyPayload: Record<string, unknown> = {
      model,
      ...(useJsonMode ? { response_format: { type: 'json_object' } } : {}),
      temperature: options?.temperature ?? 0.2,
      ...(effectiveMaxTokens ? { max_tokens: effectiveMaxTokens } : {}),
      ...(useReasoningEffort ? { reasoning_effort: options?.mode === 'fast' ? 'low' : 'medium' } : {}),
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    };

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      // Retry cleanly without reasoning_effort if unsupported
      if (useReasoningEffort && response.status === 400 && /reasoning_effort|unknown|unrecognized/i.test(errText)) {
        clearTimeout(timeout);
        return await callOpenAICompatible(endpoint, apiKey, model, systemPrompt, userPrompt, {
          ...options,
          useReasoningEffort: false,
        });
      }
      // Retry cleanly without response_format if the model rejects json_object or json validation fails
      if (
        useJsonMode &&
        response.status === 400 &&
        /response_format|json_validate_failed|json_object|structured/i.test(errText)
      ) {
        clearTimeout(timeout);
        return await callOpenAICompatible(endpoint, apiKey, model, systemPrompt, userPrompt, {
          ...options,
          useJsonMode: false,
        });
      }
      if (response.status === 404 || /model_not_found|does not exist|decommissioned/i.test(errText)) {
        markModelUnavailable(endpoint, model);
        throw new Error(`HTTP 404 (model unavailable): ${model}`);
      }
      if (response.status === 402 || /PAYMENT_METHOD_REQUIRED/i.test(errText)) {
        markModelUnavailable(endpoint, model, 5 * 60 * 1000);
        throw new Error(`HTTP 402 (billing/payment method required on provider account)`);
      }
      const reason =
        response.status === 429
          ? 'rate limit reached'
          : response.status >= 500
            ? 'service temporarily unavailable'
            : `request error`;
      throw new Error(`HTTP ${response.status} (${reason}): ${redactSecrets(errText)}`);
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content || !content.trim()) {
      throw new Error('Empty response received from provider.');
    }
    return content;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Request timed out after ${Math.round((options?.timeoutMs ?? PROVIDER_TIMEOUT_MS) / 1000)}s`);
    }
    throw err instanceof Error ? new Error(redactSecrets(err.message)) : new Error('Unknown network error');
  } finally {
    clearTimeout(timeout);
  }
}

export interface FailoverResult<T> {
  data: T;
  providerUsed: ActiveProviderId;
  attemptedProviders: ActiveProviderId[];
  failoverUsed: boolean;
  elapsedMs: number;
}

/**
 * Central AI Provider Failover Manager:
 * - Always calls Groq FIRST when configured.
 * - Only invokes SambaNova if Groq is unconfigured, errors, rate-limits, times out, or fails JSON/schema validation.
 * - Never calls both providers when Groq succeeds.
 * - Never calls Gemini under any circumstance.
 */
export async function executeWithFailover<T>(params: {
  operationLabel: string;
  systemPrompt: string;
  userPrompt: string;
  mode?: 'fast' | 'accurate';
  temperature?: number;
  timeoutMs?: number;
  maxTokens?: number;
  validate: (parsed: Record<string, unknown>) => T;
  // Injectable transport strictly for automated unit testing without hitting external APIs
  _transport?: (
    provider: { id: ActiveProviderId; endpoint: string; model: string; apiKey: string },
    systemPrompt: string,
    userPrompt: string
  ) => Promise<string>;
  _chainOverride?: ProviderConfig[];
}): Promise<FailoverResult<T>> {
  const startedAt = Date.now();
  const chain = params._chainOverride ?? (await buildResolvedProviderChain(params.mode ?? 'accurate'));
  const attemptedProviders: ActiveProviderId[] = [];
  const errors: string[] = [];
  const transport = params._transport;

  for (let i = 0; i < chain.length; i++) {
    const provider = chain[i];
    const apiKey = provider.getApiKey();
    if (!apiKey) {
      errors.push(`${provider.label}: API key not configured`);
      continue;
    }

    attemptedProviders.push(provider.id);
    try {
      const raw = transport
        ? await transport(
            { id: provider.id, endpoint: provider.endpoint, model: provider.model, apiKey },
            params.systemPrompt,
            params.userPrompt
          )
        : await callOpenAICompatible(
            provider.endpoint,
            apiKey,
            provider.model,
            params.systemPrompt,
            params.userPrompt,
            {
              temperature: params.temperature,
              timeoutMs: params.timeoutMs ?? (params.mode === 'fast' ? FAST_PROVIDER_TIMEOUT_MS : PROVIDER_TIMEOUT_MS),
              maxTokens: params.maxTokens,
              mode: params.mode ?? 'accurate',
            }
          );

      const parsed = safeJsonParse(raw);
      const validated = params.validate(parsed);
      return {
        data: validated,
        providerUsed: provider.id,
        attemptedProviders,
        failoverUsed: attemptedProviders.length > 1 || provider.id !== 'groq',
        elapsedMs: Date.now() - startedAt,
      };
    } catch (err) {
      const msg = err instanceof Error ? redactSecrets(err.message) : 'Unexpected provider error';
      errors.push(`${provider.label} (${provider.model}): ${msg}`);
    }
  }

  if (attemptedProviders.length === 0) {
    throw new Error(
      `${params.operationLabel} could not start because neither GROQ_API_KEY (primary) nor SAMBANOVA_API_KEY (backup) is configured on the server. Gemini is disabled.`
    );
  }

  throw new Error(
    `${params.operationLabel} failed on all configured providers (${errors.join(' | ')}). Please retry in a moment.`
  );
}

// ---------------------------------------------------------------------------
// 1. Syllabus PDF Extraction (Groq primary -> SambaNova backup)
// ---------------------------------------------------------------------------
const SYLLABUS_SYSTEM_PROMPT = `You are an academic syllabus extraction engine for the ALL ONE platform.
Extract ONLY the actual content present in the uploaded syllabus PDF text.
STRICT ACCURACY RULES:
1. Preserve the original syllabus meaning, subject names, subject codes, credits, unit numbers, unit titles, topics, subtopics, and learning objectives.
2. NEVER invent missing subject names, official subject codes, unit titles, or syllabus topics.
3. If any field is unclear, partially readable, or missing from the document, leave it empty or write a brief factual note and set needsReview=true with a clear reviewNote.
4. Put questions explicitly printed in the PDF under syllabusQuestions. If none exist in the PDF, return an empty array for syllabusQuestions.
5. You may provide up to 3 recommended revision questions per subject strictly derived from the extracted topics under aiRevisionQuestions (these are explicitly marked AI-generated in the app).
6. Do NOT mix content from other programmes, branches, or regulations.
7. Return ONLY clean, valid JSON strictly matching the requested schema.`;

function normalizeExtraction(
  parsed: Record<string, unknown>,
  meta: {
    programmeId: string;
    university: string;
    regulation: string;
    branchName: string;
    semester: number;
    academicYear: number;
    pageCount: number;
  }
): Omit<SyllabusExtractionPayload, 'providerUsed' | 'failoverUsed' | 'elapsedMs'> {
  const rawSubjects = Array.isArray(parsed.subjects) ? parsed.subjects : [];
  const warnings: string[] = Array.isArray(parsed.warnings)
    ? parsed.warnings.map((w) => String(w || '').trim()).filter(Boolean).slice(0, 30)
    : [];

  const subjects: ExtractedSubjectPayload[] = rawSubjects
    .map((entry) => {
      const s = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      const rawUnits = Array.isArray(s.units) ? s.units : [];
      const units: ExtractedUnitPayload[] = rawUnits
        .map((uEntry, uIdx) => {
          const u = (uEntry && typeof uEntry === 'object' ? uEntry : {}) as Record<string, unknown>;
          const rawTopics = Array.isArray(u.topics) ? u.topics : [];
          const topics: ExtractedTopicPayload[] = rawTopics
            .map((tEntry) => {
              const t = (tEntry && typeof tEntry === 'object' ? tEntry : {}) as Record<string, unknown>;
              const title = String(t.title || '').trim().slice(0, 220);
              if (!title) return null;
              return {
                title,
                content: String(t.content || '').trim().slice(0, 6000),
                subtopics: Array.isArray(t.subtopics)
                  ? t.subtopics.map((st) => String(st || '').trim()).filter(Boolean).slice(0, 40)
                  : [],
                isImportant: Boolean(t.isImportant),
                needsReview: Boolean(t.needsReview),
                reviewNote: String(t.reviewNote || '').trim().slice(0, 400),
              };
            })
            .filter((item): item is ExtractedTopicPayload => item !== null);

          const unitTitle = String(u.unitTitle || '').trim().slice(0, 200);
          const unitNum = Number(u.unitNumber);
          return {
            unitNumber: Number.isFinite(unitNum) && unitNum >= 1 ? Math.min(12, Math.round(unitNum)) : uIdx + 1,
            unitTitle: unitTitle || `Unit ${uIdx + 1}`,
            syllabusSummary: String(u.syllabusSummary || '').trim().slice(0, 3000),
            learningObjectives: Array.isArray(u.learningObjectives)
              ? u.learningObjectives.map((lo) => String(lo || '').trim()).filter(Boolean).slice(0, 20)
              : [],
            sourcePage: String(u.sourcePage || '').trim().slice(0, 40),
            topics,
            needsReview: Boolean(u.needsReview) || !unitTitle,
            reviewNote: String(u.reviewNote || (!unitTitle ? 'Unit title unclear in PDF; please verify.' : '')).trim().slice(0, 400),
          };
        })
        .sort((a, b) => a.unitNumber - b.unitNumber);

      const normalizeQs = (arr: unknown, sourceType: 'syllabus' | 'ai_generated'): ExtractedQuestionPayload[] => {
        if (!Array.isArray(arr)) return [];
        const results: ExtractedQuestionPayload[] = [];
        for (const qEntry of arr) {
          const q = (qEntry && typeof qEntry === 'object' ? qEntry : {}) as Record<string, unknown>;
          const question = String(q.question || '').trim().slice(0, 1500);
          if (question.length < 5) continue;
          const rawDiff = String(q.difficulty || 'medium').toLowerCase();
          const difficulty: 'easy' | 'medium' | 'hard' =
            rawDiff === 'easy' || rawDiff === 'hard' ? rawDiff : 'medium';
          const marks = Number(q.marks);
          const item: ExtractedQuestionPayload = {
            question,
            answerHint: String(q.answerHint || '').trim().slice(0, 3000),
            marks: Number.isFinite(marks) && marks >= 1 ? Math.min(100, Math.round(marks)) : 5,
            difficulty,
            sourceType,
          };
          const parsedUnit = Number(q.unitNumber);
          if (Number.isFinite(parsedUnit) && parsedUnit >= 1) {
            item.unitNumber = Math.round(parsedUnit);
          }
          results.push(item);
          if (results.length >= 20) break;
        }
        return results;
      };

      const subjectName = String(s.subjectName || '').trim().slice(0, 180);
      const subjectCode = String(s.subjectCode || '').trim().toUpperCase().slice(0, 40);
      const credits = Number(s.credits);
      const semNum = Number(s.semester);

      return {
        subjectName,
        subjectCode,
        credits: Number.isFinite(credits) && credits >= 0 ? Math.min(20, credits) : 0,
        description: String(s.description || '').trim().slice(0, 1500),
        semester: Number.isFinite(semNum) && semNum >= 1 ? Math.min(8, Math.round(semNum)) : meta.semester,
        units,
        syllabusQuestions: normalizeQs(s.syllabusQuestions, 'syllabus'),
        aiRevisionQuestions: normalizeQs(s.aiRevisionQuestions, 'ai_generated'),
        needsReview: Boolean(s.needsReview) || !subjectName || !subjectCode || units.length === 0,
        reviewNote: String(
          s.reviewNote ||
            (!subjectName || !subjectCode
              ? 'Subject name or official code unclear in PDF; please verify before publishing.'
              : units.length === 0
                ? 'No units extracted for this subject; review source PDF.'
                : '')
        )
          .trim()
          .slice(0, 400),
      };
    })
    .filter((s) => s.subjectName || s.subjectCode || s.units.length > 0);

  if (subjects.length === 0) {
    warnings.push('No subjects could be confidently extracted from the uploaded PDF. Check whether the PDF is scanned/image-only or incomplete.');
  }

  return {
    programmeName: String(parsed.programmeName || (meta.programmeId === 'btech' ? 'B.Tech' : 'Degree')).trim(),
    university: String(parsed.university || meta.university).trim(),
    regulation: String(parsed.regulation || meta.regulation).trim(),
    branchName: String(parsed.branchName || meta.branchName).trim(),
    semester: Number(parsed.semester) || meta.semester,
    academicYear: Number(parsed.academicYear) || meta.academicYear,
    subjects,
    warnings,
    pageCount: meta.pageCount,
    extractedAtIso: new Date().toISOString(),
  };
}

export async function runSyllabusExtraction(
  pdfBuffer: Buffer,
  meta: {
    fileName: string;
    programmeId: 'btech' | 'degree';
    university: string;
    regulation: string;
    branchName: string;
    semester: number;
    academicYear: number;
  }
): Promise<SyllabusExtractionPayload> {
  const { text: extractedText, pageCount } = await extractPdfTextAndPages(pdfBuffer).catch(() => ({
    text: '',
    pageCount: 0,
  }));

  const trimmedText = extractedText.slice(0, 45000);
  if (trimmedText.length < 40) {
    throw new Error(
      'No selectable text layer was found in this PDF. Please upload a text-based PDF (OCR-scanned PDFs require selectable text for Groq and SambaNova processing).'
    );
  }

  const contextHeader = [
    `Uploaded PDF Filename: ${meta.fileName}`,
    `Expected Programme: ${meta.programmeId === 'btech' ? 'B.Tech' : 'Degree'}`,
    `Expected University: ${meta.university || 'Verify from PDF'}`,
    `Expected Regulation: ${meta.regulation || 'Verify from PDF'}`,
    `Expected Branch: ${meta.branchName || 'Verify from PDF'}`,
    `Expected Academic Year: ${meta.academicYear}`,
    `Expected Semester: ${meta.semester}`,
    `PDF Page Count: ${pageCount || 'Unknown'}`,
  ].join('\n');

  const userPrompt = `${contextHeader}\n\nReturn JSON with top-level keys: programmeName, university, regulation, branchName, semester, academicYear, warnings (string[]), subjects (array of {subjectName, subjectCode, credits, description, semester, needsReview, reviewNote, units: [{unitNumber, unitTitle, syllabusSummary, learningObjectives, sourcePage, needsReview, reviewNote, topics: [{title, content, subtopics, isImportant, needsReview, reviewNote}]}], syllabusQuestions: [{question, answerHint, marks, difficulty, unitNumber}], aiRevisionQuestions: [{question, answerHint, marks, difficulty, unitNumber}]}).\n\n--- EXTRACTED PDF TEXT ---\n${trimmedText}`;

  const result = await executeWithFailover({
    operationLabel: 'Syllabus extraction',
    systemPrompt: SYLLABUS_SYSTEM_PROMPT,
    userPrompt,
    temperature: 0.1,
    timeoutMs: 45000,
    validate: (parsed) => {
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.subjects)) {
        throw new Error('Provider returned JSON without a valid subjects array.');
      }
      return normalizeExtraction(parsed, { ...meta, pageCount });
    },
  });

  return {
    ...result.data,
    providerUsed: result.providerUsed,
    failoverUsed: result.failoverUsed,
    elapsedMs: result.elapsedMs,
  };
}

// ---------------------------------------------------------------------------
// 2. Unit AI Study Guide Generation (Groq primary -> SambaNova backup)
// ---------------------------------------------------------------------------
const STUDY_SYSTEM_PROMPT = `You are an academic study material generator for ALL ONE.
Use ONLY the provided official syllabus unit and topics as the source of truth.
Do NOT introduce unrelated topics outside the syllabus unit.
Every generated question and note will be clearly labelled AI-generated in the platform—never claim these questions are official university exam papers.
MATHEMATICS & NUMERICAL ACCURACY RULES:
- Format EVERY mathematical formula, fraction, matrix, integral, derivative, limit, root, exponent, and Greek symbol using valid LaTeX: $...$ for inline math and $$...$$ on its own line for display equations.
- For matrices use \\begin{bmatrix} ... \\end{bmatrix} on its own $$...$$ display block.
- Put each row operation (e.g., $R_2 \\rightarrow R_2 - 2R_1$) and each resulting matrix on its own separate line.
- Never emit literal escaped \\n characters; use actual JSON newlines inside strings.
- Verify every arithmetic sign, matrix determinant/trace, eigenvalue, derivative, and integration limit step-by-step before outputting the final answer.
Return ONLY valid JSON with keys: simpleExplanation (string), detailedExplanation (string), importantExamTopics (string[]), revisionNotes (string), shortAnswerQuestions ([{question, answer, marks}]), longAnswerQuestions ([{question, answerOutline, marks}]), practiceQuestions ([{question, hint, difficulty}]).`;

function cleanMathText(val: unknown, maxLen: number): string {
  return normalizeMathMarkdown(cleanEscapedWhitespace(String(val || '').trim())).slice(0, maxLen);
}

function normalizeStudyContent(
  parsed: Record<string, unknown>
): Omit<StudyContentPayload, 'providerUsed' | 'failoverUsed' | 'elapsedMs'> {
  const shortAnswerQuestions = (Array.isArray(parsed.shortAnswerQuestions) ? parsed.shortAnswerQuestions : [])
    .map((item) => {
      const q = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        question: cleanMathText(q.question, 600),
        answer: cleanMathText(q.answer, 1500),
        marks: Math.max(1, Math.min(10, Math.round(Number(q.marks) || 2))),
      };
    })
    .filter((q) => q.question && q.answer)
    .slice(0, 10);

  const longAnswerQuestions = (Array.isArray(parsed.longAnswerQuestions) ? parsed.longAnswerQuestions : [])
    .map((item) => {
      const q = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        question: cleanMathText(q.question, 700),
        answerOutline: cleanMathText(q.answerOutline, 2500),
        marks: Math.max(5, Math.min(20, Math.round(Number(q.marks) || 10))),
      };
    })
    .filter((q) => q.question && q.answerOutline)
    .slice(0, 8);

  const practiceQuestions = (Array.isArray(parsed.practiceQuestions) ? parsed.practiceQuestions : [])
    .map((item) => {
      const q = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const rawDiff = String(q.difficulty || 'medium').toLowerCase();
      const difficulty: 'easy' | 'medium' | 'hard' =
        rawDiff === 'easy' || rawDiff === 'hard' ? rawDiff : 'medium';
      return {
        question: cleanMathText(q.question, 600),
        hint: cleanMathText(q.hint, 1000),
        difficulty,
      };
    })
    .filter((q) => q.question)
    .slice(0, 10);

  const simpleExplanation = cleanMathText(parsed.simpleExplanation, 6000);
  const detailedExplanation = cleanMathText(parsed.detailedExplanation, 10000);
  if (!simpleExplanation && !detailedExplanation && shortAnswerQuestions.length === 0) {
    throw new Error('Provider returned empty study material JSON.');
  }

  return {
    simpleExplanation,
    detailedExplanation,
    importantExamTopics: (Array.isArray(parsed.importantExamTopics) ? parsed.importantExamTopics : [])
      .map((t) => cleanMathText(t, 400))
      .filter(Boolean)
      .slice(0, 20),
    revisionNotes: cleanMathText(parsed.revisionNotes, 8000),
    shortAnswerQuestions,
    longAnswerQuestions,
    practiceQuestions,
  };
}

export async function runStudyContentGeneration(input: {
  programmeName: string;
  subjectName: string;
  subjectCode: string;
  regulation: string;
  unitNumber: number;
  unitTitle: string;
  syllabusSummary: string;
  topics: { title: string; content: string; subtopics?: string[] }[];
}): Promise<StudyContentPayload> {
  const topicText = input.topics
    .map((t, i) => {
      const subs = t.subtopics?.length ? ` (Subtopics: ${t.subtopics.join(', ')})` : '';
      return `${i + 1}. ${t.title}${subs}\n   ${t.content}`;
    })
    .join('\n');

  const mathHeavy = isMathOrNumericalQuery(
    input.subjectName,
    input.unitTitle,
    input.syllabusSummary,
    ...input.topics.map((t) => `${t.title} ${t.content}`)
  );

  const userPrompt = [
    `Programme: ${input.programmeName}`,
    `Regulation: ${input.regulation}`,
    `Subject: ${input.subjectName} (${input.subjectCode})`,
    `Unit ${input.unitNumber}: ${input.unitTitle}`,
    `Syllabus Summary: ${input.syllabusSummary}`,
    `Topics:\n${topicText || 'No individual topics listed; use the unit title and summary strictly.'}`,
    '',
    'Generate comprehensive student study material grounded strictly in the above syllabus unit:',
    '- simpleExplanation: clear beginner-friendly overview',
    '- detailedExplanation: thorough structured explanation covering the listed topics',
    '- importantExamTopics: concise bullet list of key syllabus concepts',
    '- revisionNotes: crisp last-minute revision summary',
    '- shortAnswerQuestions: 4-5 short-answer questions (2-3 marks) with concise answers',
    '- longAnswerQuestions: 3-4 essay/analytical questions (10 marks) with structured answer outlines',
    '- practiceQuestions: 4 practice questions with hints and difficulty ("easy" | "medium" | "hard")',
  ].join('\n');

  const cacheKey = buildCacheKey('unit-guide-v2', [
    input.programmeName,
    input.subjectCode,
    input.regulation,
    input.unitNumber,
    input.unitTitle,
  ]);
  const cached = getCachedValue<StudyContentPayload>(cacheKey);
  if (cached) {
    return { ...cached, elapsedMs: 0 };
  }

  const inflight = inflightRequests.get(cacheKey);
  if (inflight) {
    return (await inflight) as StudyContentPayload;
  }

  const task = (async (): Promise<StudyContentPayload> => {
    const result = await executeWithFailover({
      operationLabel: 'AI study guide generation',
      systemPrompt: STUDY_SYSTEM_PROMPT,
      userPrompt,
      mode: mathHeavy ? 'accurate' : 'fast',
      temperature: mathHeavy ? 0.1 : 0.25,
      timeoutMs: mathHeavy ? 24000 : 16000,
      maxTokens: mathHeavy ? 2600 : 2200,
      validate: normalizeStudyContent,
    });

    const payload: StudyContentPayload = {
      ...result.data,
      providerUsed: result.providerUsed,
      failoverUsed: result.failoverUsed,
      elapsedMs: result.elapsedMs,
    };
    setCachedValue(cacheKey, payload);
    return payload;
  })();

  inflightRequests.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightRequests.delete(cacheKey);
  }
}

// ---------------------------------------------------------------------------
// 3. Topic Answer & Maths Problem Solver (Groq primary -> SambaNova backup)
// ---------------------------------------------------------------------------
const TOPIC_ANSWER_SYSTEM_PROMPT = `You are a fast, highly accurate academic tutor for ALL ONE (JNTUH B.Tech & Osmania University Degree CBCS).
Answer strictly based on the given syllabus topic. Be clear, exam-oriented, concise, and easy to memorize.
If the student asked a specific question or math problem, solve it directly and completely in directAnswer first.
If no specific question was asked, leave directAnswer empty and focus on complete exam-ready explanations and Q&A.
CRITICAL MATHEMATICS & NUMERICAL ACCURACY RULES:
1. For ANY math, matrix, calculus, probability, physics, or numerical problem, format directAnswer cleanly with these exact section headings separated by blank lines:
   **QUESTION**
   **GIVEN INFORMATION**
   **WHAT WE NEED TO FIND**
   **FORMULA OR METHOD**
   **STEP-BY-STEP SOLUTION**
   **FINAL ANSWER**
   **VERIFICATION**
2. Double-check EVERY arithmetic operation, sign, row reduction, fraction, exponent, and boundary limit before writing the final answer.
3. Format ALL equations, fractions, matrices, integrals, summations, derivatives, limits, vectors, and symbols in valid LaTeX:
   - Inline math: $...$
   - Display equations: $$...$$ on its OWN line surrounded by blank lines
   - Matrices: $$\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}$$ on its own separate display block (NEVER combine two matrices on the same line)
   - Row operations: write each row operation on its own separate line (e.g. $R_2 \\rightarrow R_2 - 2R_1$ on one line, $R_3 \\rightarrow R_3 - R_1$ on the next line, followed by the resulting matrix in $$...$$)
   - Fractions: \\frac{a}{b}, Integrals: \\int_{a}^{b} f(x)\\,dx
4. Never leave raw LaTeX commands outside $...$ or $$...$$ delimiters.
5. Never mix multiple questions together in one answer, and NEVER output literal escaped \\n sequences in prose—use real newline breaks inside JSON strings.
6. Remember JSON escaping: double every backslash before LaTeX commands inside JSON strings (e.g., \\\\frac, \\\\begin{bmatrix}, \\\\rightarrow).
Return ONLY valid JSON with keys: directAnswer (string), simpleExplanation (string), detailedAnswer (string), keyPoints (string[]), shortQA ([{question, answer, marks}]), longQA ([{question, answerOutline, marks}]).`;

function normalizeTopicAnswer(
  parsed: Record<string, unknown>
): Omit<TopicAnswerPayload, 'providerUsed' | 'failoverUsed' | 'elapsedMs'> {
  const directAnswer = cleanMathText(parsed.directAnswer, 6000);
  const simpleExplanation = cleanMathText(parsed.simpleExplanation, 3500);
  const detailedAnswer = cleanMathText(parsed.detailedAnswer, 9000);

  if (!directAnswer && !simpleExplanation && !detailedAnswer) {
    throw new Error('Provider returned empty topic answer JSON.');
  }

  return {
    directAnswer,
    simpleExplanation,
    detailedAnswer,
    keyPoints: (Array.isArray(parsed.keyPoints) ? parsed.keyPoints : [])
      .map((p) => cleanMathText(p, 500))
      .filter(Boolean)
      .slice(0, 10),
    shortQA: (Array.isArray(parsed.shortQA) ? parsed.shortQA : [])
      .map((entry) => {
        const q = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        return {
          question: cleanMathText(q.question, 500),
          answer: cleanMathText(q.answer, 1500),
          marks: Math.max(1, Math.min(5, Math.round(Number(q.marks) || 2))),
        };
      })
      .filter((q) => q.question && q.answer)
      .slice(0, 5),
    longQA: (Array.isArray(parsed.longQA) ? parsed.longQA : [])
      .map((entry) => {
        const q = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        return {
          question: cleanMathText(q.question, 600),
          answerOutline: cleanMathText(q.answerOutline, 2500),
          marks: Math.max(5, Math.min(15, Math.round(Number(q.marks) || 10))),
        };
      })
      .filter((q) => q.question && q.answerOutline)
      .slice(0, 4),
  };
}

export async function runTopicAnswerGeneration(input: {
  programmeName: string;
  subjectName: string;
  subjectCode: string;
  unitNumber: number;
  unitTitle: string;
  topicTitle: string;
  topicContent: string;
  subtopics?: string[];
  question?: string;
}): Promise<TopicAnswerPayload> {
  const mathHeavy = isMathOrNumericalQuery(
    input.subjectName,
    input.unitTitle,
    input.topicTitle,
    input.topicContent,
    input.question
  );

  const userPrompt = [
    `Programme: ${input.programmeName}`,
    `Subject: ${input.subjectName} (${input.subjectCode})`,
    `Unit ${input.unitNumber}: ${input.unitTitle}`,
    `Topic: ${input.topicTitle}`,
    `Syllabus Scope: ${input.topicContent}`,
    input.subtopics?.length ? `Subtopics: ${input.subtopics.join(', ')}` : '',
    input.question ? `Student Specific Question: ${input.question}` : '',
    '',
    'Produce an accurate, exam-ready JSON response:',
    input.question
      ? '- directAnswer: complete, verified answer to the student specific question (with step-by-step LaTeX calculation and verification check if math/numerical)'
      : '- directAnswer: ""',
    '- simpleExplanation: easy beginner-friendly explanation in 2-4 crisp sentences',
    '- detailedAnswer: structured exam-ready answer with clear headings/bullets (suitable for 5-10 marks)',
    '- keyPoints: 4-6 short memory bullets/formulas for quick revision',
    '- shortQA: 3 short exam questions (2-3 marks) with crisp answers',
    '- longQA: 1-2 essay/analytical exam questions (10 marks) with structured answer outline',
  ]
    .filter(Boolean)
    .join('\n');

  const cacheKey = buildCacheKey('topic-answer-v2', [
    input.programmeName,
    input.subjectCode,
    input.unitNumber,
    input.topicTitle,
    input.question || '',
  ]);
  const cached = getCachedValue<TopicAnswerPayload>(cacheKey);
  if (cached) {
    return { ...cached, elapsedMs: 0 };
  }

  const inflight = inflightRequests.get(cacheKey);
  if (inflight) {
    return (await inflight) as TopicAnswerPayload;
  }

  const task = (async (): Promise<TopicAnswerPayload> => {
    const result = await executeWithFailover({
      operationLabel: 'AI topic answer',
      systemPrompt: TOPIC_ANSWER_SYSTEM_PROMPT,
      userPrompt,
      mode: mathHeavy ? 'accurate' : 'fast',
      temperature: mathHeavy ? 0.05 : 0.25,
      timeoutMs: mathHeavy ? 22000 : 14000,
      maxTokens: mathHeavy ? 2000 : 1350,
      validate: normalizeTopicAnswer,
    });

    const payload: TopicAnswerPayload = {
      ...result.data,
      providerUsed: result.providerUsed,
      failoverUsed: result.failoverUsed,
      elapsedMs: result.elapsedMs,
    };
    setCachedValue(cacheKey, payload);
    return payload;
  })();

  inflightRequests.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightRequests.delete(cacheKey);
  }
}
