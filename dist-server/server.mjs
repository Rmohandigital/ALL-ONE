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
import { GoogleGenAI } from "@google/genai";
import { extractText, getDocumentProxy } from "unpdf";
var GEMINI_FAST_MODEL = "gemini-3.5-flash-lite";
var GEMINI_MODEL = "gemini-helium";
var GROQ_MODEL = "llama-3.3-70b-versatile";
var SAMBANOVA_MODEL = "Meta-Llama-3.3-70B-Instruct";
var PROVIDER_TIMEOUT_MS = 25e3;
var cachedGeminiClient = null;
var cachedGeminiKey = "";
function getGeminiClient() {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === "MY_GEMINI_API_KEY") return null;
  if (!cachedGeminiClient || cachedGeminiKey !== key) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
    cachedGeminiKey = key;
  }
  return cachedGeminiClient;
}
var MATH_DETECTION_REGEX = /\b(math|maths|mathematics|matrix|matrices|eigenvalue|eigenvector|determinant|rank|echelon|cayley|hamilton|quadratic|diagonaliz|jacobian|calculus|derivative|differenti|integral|integration|partial|taylor|maclaurin|beta|gamma|mean\s+value|rolle|lagrange|cauchy|laplace|fourier|z-transform|convolution|ode|pde|differential\s+equation|vector|curl|divergence|gradient|stokes|gauss|green'?s?\s+theorem|complex|residue|analytic|euler|runge|newton|raphson|simpson|trapezoidal|interpolation|probability|bayes|poisson|binomial|normal\s+distribution|variance|standard\s+deviation|correlation|regression|statistics|algebra|trigonometr|logarithm|polynomial|limit|series|convergen|solve|evaluate|compute|calculate|simplify|prove|verify|find\s+the\s+value|kvl|kcl|ohm|impedance|phasor|torque|stress|strain|deflection|entropy|efficiency|big[- ]o|time\s+complexity|recurrence|master\s+theorem|modulus|gcd|discrete)\b|[=+^]|\\frac|\\int|\\sum|\\lim|d\/dx|dy\/dx/i;
function isMathOrNumericalQuery(...parts) {
  const combined = parts.filter(Boolean).join(" ");
  return MATH_DETECTION_REGEX.test(combined);
}
function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1e3)}s`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}
function getGroqKey() {
  const key = process.env.GROQ_API_KEY?.trim();
  return key && key !== "MY_GROQ_API_KEY" ? key : null;
}
function getSambaNovaKey() {
  const key = process.env.SAMBANOVA_API_KEY?.trim();
  return key && key !== "MY_SAMBANOVA_API_KEY" ? key : null;
}
function getAIProviderStatus() {
  const gemini = Boolean(getGeminiClient());
  const groq = Boolean(getGroqKey());
  const sambanova = Boolean(getSambaNovaKey());
  let primaryProvider = "none";
  if (gemini) primaryProvider = "gemini";
  else if (groq) primaryProvider = "groq";
  else if (sambanova) primaryProvider = "sambanova";
  let statusMessage = "No AI providers configured on the server.";
  if (primaryProvider === "gemini") {
    const backups = [groq ? "Groq" : null, sambanova ? "SambaNova" : null].filter(Boolean);
    statusMessage = backups.length ? `Gemini primary ready (backup: ${backups.join(", ")}).` : "Gemini primary ready.";
  } else if (primaryProvider === "groq") {
    statusMessage = "Groq active as primary fallback (Gemini key not set).";
  } else if (primaryProvider === "sambanova") {
    statusMessage = "SambaNova active as fallback (Gemini/Groq keys not set).";
  }
  return { gemini, groq, sambanova, primaryProvider, statusMessage };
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
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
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
async function callOpenAICompatible(endpoint, apiKey, model, systemPrompt, userPrompt) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ]
      }),
      signal: controller.signal
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`HTTP ${response.status}: ${errText.slice(0, 240)}`);
    }
    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Empty response received from backup AI provider.");
    }
    return content;
  } finally {
    clearTimeout(timeout);
  }
}
var SYLLABUS_EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    programmeName: { type: "string" },
    university: { type: "string" },
    regulation: { type: "string" },
    branchName: { type: "string" },
    semester: { type: "number" },
    academicYear: { type: "number" },
    warnings: { type: "array", items: { type: "string" } },
    subjects: {
      type: "array",
      items: {
        type: "object",
        properties: {
          subjectName: { type: "string" },
          subjectCode: { type: "string" },
          credits: { type: "number" },
          description: { type: "string" },
          semester: { type: "number" },
          needsReview: { type: "boolean" },
          reviewNote: { type: "string" },
          units: {
            type: "array",
            items: {
              type: "object",
              properties: {
                unitNumber: { type: "number" },
                unitTitle: { type: "string" },
                syllabusSummary: { type: "string" },
                learningObjectives: { type: "array", items: { type: "string" } },
                sourcePage: { type: "string" },
                needsReview: { type: "boolean" },
                reviewNote: { type: "string" },
                topics: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      title: { type: "string" },
                      content: { type: "string" },
                      subtopics: { type: "array", items: { type: "string" } },
                      isImportant: { type: "boolean" },
                      needsReview: { type: "boolean" },
                      reviewNote: { type: "string" }
                    },
                    required: ["title", "content", "subtopics", "isImportant", "needsReview", "reviewNote"]
                  }
                }
              },
              required: [
                "unitNumber",
                "unitTitle",
                "syllabusSummary",
                "learningObjectives",
                "sourcePage",
                "needsReview",
                "reviewNote",
                "topics"
              ]
            }
          },
          syllabusQuestions: {
            type: "array",
            items: {
              type: "object",
              properties: {
                question: { type: "string" },
                answerHint: { type: "string" },
                marks: { type: "number" },
                difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
                unitNumber: { type: "number" }
              },
              required: ["question", "answerHint", "marks", "difficulty"]
            }
          },
          aiRevisionQuestions: {
            type: "array",
            items: {
              type: "object",
              properties: {
                question: { type: "string" },
                answerHint: { type: "string" },
                marks: { type: "number" },
                difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
                unitNumber: { type: "number" }
              },
              required: ["question", "answerHint", "marks", "difficulty"]
            }
          }
        },
        required: [
          "subjectName",
          "subjectCode",
          "credits",
          "description",
          "semester",
          "needsReview",
          "reviewNote",
          "units",
          "syllabusQuestions",
          "aiRevisionQuestions"
        ]
      }
    }
  },
  required: ["programmeName", "university", "regulation", "branchName", "semester", "academicYear", "warnings", "subjects"]
};
var SYLLABUS_SYSTEM_PROMPT = `You are an academic syllabus extraction engine for the ALL ONE platform.
Extract ONLY the actual content present in the uploaded syllabus PDF.
STRICT ACCURACY RULES:
1. Preserve the original syllabus meaning, subject names, subject codes, credits, unit numbers, unit titles, topics, subtopics, and learning objectives.
2. NEVER invent missing subject names, official subject codes, unit titles, or syllabus topics.
3. If any field is unclear, partially readable, or missing from the document, leave it empty or write a brief factual note and set needsReview=true with a clear reviewNote.
4. Put questions explicitly printed in the PDF under syllabusQuestions. If none exist in the PDF, return an empty array for syllabusQuestions.
5. You may provide up to 3 recommended revision questions per subject strictly derived from the extracted topics under aiRevisionQuestions (these are explicitly marked AI-generated in the app).
6. Do NOT mix content from other programmes, branches, or regulations.
7. Return clean, valid JSON strictly matching the requested schema.`;
function normalizeExtraction(parsed, meta, providerUsed, elapsedMs = 0) {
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
    providerUsed,
    elapsedMs,
    extractedAtIso: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function runSyllabusExtraction(pdfBuffer, meta) {
  const startedAt = Date.now();
  const { text: extractedText, pageCount } = await extractPdfTextAndPages(pdfBuffer).catch(() => ({
    text: "",
    pageCount: 0
  }));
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
  const trimmedText = extractedText.slice(0, 45e3);
  const hasSelectableText = trimmedText.length >= 120;
  const textPrompt = `${contextHeader}

