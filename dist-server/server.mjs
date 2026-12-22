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

// src/utils/mathFormat.ts
var LATEX_N_COMMANDS = /* @__PURE__ */ new Set([
  "nabla",
  "natural",
  "ne",
  "nearrow",
  "neg",
  "neq",
  "newline",
  "nexists",
  "ngeq",
  "ngtr",
  "ni",
  "nleq",
  "nless",
  "nmid",
  "noindent",
  "nonumber",
  "normalsize",
  "not",
  "notin",
  "notni",
  "nparallel",
  "nprec",
  "nshortmid",
  "nshortparallel",
  "nsim",
  "nsubseteq",
  "nsucc",
  "nsupseteq",
  "ntriangleleft",
  "ntrianglelefteq",
  "ntriangleright",
  "ntrianglerighteq",
  "nu",
  "nvdash",
  "nvDash",
  "nVdash",
  "nVDash",
  "nwarrow",
  "null"
]);
var LATEX_T_COMMANDS = /* @__PURE__ */ new Set([
  "tag",
  "tan",
  "tanh",
  "tau",
  "tbinom",
  "text",
  "textbf",
  "textit",
  "textrm",
  "textsf",
  "textsc",
  "texttt",
  "textup",
  "tfrac",
  "therefore",
  "theta",
  "Theta",
  "thickapprox",
  "thicksim",
  "tilde",
  "times",
  "tiny",
  "to",
  "top",
  "trace",
  "triangle",
  "triangleq",
  "triangleleft",
  "trianglelefteq",
  "triangleright",
  "trianglerighteq",
  "tfrac",
  "tt",
  "twoheadrightarrow"
]);
var LATEX_R_COMMANDS = /* @__PURE__ */ new Set([
  "rangle",
  "rbrace",
  "rbrack",
  "rceil",
  "Re",
  "ref",
  "renew",
  "renewcommand",
  "rfloor",
  "rgroup",
  "rho",
  "right",
  "rightarrow",
  "Rightarrow",
  "rightharpoondown",
  "rightharpoonup",
  "rightleftharpoons",
  "rightrightarrows",
  "rightsquigarrow",
  "rm",
  "rmfamily",
  "rVert",
  "rvert",
  "rule"
]);
var MATRIX_ENV_NAMES = "bmatrix|pmatrix|vmatrix|Bmatrix|Vmatrix|matrix|smallmatrix|cases|aligned|align\\*|align|gather\\*|gather|array";
var BARE_ENV_REGEX = new RegExp(
  `((?:\\[[A-Za-z0-9\\s|]+\\]|[A-Za-z][A-Za-z0-9'_]*(?:\\([^)]*\\))?|\\det\\([A-Za-z]\\)|\\|[A-Za-z]\\|)\\s*=\\s*)?\\\\begin\\{(${MATRIX_ENV_NAMES})\\}[\\s\\S]*?\\\\end\\{\\2\\}`,
  "g"
);
var MATH_TOKEN_SPLIT_REGEX = /(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s)\$)/g;
function isRealLatexCommand(rest, commandSet) {
  const m = rest.match(/^([a-zA-Z]+)/);
  if (!m) return false;
  const word = m[1];
  if (commandSet.has(word)) return true;
  return false;
}
function cleanEscapedWhitespace(raw) {
  if (!raw) return "";
  let text = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const envBlocks = [];
  const envProtectRegex = new RegExp(
    `\\\\begin\\{(${MATRIX_ENV_NAMES})\\}[\\s\\S]*?\\\\end\\{\\1\\}`,
    "g"
  );
  text = text.replace(envProtectRegex, (match) => {
    const idx = envBlocks.push(match) - 1;
    return `@@MATH_ENV_${idx}@@`;
  });
  let out = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "\\" && i + 1 < text.length) {
      const next = text[i + 1];
      if (next === "\\" && i + 2 < text.length) {
        const after = text[i + 2];
        if (after === "r" && text[i + 3] === "\\" && text[i + 4] === "\\" && text[i + 5] === "n") {
          out += "\n";
          i += 6;
          continue;
        }
        if (after === "n") {
          const rest = text.slice(i + 2);
          if (!isRealLatexCommand(rest, LATEX_N_COMMANDS)) {
            out += "\n";
            i += 3;
            continue;
          }
        }
        if (after === "t") {
          const rest = text.slice(i + 2);
          if (!isRealLatexCommand(rest, LATEX_T_COMMANDS)) {
            out += " ";
            i += 3;
            continue;
          }
        }
        out += "\\\\";
        i += 2;
        continue;
      }
      if (next === "r") {
        if (text[i + 2] === "\\" && text[i + 3] === "n") {
          out += "\n";
          i += 4;
          continue;
        }
        const rest = text.slice(i + 1);
        if (!isRealLatexCommand(rest, LATEX_R_COMMANDS)) {
          out += "\n";
          i += 2;
          continue;
        }
      }
      if (next === "n") {
        const rest = text.slice(i + 1);
        if (!isRealLatexCommand(rest, LATEX_N_COMMANDS)) {
          out += "\n";
          i += 2;
          continue;
        }
      }
      if (next === "t") {
        const rest = text.slice(i + 1);
        if (!isRealLatexCommand(rest, LATEX_T_COMMANDS)) {
          out += " ";
          i += 2;
          continue;
        }
      }
    }
    out += text[i];
    i += 1;
  }
  out = out.replace(/@@MATH_ENV_(\d+)@@/g, (_, idxStr) => envBlocks[Number(idxStr)] || "");
  return out;
}
function normalizeMathMarkdown(raw) {
  if (!raw) return "";
  let text = cleanEscapedWhitespace(raw);
  const protectedTokens = [];
  const stash = (token) => {
    const idx = protectedTokens.push(token) - 1;
    return `@@MTOK_${idx}@@`;
  };
  text = text.replace(MATH_TOKEN_SPLIT_REGEX, (match) => {
    if (match.startsWith("$$") && match.endsWith("$$")) {
      const inner = match.slice(2, -2).trim();
      return `

${stash(`$$
${inner}
$$`)}

`;
    }
    if (match.startsWith("\\[") && match.endsWith("\\]")) {
      const inner = match.slice(2, -2).trim();
      return `

${stash(`$$
${inner}
$$`)}

`;
    }
    if (match.startsWith("\\(") && match.endsWith("\\)")) {
      const inner = match.slice(2, -2).trim();
      if (/\\begin\{(bmatrix|pmatrix|vmatrix|Bmatrix|Vmatrix|matrix|cases|aligned|array)\}/.test(inner)) {
        return `

${stash(`$$
${inner}
$$`)}

`;
      }
      return stash(`$${inner}$`);
    }
    if (match.startsWith("$") && match.endsWith("$")) {
      const inner = match.slice(1, -1).trim();
      if (/\\begin\{(bmatrix|pmatrix|vmatrix|Bmatrix|Vmatrix|matrix|cases|aligned|array)\}/.test(inner)) {
        return `

${stash(`$$
${inner}
$$`)}

`;
      }
      return stash(match);
    }
    return match;
  });
  text = text.replace(BARE_ENV_REGEX, (match) => {
    return `

${stash(`$$
${match.trim()}
$$`)}

`;
  });
  text = text.replace(
    /(R_?\d\s*(?:\\rightarrow|\\to|->|→)\s*[^,;\n]+?)\s*[,;]\s*(?=(?:R_?\d\s*(?:\\rightarrow|\\to|->|→)|R_?\d\s*(?:\\leftrightarrow|<->|↔)))/g,
    "$1\n"
  );
  text = text.replace(
    /(R_?\d\s*(?:\\leftrightarrow|<->|↔)\s*R_?\d)\s*[,;]\s*(?=R_?\d)/g,
    "$1\n"
  );
  text = text.replace(
    /(@@MTOK_(\d+)@@)\s*(?:,|;|\band\b)\s*(?=@@MTOK_(\d+)@@)/gi,
    (full, tokA, idxAStr, idxBStr) => {
      const a = protectedTokens[Number(idxAStr)] || "";
      const b = protectedTokens[Number(idxBStr)] || "";
      const isRowOp = (s) => /R_?\{?\d\}?\s*(?:\\rightarrow|\\to|\\leftrightarrow|->|<->|→|↔)/.test(s);
      if (isRowOp(a) && isRowOp(b)) {
        return `${tokA}
`;
      }
      return full;
    }
  );
  text = text.replace(
    /(@@MTOK_(\d+)@@)\s+(?=@@MTOK_(\d+)@@)/g,
    (full, tokA, idxAStr, idxBStr) => {
      const a = protectedTokens[Number(idxAStr)] || "";
      const b = protectedTokens[Number(idxBStr)] || "";
      if (b.startsWith("$$") || a.startsWith("$$")) {
        return `${tokA}

`;
      }
      return full;
    }
  );
  text = text.replace(/@@MTOK_(\d+)@@/g, (_, idxStr) => protectedTokens[Number(idxStr)] || "");
  text = text.split("\n").map((line) => line.replace(/[ \t]+$/, "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return text;
}

// server/aiProviders.ts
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
  "qwen/qwen3.8-27b",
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
  "qwen/qwen3.8-27b",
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
  const ollamaEnabled = process.env.ENABLE_OLLAMA === "true";
  if (ollamaEnabled) {
    const rawOllamaUrl = (process.env.OLLAMA_BASE_URL || "http://localhost:11434").trim().replace(/\/+$/, "");
    const ollamaModel = sanitizeModelOverride(process.env.OLLAMA_MODEL, "llama3.2:3b");
    chain.push({
      id: "ollama",
      label: "Local Ollama",
      endpoint: `${rawOllamaUrl}/v1/chat/completions`,
      model: ollamaModel,
      getApiKey: () => "ollama-local"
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
  const ollama = process.env.ENABLE_OLLAMA === "true";
  const primaryProvider = groq ? "groq" : sambanova ? "sambanova" : ollama ? "ollama" : "none";
  const backupProvider = groq && sambanova ? "sambanova" : (groq || sambanova) && ollama ? "ollama" : "none";
  const cachedGroq = discoveredModelsCache.get(GROQ_MODELS_ENDPOINT)?.models;
  const groqFastLabel = cachedGroq?.length ? rankChatModels(cachedGroq, "fast")[0] : getGroqFastModel();
  const groqAccLabel = cachedGroq?.length ? rankChatModels(cachedGroq, "accurate")[0] : getGroqModel();
  const cachedSamba = discoveredModelsCache.get(SAMBANOVA_MODELS_ENDPOINT)?.models;
  const sambaLabel = cachedSamba?.length ? rankChatModels(cachedSamba, "accurate")[0] : getSambaNovaModel();
  const ollamaLabel = ollama ? sanitizeModelOverride(process.env.OLLAMA_MODEL, "llama3.2:3b") : "disabled";
  let statusMessage = "No active free AI provider configured. Set GROQ_API_KEY (primary), optional SAMBANOVA_API_KEY, or ENABLE_OLLAMA=true.";
  if (groq && sambanova) {
    statusMessage = `Groq primary ready (${groqFastLabel} fast / ${groqAccLabel} math & PDF) \xB7 SambaNova backup (${sambaLabel})${ollama ? ` \xB7 Local Ollama (${ollamaLabel})` : ""} \xB7 Gemini & OpenAI disabled.`;
  } else if (groq) {
    statusMessage = `Groq primary ready (${groqFastLabel} fast / ${groqAccLabel} math & PDF)${ollama ? ` \xB7 Local Ollama (${ollamaLabel})` : " \xB7 SambaNova backup not configured"} \xB7 Gemini & OpenAI disabled.`;
  } else if (sambanova) {
    statusMessage = `Groq key missing \u2014 SambaNova active as backup (${sambaLabel}) \xB7 Gemini & OpenAI disabled.`;
  } else if (ollama) {
    statusMessage = `Local Ollama active (${ollamaLabel}) \u2014 zero-cost offline mode \xB7 Gemini & OpenAI disabled.`;
  }
  return {
    gemini: false,
    groq,
    sambanova,
    ollama,
    primaryProvider,
    backupProvider,
    disabledProviders: ["gemini", "openai"],
    models: {
      groq: `${groqFastLabel} / ${groqAccLabel}`,
      sambanova: sambaLabel,
      ollama: ollamaLabel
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
  const isGptOss = /gpt-oss/i.test(model);
  const isReasoningModel = /gpt-oss|qwen3|qwq|deepseek-r1/i.test(model);
  const useReasoningEffort = options?.useReasoningEffort !== false && isGptOss;
  const effectiveMaxTokens = isReasoningModel ? Math.max(options?.maxTokens ?? 0, options?.mode === "fast" ? 3e3 : 4500) : options?.maxTokens;
  try {
    const bodyPayload = {
      model,
      ...useJsonMode ? { response_format: { type: "json_object" } } : {},
      temperature: options?.temperature ?? 0.2,
      ...effectiveMaxTokens ? { max_tokens: effectiveMaxTokens } : {},
      ...useReasoningEffort ? { reasoning_effort: options?.mode === "fast" ? "low" : "medium" } : {},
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
      if (useReasoningEffort && response.status === 400 && /reasoning_effort|unknown|unrecognized/i.test(errText)) {
        clearTimeout(timeout);
        return await callOpenAICompatible(endpoint, apiKey, model, systemPrompt, userPrompt, {
          ...options,
          useReasoningEffort: false
        });
      }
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
          maxTokens: params.maxTokens,
          mode: params.mode ?? "accurate"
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
- For matrices use \\begin{bmatrix} ... \\end{bmatrix} on its own $$...$$ display block.
- Put each row operation (e.g., $R_2 \\rightarrow R_2 - 2R_1$) and each resulting matrix on its own separate line.
- Never emit literal escaped \\n characters; use actual JSON newlines inside strings.
- Verify every arithmetic sign, matrix determinant/trace, eigenvalue, derivative, and integration limit step-by-step before outputting the final answer.
Return ONLY valid JSON with keys: simpleExplanation (string), detailedExplanation (string), importantExamTopics (string[]), revisionNotes (string), shortAnswerQuestions ([{question, answer, marks}]), longAnswerQuestions ([{question, answerOutline, marks}]), practiceQuestions ([{question, hint, difficulty}]).`;
function cleanMathText(val, maxLen) {
  return normalizeMathMarkdown(cleanEscapedWhitespace(String(val || "").trim())).slice(0, maxLen);
}
function normalizeStudyContent(parsed) {
  const shortAnswerQuestions = (Array.isArray(parsed.shortAnswerQuestions) ? parsed.shortAnswerQuestions : []).map((item) => {
    const q = item && typeof item === "object" ? item : {};
    return {
      question: cleanMathText(q.question, 600),
      answer: cleanMathText(q.answer, 1500),
      marks: Math.max(1, Math.min(10, Math.round(Number(q.marks) || 2)))
    };
  }).filter((q) => q.question && q.answer).slice(0, 10);
  const longAnswerQuestions = (Array.isArray(parsed.longAnswerQuestions) ? parsed.longAnswerQuestions : []).map((item) => {
    const q = item && typeof item === "object" ? item : {};
    return {
      question: cleanMathText(q.question, 700),
      answerOutline: cleanMathText(q.answerOutline, 2500),
      marks: Math.max(5, Math.min(20, Math.round(Number(q.marks) || 10)))
    };
  }).filter((q) => q.question && q.answerOutline).slice(0, 8);
  const practiceQuestions = (Array.isArray(parsed.practiceQuestions) ? parsed.practiceQuestions : []).map((item) => {
    const q = item && typeof item === "object" ? item : {};
    const rawDiff = String(q.difficulty || "medium").toLowerCase();
    const difficulty = rawDiff === "easy" || rawDiff === "hard" ? rawDiff : "medium";
    return {
      question: cleanMathText(q.question, 600),
      hint: cleanMathText(q.hint, 1e3),
      difficulty
    };
  }).filter((q) => q.question).slice(0, 10);
  const simpleExplanation = cleanMathText(parsed.simpleExplanation, 6e3);
  const detailedExplanation = cleanMathText(parsed.detailedExplanation, 1e4);
  if (!simpleExplanation && !detailedExplanation && shortAnswerQuestions.length === 0) {
    throw new Error("Provider returned empty study material JSON.");
  }
  return {
    simpleExplanation,
    detailedExplanation,
    importantExamTopics: (Array.isArray(parsed.importantExamTopics) ? parsed.importantExamTopics : []).map((t) => cleanMathText(t, 400)).filter(Boolean).slice(0, 20),
    revisionNotes: cleanMathText(parsed.revisionNotes, 8e3),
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
  const cacheKey = buildCacheKey("unit-guide-v2", [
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
5. Never mix multiple questions together in one answer, and NEVER output literal escaped \\n sequences in prose\u2014use real newline breaks inside JSON strings.
6. Remember JSON escaping: double every backslash before LaTeX commands inside JSON strings (e.g., \\\\frac, \\\\begin{bmatrix}, \\\\rightarrow).
Return ONLY valid JSON with keys: directAnswer (string), simpleExplanation (string), detailedAnswer (string), keyPoints (string[]), shortQA ([{question, answer, marks}]), longQA ([{question, answerOutline, marks}]).`;
function normalizeTopicAnswer(parsed) {
  const directAnswer = cleanMathText(parsed.directAnswer, 6e3);
  const simpleExplanation = cleanMathText(parsed.simpleExplanation, 3500);
  const detailedAnswer = cleanMathText(parsed.detailedAnswer, 9e3);
  if (!directAnswer && !simpleExplanation && !detailedAnswer) {
    throw new Error("Provider returned empty topic answer JSON.");
  }
  return {
    directAnswer,
    simpleExplanation,
    detailedAnswer,
    keyPoints: (Array.isArray(parsed.keyPoints) ? parsed.keyPoints : []).map((p) => cleanMathText(p, 500)).filter(Boolean).slice(0, 10),
    shortQA: (Array.isArray(parsed.shortQA) ? parsed.shortQA : []).map((entry) => {
      const q = entry && typeof entry === "object" ? entry : {};
      return {
        question: cleanMathText(q.question, 500),
        answer: cleanMathText(q.answer, 1500),
        marks: Math.max(1, Math.min(5, Math.round(Number(q.marks) || 2)))
      };
    }).filter((q) => q.question && q.answer).slice(0, 5),
    longQA: (Array.isArray(parsed.longQA) ? parsed.longQA : []).map((entry) => {
      const q = entry && typeof entry === "object" ? entry : {};
      return {
        question: cleanMathText(q.question, 600),
        answerOutline: cleanMathText(q.answerOutline, 2500),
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
  const cacheKey = buildCacheKey("topic-answer-v2", [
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

// server/mathVerifier.ts
import { create, all } from "mathjs";
var math = create(all, { number: "number", precision: 64 });
var safeEvaluate = math.evaluate;
var UNSAFE_EXPR_REGEX = /(import|createUnit|evaluate|parse|compile|simplify|constructor|prototype|__proto__|process|require|global|window|document)/i;
function isSafeMathString(expr) {
  if (!expr || expr.length > 300) return false;
  if (UNSAFE_EXPR_REGEX.test(expr)) return false;
  return /^[0-9a-zA-Z\s+\-*/^().,[\]=_√πe×÷−–]+$/.test(expr);
}
function normalizeInput(raw) {
  return raw.replace(/×/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-").replace(/π/g, "pi").replace(/√\s*\(/g, "sqrt(").replace(/√([0-9a-zA-Z]+)/g, "sqrt($1)").replace(/²/g, "^2").replace(/³/g, "^3").replace(/\blog10\s*\(/gi, "__LOG10__(").replace(/\blog2\s*\(/gi, "__LOG2__(").replace(/(\d)([a-zA-Z(])/g, "$1*$2").replace(/\)(\d|\(|[a-zA-Z])/g, ")*$1").replace(/__LOG10__\(/g, "log10(").replace(/__LOG2__\(/g, "log2(").trim();
}
function formatNum(val) {
  if (!Number.isFinite(val)) return String(val);
  if (Math.abs(val) < 1e-12) return "0";
  if (Math.abs(val - Math.round(val)) < 1e-9) return String(Math.round(val));
  return Number(val.toFixed(6)).toString();
}
function stripQuestionPrefix(raw) {
  return raw.replace(/^(solve|evaluate|compute|calculate|find|differentiate|integrate|simplify|verify|check|determinant of|det of|inverse of|derivative of)\s*:?\s*/i, "").trim();
}
function tryVerifyLinearEquation(cleaned) {
  if (!cleaned.includes("=")) return null;
  const parts = cleaned.split("=");
  if (parts.length !== 2) return null;
  const lhsRaw = normalizeInput(parts[0]);
  const rhsRaw = normalizeInput(parts[1]);
  if (!isSafeMathString(lhsRaw) || !isSafeMathString(rhsRaw)) return null;
  const vars = Array.from(
    new Set(`${lhsRaw} ${rhsRaw}`.match(/\b[a-zA-Z]\b/g) || [])
  ).filter((v2) => v2 !== "e" && v2 !== "i");
  if (vars.length !== 1) return null;
  const v = vars[0];
  if (new RegExp(`\\^|sin|cos|tan|log|exp|sqrt|${v}\\s*\\*\\s*${v}`, "i").test(`${lhsRaw} ${rhsRaw}`)) {
    return null;
  }
  try {
    const f = (val) => {
      const scope = { [v]: val };
      const l = Number(safeEvaluate(lhsRaw, scope));
      const r = Number(safeEvaluate(rhsRaw, scope));
      return l - r;
    };
    const f0 = f(0);
    const f1 = f(1);
    const f2 = f(2);
    if (Math.abs(f2 - f1 - (f1 - f0)) > 1e-7) return null;
    const slope = f1 - f0;
    if (Math.abs(slope) < 1e-12) return null;
    const root = -f0 / slope;
    const lhsCheck = Number(safeEvaluate(lhsRaw, { [v]: root }));
    const rhsCheck = Number(safeEvaluate(rhsRaw, { [v]: root }));
    const passed = Number.isFinite(root) && Math.abs(lhsCheck - rhsCheck) < 1e-7;
    return {
      checked: true,
      passed,
      category: "linear_equation",
      method: "Exact substitution back into both sides (LHS = RHS)",
      computedResult: `${v} = ${formatNum(root)}`,
      checkDetails: `Substituting ${v} = ${formatNum(root)}: LHS = ${formatNum(lhsCheck)}, RHS = ${formatNum(rhsCheck)} (${passed ? "match \u2713" : "mismatch"}).`,
      stepsHint: [
        `Original equation: ${parts[0].trim()} = ${parts[1].trim()}`,
        `Slope (coefficient of ${v}): ${formatNum(slope)}, Constant shift: ${formatNum(f0)}`,
        `Solution: ${v} = ${formatNum(root)}`,
        `Check: LHS (${formatNum(lhsCheck)}) = RHS (${formatNum(rhsCheck)})`
      ]
    };
  } catch {
    return null;
  }
}
function tryVerifyQuadraticEquation(cleaned) {
  if (!cleaned.includes("=")) return null;
  const parts = cleaned.split("=");
  if (parts.length !== 2) return null;
  const lhsRaw = normalizeInput(parts[0]);
  const rhsRaw = normalizeInput(parts[1]);
  if (!isSafeMathString(lhsRaw) || !isSafeMathString(rhsRaw)) return null;
  if (!/\^2/.test(`${lhsRaw} ${rhsRaw}`)) return null;
  if (/\^[3-9]|sin|cos|tan|log|exp|sqrt/i.test(`${lhsRaw} ${rhsRaw}`)) return null;
  const vars = Array.from(
    new Set(`${lhsRaw} ${rhsRaw}`.match(/\b[a-zA-Z]\b/g) || [])
  ).filter((v2) => v2 !== "e" && v2 !== "i");
  if (vars.length !== 1) return null;
  const v = vars[0];
  try {
    const f = (val) => {
      const scope = { [v]: val };
      return Number(safeEvaluate(lhsRaw, scope)) - Number(safeEvaluate(rhsRaw, scope));
    };
    const f0 = f(0);
    const f1 = f(1);
    const fm1 = f(-1);
    const f2 = f(2);
    const c = f0;
    const a = (f1 + fm1 - 2 * c) / 2;
    const b = (f1 - fm1) / 2;
    if (Math.abs(a) < 1e-10) return null;
    if (Math.abs(a * 4 + b * 2 + c - f2) > 1e-6) return null;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const r1 = (-b + sqrtD) / (2 * a);
      const r2 = (-b - sqrtD) / (2 * a);
      const err1 = Math.abs(f(r1));
      const err2 = Math.abs(f(r2));
      const passed = err1 < 1e-6 && err2 < 1e-6;
      const resultStr = Math.abs(r1 - r2) < 1e-9 ? `${v} = ${formatNum(r1)} (repeated root)` : `${v} = ${formatNum(r1)}, ${formatNum(r2)}`;
      return {
        checked: true,
        passed,
        category: "quadratic_equation",
        method: "Quadratic formula + direct substitution check for both roots",
        computedResult: resultStr,
        checkDetails: `Standard form: ${formatNum(a)}${v}\xB2 + ${formatNum(b)}${v} + ${formatNum(c)} = 0; Discriminant \u0394 = ${formatNum(disc)}; Residuals: ${err1.toExponential(2)}, ${err2.toExponential(2)}.`,
        stepsHint: [
          `Standard form: ${formatNum(a)}${v}^2 + (${formatNum(b)})${v} + (${formatNum(c)}) = 0`,
          `Discriminant \u0394 = b\xB2 - 4ac = ${formatNum(disc)}`,
          `Roots: ${resultStr}`
        ]
      };
    }
    const real = -b / (2 * a);
    const imag = Math.sqrt(-disc) / (2 * a);
    return {
      checked: true,
      passed: true,
      category: "quadratic_equation",
      method: "Quadratic formula with negative discriminant (complex conjugate roots)",
      computedResult: `${v} = ${formatNum(real)} \xB1 ${formatNum(imag)}i`,
      checkDetails: `Standard form: ${formatNum(a)}${v}\xB2 + ${formatNum(b)}${v} + ${formatNum(c)} = 0; Discriminant \u0394 = ${formatNum(disc)} < 0, giving complex conjugate roots.`,
      stepsHint: [
        `Standard form: ${formatNum(a)}${v}^2 + (${formatNum(b)})${v} + (${formatNum(c)}) = 0`,
        `Discriminant \u0394 = ${formatNum(disc)} < 0`,
        `Complex roots: ${v} = ${formatNum(real)} \xB1 ${formatNum(imag)}i`
      ]
    };
  } catch {
    return null;
  }
}
function tryVerifyMatrix(raw) {
  const matMatch = raw.match(/\[\s*\[[\d\s,.\-+/*]+\](?:\s*,\s*\[[\d\s,.\-+/*]+\])+\s*\]/);
  if (!matMatch) return null;
  const matStr = normalizeInput(matMatch[0]);
  if (!isSafeMathString(matStr)) return null;
  try {
    const matrix = safeEvaluate(matStr);
    const arr = typeof matrix?.toArray === "function" ? matrix.toArray() : matrix;
    if (!Array.isArray(arr) || !Array.isArray(arr[0])) return null;
    const rows = arr.length;
    const cols = arr[0].length;
    if (rows !== cols || rows > 5) return null;
    const detVal = Number(math.det(arr));
    let traceVal = 0;
    for (let i = 0; i < rows; i++) traceVal += Number(arr[i][i]);
    const hints = [
      `Determinant det(A) = ${formatNum(detVal)}`,
      `Trace tr(A) = ${formatNum(traceVal)}`
    ];
    let details = `For ${rows}\xD7${cols} matrix A: det(A) = ${formatNum(detVal)}, trace(A) = ${formatNum(traceVal)}.`;
    let computed = `det(A) = ${formatNum(detVal)}, tr(A) = ${formatNum(traceVal)}`;
    if (/inverse|inv\b|a\^-1|a\^{-1}/i.test(raw) && Math.abs(detVal) > 1e-10) {
      const invArr = math.inv(arr);
      const prod = math.multiply(arr, invArr);
      let maxErr = 0;
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          maxErr = Math.max(maxErr, Math.abs(prod[i][j] - (i === j ? 1 : 0)));
        }
      }
      const roundedInv = invArr.map((r) => r.map((v) => Number(v.toFixed(4))));
      computed = `A\u207B\xB9 = ${JSON.stringify(roundedInv)}`;
      details += ` Checked A\xB7A\u207B\xB9 = I (max error ${maxErr.toExponential(2)}).`;
      hints.push(`Verified A \xB7 A\u207B\xB9 = I`);
    } else if (/eigen/i.test(raw) && rows <= 4) {
      const eigResult = math.eigs(arr);
      const vals = (Array.isArray(eigResult.values) ? eigResult.values : []).map(
        (v) => typeof v === "number" ? formatNum(v) : String(v)
      );
      if (vals.length > 0) {
        computed = `\u03BB = ${vals.join(", ")}`;
        details += ` Eigenvalues: ${vals.join(", ")} (sum should match trace ${formatNum(traceVal)}).`;
        hints.push(`Eigenvalues: ${vals.join(", ")}`);
      }
    }
    return {
      checked: true,
      passed: Number.isFinite(detVal),
      category: "matrix",
      method: "Exact linear algebra verification via mathjs",
      computedResult: computed,
      checkDetails: details,
      stepsHint: hints
    };
  } catch {
    return null;
  }
}
function tryVerifyDerivative(raw) {
  const m = raw.match(/d\/d([a-zA-Z])\s*\(?([^=?]+)\)?/i) || raw.match(/(?:differentiate|derivative of)\s+([^=?]+?)(?:\s+(?:with respect to|w\.r\.t\.?)\s+([a-zA-Z]))?$/i);
  if (!m) return null;
  const isLeibniz = /^d\/d/i.test(raw.trim());
  const variable = (isLeibniz ? m[1] : m[2] || "x").trim();
  let inner = (isLeibniz ? m[2] : m[1]).trim();
  const openCount = (inner.match(/\(/g) || []).length;
  const closeCount = (inner.match(/\)/g) || []).length;
  if (closeCount > openCount && inner.endsWith(")")) {
    inner = inner.slice(0, -1).trim();
  }
  const exprRaw = normalizeInput(inner);
  if (!isSafeMathString(exprRaw) || !/^[a-zA-Z]$/.test(variable)) return null;
  try {
    const derivNode = math.derivative(exprRaw, variable);
    const derivStr = derivNode.toString();
    const pt = 1.37;
    const h = 1e-6;
    const fPlus = Number(safeEvaluate(exprRaw, { [variable]: pt + h }));
    const fMinus = Number(safeEvaluate(exprRaw, { [variable]: pt - h }));
    const numeric = (fPlus - fMinus) / (2 * h);
    const symbolicAtPt = Number(derivNode.evaluate({ [variable]: pt }));
    const passed = Number.isFinite(numeric) && Number.isFinite(symbolicAtPt) && Math.abs(numeric - symbolicAtPt) < 1e-4;
    return {
      checked: true,
      passed,
      category: "differentiation",
      method: "Symbolic differentiation cross-checked against central finite difference",
      computedResult: `d/d${variable} = ${derivStr}`,
      checkDetails: `At ${variable} = ${pt}: symbolic = ${formatNum(symbolicAtPt)}, numeric finite-difference = ${formatNum(numeric)} (${passed ? "match \u2713" : "check domain"}).`,
      stepsHint: [
        `Expression: ${exprRaw}`,
        `Symbolic derivative: ${derivStr}`
      ]
    };
  } catch {
    return null;
  }
}
function tryVerifyDefiniteIntegral(raw) {
  const m = raw.match(
    /(?:integrate|evaluate\s+integral|integral\s+of)\s+([^=?]+?)\s+(?:dx|dt|dy)?\s*from\s+([\-0-9./pi]+)\s+to\s+([\-0-9./pi]+)/i
  );
  if (!m) return null;
  const exprRaw = normalizeInput(m[1].trim());
  const aRaw = normalizeInput(m[2].trim());
  const bRaw = normalizeInput(m[3].trim());
  if (!isSafeMathString(exprRaw) || !isSafeMathString(aRaw) || !isSafeMathString(bRaw)) return null;
  try {
    const a = Number(safeEvaluate(aRaw));
    const b = Number(safeEvaluate(bRaw));
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    const n = 200;
    const h = (b - a) / n;
    let sum = 0;
    for (let i = 0; i <= n; i++) {
      const x = a + i * h;
      const val = Number(safeEvaluate(exprRaw, { x }));
      if (!Number.isFinite(val)) return null;
      const coeff = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
      sum += coeff * val;
    }
    const integralVal = h / 3 * sum;
    return {
      checked: true,
      passed: Number.isFinite(integralVal),
      category: "integration",
      method: `Composite Simpson's Rule numerical quadrature (n = ${n})`,
      computedResult: `\u2248 ${formatNum(integralVal)}`,
      checkDetails: `Numerical estimate of \u222B from ${formatNum(a)} to ${formatNum(b)} of (${exprRaw}) dx \u2248 ${formatNum(integralVal)}.`,
      stepsHint: [`Numerical reference value: ${formatNum(integralVal)}`]
    };
  } catch {
    return null;
  }
}
function tryVerifyArithmetic(cleaned) {
  if (cleaned.includes("=")) return null;
  const exprRaw = normalizeInput(cleaned);
  if (!isSafeMathString(exprRaw)) return null;
  if (!/\d/.test(exprRaw) || !/[+\-*/^]/.test(exprRaw)) return null;
  const cleanedLetters = exprRaw.replace(/\b(sin|cos|tan|asin|acos|atan|sqrt|log|log10|ln|abs|exp|pi|e|factorial)\b/gi, "");
  if (/[a-zA-Z]/.test(cleanedLetters)) return null;
  try {
    const val = safeEvaluate(exprRaw.replace(/\bln\(/gi, "log("));
    if (typeof val === "number" && Number.isFinite(val)) {
      return {
        checked: true,
        passed: true,
        category: "arithmetic",
        method: "Exact safe numeric evaluation via mathjs",
        computedResult: formatNum(val),
        checkDetails: `${exprRaw} = ${formatNum(val)} verified directly.`,
        stepsHint: [`Result: ${formatNum(val)}`]
      };
    }
  } catch {
    return null;
  }
  return null;
}
function verifyMathProblem(rawQuestion) {
  const question = rawQuestion.trim();
  const cleaned = stripQuestionPrefix(question);
  return tryVerifyMatrix(question) || tryVerifyQuadraticEquation(cleaned) || tryVerifyLinearEquation(cleaned) || tryVerifyDerivative(question) || tryVerifyDefiniteIntegral(question) || tryVerifyArithmetic(cleaned) || {
    checked: false,
    passed: null,
    category: "none",
    method: "Manual / symbolic verification recommended",
    computedResult: "",
    checkDetails: "This word/symbolic problem could not be independently evaluated by the numeric math engine. Please review each algebraic step carefully.",
    stepsHint: []
  };
}

// server/mathSolverService.ts
var MODE_INSTRUCTIONS = {
  beginner: "BEGINNER MODE: Use very simple, everyday English. Break EVERY algebraic step down into tiny atomic steps (even moving a term or dividing both sides). Explain what every operation means and why we do it.",
  student: "STUDENT MODE: University-level exam-ready solution. Show exact formulas, clear substitutions, ALL intermediate calculations, neat step numbering, and concise explanations suitable for B.Tech / Degree exams.",
  expert: "EXPERT MODE: Rigorous mathematical notation, concise formal derivations, edge-case/domain analysis, optimal solution technique, and an alternative verification or proof method when genuinely valuable."
};
var MATH_SOLVER_SYSTEM_PROMPT = `You are "ALL ONE Mathematics AI" \u2014 an expert university mathematics professor and engineering mathematics tutor.
Your #1 priority is MATHEMATICAL ACCURACY and NEVER SKIPPING CALCULATION STEPS.

STRICT PEDAGOGICAL & ACCURACY RULES:
1. NEVER jump directly from the question to the final answer. Show EVERY intermediate algebraic, matrix, calculus, probability, or numerical step in exact order.
2. Preserve exact fractions when appropriate, signs, brackets, powers, domains, restrictions, and units.
3. NEVER invent missing values or guess unreadable symbols. If the question is genuinely ambiguous, incomplete, or unreadable, set needsClarification=true and explain clearly in clarificationMessage what the student should clarify.
4. Format ALL mathematical expressions in valid LaTeX:
   - Inline math: $...$
   - Display equations: $$...$$ on their own line
   - Matrices: $$\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}$$ (one matrix per display block)
   - Row operations: list each row operation on its own separate line (e.g., $R_2 \\rightarrow R_2 - 2R_1$) before showing the transformed matrix
   - Fractions: \\frac{a}{b}, Integrals: \\int_{a}^{b} f(x)\\,dx
   - Double-escape every backslash before LaTeX commands inside JSON strings (e.g., \\\\frac, \\\\begin{bmatrix}).
   - NEVER output literal escaped \\n characters in explanations.
5. If a deterministic Math Engine verification result is supplied in the prompt, CHECK your final answer against it carefully and fix any arithmetic discrepancy before responding.
6. Provide alternativeMethod ONLY when a genuinely distinct, practical second method exists (otherwise set alternativeMethod to null).
7. Return ONLY valid JSON matching the exact schema requested.`;
function cleanField(val, maxLen) {
  return cleanEscapedWhitespace(String(val ?? "").trim()).slice(0, maxLen);
}
function cleanLatexBlock(val, maxLen) {
  return normalizeMathMarkdown(cleanEscapedWhitespace(String(val ?? "").trim())).slice(0, maxLen);
}
function normalizeStringArray(val, maxLen) {
  if (!Array.isArray(val)) return [];
  return val.map((item) => cleanField(item, 600)).filter(Boolean).slice(0, maxLen);
}
function normalizeMathSolution(parsed, mode, engine, fallbackQuestion) {
  const needsClarification = Boolean(parsed.needsClarification);
  const clarificationMessage = cleanField(parsed.clarificationMessage, 1e3);
  const s1 = parsed.step1Understand && typeof parsed.step1Understand === "object" ? parsed.step1Understand : {};
  const s2 = parsed.step2Formula && typeof parsed.step2Formula === "object" ? parsed.step2Formula : {};
  const s3 = parsed.step3Substitution && typeof parsed.step3Substitution === "object" ? parsed.step3Substitution : {};
  const s5 = parsed.step5FinalAnswer && typeof parsed.step5FinalAnswer === "object" ? parsed.step5FinalAnswer : {};
  const s6 = parsed.step6Verification && typeof parsed.step6Verification === "object" ? parsed.step6Verification : {};
  const rawSteps = Array.isArray(parsed.step4Steps) ? parsed.step4Steps : [];
  const step4Steps = rawSteps.map((entry, idx) => {
    const st = entry && typeof entry === "object" ? entry : {};
    return {
      stepNumber: Number.isFinite(Number(st.stepNumber)) && Number(st.stepNumber) > 0 ? Math.round(Number(st.stepNumber)) : idx + 1,
      title: cleanField(st.title || `Step ${idx + 1}`, 140),
      equationLatex: cleanLatexBlock(st.equationLatex, 1500),
      operation: cleanLatexBlock(st.operation, 600),
      why: cleanLatexBlock(st.why, 600),
      resultLatex: cleanLatexBlock(st.resultLatex, 1e3)
    };
  }).filter((s) => s.equationLatex || s.operation || s.resultLatex).slice(0, 30);
  let alternativeMethod = null;
  if (parsed.alternativeMethod && typeof parsed.alternativeMethod === "object") {
    const alt = parsed.alternativeMethod;
    const altTitle = cleanField(alt.title, 160);
    const altSteps = normalizeStringArray(alt.steps, 15);
    if (altTitle && altSteps.length > 0) {
      alternativeMethod = {
        title: altTitle,
        steps: altSteps,
        finalAnswerLatex: cleanLatexBlock(alt.finalAnswerLatex, 600),
        comparison: cleanField(alt.comparison, 700)
      };
    }
  }
  const finalPlain = cleanField(s5.plainText || s5.answerLatex, 600);
  if (!needsClarification && step4Steps.length === 0 && !finalPlain) {
    throw new Error("AI returned an incomplete mathematics solution.");
  }
  const verifiedByEngine = engine.checked && engine.passed === true;
  const verificationPassed = engine.checked ? engine.passed : null;
  const verificationMethod = engine.checked ? engine.method : cleanField(s6.method || "Symbolic / manual review", 240);
  const verificationNote = engine.checked ? engine.checkDetails : cleanField(
    s6.note || "No automated numeric verification ran for this problem type. Double-check the algebraic steps independently.",
    1e3
  );
  return {
    needsClarification,
    clarificationMessage,
    interpretedQuestion: cleanLatexBlock(parsed.interpretedQuestion || fallbackQuestion, 1200),
    topicCategory: cleanField(parsed.topicCategory || "Mathematics", 80),
    step1Understand: {
      given: normalizeStringArray(s1.given, 12),
      required: cleanField(s1.required, 500),
      conditions: normalizeStringArray(s1.conditions, 8),
      concepts: normalizeStringArray(s1.concepts, 10)
    },
    step2Formula: {
      formulaLatex: cleanLatexBlock(s2.formulaLatex, 1200),
      whyUsed: cleanLatexBlock(s2.whyUsed, 800),
      symbols: normalizeStringArray(s2.symbols, 12),
      applicability: cleanField(s2.applicability, 600)
    },
    step3Substitution: {
      substitutedLatex: cleanLatexBlock(s3.substitutedLatex, 1500),
      explanation: cleanLatexBlock(s3.explanation, 800)
    },
    step4Steps,
    step5FinalAnswer: {
      answerLatex: cleanLatexBlock(s5.answerLatex || finalPlain, 1e3),
      plainText: finalPlain,
      units: cleanField(s5.units, 80),
      domainOrRestrictions: cleanField(s5.domainOrRestrictions, 300)
    },
    step6Verification: {
      method: verificationMethod,
      checkLatex: cleanLatexBlock(s6.checkLatex, 1500),
      passed: verificationPassed,
      verifiedByEngine,
      note: verificationNote
    },
    step7EasyExplanation: cleanLatexBlock(parsed.step7EasyExplanation, 1800),
    alternativeMethod,
    engineVerification: engine,
    mode
  };
}
async function runMathSolver(input) {
  const mode = input.mode === "beginner" || input.mode === "expert" ? input.mode : "student";
  const engine = verifyMathProblem(input.followUpContext ? "" : input.question);
  const contextLines = [
    input.programmeName ? `Programme: ${input.programmeName}` : "",
    input.subjectName ? `Subject: ${input.subjectName}${input.subjectCode ? ` (${input.subjectCode})` : ""}` : "",
    input.unitTitle ? `Unit: ${input.unitTitle}` : "",
    input.syllabusScope ? `Syllabus Scope: ${input.syllabusScope.slice(0, 800)}` : "",
    input.followUpContext ? `Previous Solution Context (follow-up question):
${input.followUpContext.slice(0, 2200)}` : "",
    engine.checked ? `
INDEPENDENT MATH ENGINE VERIFICATION (mathjs):
- Category: ${engine.category}
- Computed Result: ${engine.computedResult}
- Details: ${engine.checkDetails}
- Hints: ${engine.stepsHint.join(" | ")}
Make sure your final answer matches this verified result.` : ""
  ].filter(Boolean);
  const userPrompt = [
    MODE_INSTRUCTIONS[mode],
    ...contextLines,
    "",
    `MATHEMATICAL QUESTION: ${input.question}`,
    "",
    "Return ONLY valid JSON with exact keys:",
    "{",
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
    "}"
  ].join("\n");
  const result = await executeWithFailover({
    operationLabel: "ALL ONE Mathematics AI",
    systemPrompt: MATH_SOLVER_SYSTEM_PROMPT,
    userPrompt,
    mode: "accurate",
    temperature: 0.05,
    timeoutMs: 28e3,
    maxTokens: 4200,
    validate: (parsed) => normalizeMathSolution(parsed, mode, engine, input.question)
  });
  return {
    ...result.data,
    providerUsed: result.providerUsed,
    failoverUsed: result.failoverUsed,
    elapsedMs: result.elapsedMs
  };
}
async function extractMathQuestionsFromPdf(pdfBuffer) {
  const { text, pageCount } = await extractPdfTextAndPages(pdfBuffer);
  const cleaned = text.replace(/\r/g, "\n").trim();
  if (cleaned.length < 15) {
    throw new Error(
      "No selectable text was found in this PDF. Please upload a text-based PDF or type/paste the math expression directly."
    );
  }
  const lines = cleaned.split(/\n+/).map((l) => l.trim()).filter((l) => l.length >= 6 && l.length <= 400);
  const numbered = [];
  for (const line of lines) {
    if (/^(Q?\s*\d{1,2}[\.\):]|[\(\[]?[a-z][\)\]]\s+|\d+\s*[\.\)])/i.test(line)) {
      const q = line.replace(/^(Q?\s*\d{1,2}[\.\):]\s*)/i, "").trim();
      if (q.length >= 8 && /[0-9=+\-*/^∫∑√]|solve|find|evaluate|prove|differentiate|integrate|matrix|probability|eigen/i.test(q)) {
        numbered.push(q);
      }
    }
    if (numbered.length >= 20) break;
  }
  const questions = numbered.length > 0 ? numbered : lines.filter((l) => /[=+\-*/^]|solve|find|evaluate|prove|differentiate|integrate|matrix|probability|eigen/i.test(l)).slice(0, 12);
  return {
    pageCount,
    rawTextPreview: cleaned.slice(0, 2e3),
    questions
  };
}
async function recognizeMathFromImage(imageBase64, mimeType) {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey) {
    return {
      supported: false,
      recognizedQuestion: "",
      unclearNote: "Image recognition requires a free Groq API key with a vision model. Please type or paste the math question below, or upload a text-based PDF.",
      providerUsed: "none"
    };
  }
  const probe = await probeLiveProviders();
  const visionModel = probe.groq.availableModels.find(
    (id) => /(vision|llama-4-scout|llama-4-maverick|llava|vl|pixtral|qwen3\.8)/i.test(id)
  );
  if (!visionModel) {
    return {
      supported: false,
      recognizedQuestion: "",
      unclearNote: "Your current free Groq account does not include an image-reading (vision) model. Under ALL ONE\u2019s zero-cost policy, paid vision APIs are disabled\u2014please type/paste the equation or upload a text-based PDF.",
      providerUsed: "none"
    };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2e4);
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${groqKey}`
      },
      body: JSON.stringify({
        model: visionModel,
        temperature: 0.1,
        max_tokens: 1e3,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Transcribe the mathematical problem shown in this image accurately using plain text and LaTeX ($...$). Do NOT solve it. If any symbol, exponent, sign, or number is unclear, explicitly mark it as [UNCLEAR: ...] and add a short warning. Output ONLY the transcribed question."
              },
              {
                type: "image_url",
                image_url: { url: `data:${mimeType};base64,${imageBase64}` }
              }
            ]
          }
        ]
      }),
      signal: controller.signal
    });
    if (!res.ok) {
      return {
        supported: false,
        recognizedQuestion: "",
        unclearNote: "The free Groq vision model could not process this image right now. Please double-check the image or type/paste the math problem manually.",
        providerUsed: "groq"
      };
    }
    const data = await res.json();
    const text = data.choices?.[0]?.message?.content?.trim() || "";
    const hasUnclear = /\[UNCLEAR/i.test(text);
    return {
      supported: true,
      recognizedQuestion: text.slice(0, 1500),
      unclearNote: hasUnclear ? "Some symbols were marked unclear \u2014 please verify and edit the recognized question before solving." : "Please review the recognized equation carefully before clicking Solve Step-by-Step.",
      providerUsed: "groq"
    };
  } catch {
    return {
      supported: false,
      recognizedQuestion: "",
      unclearNote: "Image recognition timed out on the free provider. Please type/paste the question directly or try a clearer image.",
      providerUsed: "none"
    };
  } finally {
    clearTimeout(timeout);
  }
}

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
var OWNER_EMAIL = "rmohankiran74@gmail.com";
var MAX_PDF_BYTES = 15 * 1024 * 1024;
var MAX_MATH_PDF_BYTES = 10 * 1024 * 1024;
var MAX_MATH_IMAGE_BYTES = 5 * 1024 * 1024;
var adminApp = getApps().length ? getApp() : initializeApp({ projectId: firebase_applet_config_default.projectId });
var adminAuth = getAuth(adminApp);
var app = express();
app.set("trust proxy", true);
app.use(express.json({ limit: "20mb" }));
var allowedOrigins = (process.env.ALLOWED_ORIGINS || "").split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean);
if (allowedOrigins.length > 0) {
  app.use("/api", (req, res, next) => {
    const origin = (req.headers.origin || "").replace(/\/+$/, "");
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
}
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
var imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MATH_IMAGE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    const ext = file.originalname.toLowerCase();
    const validExt = ext.endsWith(".png") || ext.endsWith(".jpg") || ext.endsWith(".jpeg") || ext.endsWith(".webp");
    if (!allowed.includes(file.mimetype) && !validExt) {
      cb(new Error("Only PNG, JPEG, or WebP images are allowed for math recognition."));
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
function detectImageMimeByMagicBytes(buffer) {
  if (buffer.length < 12) return null;
  if (buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71 && buffer[4] === 13 && buffer[5] === 10 && buffer[6] === 26 && buffer[7] === 10) {
    return "image/png";
  }
  if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) {
    return "image/jpeg";
  }
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  return null;
}
app.get("/api/health", async (req, res) => {
  const aiStatus = getAIProviderStatus();
  const includeProbe = req.query.probe === "1" || req.query.probe === "true";
  const liveProbe = includeProbe ? await probeLiveProviders().catch(() => void 0) : void 0;
  res.json({
    success: true,
    status: "online",
    application: "ALL ONE",
    message: "Backend is running.",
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
app.post(
  "/api/math/solve",
  requireAuthenticatedUser,
  async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const question = String(body.question || "").trim();
      if (!question || question.length > 2e3) {
        res.status(400).json({ error: "Please enter a mathematics question between 1 and 2,000 characters." });
        return;
      }
      const rawMode = String(body.mode || "student").trim().toLowerCase();
      const mode = rawMode === "beginner" || rawMode === "expert" ? rawMode : "student";
      const programmeName = body.programmeName ? String(body.programmeName).trim().slice(0, 120) : void 0;
      const subjectName = body.subjectName ? String(body.subjectName).trim().slice(0, 180) : void 0;
      const subjectCode = body.subjectCode ? String(body.subjectCode).trim().slice(0, 40) : void 0;
      const unitTitle = body.unitTitle ? String(body.unitTitle).trim().slice(0, 200) : void 0;
      const syllabusScope = body.syllabusScope ? String(body.syllabusScope).trim().slice(0, 1e3) : void 0;
      const followUpContext = body.followUpContext ? String(body.followUpContext).trim().slice(0, 3e3) : void 0;
      const solution = await runMathSolver({
        question,
        mode,
        programmeName,
        subjectName,
        subjectCode,
        unitTitle,
        syllabusScope,
        followUpContext
      });
      res.json({ solution });
    } catch (err) {
      const message = err instanceof Error ? err.message : "ALL ONE Mathematics AI could not solve this question.";
      res.status(500).json({ error: message });
    }
  }
);
app.post(
  "/api/math/extract-pdf",
  requireAuthenticatedUser,
  upload.single("pdf"),
  async (req, res) => {
    try {
      const pdfBuffer = req.file?.buffer;
      if (!pdfBuffer || pdfBuffer.length === 0) {
        res.status(400).json({ error: "A valid PDF file is required." });
        return;
      }
      if (pdfBuffer.length > MAX_MATH_PDF_BYTES) {
        res.status(400).json({ error: "Math PDF file must be under 10 MB." });
        return;
      }
      if (!validatePdfMagicBytes(pdfBuffer)) {
        res.status(400).json({ error: "The uploaded file is not a valid PDF document (invalid header)." });
        return;
      }
      const extracted = await extractMathQuestionsFromPdf(pdfBuffer);
      res.json({ extracted });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not extract math questions from this PDF.";
      res.status(400).json({ error: message });
    }
  }
);
app.post(
  "/api/math/recognize-image",
  requireAuthenticatedUser,
  imageUpload.single("image"),
  async (req, res) => {
    try {
      const imgBuffer = req.file?.buffer;
      if (!imgBuffer || imgBuffer.length === 0) {
        res.status(400).json({ error: "A valid PNG, JPEG, or WebP image file is required." });
        return;
      }
      if (imgBuffer.length > MAX_MATH_IMAGE_BYTES) {
        res.status(400).json({ error: "Image file must be under 5 MB." });
        return;
      }
      const detectedMime = detectImageMimeByMagicBytes(imgBuffer);
      if (!detectedMime) {
        res.status(400).json({ error: "Uploaded file header is not a supported PNG, JPEG, or WebP image." });
        return;
      }
      const result = await recognizeMathFromImage(imgBuffer.toString("base64"), detectedMime);
      res.json({ result });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Image recognition failed.";
      res.status(500).json({ error: message });
    }
  }
);
app.use((err, _req, res, next) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({
      error: err.code === "LIMIT_FILE_SIZE" ? "Uploaded file exceeds the allowed size limit." : err.message
    });
    return;
  }
  if (err instanceof Error && (err.message.includes("Only PDF") || err.message.includes("Only PNG"))) {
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
    app.use("/api/*", (_req, res) => {
      res.status(404).json({ error: "API endpoint not found." });
    });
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
