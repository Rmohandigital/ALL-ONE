// server.ts
import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import multer from "multer";
import { getApps, getApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "all-one-e3299",
  appId: "1:719808900689:web:66ac5157947651c9371270",
  apiKey: "AIzaSyCyF2W7BFsXTjZwoD1OkO3IQwloQZaYlA4",
  authDomain: "all-one-e3299.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-4dbc1bc1-faa1-4841-b195-9335037a1444",
  storageBucket: "all-one-e3299.firebasestorage.app",
  messagingSenderId: "719808900689",
  measurementId: "",
  oAuthClientId: "719808900689-b11ersl19hcjccanq7fk430un36b8min.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// server/aiProviders.ts
import { extractText, getDocumentProxy } from "unpdf";
var GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
var GROQ_MODELS_ENDPOINT = "https://api.groq.com/openai/v1/models";
var SAMBANOVA_ENDPOINT = "https://api.sambanova.ai/v1/chat/completions";
var SAMBANOVA_MODELS_ENDPOINT = "https://api.sambanova.ai/v1/models";
var PROVIDER_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 2e4;
var FAST_PROVIDER_TIMEOUT_MS = Number(process.env.AI_FAST_TIMEOUT_MS) || 14e3;
var MODEL_DISCOVERY_TTL_MS = 10 * 60 * 1e3;
var FAST_MODEL_PREFERENCE = [
  "llama-3.1-8b-instant",
  "openai/gpt-oss-20b",
  "qwen/qwen3-32b",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "llama-3.3-70b-versatile",
  "openai/gpt-oss-120b",
  "meta-llama/llama-4-maverick-17b-128e-instruct",
  "gemma2-9b-it",
  "llama3-8b-8192"
];
var ACCURATE_MODEL_PREFERENCE = [
  "openai/gpt-oss-120b",
  "llama-3.3-70b-versatile",
  "meta-llama/llama-4-maverick-17b-128e-instruct",
  "qwen/qwen3-32b",
  "qwen-qwq-32b",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "openai/gpt-oss-20b",
  "llama-3.1-8b-instant",
  "Meta-Llama-3.3-70B-Instruct",
  "Meta-Llama-3.1-70B-Instruct",
  "Meta-Llama-3.1-8B-Instruct"
];
var NON_CHAT_MODEL_REGEX = /(whisper|tts|orpheus|playai|guard|moderation|embed|rerank|safeguard|transcri|audio|image|flux|dall-e|sora|compound-beta)/i;
var discoveredModelsCache = /* @__PURE__ */ new Map();
var unavailableModels = /* @__PURE__ */ new Map();
function isUsableChatModel(modelId) {
  const clean = modelId.trim();
  if (!clean) return false;
  if (NON_CHAT_MODEL_REGEX.test(clean)) return false;
  return true;
}
function rankChatModels(availableIds, mode, preferredFirst = []) {
  const unique = Array.from(new Set(availableIds.filter(isUsableChatModel)));
  const prefs = [
    ...preferredFirst.filter(Boolean),
    ...mode === "fast" ? FAST_MODEL_PREFERENCE : ACCURATE_MODEL_PREFERENCE
  ];
  const score = (id) => {
    const lower = id.toLowerCase();
    const idx = prefs.findIndex((p) => p.toLowerCase() === lower);
    if (idx !== -1) return idx;
    if (/llama|qwen|gpt-oss|gemma|deepseek|mixtral|mistral/i.test(lower)) return prefs.length + 10;
    return prefs.length + 50;
  };
  return unique.sort((a, b) => score(a) - score(b));
}
function isModelMarkedUnavailable(endpoint, model) {
  const exp = unavailableModels.get(`${endpoint}::${model}`);
  if (!exp) return false;
  if (Date.now() > exp) {
    unavailableModels.delete(`${endpoint}::${model}`);
    return false;
  }
  return true;
}
function markModelUnavailable(endpoint, model, ttlMs = 15 * 60 * 1e3) {
  unavailableModels.set(`${endpoint}::${model}`, Date.now() + ttlMs);
}
async function fetchLiveModelIds(modelsEndpoint, apiKey) {
  const cached = discoveredModelsCache.get(modelsEndpoint);
  if (cached && Date.now() < cached.expiresAt) return cached.models;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5e3);
  try {
    const res = await fetch(modelsEndpoint, {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal
    });
    if (!res.ok) return [];
    const data = await res.json();
    const ids = (Array.isArray(data.data) ? data.data : []).filter((entry) => entry && typeof entry.id === "string" && entry.active !== false).map((entry) => entry.id.trim()).filter(isUsableChatModel);
    if (ids.length > 0) {
      discoveredModelsCache.set(modelsEndpoint, {
        models: ids,
        expiresAt: Date.now() + MODEL_DISCOVERY_TTL_MS
      });
    }
    return ids;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
function readSecret(name, placeholder) {
  const val = process.env[name]?.trim();
  if (!val || val === placeholder) return null;
  return val;
}
function sanitizeModelOverride(raw, fallback) {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  if (/^(gsk_|sk-|AIza|sambanova_|pk_|rk_)/i.test(trimmed) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed) || trimmed.length > 64 || !/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}
function getGroqFastModel() {
  return sanitizeModelOverride(process.env.GROQ_FAST_MODEL, "llama-3.1-8b-instant");
}
function getGroqModel() {
  return sanitizeModelOverride(process.env.GROQ_MODEL, "llama-3.3-70b-versatile");
}
function getSambaNovaModel() {
  return sanitizeModelOverride(process.env.SAMBANOVA_MODEL, "Meta-Llama-3.3-70B-Instruct");
}
function getGroqKey() {
  return readSecret("GROQ_API_KEY", "MY_GROQ_API_KEY");
}
function getSambaNovaKey() {
  return readSecret("SAMBANOVA_API_KEY", "MY_SAMBANOVA_API_KEY");
}
async function buildResolvedProviderChain(mode) {
  const chain = [];
  const groqKey = getGroqKey();
  if (groqKey) {
    const preferred = mode === "fast" ? [getGroqFastModel(), getGroqModel()] : [getGroqModel(), getGroqFastModel()];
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
        id: "groq",
        label: "Groq",
        endpoint: GROQ_ENDPOINT,
        model,
        getApiKey: getGroqKey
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
      id: "sambanova",
      label: "SambaNova",
      endpoint: SAMBANOVA_ENDPOINT,
      model,
      getApiKey: getSambaNovaKey
    });
  }
  return chain;
}
async function probeLiveProviders() {
  const groqKey = getGroqKey();
  const sambaKey = getSambaNovaKey();
  const groqIds = groqKey ? await fetchLiveModelIds(GROQ_MODELS_ENDPOINT, groqKey) : [];
  const groqFast = groqIds.length > 0 ? rankChatModels(groqIds, "fast")[0] : void 0;
  const groqAcc = groqIds.length > 0 ? rankChatModels(groqIds, "accurate")[0] : void 0;
  const sambaIds = sambaKey ? await fetchLiveModelIds(SAMBANOVA_MODELS_ENDPOINT, sambaKey) : [];
  return {
    groq: {
      configured: Boolean(groqKey),
      availableModels: groqIds.slice(0, 12),
      selectedFast: groqFast,
      selectedAccurate: groqAcc,
      ...groqKey && groqIds.length === 0 ? { error: "Could not list Groq models" } : {}
    },
    sambanova: {
      configured: Boolean(sambaKey),
      availableModels: sambaIds.slice(0, 6)
    },
    gemini: false
  };
}
var AI_CACHE_TTL_MS = 24 * 60 * 60 * 1e3;
var AI_CACHE_MAX_ENTRIES = 250;
var responseCache = /* @__PURE__ */ new Map();
var inflightRequests = /* @__PURE__ */ new Map();
function getCachedValue(key) {
  const entry = responseCache.get(key);
  if (!entry) return void 0;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return void 0;
  }
  responseCache.delete(key);
  responseCache.set(key, entry);
  return entry.value;
}
function setCachedValue(key, value) {
  if (responseCache.size >= AI_CACHE_MAX_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== void 0) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + AI_CACHE_TTL_MS });
}
function buildCacheKey(prefix, parts) {
  return `${prefix}:${parts.map((p) => String(p ?? "").trim().toLowerCase().replace(/\s+/g, " ")).join("|")}`;
}
function getAIProviderStatus() {
  const groq = Boolean(getGroqKey());
  const sambanova = Boolean(getSambaNovaKey());
  const primaryProvider = groq ? "groq" : sambanova ? "sambanova" : "none";
  const backupProvider = groq && sambanova ? "sambanova" : "none";
  let statusMessage = "No active AI provider configured. Set GROQ_API_KEY (primary) and SAMBANOVA_API_KEY (backup) on the server.";
  if (groq && sambanova) {
    statusMessage = `Groq primary ready (${getGroqFastModel()} fast / ${getGroqModel()} math & PDF) \xB7 SambaNova backup ready (${getSambaNovaModel()}) \xB7 Gemini disabled.`;
  } else if (groq) {
    statusMessage = `Groq primary ready (${getGroqFastModel()} fast / ${getGroqModel()} math & PDF) \xB7 SambaNova backup not configured \xB7 Gemini disabled.`;
  } else if (sambanova) {
    statusMessage = `Groq key missing \u2014 SambaNova active as backup (${getSambaNovaModel()}) \xB7 Gemini disabled.`;
  }
  return {
    gemini: false,
    groq,
    sambanova,
    primaryProvider,
    backupProvider,
    disabledProviders: ["gemini"],
    models: {
      groq: `${getGroqFastModel()} / ${getGroqModel()}`,
      sambanova: getSambaNovaModel()
    },
    statusMessage
  };
}
function redactSecrets(text) {
  return text.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]").replace(/gsk_[A-Za-z0-9_-]+/g, "[REDACTED]").replace(/AIza[A-Za-z0-9_-]+/g, "[REDACTED]").slice(0, 260);
}
var MATH_DETECTION_REGEX = /\b(math|maths|mathematics|matrix|matrices|eigenvalue|eigenvector|determinant|rank|echelon|cayley|hamilton|quadratic|diagonaliz|jacobian|calculus|derivative|differenti|integral|integration|partial|taylor|maclaurin|beta|gamma|mean\s+value|rolle|lagrange|cauchy|laplace|fourier|z-transform|convolution|ode|pde|differential\s+equation|vector|curl|divergence|gradient|stokes|gauss|green'?s?\s+theorem|complex|residue|analytic|euler|runge|newton|raphson|simpson|trapezoidal|interpolation|probability|bayes|poisson|binomial|normal\s+distribution|variance|standard\s+deviation|correlation|regression|statistics|algebra|trigonometr|logarithm|polynomial|limit|series|convergen|solve|evaluate|compute|calculate|simplify|prove|verify|find\s+the\s+value|kvl|kcl|ohm|impedance|phasor|torque|stress|strain|deflection|entropy|efficiency|big[- ]o|time\s+complexity|recurrence|master\s+theorem|modulus|gcd|discrete)\b|[=+^]|\\frac|\\int|\\sum|\\lim|d\/dx|dy\/dx/i;
function isMathOrNumericalQuery(...parts) {
  const combined = parts.filter(Boolean).join(" ");
  return MATH_DETECTION_REGEX.test(combined);
}
async function extractPdfTextAndPages(buffer) {
  const uint8 = new Uint8Array(buffer);
  const pdf = await getDocumentProxy(uint8);
  const pageCount = pdf.numPages || 0;
  const result = await extractText(pdf, { mergePages: true });
  const text = typeof result.text === "string" ? result.text.trim() : "";
  return { text, pageCount };
}
function safeJsonParse(raw) {
  const stripped = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fencedMatch = stripped.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : stripped;
  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("AI response could not be parsed as valid structured JSON.");
  }
}
async function callOpenAICompatible(endpoint, apiKey, model, systemPrompt, userPrompt, options) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options?.timeoutMs ?? PROVIDER_TIMEOUT_MS);
  const useJsonMode = options?.useJsonMode !== false;
  try {
    const bodyPayload = {
      model,
      ...useJsonMode ? { response_format: { type: "json_object" } } : {},
      temperature: options?.temperature ?? 0.2,
      ...options?.maxTokens ? { max_tokens: options.maxTokens } : {},
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ]
    };
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(bodyPayload),
      signal: controller.signal
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      if (useJsonMode && response.status === 400 && /response_format|json_validate_failed|json_object|structured/i.test(errText)) {
        clearTimeout(timeout);
        return await callOpenAICompatible(endpoint, apiKey, model, systemPrompt, userPrompt, {
          ...options,
          useJsonMode: false
        });
      }
      if (response.status === 404 || /model_not_found|does not exist|decommissioned/i.test(errText)) {
        markModelUnavailable(endpoint, model);
        throw new Error(`HTTP 404 (model unavailable): ${model}`);
      }
      if (response.status === 402 || /PAYMENT_METHOD_REQUIRED/i.test(errText)) {
        markModelUnavailable(endpoint, model, 5 * 60 * 1e3);
        throw new Error(`HTTP 402 (billing/payment method required on provider account)`);
      }
      const reason = response.status === 429 ? "rate limit reached" : response.status >= 500 ? "service temporarily unavailable" : `request error`;
      throw new Error(`HTTP ${response.status} (${reason}): ${redactSecrets(errText)}`);
    }
    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content || !content.trim()) {
      throw new Error("Empty response received from provider.");
    }
    return content;
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Request timed out after ${Math.round((options?.timeoutMs ?? PROVIDER_TIMEOUT_MS) / 1e3)}s`);
    }
    throw err instanceof Error ? new Error(redactSecrets(err.message)) : new Error("Unknown network error");
  } finally {
    clearTimeout(timeout);
  }
}
async function executeWithFailover(params) {
  const startedAt = Date.now();
  const chain = params._chainOverride ?? await buildResolvedProviderChain(params.mode ?? "accurate");
  const attemptedProviders = [];
  const errors = [];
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
      const raw = transport ? await transport(
        { id: provider.id, endpoint: provider.endpoint, model: provider.model, apiKey },
        params.systemPrompt,
        params.userPrompt
      ) : await callOpenAICompatible(
        provider.endpoint,
        apiKey,
        provider.model,
        params.systemPrompt,
        params.userPrompt,
        {
          temperature: params.temperature,
          timeoutMs: params.timeoutMs ?? (params.mode === "fast" ? FAST_PROVIDER_TIMEOUT_MS : PROVIDER_TIMEOUT_MS),
          maxTokens: params.maxTokens
        }
      );
      const parsed = safeJsonParse(raw);
      const validated = params.validate(parsed);
      return {
        data: validated,
        providerUsed: provider.id,
        attemptedProviders,
        failoverUsed: attemptedProviders.length > 1 || provider.id !== "groq",
        elapsedMs: Date.now() - startedAt
      };
    } catch (err) {
      const msg = err instanceof Error ? redactSecrets(err.message) : "Unexpected provider error";
      errors.push(`${provider.label} (${provider.model}): ${msg}`);
    }
  }
  if (attemptedProviders.length === 0) {
    throw new Error(
      `${params.operationLabel} could not start because neither GROQ_API_KEY (primary) nor SAMBANOVA_API_KEY (backup) is configured on the server. Gemini is disabled.`
    );
  }
  throw new Error(
    `${params.operationLabel} failed on all configured providers (${errors.join(" | ")}). Please retry in a moment.`
  );
}
var SYLLABUS_SYSTEM_PROMPT = `You are an academic syllabus extraction engine for the ALL ONE platform.
Extract ONLY the actual content present in the uploaded syllabus PDF text.
STRICT ACCURACY RULES:
1. Preserve the original syllabus meaning, subject names, subject codes, credits, unit numbers, unit titles, topics, subtopics, and learning objectives.
2. NEVER invent missing subject names, official subject codes, unit titles, or syllabus topics.
3. If any field is unclear, partially readable, or missing from the document, leave it empty or write a brief factual note and set needsReview=true with a clear reviewNote.
4. Put questions explicitly printed in the PDF under syllabusQuestions. If none exist in the PDF, return an empty array for syllabusQuestions.
5. You may provide up to 3 recommended revision questions per subject strictly derived from the extracted topics under aiRevisionQuestions (these are explicitly marked AI-generated in the app).
6. Do NOT mix content from other programmes, branches, or regulations.
7. Return ONLY clean, valid JSON strictly matching the requested schema.`;
function normalizeExtraction(parsed, meta) {
  const rawSubjects = Array.isArray(parsed.subjects) ? parsed.subjects : [];
  const warnings = Array.isArray(parsed.warnings) ? parsed.warnings.map((w) => String(w || "").trim()).filter(Boolean).slice(0, 30) : [];
  const subjects = rawSubjects.map((entry) => {
    const s = entry && typeof entry === "object" ? entry : {};
    const rawUnits = Array.isArray(s.units) ? s.units : [];
    const units = rawUnits.map((uEntry, uIdx) => {
      const u = uEntry && typeof uEntry === "object" ? uEntry : {};
      const rawTopics = Array.isArray(u.topics) ? u.topics : [];
      const topics = rawTopics.map((tEntry) => {
        const t = tEntry && typeof tEntry === "object" ? tEntry : {};
        const title = String(t.title || "").trim().slice(0, 220);
        if (!title) return null;
        return {
          title,
          content: String(t.content || "").trim().slice(0, 6e3),
          subtopics: Array.isArray(t.subtopics) ? t.subtopics.map((st) => String(st || "").trim()).filter(Boolean).slice(0, 40) : [],
          isImportant: Boolean(t.isImportant),
          needsReview: Boolean(t.needsReview),
          reviewNote: String(t.reviewNote || "").trim().slice(0, 400)
        };
      }).filter((item) => item !== null);
      const unitTitle = String(u.unitTitle || "").trim().slice(0, 200);
      const unitNum = Number(u.unitNumber);
      return {
        unitNumber: Number.isFinite(unitNum) && unitNum >= 1 ? Math.min(12, Math.round(unitNum)) : uIdx + 1,
        unitTitle: unitTitle || `Unit ${uIdx + 1}`,
        syllabusSummary: String(u.syllabusSummary || "").trim().slice(0, 3e3),
        learningObjectives: Array.isArray(u.learningObjectives) ? u.learningObjectives.map((lo) => String(lo || "").trim()).filter(Boolean).slice(0, 20) : [],
        sourcePage: String(u.sourcePage || "").trim().slice(0, 40),
        topics,
        needsReview: Boolean(u.needsReview) || !unitTitle,
        reviewNote: String(u.reviewNote || (!unitTitle ? "Unit title unclear in PDF; please verify." : "")).trim().slice(0, 400)
      };
    }).sort((a, b) => a.unitNumber - b.unitNumber);
    const normalizeQs = (arr, sourceType) => {
      if (!Array.isArray(arr)) return [];
      const results = [];
      for (const qEntry of arr) {
        const q = qEntry && typeof qEntry === "object" ? qEntry : {};
        const question = String(q.question || "").trim().slice(0, 1500);
        if (question.length < 5) continue;
        const rawDiff = String(q.difficulty || "medium").toLowerCase();
        const difficulty = rawDiff === "easy" || rawDiff === "hard" ? rawDiff : "medium";
        const marks = Number(q.marks);
        const item = {
          question,
          answerHint: String(q.answerHint || "").trim().slice(0, 3e3),
          marks: Number.isFinite(marks) && marks >= 1 ? Math.min(100, Math.round(marks)) : 5,
          difficulty,
          sourceType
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
    const subjectName = String(s.subjectName || "").trim().slice(0, 180);
    const subjectCode = String(s.subjectCode || "").trim().toUpperCase().slice(0, 40);
    const credits = Number(s.credits);
    const semNum = Number(s.semester);
    return {
      subjectName,
      subjectCode,
      credits: Number.isFinite(credits) && credits >= 0 ? Math.min(20, credits) : 0,
      description: String(s.description || "").trim().slice(0, 1500),
      semester: Number.isFinite(semNum) && semNum >= 1 ? Math.min(8, Math.round(semNum)) : meta.semester,
      units,
      syllabusQuestions: normalizeQs(s.syllabusQuestions, "syllabus"),
      aiRevisionQuestions: normalizeQs(s.aiRevisionQuestions, "ai_generated"),
      needsReview: Boolean(s.needsReview) || !subjectName || !subjectCode || units.length === 0,
      reviewNote: String(
        s.reviewNote || (!subjectName || !subjectCode ? "Subject name or official code unclear in PDF; please verify before publishing." : units.length === 0 ? "No units extracted for this subject; review source PDF." : "")
      ).trim().slice(0, 400)
    };
  }).filter((s) => s.subjectName || s.subjectCode || s.units.length > 0);
  if (subjects.length === 0) {
    warnings.push("No subjects could be confidently extracted from the uploaded PDF. Check whether the PDF is scanned/image-only or incomplete.");
  }
  return {
    programmeName: String(parsed.programmeName || (meta.programmeId === "btech" ? "B.Tech" : "Degree")).trim(),
    university: String(parsed.university || meta.university).trim(),
    regulation: String(parsed.regulation || meta.regulation).trim(),
    branchName: String(parsed.branchName || meta.branchName).trim(),
    semester: Number(parsed.semester) || meta.semester,
    academicYear: Number(parsed.academicYear) || meta.academicYear,
    subjects,
    warnings,
    pageCount: meta.pageCount,
    extractedAtIso: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function runSyllabusExtraction(pdfBuffer, meta) {
  const { text: extractedText, pageCount } = await extractPdfTextAndPages(pdfBuffer).catch(() => ({
    text: "",
    pageCount: 0
  }));
  const trimmedText = extractedText.slice(0, 45e3);
  if (trimmedText.length < 40) {
    throw new Error(
      "No selectable text layer was found in this PDF. Please upload a text-based PDF (OCR-scanned PDFs require selectable text for Groq and SambaNova processing)."
    );
  }
  const contextHeader = [
    `Uploaded PDF Filename: ${meta.fileName}`,
    `Expected Programme: ${meta.programmeId === "btech" ? "B.Tech" : "Degree"}`,
    `Expected University: ${meta.university || "Verify from PDF"}`,
    `Expected Regulation: ${meta.regulation || "Verify from PDF"}`,
    `Expected Branch: ${meta.branchName || "Verify from PDF"}`,
    `Expected Academic Year: ${meta.academicYear}`,
    `Expected Semester: ${meta.semester}`,
    `PDF Page Count: ${pageCount || "Unknown"}`
  ].join("\n");
  const userPrompt = `${contextHeader}