Return JSON with top-level keys: programmeName, university, regulation, branchName, semester, academicYear, warnings (string[]), subjects (array of {subjectName, subjectCode, credits, description, semester, needsReview, reviewNote, units: [{unitNumber, unitTitle, syllabusSummary, learningObjectives, sourcePage, needsReview, reviewNote, topics: [{title, content, subtopics, isImportant, needsReview, reviewNote}]}], syllabusQuestions: [{question, answerHint, marks, difficulty, unitNumber}], aiRevisionQuestions: [{question, answerHint, marks, difficulty, unitNumber}]}).

--- EXTRACTED PDF TEXT ---
${trimmedText}`;
  const errors = [];
  const gemini = getGeminiClient();
  if (gemini) {
    try {
      const inputPayload = hasSelectableText ? `${contextHeader}

Extract every subject, unit, topic, subtopic, learning objective, and any syllabus-listed questions from this syllabus text. Do NOT invent missing official details; mark unclear items with needsReview=true.

--- EXTRACTED PDF TEXT ---
${trimmedText}` : [
        {
          type: "document",
          mime_type: "application/pdf",
          data: pdfBuffer.toString("base64")
        },
        {
          type: "text",
          text: `${contextHeader}

Extract every subject, unit, topic, subtopic, learning objective, and any syllabus-listed questions from this PDF. Do NOT invent missing official details; mark unclear items with needsReview=true.`
        }
      ];
      const candidateModels = hasSelectableText ? [GEMINI_FAST_MODEL, GEMINI_MODEL] : [GEMINI_MODEL];
      for (const model of candidateModels) {
        try {
          const interaction = await withTimeout(
            gemini.interactions.create({
              model,
              system_instruction: SYLLABUS_SYSTEM_PROMPT,
              input: inputPayload,
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: SYLLABUS_EXTRACTION_SCHEMA
              },
              generation_config: {
                thinking_level: "minimal"
              },
              store: false
            }),
            hasSelectableText ? PROVIDER_TIMEOUT_MS : 45e3,
            `Gemini extraction (${model})`
          );
          const jsonStr = interaction.output_text?.trim();
          if (!jsonStr) throw new Error("Gemini returned empty output.");
          const parsed = safeJsonParse(jsonStr);
          return normalizeExtraction(parsed, { ...meta, pageCount }, "gemini", Date.now() - startedAt);
        } catch (err) {
          errors.push(`Gemini(${model}): ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    } catch (err) {
      errors.push(`Gemini: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (!trimmedText) {
    if (errors.length > 0) {
      throw new Error(
        `AI extraction failed (${errors.join(" | ")}). Additionally, no selectable text layer was found in this PDF for backup text providers.`
      );
    }
    throw new Error(
      "No AI provider is configured and no selectable text could be read from this PDF. Please check GEMINI_API_KEY in Settings > Secrets."
    );
  }
  const groqKey = getGroqKey();
  if (groqKey) {
    try {
      const raw = await callOpenAICompatible(
        "https://api.groq.com/openai/v1/chat/completions",
        groqKey,
        GROQ_MODEL,
        SYLLABUS_SYSTEM_PROMPT,
        textPrompt
      );
      const parsed = safeJsonParse(raw);
      return normalizeExtraction(parsed, { ...meta, pageCount }, "groq", Date.now() - startedAt);
    } catch (err) {
      errors.push(`Groq: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const sambaKey = getSambaNovaKey();
  if (sambaKey) {
    try {
      const raw = await callOpenAICompatible(
        "https://api.sambanova.ai/v1/chat/completions",
        sambaKey,
        SAMBANOVA_MODEL,
        SYLLABUS_SYSTEM_PROMPT,
        textPrompt
      );
      const parsed = safeJsonParse(raw);
      return normalizeExtraction(parsed, { ...meta, pageCount }, "sambanova", Date.now() - startedAt);
    } catch (err) {
      errors.push(`SambaNova: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(
    errors.length > 0 ? `All configured AI providers failed. ${errors.join(" | ")}` : "No AI provider is configured on the server. Please verify GEMINI_API_KEY in Settings > Secrets."
  );
}
var STUDY_CONTENT_SCHEMA = {
  type: "object",
  properties: {
    simpleExplanation: { type: "string" },
    detailedExplanation: { type: "string" },
    importantExamTopics: { type: "array", items: { type: "string" } },
    revisionNotes: { type: "string" },
    shortAnswerQuestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          answer: { type: "string" },
          marks: { type: "number" }
        },
        required: ["question", "answer", "marks"]
      }
    },
    longAnswerQuestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          answerOutline: { type: "string" },
          marks: { type: "number" }
        },
        required: ["question", "answerOutline", "marks"]
      }
    },
    practiceQuestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          hint: { type: "string" },
          difficulty: { type: "string", enum: ["easy", "medium", "hard"] }
        },
        required: ["question", "hint", "difficulty"]
      }
    }
  },
  required: [
    "simpleExplanation",
    "detailedExplanation",
    "importantExamTopics",
    "revisionNotes",
    "shortAnswerQuestions",
    "longAnswerQuestions",
    "practiceQuestions"
  ]
};
var STUDY_SYSTEM_PROMPT = `You are an academic study material generator for ALL ONE.
Use ONLY the provided official syllabus unit and topics as the source of truth.
Do NOT introduce unrelated topics outside the syllabus unit.
Every generated question and note will be clearly labelled AI-generated in the platform\u2014never claim these questions are official university exam papers.
MATHEMATICS & NUMERICAL ACCURACY RULES:
- Format EVERY mathematical formula, fraction, matrix, integral, derivative, limit, root, exponent, and Greek symbol using valid LaTeX: $...$ for inline math and $$...$$ on its own line for display equations.
- For matrices use \\begin{bmatrix} ... \\end{bmatrix}. Never write garbled plain-text fractions or loose backslashes outside $...$.
- Verify every arithmetic sign, matrix determinant/trace, eigenvalue, derivative, and integration limit step-by-step before outputting the final answer.
Return clear, accurate, exam-oriented JSON strictly matching the schema.`;
function normalizeStudyContent(parsed, providerUsed, elapsedMs = 0) {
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
  return {
    simpleExplanation: String(parsed.simpleExplanation || "").trim().slice(0, 6e3),
    detailedExplanation: String(parsed.detailedExplanation || "").trim().slice(0, 1e4),
    importantExamTopics: (Array.isArray(parsed.importantExamTopics) ? parsed.importantExamTopics : []).map((t) => String(t || "").trim()).filter(Boolean).slice(0, 20),
    revisionNotes: String(parsed.revisionNotes || "").trim().slice(0, 8e3),
    shortAnswerQuestions,
    longAnswerQuestions,
    practiceQuestions,
    providerUsed,
    elapsedMs
  };
}
async function runStudyContentGeneration(input) {
  const topicText = input.topics.map((t, i) => {
    const subs = t.subtopics?.length ? ` (Subtopics: ${t.subtopics.join(", ")})` : "";
    return `${i + 1}. ${t.title}${subs}
   ${t.content}`;
  }).join("\n");
  const prompt = [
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
    "- practiceQuestions: 4 practice questions with hints and difficulty"
  ].join("\n");
  const startedAt = Date.now();
  const errors = [];
  const mathHeavy = isMathOrNumericalQuery(
    input.subjectName,
    input.unitTitle,
    input.syllabusSummary,
    ...input.topics.map((t) => `${t.title} ${t.content}`)
  );
  const gemini = getGeminiClient();
  if (gemini) {
    const modelsToTry = mathHeavy ? [
      { model: GEMINI_MODEL, thinking: "medium", timeout: 45e3 },
      { model: GEMINI_FAST_MODEL, thinking: "low", timeout: 3e4 }
    ] : [
      { model: GEMINI_FAST_MODEL, thinking: "minimal", timeout: PROVIDER_TIMEOUT_MS },
      { model: GEMINI_MODEL, thinking: "minimal", timeout: PROVIDER_TIMEOUT_MS }
    ];
    for (const candidate of modelsToTry) {
      try {
        const interaction = await withTimeout(
          gemini.interactions.create({
            model: candidate.model,
            system_instruction: STUDY_SYSTEM_PROMPT,
            input: prompt,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: STUDY_CONTENT_SCHEMA
            },
            generation_config: {
              thinking_level: candidate.thinking
            },
            store: false
          }),
          candidate.timeout,
          `Gemini (${candidate.model})`
        );
        const jsonStr = interaction.output_text?.trim();
        if (!jsonStr) throw new Error("Gemini returned empty output.");
        return normalizeStudyContent(safeJsonParse(jsonStr), "gemini", Date.now() - startedAt);
      } catch (err) {
        errors.push(`Gemini(${candidate.model}): ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  const groqKey = getGroqKey();
  if (groqKey) {
    try {
      const raw = await callOpenAICompatible(
        "https://api.groq.com/openai/v1/chat/completions",
        groqKey,
        GROQ_MODEL,
        STUDY_SYSTEM_PROMPT,
        prompt
      );
      return normalizeStudyContent(safeJsonParse(raw), "groq", Date.now() - startedAt);
    } catch (err) {
      errors.push(`Groq: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const sambaKey = getSambaNovaKey();
  if (sambaKey) {
    try {
      const raw = await callOpenAICompatible(
        "https://api.sambanova.ai/v1/chat/completions",
        sambaKey,
        SAMBANOVA_MODEL,
        STUDY_SYSTEM_PROMPT,
        prompt
      );
      return normalizeStudyContent(safeJsonParse(raw), "sambanova", Date.now() - startedAt);
    } catch (err) {
      errors.push(`SambaNova: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(
    errors.length > 0 ? `Study content generation failed. ${errors.join(" | ")}` : "No AI provider is configured on the server. Please verify GEMINI_API_KEY in Settings > Secrets."
  );
}
var TOPIC_ANSWER_SCHEMA = {
  type: "object",
  properties: {
    directAnswer: { type: "string" },
    simpleExplanation: { type: "string" },
    detailedAnswer: { type: "string" },
    keyPoints: { type: "array", items: { type: "string" } },
    shortQA: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          answer: { type: "string" },
          marks: { type: "number" }
        },
        required: ["question", "answer", "marks"]
      }
    },
    longQA: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          answerOutline: { type: "string" },
          marks: { type: "number" }
        },
        required: ["question", "answerOutline", "marks"]
      }
    }
  },
  required: ["directAnswer", "simpleExplanation", "detailedAnswer", "keyPoints", "shortQA", "longQA"]
};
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
Return strictly valid JSON matching the schema.`;
async function runTopicAnswerGeneration(input) {
  const startedAt = Date.now();
  const prompt = [
    `Programme: ${input.programmeName}`,
    `Subject: ${input.subjectName} (${input.subjectCode})`,
    `Unit ${input.unitNumber}: ${input.unitTitle}`,
    `Topic: ${input.topicTitle}`,
    `Syllabus Scope: ${input.topicContent}`,
    input.subtopics?.length ? `Subtopics: ${input.subtopics.join(", ")}` : "",
    input.question ? `Student Specific Question: ${input.question}` : "",
    "",
    "Produce a fast, exam-ready JSON response:",
    input.question ? "- directAnswer: clear, direct answer to the student specific question (with formula/example if applicable)" : '- directAnswer: ""',
    "- simpleExplanation: easy beginner-friendly explanation in 2-4 crisp sentences",
    "- detailedAnswer: structured exam-ready answer with clear headings/bullets (suitable for 5-10 marks)",
    "- keyPoints: 4-6 short memory bullets for quick revision",
    "- shortQA: 3 short exam questions (2-3 marks) with crisp answers",
    "- longQA: 1-2 essay/analytical exam questions (10 marks) with structured answer outline"
  ].filter(Boolean).join("\n");
  const normalize = (parsed, providerUsed) => ({
    directAnswer: String(parsed.directAnswer || "").trim().slice(0, 4e3),
    simpleExplanation: String(parsed.simpleExplanation || "").trim().slice(0, 3e3),
    detailedAnswer: String(parsed.detailedAnswer || "").trim().slice(0, 8e3),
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
    }).filter((q) => q.question && q.answerOutline).slice(0, 4),
    providerUsed,
    elapsedMs: Date.now() - startedAt
  });
  const errors = [];
  const mathHeavy = isMathOrNumericalQuery(
    input.subjectName,
    input.unitTitle,
    input.topicTitle,
    input.topicContent,
    input.question
  );
  const gemini = getGeminiClient();
  if (gemini) {
    const modelsToTry = mathHeavy ? [
      { model: GEMINI_MODEL, thinking: "medium", timeout: 45e3 },
      { model: GEMINI_FAST_MODEL, thinking: "low", timeout: 3e4 }
    ] : [
      { model: GEMINI_FAST_MODEL, thinking: "minimal", timeout: PROVIDER_TIMEOUT_MS },
      { model: GEMINI_MODEL, thinking: "minimal", timeout: PROVIDER_TIMEOUT_MS }
    ];
    for (const candidate of modelsToTry) {
      try {
        const interaction = await withTimeout(
          gemini.interactions.create({
            model: candidate.model,
            system_instruction: TOPIC_ANSWER_SYSTEM_PROMPT,
            input: prompt,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: TOPIC_ANSWER_SCHEMA
            },
            generation_config: {
              thinking_level: candidate.thinking
            },
            store: false
          }),
          candidate.timeout,
          `Gemini (${candidate.model})`
        );
        const jsonStr = interaction.output_text?.trim();
        if (!jsonStr) throw new Error("Gemini returned empty output.");
        return normalize(safeJsonParse(jsonStr), "gemini");
      } catch (err) {
        errors.push(`Gemini(${candidate.model}): ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  const groqKey = getGroqKey();
  if (groqKey) {
    try {
      const raw = await callOpenAICompatible(
        "https://api.groq.com/openai/v1/chat/completions",
        groqKey,
        GROQ_MODEL,
        TOPIC_ANSWER_SYSTEM_PROMPT,
        prompt
      );
      return normalize(safeJsonParse(raw), "groq");
    } catch (err) {
      errors.push(`Groq: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const sambaKey = getSambaNovaKey();
  if (sambaKey) {
    try {
      const raw = await callOpenAICompatible(
        "https://api.sambanova.ai/v1/chat/completions",
        sambaKey,
        SAMBANOVA_MODEL,
        TOPIC_ANSWER_SYSTEM_PROMPT,
        prompt
      );
      return normalize(safeJsonParse(raw), "sambanova");
    } catch (err) {
      errors.push(`SambaNova: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(
    errors.length > 0 ? `AI topic answer failed. ${errors.join(" | ")}` : "No AI provider is configured on the server."
  );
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
app.get("/api/health", (_req, res) => {
  const aiStatus = getAIProviderStatus();
  res.json({
    ok: true,
    service: "ALL ONE Backend API",
    firebaseProjectId: firebase_applet_config_default.projectId,
    aiProviders: aiStatus,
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
