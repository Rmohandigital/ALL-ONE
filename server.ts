import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  getAIProviderStatus,
  probeLiveProviders,
  runStudyContentGeneration,
  runSyllabusExtraction,
  runTopicAnswerGeneration,
} from './server/aiProviders.js';
import {
  extractMathQuestionsFromPdf,
  recognizeMathFromImage,
  runMathSolver,
  type MathDifficultyMode,
} from './server/mathSolverService.js';

const PORT = Number(process.env.PORT) || 3000;
const OWNER_EMAIL = 'rmohankiran74@gmail.com';
const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_MATH_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_MATH_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

// Initialize firebase-admin strictly for stateless ID token verification (no IAM required)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '20mb' }));

// Optional strict CORS allowlist for split frontend/backend free hosting (no wildcard *)
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

if (allowedOrigins.length > 0) {
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = (req.headers.origin || '').replace(/\/+$/, '');
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
}

// Memory storage with strict PDF size & MIME validation
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf';
    const isPdfExt = file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdfMime && !isPdfExt) {
      cb(new Error('Only PDF syllabus files (.pdf) are allowed.'));
      return;
    }
    cb(null, true);
  },
});

// Memory storage with strict image size & MIME validation for Math AI OCR
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MATH_IMAGE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    const ext = file.originalname.toLowerCase();
    const validExt = ext.endsWith('.png') || ext.endsWith('.jpg') || ext.endsWith('.jpeg') || ext.endsWith('.webp');
    if (!allowed.includes(file.mimetype) && !validExt) {
      cb(new Error('Only PNG, JPEG, or WebP images are allowed for math recognition.'));
      return;
    }
    cb(null, true);
  },
});

interface AuthenticatedRequest extends Request {
  decodedToken?: DecodedIdToken;
}

async function requireVerifiedOwner(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Authorization Bearer token is required.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    const email = (decoded.email || '').toLowerCase();
    const isOwner = decoded.email_verified === true && email === OWNER_EMAIL.toLowerCase();
    if (!isOwner) {
      res.status(403).json({ error: 'Owner authorization is required for this operation.' });
      return;
    }
    req.decodedToken = decoded;
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? `Invalid auth token: ${err.message}` : 'Invalid authorization token.',
    });
  }
}

async function requireAuthenticatedUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Please sign in to ask AI for topic answers.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    req.decodedToken = decoded;
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? `Invalid auth token: ${err.message}` : 'Invalid authorization token.',
    });
  }
}

function validatePdfMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