Return JSON with top-level keys: programmeName, university, regulation, branchName, semester, academicYear, warnings (string[]), subjects (array of {subjectName, subjectCode, credits, description, semester, needsReview, reviewNote, units: [{unitNumber, unitTitle, syllabusSummary, learningObjectives, sourcePage, needsReview, reviewNote, topics: [{title, content, subtopics, isImportant, needsReview, reviewNote}]}], syllabusQuestions: [{question, answerHint, marks, difficulty, unitNumber}], aiRevisionQuestions: [{question, answerHint, marks, difficulty, unitNumber}]}).

--- EXTRACTED PDF TEXT ---
${trimmedText}`;
  const result = await executeWithFailover({
    operationLabel: "Syllabus extraction",
    systemPrompt: SYLLABUS_SYSTEM_PROMPT,
    userPrompt,
    temperature: 0.1,
    timeoutMs: 45e3,
    validate: (parsed) => {
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.subjects)) {
        throw new Error("Provider returned JSON without a valid subjects array.");
      }
      return normalizeExtraction(parsed, { ...meta, pageCount });
    }
  });
  return {
    ...result.data,
    providerUsed: result.providerUsed,
    failoverUsed: result.failoverUsed,
    elapsedMs: result.elapsedMs
  };
}
var STUDY_SYSTEM_PROMPT = `You are an academic study material generator for ALL ONE.
Use ONLY the provided official syllabus unit and topics as the source of truth.
Do NOT introduce unrelated topics outside the syllabus unit.
Every generated question and note will be clearly labelled AI-generated in the platform\u2014never claim these questions are official university exam papers.
MATHEMATICS & NUMERICAL ACCURACY RULES:
- Format EVERY mathematical formula, fraction, matrix, integral, derivative, limit, root, exponent, and Greek symbol using valid LaTeX: $...$ for inline math and $$...$$ on its own line for display equations.
- For matrices use \\begin{bmatrix} ... \\end{bmatrix}. Never write garbled plain-text fractions or loose backslashes outside $...$.
- Verify every arithmetic sign, matrix determinant/trace, eigenvalue, derivative, and integration limit step-by-step before outputting the final answer.
Return ONLY valid JSON with keys: simpleExplanation (string), detailedExplanation (string), importantExamTopics (string[]), revisionNotes (string), shortAnswerQuestions ([{question, answer, marks}]), longAnswerQuestions ([{question, answerOutline, marks}]), practiceQuestions ([{question, hint, difficulty}]).`;
function normalizeStudyContent(parsed) {
  const shortAnswerQuestions = (Array.isArray(parsed.shortAnswerQuestions) ? parsed.shortAnswerQuestions : []).map((item) => {
    const q = item && typeof item === "object" ? item : {};
    return {
      question: String(q.question || "").trim().slice(0, 600),
      answer: String(q.answer || "").trim().slice(0, 1500),
      marks: Math.max(1, Math.min(10, Math.round(Number(q.marks) || 2)))
    };
  }).filter((q) => q.question && q.answer).slice(0, 10);
  const longAnswerQuestions = (Array.isArray(parsed.longAnswerQuestions) ? parsed.longAnswerQuestions : []).map((item) => {
    const q = item && typeof item === "object" ? item : {};
    return {
      question: String(q.question || "").trim().slice(0, 700),
      answerOutline: String(q.answerOutline || "").trim().slice(0, 2500),
      marks: Math.max(5, Math.min(20, Math.round(Number(q.marks) || 10)))
    };
  }).filter((q) => q.question && q.answerOutline).slice(0, 8);
  const practiceQuestions = (Array.isArray(parsed.practiceQuestions) ? parsed.practiceQuestions : []).map((item) => {
    const q = item && typeof item === "object" ? item : {};
    const rawDiff = String(q.difficulty || "medium").toLowerCase();
    const difficulty = rawDiff === "easy" || rawDiff === "hard" ? rawDiff : "medium";
    return {
      question: String(q.question || "").trim().slice(0, 600),
      hint: String(q.hint || "").trim().slice(0, 1e3),
      difficulty
    };
  }).filter((q) => q.question).slice(0, 10);
  const simpleExplanation = String(parsed.simpleExplanation || "").trim().slice(0, 6e3);
  const detailedExplanation = String(parsed.detailedExplanation || "").trim().slice(0, 1e4);
  if (!simpleExplanation && !detailedExplanation && shortAnswerQuestions.length === 0) {
    throw new Error("Provider returned empty study material JSON.");
  }
  return {
    simpleExplanation,
    detailedExplanation,
    importantExamTopics: (Array.isArray(parsed.importantExamTopics) ? parsed.importantExamTopics : []).map((t) => String(t || "").trim()).filter(Boolean).slice(0, 20),
    revisionNotes: String(parsed.revisionNotes || "").trim().slice(0, 8e3),
    shortAnswerQuestions,
    longAnswerQuestions,
    practiceQuestions
  };
}
async function runStudyContentGeneration(input) {
  const topicText = input.topics.map((t, i) => {
    const subs = t.subtopics?.length ? ` (Subtopics: ${t.subtopics.join(", ")})` : "";
    return `${i + 1}. ${t.title}${subs}
   ${t.content}`;
  }).join("\n");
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
    `Topics:
${topicText || "No individual topics listed; use the unit title and summary strictly."}`,
    "",
    "Generate comprehensive student study material grounded strictly in the above syllabus unit:",
    "- simpleExplanation: clear beginner-friendly overview",
    "- detailedExplanation: thorough structured explanation covering the listed topics",
    "- importantExamTopics: concise bullet list of key syllabus concepts",
    "- revisionNotes: crisp last-minute revision summary",
    "- shortAnswerQuestions: 4-5 short-answer questions (2-3 marks) with concise answers",
    "- longAnswerQuestions: 3-4 essay/analytical questions (10 marks) with structured answer outlines",
    '- practiceQuestions: 4 practice questions with hints and difficulty ("easy" | "medium" | "hard")'
  ].join("\n");
  const cacheKey = buildCacheKey("unit-guide", [
    input.programmeName,
    input.subjectCode,
    input.regulation,
    input.unitNumber,
    input.unitTitle
  ]);
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return { ...cached, elapsedMs: 0 };
  }
  const inflight = inflightRequests.get(cacheKey);
  if (inflight) {
    return await inflight;
  }
  const task = (async () => {
    const result = await executeWithFailover({
      operationLabel: "AI study guide generation",
      systemPrompt: STUDY_SYSTEM_PROMPT,
      userPrompt,
      mode: mathHeavy ? "accurate" : "fast",
      temperature: mathHeavy ? 0.1 : 0.25,
      timeoutMs: mathHeavy ? 24e3 : 16e3,
      maxTokens: mathHeavy ? 2600 : 2200,
      validate: normalizeStudyContent
    });
    const payload = {
      ...result.data,
      providerUsed: result.providerUsed,
      failoverUsed: result.failoverUsed,
      elapsedMs: result.elapsedMs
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
var TOPIC_ANSWER_SYSTEM_PROMPT = `You are a fast, highly accurate academic tutor for ALL ONE (JNTUH B.Tech & Osmania University Degree CBCS).
Answer strictly based on the given syllabus topic. Be clear, exam-oriented, concise, and easy to memorize.
If the student asked a specific question or math problem, solve it directly and completely in directAnswer first.
If no specific question was asked, leave directAnswer empty and focus on complete exam-ready explanations and Q&A.
CRITICAL MATHEMATICS & NUMERICAL ACCURACY RULES:
1. For any math, matrix, calculus, probability, physics, or numerical problem:
   - Write out **Given**, **Formula**, **Step-by-Step Solution**, **Verification Check** (substitute back / check trace & determinant / differentiate back), and **Final Answer**.
   - Double-check EVERY arithmetic operation, sign, row reduction, fraction, exponent, and boundary limit before writing the final answer.
