# ALL ONE — Academic Learning Platform (Zero-Cost Student Edition)

ALL ONE is a responsive academic learning platform built with **React + Vite + TypeScript + Tailwind CSS**, an **Express (Node.js)** backend, and **Firebase (`all-one-e3299`)** on the free Spark tier.

> **Important Note on Publishing & Google Cloud Starter Tier:**
> This repository intentionally does **not** trigger paid Cloud Run deployments or upgrade Firebase to Blaze. Check your own Google Cloud Console / AI Studio Publish panel to see whether your account currently has access to any no-cost Starter Tier. If it asks for billing, keep Firebase on Spark and run ALL ONE locally on Windows or deploy later using one of the free-tier configs below.

## Key Features
- **Authentication**: Email/Password Sign In, Create Account with email verification, Forgot Password reset emails, Google Sign-In, session persistence, and active-account verification.
- **Role-Based Access**: Separate **Owner** (`rmohankiran74@gmail.com`) and **Student** portals enforced in UI, backend (`verifyIdToken`), and `firestore.rules`.
- **Strictly Separated Programmes**:
  - **B.Tech (JNTUH R25)**: 4 years, Semesters I–VIII, 8 engineering branches.
  - **Degree (3-Year UG)**: 3 years, Semesters I–VI, 8 degree streams.
- **Student Workspace (`/`)**: Published subjects, instant fuzzy subject search, unit-wise syllabus reader with KaTeX math rendering, split-screen AI Tutor, bookmarks, topic completion progress, and **ALL ONE Mathematics AI** (7-step solver with deterministic `mathjs` verification, Beginner/Student/Expert modes, PDF question extraction, zero-cost print-to-PDF export, follow-up questions, and private saved history under `users/{uid}/mathHistory`).
- **Owner Master Control Panel (`/owner-admin`)**: Website health, student management, academic database, syllabus PDF management, AI provider status, and immutable audit logs.

## Zero-Cost AI Provider Priority (Server-Side Only)
Gemini and OpenAI are **completely disabled**. All API keys stay strictly on the Node.js server.

1. **Groq Free Tier (Primary)** — Set `GROQ_API_KEY` in `.env`. Leave `GROQ_FAST_MODEL` and `GROQ_MODEL` blank so the server automatically discovers the best working free models on your account.
2. **SambaNova Free Tier (Backup)** — Optional `SAMBANOVA_API_KEY`. Automatically skipped if your account returns HTTP 402 (billing required).
3. **Optional Local Ollama (100% Free Offline)** — Install Ollama on Windows, pull a model (e.g., `ollama pull qwen2.5:7b`), then set:
   ```env
   ENABLE_OLLAMA=true
   OLLAMA_BASE_URL=http://localhost:11434
   OLLAMA_MODEL=qwen2.5:7b
   ```

## Run Locally on Windows (No Billing Needed)
1. Install **Node.js LTS** from `https://nodejs.org/`.
2. Download or clone this project folder onto your Windows PC.
3. Double-click **`start-windows.bat`** (or run in PowerShell):
   ```powershell
   copy .env.example .env
   npm install
   npm run dev
   ```
4. Add your free `GROQ_API_KEY` to `.env` (and/or enable local Ollama).
5. Open:
   - Student Portal: `http://localhost:3000`
   - Owner Control Panel: `http://localhost:3000/owner-admin`
6. For a local production test, double-click **`start-windows-prod.bat`** (`npm run build && npm start`).

## Firebase Safety Checklist (Keep Project Free)
- **Project ID**: `all-one-e3299` (do **not** delete it and do **not** upgrade to Blaze).
- In **Firebase Console → Authentication → Settings → Authorized domains**, make sure `localhost` and any future free hosting domain are listed.
- Keep **Email/Password** and **Google** sign-in enabled under **Authentication → Sign-in method**.
- Review `firestore.rules` and `storage.rules` before sharing the app publicly.

## What Runs Free vs What Needs a Server

| Feature | Can Run Without a Paid Server? | How |
| --- | --- | --- |
| React UI, login, B.Tech & Degree syllabus, search, bookmarks, progress, Math History | **Yes** | Firebase Spark free tier + static hosting (`firebase.json` or local PC) |
| KaTeX math rendering & print-to-PDF export | **Yes** | Runs 100% in the browser |
| AI Tutor, Mathematics AI 7-step solver, PDF question extraction, image recognition, Owner PDF extraction | **Needs Node.js backend** | Must run `server.ts` / `dist-server/server.mjs` locally on Windows or on a free-tier Node.js host |
| Deterministic `mathjs` verification & token checks | **Needs Node.js backend** | Runs safely inside the Express backend (no paid API) |
| Local Ollama AI fallback | **Local PC only** | Runs free on your Windows PC; cannot run inside small cloud free containers |

## Ready-to-Use Future Free Hosting Configs
Always verify current free-tier limits before deploying:
- **Option A — Single Node.js Service (`render.yaml`)**: Push to GitHub and connect on Render as a free Web Service (`npm install && npm run build`, start `npm start`, health check `/api/health`). Add `GROQ_API_KEY` privately in the host's environment panel. Note: free web services may sleep after inactivity.
- **Option B — Portable Container (`Dockerfile`)**: Builds the React frontend (`dist/`) and Express server (`dist-server/server.mjs`) into one image with `.dockerignore` excluding `.env` files.
- **Option C — Split Hosting (`firebase.json` Spark + separate Node.js backend)**: Host only the static `dist/` frontend on Firebase Hosting Spark (no Cloud Functions, no Blaze). Set `VITE_API_BASE_URL` at build time to your Node.js backend URL and set `ALLOWED_ORIGINS` on the backend to your exact frontend domain.