function detectImageMimeByMagicBytes(buffer: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

// Health & AI Provider Status (never reveals secret values)
app.get('/api/health', async (req: Request, res: Response) => {
  const aiStatus = getAIProviderStatus();
  const includeProbe = req.query.probe === '1' || req.query.probe === 'true';
  const liveProbe = includeProbe ? await probeLiveProviders().catch(() => undefined) : undefined;
  res.json({
    success: true,
    status: 'online',
    application: 'ALL ONE',
    message: 'Backend is running.',
    ok: true,
    service: 'ALL ONE Backend API',
    firebaseProjectId: firebaseConfig.projectId,
    aiProviders: aiStatus,
    ...(liveProbe ? { liveProbe } : {}),
    timestamp: new Date().toISOString(),
  });
});

// Owner-only AI Provider status check
app.get('/api/owner/ai-status', requireVerifiedOwner, (_req: AuthenticatedRequest, res: Response) => {
  res.json(getAIProviderStatus());
});

// Owner-only PDF Syllabus AI Extraction Route
app.post(
  '/api/syllabus/extract',
  requireVerifiedOwner,
  upload.single('pdf'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      let pdfBuffer: Buffer | null = null;
      let fileName = 'syllabus.pdf';

      if (req.file?.buffer) {
        pdfBuffer = req.file.buffer;
        fileName = req.file.originalname || fileName;
      } else if (typeof req.body?.pdfBase64 === 'string' && req.body.pdfBase64.trim()) {
        const cleaned = req.body.pdfBase64.replace(/^data:application\/pdf;base64,/, '');
        pdfBuffer = Buffer.from(cleaned, 'base64');
        fileName = typeof req.body.fileName === 'string' ? req.body.fileName : fileName;
      }

      if (!pdfBuffer || pdfBuffer.length === 0) {
        res.status(400).json({ error: 'A valid PDF file is required.' });
        return;
      }

      if (pdfBuffer.length > MAX_PDF_BYTES) {
        res.status(400).json({ error: 'PDF file exceeds the 15 MB upload limit.' });
        return;
      }

      if (!validatePdfMagicBytes(pdfBuffer)) {
        res.status(400).json({ error: 'The uploaded file is not a valid PDF document (invalid header).' });
        return;
      }

      const contentHash = crypto.createHash('sha256').update(pdfBuffer).digest('hex');

      const rawProgramme = String(req.body?.programmeId || '').trim().toLowerCase();
      if (rawProgramme !== 'btech' && rawProgramme !== 'degree') {
        res.status(400).json({ error: 'programmeId must be either "btech" or "degree".' });
        return;
      }

      const semesterRaw = Number(req.body?.semester);
      const maxSem = rawProgramme === 'btech' ? 8 : 6;
      const semester =
        Number.isFinite(semesterRaw) && semesterRaw >= 1
          ? Math.min(maxSem, Math.round(semesterRaw))
          : 1;
      const academicYearRaw = Number(req.body?.academicYear);
      const academicYear =
        Number.isFinite(academicYearRaw) && academicYearRaw >= 1
          ? Math.min(rawProgramme === 'btech' ? 4 : 3, Math.round(academicYearRaw))
          : Math.ceil(semester / 2);

      const university = String(req.body?.university || (rawProgramme === 'btech' ? 'JNTUH' : '')).trim().slice(0, 160);
      const regulation = String(req.body?.regulation || (rawProgramme === 'btech' ? 'R25' : '')).trim().slice(0, 60);
      const branchName = String(req.body?.branchName || '').trim().slice(0, 160);

      const extraction = await runSyllabusExtraction(pdfBuffer, {
        fileName: fileName.slice(0, 200),
        programmeId: rawProgramme,
        university,
        regulation,
        branchName,
        semester,
        academicYear,
      });

      res.json({
        contentHash,
        fileSizeBytes: pdfBuffer.length,
        extraction,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Syllabus extraction failed.';
      res.status(500).json({ error: message });
    }
  }
);

// Owner-only AI Study Material Generator Route (grounded strictly in syllabus unit)
app.post(
  '/api/syllabus/generate-study-content',
  requireVerifiedOwner,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const subjectName = String(body.subjectName || '').trim().slice(0, 180);
      const subjectCode = String(body.subjectCode || '').trim().slice(0, 40);
      const unitTitle = String(body.unitTitle || '').trim().slice(0, 200);
      const unitNumber = Math.max(1, Math.min(12, Math.round(Number(body.unitNumber) || 1)));
      const programmeName = String(body.programmeName || 'B.Tech').trim().slice(0, 80);
      const regulation = String(body.regulation || '').trim().slice(0, 60);
      const syllabusSummary = String(body.syllabusSummary || '').trim().slice(0, 3000);

      if (!subjectName || !unitTitle) {
        res.status(400).json({ error: 'subjectName and unitTitle are required.' });
        return;
      }

      const topics = Array.isArray(body.topics)
        ? body.topics
            .map((entry) => {
              const t = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
              return {
                title: String(t.title || '').trim().slice(0, 220),
                content: String(t.content || '').trim().slice(0, 4000),
                subtopics: Array.isArray(t.subtopics)
                  ? t.subtopics.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 25)
                  : [],
              };
            })
            .filter((t) => t.title)
            .slice(0, 40)
        : [];

      const generated = await runStudyContentGeneration({
        programmeName,
        subjectName,
        subjectCode,
        regulation,
        unitNumber,
        unitTitle,
        syllabusSummary,
        topics,
      });

      res.json({ generated });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI study content generation failed.';
      res.status(500).json({ error: message });
    }
  }
);

// Authenticated AI Topic Answer & Custom Q&A Route (accessible to Students & Owner)
app.post(
  '/api/ai/topic-answer',
  requireAuthenticatedUser,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const subjectName = String(body.subjectName || '').trim().slice(0, 180);
      const subjectCode = String(body.subjectCode || '').trim().slice(0, 40);
      const programmeName = String(body.programmeName || 'B.Tech').trim().slice(0, 80);
      const unitNumber = Math.max(1, Math.min(12, Math.round(Number(body.unitNumber) || 1)));
      const unitTitle = String(body.unitTitle || '').trim().slice(0, 200);
      const topicTitle = String(body.topicTitle || '').trim().slice(0, 220);
      const topicContent = String(body.topicContent || '').trim().slice(0, 4000);
      const question = String(body.question || '').trim().slice(0, 800);
      const subtopics = Array.isArray(body.subtopics)
        ? body.subtopics.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 25)
        : [];

      if (!subjectName || !topicTitle) {
        res.status(400).json({ error: 'subjectName and topicTitle are required.' });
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
        question: question || undefined,
      });

      res.json({ answer });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI answer generation failed.';
      res.status(500).json({ error: message });
    }
  }
);