2. Format ALL equations, fractions, matrices, integrals, summations, derivatives, limits, vectors, and symbols in valid LaTeX:
   - Inline math: $...$
   - Display equations: $$...$$ on its own line
   - Matrices: $$\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}$$
   - Fractions: \\frac{a}{b}, Integrals: \\int_{a}^{b} f(x)\\,dx
3. Never leave raw LaTeX commands outside $...$ or $$...$$ delimiters.
4. Remember JSON escaping: double every backslash inside JSON strings (e.g., \\\\frac, \\\\begin{bmatrix}).
Return ONLY valid JSON with keys: directAnswer (string), simpleExplanation (string), detailedAnswer (string), keyPoints (string[]), shortQA ([{question, answer, marks}]), longQA ([{question, answerOutline, marks}]).`;
function normalizeTopicAnswer(parsed) {
  const directAnswer = String(parsed.directAnswer || "").trim().slice(0, 4e3);
  const simpleExplanation = String(parsed.simpleExplanation || "").trim().slice(0, 3e3);
  const detailedAnswer = String(parsed.detailedAnswer || "").trim().slice(0, 8e3);
  if (!directAnswer && !simpleExplanation && !detailedAnswer) {
    throw new Error("Provider returned empty topic answer JSON.");
  }
  return {
    directAnswer,
    simpleExplanation,
    detailedAnswer,
    keyPoints: (Array.isArray(parsed.keyPoints) ? parsed.keyPoints : []).map((p) => String(p || "").trim()).filter(Boolean).slice(0, 10),
    shortQA: (Array.isArray(parsed.shortQA) ? parsed.shortQA : []).map((entry) => {
      const q = entry && typeof entry === "object" ? entry : {};
      return {
        question: String(q.question || "").trim().slice(0, 500),
        answer: String(q.answer || "").trim().slice(0, 1200),
        marks: Math.max(1, Math.min(5, Math.round(Number(q.marks) || 2)))
      };
    }).filter((q) => q.question && q.answer).slice(0, 5),
    longQA: (Array.isArray(parsed.longQA) ? parsed.longQA : []).map((entry) => {
      const q = entry && typeof entry === "object" ? entry : {};
      return {
        question: String(q.question || "").trim().slice(0, 600),
        answerOutline: String(q.answerOutline || "").trim().slice(0, 2200),
        marks: Math.max(5, Math.min(15, Math.round(Number(q.marks) || 10)))
      };
    }).filter((q) => q.question && q.answerOutline).slice(0, 4)
  };
}
async function runTopicAnswerGeneration(input) {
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
    input.subtopics?.length ? `Subtopics: ${input.subtopics.join(", ")}` : "",
    input.question ? `Student Specific Question: ${input.question}` : "",
    "",
    "Produce an accurate, exam-ready JSON response:",
    input.question ? "- directAnswer: complete, verified answer to the student specific question (with step-by-step LaTeX calculation and verification check if math/numerical)" : '- directAnswer: ""',
    "- simpleExplanation: easy beginner-friendly explanation in 2-4 crisp sentences",
    "- detailedAnswer: structured exam-ready answer with clear headings/bullets (suitable for 5-10 marks)",
    "- keyPoints: 4-6 short memory bullets/formulas for quick revision",
    "- shortQA: 3 short exam questions (2-3 marks) with crisp answers",
    "- longQA: 1-2 essay/analytical exam questions (10 marks) with structured answer outline"
  ].filter(Boolean).join("\n");
  const cacheKey = buildCacheKey("topic-answer", [
    input.programmeName,
    input.subjectCode,
    input.unitNumber,
    input.topicTitle,
    input.question || ""
  ]);
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return { ...cached, elapsedMs: 0 };
  }
  const inflight = inflightRequests.get(cacheKey);
  if (inflight) {
    return await inflight;
  }
  const task = (async () => {
    const result = await executeWithFailover({
      operationLabel: "AI topic answer",
      systemPrompt: TOPIC_ANSWER_SYSTEM_PROMPT,
      userPrompt,
      mode: mathHeavy ? "accurate" : "fast",
      temperature: mathHeavy ? 0.05 : 0.25,
      timeoutMs: mathHeavy ? 22e3 : 14e3,
      maxTokens: mathHeavy ? 2e3 : 1350,
      validate: normalizeTopicAnswer
    });
    const payload = {
      ...result.data,
      providerUsed: result.providerUsed,
      failoverUsed: result.failoverUsed,
      elapsedMs: result.elapsedMs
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

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
var OWNER_EMAIL = "rmohankiran74@gmail.com";
var MAX_PDF_BYTES = 15 * 1024 * 1024;
var adminApp = getApps().length ? getApp() : initializeApp({ projectId: firebase_applet_config_default.projectId });
var adminAuth = getAuth(adminApp);
var app = express();
app.set("trust proxy", true);
app.use(express.json({ limit: "20mb" }));
var upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === "application/pdf";
    const isPdfExt = file.originalname.toLowerCase().endsWith(".pdf");
    if (!isPdfMime && !isPdfExt) {
      cb(new Error("Only PDF syllabus files (.pdf) are allowed."));
      return;
    }
    cb(null, true);
  }
});
async function requireVerifiedOwner(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: "Authorization Bearer token is required." });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    const email = (decoded.email || "").toLowerCase();
    const isOwner = decoded.email_verified === true && email === OWNER_EMAIL.toLowerCase();
    if (!isOwner) {
      res.status(403).json({ error: "Owner authorization is required for this operation." });
      return;
    }
    req.decodedToken = decoded;
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? `Invalid auth token: ${err.message}` : "Invalid authorization token."
    });
  }
}
async function requireAuthenticatedUser(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: "Please sign in to ask AI for topic answers." });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    req.decodedToken = decoded;
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? `Invalid auth token: ${err.message}` : "Invalid authorization token."
    });
  }
}
function validatePdfMagicBytes(buffer) {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
}
app.get("/api/health", async (req, res) => {
  const aiStatus = getAIProviderStatus();
  const includeProbe = req.query.probe === "1" || req.query.probe === "true";
  const liveProbe = includeProbe ? await probeLiveProviders().catch(() => void 0) : void 0;
  res.json({
    ok: true,
    service: "ALL ONE Backend API",
    firebaseProjectId: firebase_applet_config_default.projectId,
    aiProviders: aiStatus,
    ...liveProbe ? { liveProbe } : {},
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});
app.get("/api/owner/ai-status", requireVerifiedOwner, (_req, res) => {
  res.json(getAIProviderStatus());
});
app.post(
  "/api/syllabus/extract",
  requireVerifiedOwner,
  upload.single("pdf"),
  async (req, res) => {
    try {
      let pdfBuffer = null;
      let fileName = "syllabus.pdf";
      if (req.file?.buffer) {
        pdfBuffer = req.file.buffer;
        fileName = req.file.originalname || fileName;
      } else if (typeof req.body?.pdfBase64 === "string" && req.body.pdfBase64.trim()) {
        const cleaned = req.body.pdfBase64.replace(/^data:application\/pdf;base64,/, "");
        pdfBuffer = Buffer.from(cleaned, "base64");
        fileName = typeof req.body.fileName === "string" ? req.body.fileName : fileName;
      }
      if (!pdfBuffer || pdfBuffer.length === 0) {
        res.status(400).json({ error: "A valid PDF file is required." });
        return;
      }
      if (pdfBuffer.length > MAX_PDF_BYTES) {
        res.status(400).json({ error: "PDF file exceeds the 15 MB upload limit." });
        return;
      }
      if (!validatePdfMagicBytes(pdfBuffer)) {
        res.status(400).json({ error: "The uploaded file is not a valid PDF document (invalid header)." });
        return;
      }
      const contentHash = crypto.createHash("sha256").update(pdfBuffer).digest("hex");
      const rawProgramme = String(req.body?.programmeId || "").trim().toLowerCase();
      if (rawProgramme !== "btech" && rawProgramme !== "degree") {
        res.status(400).json({ error: 'programmeId must be either "btech" or "degree".' });
        return;
      }
      const semesterRaw = Number(req.body?.semester);
      const maxSem = rawProgramme === "btech" ? 8 : 6;
      const semester = Number.isFinite(semesterRaw) && semesterRaw >= 1 ? Math.min(maxSem, Math.round(semesterRaw)) : 1;
      const academicYearRaw = Number(req.body?.academicYear);
      const academicYear = Number.isFinite(academicYearRaw) && academicYearRaw >= 1 ? Math.min(rawProgramme === "btech" ? 4 : 3, Math.round(academicYearRaw)) : Math.ceil(semester / 2);
      const university = String(req.body?.university || (rawProgramme === "btech" ? "JNTUH" : "")).trim().slice(0, 160);
      const regulation = String(req.body?.regulation || (rawProgramme === "btech" ? "R25" : "")).trim().slice(0, 60);
      const branchName = String(req.body?.branchName || "").trim().slice(0, 160);
      const extraction = await runSyllabusExtraction(pdfBuffer, {
        fileName: fileName.slice(0, 200),
        programmeId: rawProgramme,
        university,
        regulation,
        branchName,
        semester,
        academicYear
      });
      res.json({
        contentHash,
        fileSizeBytes: pdfBuffer.length,
        extraction
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Syllabus extraction failed.";
      res.status(500).json({ error: message });
    }
  }
);
app.post(
  "/api/syllabus/generate-study-content",
  requireVerifiedOwner,
  async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const subjectName = String(body.subjectName || "").trim().slice(0, 180);
      const subjectCode = String(body.subjectCode || "").trim().slice(0, 40);
      const unitTitle = String(body.unitTitle || "").trim().slice(0, 200);
      const unitNumber = Math.max(1, Math.min(12, Math.round(Number(body.unitNumber) || 1)));
      const programmeName = String(body.programmeName || "B.Tech").trim().slice(0, 80);
      const regulation = String(body.regulation || "").trim().slice(0, 60);
      const syllabusSummary = String(body.syllabusSummary || "").trim().slice(0, 3e3);
      if (!subjectName || !unitTitle) {
        res.status(400).json({ error: "subjectName and unitTitle are required." });
        return;
      }
      const topics = Array.isArray(body.topics) ? body.topics.map((entry) => {
        const t = entry && typeof entry === "object" ? entry : {};
        return {
          title: String(t.title || "").trim().slice(0, 220),
          content: String(t.content || "").trim().slice(0, 4e3),
          subtopics: Array.isArray(t.subtopics) ? t.subtopics.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 25) : []
        };
      }).filter((t) => t.title).slice(0, 40) : [];
      const generated = await runStudyContentGeneration({
        programmeName,
        subjectName,
        subjectCode,
        regulation,
        unitNumber,
        unitTitle,
        syllabusSummary,
        topics
      });
      res.json({ generated });
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI study content generation failed.";
      res.status(500).json({ error: message });
    }
  }
);
app.post(
  "/api/ai/topic-answer",
  requireAuthenticatedUser,
  async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const subjectName = String(body.subjectName || "").trim().slice(0, 180);
      const subjectCode = String(body.subjectCode || "").trim().slice(0, 40);
      const programmeName = String(body.programmeName || "B.Tech").trim().slice(0, 80);
      const unitNumber = Math.max(1, Math.min(12, Math.round(Number(body.unitNumber) || 1)));
      const unitTitle = String(body.unitTitle || "").trim().slice(0, 200);
      const topicTitle = String(body.topicTitle || "").trim().slice(0, 220);
      const topicContent = String(body.topicContent || "").trim().slice(0, 4e3);
      const question = String(body.question || "").trim().slice(0, 800);
      const subtopics = Array.isArray(body.subtopics) ? body.subtopics.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 25) : [];
      if (!subjectName || !topicTitle) {
        res.status(400).json({ error: "subjectName and topicTitle are required." });
        return;
      }
      const answer = await runTopicAnswerGeneration({
        programmeName,
        subjectName,
        subjectCode,
        unitNumber,
        unitTitle: unitTitle || `Unit ${unitNumber}`,
        topicTitle,
        topicContent: topicContent || topicTitle,
        subtopics,
        question: question || void 0
      });
      res.json({ answer });
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI answer generation failed.";
      res.status(500).json({ error: message });
    }
  }
);
app.post(
  "/api/ai/unit-guide",
  requireAuthenticatedUser,
  async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const subjectName = String(body.subjectName || "").trim().slice(0, 180);
      const subjectCode = String(body.subjectCode || "").trim().slice(0, 40);
      const unitTitle = String(body.unitTitle || "").trim().slice(0, 200);
      const unitNumber = Math.max(1, Math.min(12, Math.round(Number(body.unitNumber) || 1)));
      const programmeName = String(body.programmeName || "B.Tech").trim().slice(0, 80);
      const regulation = String(body.regulation || "").trim().slice(0, 60);
      const syllabusSummary = String(body.syllabusSummary || "").trim().slice(0, 3e3);
      if (!subjectName || !unitTitle) {
        res.status(400).json({ error: "subjectName and unitTitle are required." });
        return;
      }
      const topics = Array.isArray(body.topics) ? body.topics.map((entry) => {
        const t = entry && typeof entry === "object" ? entry : {};
        return {
          title: String(t.title || "").trim().slice(0, 220),
          content: String(t.content || "").trim().slice(0, 4e3),
          subtopics: Array.isArray(t.subtopics) ? t.subtopics.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 25) : []
        };
      }).filter((t) => t.title).slice(0, 40) : [];
      const generated = await runStudyContentGeneration({
        programmeName,
        subjectName,
        subjectCode,
        regulation,
        unitNumber,
        unitTitle,
        syllabusSummary,
        topics
      });
      res.json({ generated });
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI unit study guide generation failed.";
      res.status(500).json({ error: message });
    }
  }
);
app.use((err, _req, res, next) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({
      error: err.code === "LIMIT_FILE_SIZE" ? "PDF file must be under 15 MB." : err.message
    });
    return;
  }
  if (err instanceof Error && err.message.includes("Only PDF")) {
    res.status(400).json({ error: err.message });
    return;
  }
  next(err);
});
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true"
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.resolve(distDir, "index.html"));
      });
    }
  }
  app.listen(PORT, "0.0.0.0", () => {
    const status = getAIProviderStatus();
    console.log(`ALL ONE server running on http://0.0.0.0:${PORT} | AI: ${status.statusMessage}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start ALL ONE server:", err);
  process.exit(1);
});
