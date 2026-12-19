# ALL ONE — Academic Learning Platform

ALL ONE is a responsive academic learning platform built with React, TypeScript, Tailwind CSS, Express, and Firebase (`all-one-e3299`).

## Key Features
- **Authentication**: Email/Password Sign In, Create Account with email verification, Forgot Password reset emails, Google Sign-In popup, show/hide password toggle, session persistence, and active-account verification.
- **Role-Based Access**: Separate **Owner** (`owner` / `Owner`) and **Student** roles enforced both in the UI, on the backend (`verifyIdToken`), and in `firestore.rules`. Students cannot upload syllabuses, escalate roles, or modify official academic records.
- **Strictly Separated Programmes**:
  - **B.Tech (JNTUH R25)**: 4 years, Semesters I–VIII, 8 engineering branches (CSE, CSE-AIML, CSE-DS, IT, ECE, EEE, Mechanical, Civil).
  - **Degree (3-Year UG)**: 3 years, Semesters I–VI, 8 degree streams.
  - Unuploaded curriculum slots stay honestly marked as **Syllabus Pending** with no fabricated official syllabus content.
- **Student Learning Workspace (`/`)**: Published-only subjects, unit-wise syllabus reader with learning objectives and subtopics, clearly separated **AI-Generated Study Guides** and **AI-Generated Revision Questions**, bookmarks, topic completion tracking, and settings.
- **Owner Master Control Panel (`/owner-admin`)**: Dedicated, separate Owner portal featuring:
  - Live KPIs (students, programmes, branches, subjects, uploaded syllabuses, processed units, generated topics, AI provider status, database sync status).
  - **Upload & Manage Syllabus**: PDF upload with live preview, SHA-256 duplicate detection, strict programme/university/regulation/branch/semester scoping, AI syllabus extraction workflow (`Uploaded → Queued → Reading PDF → Extracting subjects → Extracting units → Extracting topics → Validating → Awaiting publication → Published / Failed`), editable review preview, explicit overwrite confirmation, and staged publishing.
  - **Academic Database**: Coverage matrix for B.Tech (8×8) and Degree (8×6) plus direct CRUD management.
  - **AI Content Management**: Generate, edit, publish, and unpublish unit-level AI study guides and practice questions.
  - **Student Management**: Account activation/deactivation controls and immutable Owner audit logs.

## Server-Side AI Provider Configuration
All AI API keys remain strictly on the server (never exposed to browser code):
- **Primary**: **Gemini** (`GEMINI_API_KEY`, configured automatically via AI Studio Secrets).
- **Backup**: **Groq** (optional `GROQ_API_KEY` in Settings → Secrets).
- **Optional Fallback**: **SambaNova** (optional `SAMBANOVA_API_KEY` in Settings → Secrets).

## Manual Firebase Console Setup Steps
Your Firestore database and security rules have been deployed to Firebase project **`all-one-e3299`**. Complete these prerequisites in the Firebase Console:

1. **Enable Email/Password & Google Authentication**
   - Open **Firebase Console → Project `all-one-e3299` → Authentication → Sign-in method**.
   - Enable **Email/Password** and confirm **Google** sign-in is enabled.
2. **Authorized Domains**
   - Under **Authentication → Settings → Authorized domains**, ensure your preview/deployed domain is listed.
3. **Firebase Storage Rules**
   - Open **Storage → Rules** and apply the rules from `storage.rules` in this project so Owner PDF syllabus uploads under `syllabuses/` persist in Firebase Storage.
4. **Initialize Official Curriculum Skeleton & Upload Syllabuses**
   - Open the separate Owner Control Panel at `/owner-admin`.
   - Sign in using the authorized Owner account (`rmohankiran74@gmail.com`).
   - Open **Academic Database → Initialize Official Structure** to create the empty `Syllabus Pending` curriculum slots for B.Tech (JNTUH R25) and Degree, then use **Syllabus Management** to upload official syllabus PDFs and publish reviewed extractions.

## Important Security Notice
Always review and harden `firestore.rules` and `storage.rules` before sharing the application broadly.