// Authenticated Full Unit AI Study Guide Generator (Students get instant unit answers without waiting for Owner)
app.post(
  '/api/ai/unit-guide',
  requireAuthenticatedUser,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const subjectName = String(body.subjectName || '').trim().slice(0, 180);
      const subjectCode = String(body.subjectCode || '').trim().slice(0, 40);
      const unitTitle = String(body.unitTitle || '').trim().slice(0, 200);
      const unitNumber = Math.max(1, Math.min(12, Math.round(Number(body.unitNumber) || 1)));
      const programmeName = String(body.programmeName || 'B.Tech').trim().slice(0, 80);
      const regulation = String(body.regulation || '').trim().slice(0, 60);
      const syllabusSummary = String(body.syllabusSummary || '').trim().slice(0, 3000);

      if (!subjectName || !unitTitle) {
        res.status(400).json({ error: 'subjectName and unitTitle are required.' });
        return;
      }

      const topics = Array.isArray(body.topics)
        ? body.topics
            .map((entry) => {
              const t = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
              return {
                title: String(t.title || '').trim().slice(0, 220),
                content: String(t.content || '').trim().slice(0, 4000),
                subtopics: Array.isArray(t.subtopics)
                  ? t.subtopics.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 25)
                  : [],
              };
            })
            .filter((t) => t.title)
            .slice(0, 40)
        : [];

      const generated = await runStudyContentGeneration({
        programmeName,
        subjectName,
        subjectCode,
        regulation,
        unitNumber,
        unitTitle,
        syllabusSummary,
        topics,
      });

      res.json({ generated });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI unit study guide generation failed.';
      res.status(500).json({ error: message });
    }
  }
);

// Authenticated ALL ONE Mathematics AI Solver Route (7-step + deterministic mathjs verification)
app.post(
  '/api/math/solve',
  requireAuthenticatedUser,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const question = String(body.question || '').trim();
      if (!question || question.length > 2000) {
        res.status(400).json({ error: 'Please enter a mathematics question between 1 and 2,000 characters.' });
        return;
      }

      const rawMode = String(body.mode || 'student').trim().toLowerCase();
      const mode: MathDifficultyMode =
        rawMode === 'beginner' || rawMode === 'expert' ? rawMode : 'student';

      const programmeName = body.programmeName ? String(body.programmeName).trim().slice(0, 120) : undefined;
      const subjectName = body.subjectName ? String(body.subjectName).trim().slice(0, 180) : undefined;
      const subjectCode = body.subjectCode ? String(body.subjectCode).trim().slice(0, 40) : undefined;
      const unitTitle = body.unitTitle ? String(body.unitTitle).trim().slice(0, 200) : undefined;
      const syllabusScope = body.syllabusScope ? String(body.syllabusScope).trim().slice(0, 1000) : undefined;
      const followUpContext = body.followUpContext ? String(body.followUpContext).trim().slice(0, 3000) : undefined;

      const solution = await runMathSolver({
        question,
        mode,
        programmeName,
        subjectName,
        subjectCode,
        unitTitle,
        syllabusScope,
        followUpContext,
      });

      res.json({ solution });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'ALL ONE Mathematics AI could not solve this question.';
      res.status(500).json({ error: message });
    }
  }
);

// Authenticated PDF Math Question Extractor Route (100% free via unpdf, max 10 MB)
app.post(
  '/api/math/extract-pdf',
  requireAuthenticatedUser,
  upload.single('pdf'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const pdfBuffer = req.file?.buffer;
      if (!pdfBuffer || pdfBuffer.length === 0) {
        res.status(400).json({ error: 'A valid PDF file is required.' });
        return;
      }
      if (pdfBuffer.length > MAX_MATH_PDF_BYTES) {
        res.status(400).json({ error: 'Math PDF file must be under 10 MB.' });
        return;
      }
      if (!validatePdfMagicBytes(pdfBuffer)) {
        res.status(400).json({ error: 'The uploaded file is not a valid PDF document (invalid header).' });
        return;
      }

      const extracted = await extractMathQuestionsFromPdf(pdfBuffer);
      res.json({ extracted });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not extract math questions from this PDF.';
      res.status(400).json({ error: message });
    }
  }
);

// Authenticated Math Image Recognition Route (free Groq vision only if available; max 5 MB)
app.post(
  '/api/math/recognize-image',
  requireAuthenticatedUser,
  imageUpload.single('image'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const imgBuffer = req.file?.buffer;
      if (!imgBuffer || imgBuffer.length === 0) {
        res.status(400).json({ error: 'A valid PNG, JPEG, or WebP image file is required.' });
        return;
      }
      if (imgBuffer.length > MAX_MATH_IMAGE_BYTES) {
        res.status(400).json({ error: 'Image file must be under 5 MB.' });
        return;
      }

      const detectedMime = detectImageMimeByMagicBytes(imgBuffer);
      if (!detectedMime) {
        res.status(400).json({ error: 'Uploaded file header is not a supported PNG, JPEG, or WebP image.' });
        return;
      }

      const result = await recognizeMathFromImage(imgBuffer.toString('base64'), detectedMime);
      res.json({ result });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Image recognition failed.';
      res.status(500).json({ error: message });
    }
  }
);

// Handle multer / JSON errors cleanly
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({
      error: err.code === 'LIMIT_FILE_SIZE' ? 'Uploaded file exceeds the allowed size limit.' : err.message,
    });
    return;
  }
  if (err instanceof Error && (err.message.includes('Only PDF') || err.message.includes('Only PNG'))) {
    res.status(400).json({ error: err.message });
    return;
  }
  next(err);
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use('/api/*', (_req: Request, res: Response) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    const status = getAIProviderStatus();
    console.log(`ALL ONE server running on http://0.0.0.0:${PORT} | AI: ${status.statusMessage}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ALL ONE server:', err);
  process.exit(1);
});
