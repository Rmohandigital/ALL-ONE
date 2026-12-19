import type {
  Branch,
  Curriculum,
  Programme,
  ProgrammeId,
  Subject,
  SyllabusProcessingStatus,
  TopicProgress,
} from '../types/academic';

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

export function getSemesterLabel(semester: number, programmeId: ProgrammeId): string {
  const clamped = Math.max(1, Math.min(programmeId === 'btech' ? 8 : 6, Math.round(semester)));
  const roman = ROMAN_NUMERALS[clamped - 1] ?? String(clamped);
  const year = Math.ceil(clamped / 2);
  return `Year ${year} · Sem ${roman}`;
}

export function getSemestersForProgramme(programmeId: ProgrammeId): number[] {
  const total = programmeId === 'btech' ? 8 : 6;
  return Array.from({ length: total }, (_, idx) => idx + 1);
}

export function getAcademicYearsForProgramme(programmeId: ProgrammeId): number[] {
  return programmeId === 'btech' ? [1, 2, 3, 4] : [1, 2, 3];
}

export function filterBranchesByProgramme(branches: Branch[], programmeId: ProgrammeId): Branch[] {
  return branches.filter((branch) => branch.programmeId === programmeId);
}

export function filterSubjectsStrict(
  subjects: Subject[],
  programmeId: ProgrammeId,
  branchId: string,
  semester: number | 'all',
  searchQuery: string,
  publishedOnly = false
): Subject[] {
  const query = searchQuery.trim().toLowerCase();
  return subjects.filter((subject) => {
    if (subject.programmeId !== programmeId) return false;
    if (publishedOnly && subject.publicationStatus && subject.publicationStatus !== 'published') {
      return false;
    }
    if (branchId && subject.branchId !== branchId) return false;
    if (semester !== 'all' && subject.semester !== semester) return false;
    if (!query) return true;
    return (
      subject.name.toLowerCase().includes(query) ||
      subject.code.toLowerCase().includes(query) ||
      subject.description.toLowerCase().includes(query) ||
      subject.regulation.toLowerCase().includes(query)
    );
  });
}

export function calculateProgressPercent(completedCount: number, totalCount: number): number {
  if (totalCount <= 0 || completedCount <= 0) return 0;
  return Math.min(100, Math.round((completedCount / totalCount) * 100));
}

export function countCompletedTopicsForSubject(
  progressItems: TopicProgress[],
  subjectId: string,
  programmeId: ProgrammeId
): number {
  return progressItems.filter(
    (item) => item.subjectId === subjectId && item.programmeId === programmeId && item.completed
  ).length;
}

export function makeProgressDocId(subjectId: string, topicId: string): string {
  return sanitizeFirestoreId(`${subjectId}__${topicId}`);
}

export function makeBookmarkDocId(subjectId: string): string {
  return sanitizeFirestoreId(`bm_${subjectId}`);
}

export function makeCurriculumDocId(
  programmeId: ProgrammeId,
  branchId: string,
  regulation: string,
  semester: number
): string {
  return sanitizeFirestoreId(`cur-${programmeId}-${branchId}-${regulation}-s${semester}`);
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_\-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return cleaned || `id-${Date.now()}`;
}

export function formatProgrammeTitle(programmeId: ProgrammeId): string {
  return programmeId === 'btech' ? 'B.Tech (JNTUH R25)' : 'Degree (3-Year UG)';
}

export function isOwnerRole(role: string | undefined): boolean {
  return role === 'Owner' || role === 'owner';
}

export function canAccessOwnerAdmin(role: string | undefined, isActive: boolean | undefined): boolean {
  return isOwnerRole(role) && isActive === true;
}

export function isValidSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const SYLLABUS_STATUS_ORDER: SyllabusProcessingStatus[] = [
  'uploaded',
  'queued',
  'reading_pdf',
  'extracting_subjects',
  'extracting_units',
  'extracting_topics',
  'validating',
  'awaiting_publication',
  'published',
];

export const SYLLABUS_STATUS_LABELS: Record<SyllabusProcessingStatus, string> = {
  uploaded: 'Uploaded',
  queued: 'Queued',
  reading_pdf: 'Reading PDF',
  extracting_subjects: 'Extracting subjects',
  extracting_units: 'Extracting units',
  extracting_topics: 'Extracting topics',
  validating: 'Validating',
  awaiting_publication: 'Awaiting publication',
  published: 'Published',
  failed: 'Failed',
};

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function computeFileSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function detectDuplicateSubject(
  existingSubjects: Subject[],
  candidate: {
    programmeId: ProgrammeId;
    branchId: string;
    regulation: string;
    semester: number;
    subjectCode: string;
    subjectName: string;
  }
): Subject | undefined {
  const normCode = candidate.subjectCode.trim().toLowerCase();
  const normName = candidate.subjectName.trim().toLowerCase();
  return existingSubjects.find((s) => {
    if (s.programmeId !== candidate.programmeId || s.branchId !== candidate.branchId) return false;
    if (s.semester !== candidate.semester) return false;
    if (normCode && s.code.trim().toLowerCase() === normCode) return true;
    return Boolean(normName && s.name.trim().toLowerCase() === normName);
  });
}

export function buildOfficialCurriculumSkeleton(): {
  programmes: Omit<Programme, 'createdAt' | 'updatedAt'>[];
  branches: Omit<Branch, 'createdAt' | 'updatedAt'>[];
  curricula: Omit<Curriculum, 'createdAt' | 'updatedAt'>[];
} {
  const programmes: Omit<Programme, 'createdAt' | 'updatedAt'>[] = [
    {
      programmeId: 'btech',
      name: 'B.Tech — Bachelor of Technology',
      code: 'BTECH',
      university: 'JNTUH',
      regulation: 'R25',
      durationYears: 4,
      totalSemesters: 8,
      description: 'Four-year JNTUH R25 engineering programme across Semesters I to VIII. Official subjects are populated exclusively from Owner-uploaded syllabus PDFs.',
      isSampleData: false,
    },
    {
      programmeId: 'degree',
      name: 'Degree — Undergraduate Programmes',
      code: 'DEGREE',
      university: 'State University (Configurable per syllabus)',
      regulation: 'CBCS',
      durationYears: 3,
      totalSemesters: 6,
      description: 'Three-year undergraduate Degree streams across Years 1–3 (Semesters I to VI). Official subjects are populated exclusively from Owner-uploaded syllabus PDFs.',
      isSampleData: false,
    },
  ];

  const btechBranchDefs: { id: string; name: string; code: string; desc: string }[] = [
    { id: 'btech-cse', name: 'Computer Science and Engineering', code: 'CSE', desc: 'JNTUH R25 B.Tech CSE curriculum structure.' },
    { id: 'btech-cse-ds', name: 'Computer Science and Engineering (Data Science)', code: 'CSE-DS', desc: 'JNTUH R25 B.Tech CSE (Data Science) curriculum structure.' },
    { id: 'btech-cse-aiml', name: 'Computer Science and Engineering (Artificial Intelligence and Machine Learning)', code: 'CSE-AIML', desc: 'JNTUH R25 B.Tech CSE (AI & ML) curriculum structure.' },
    { id: 'btech-it', name: 'Information Technology', code: 'IT', desc: 'JNTUH R25 B.Tech Information Technology curriculum structure.' },
    { id: 'btech-ece', name: 'Electronics and Communication Engineering', code: 'ECE', desc: 'JNTUH R25 B.Tech ECE curriculum structure.' },
    { id: 'btech-eee', name: 'Electrical and Electronics Engineering', code: 'EEE', desc: 'JNTUH R25 B.Tech EEE curriculum structure.' },
    { id: 'btech-mech', name: 'Mechanical Engineering', code: 'MECH', desc: 'JNTUH R25 B.Tech Mechanical Engineering curriculum structure.' },
    { id: 'btech-civil', name: 'Civil Engineering', code: 'CIVIL', desc: 'JNTUH R25 B.Tech Civil Engineering curriculum structure.' },
  ];

  const degreeBranchDefs: { id: string; name: string; code: string; desc: string }[] = [
    { id: 'degree-bsc-cs', name: 'B.Sc Computer Science', code: 'BSC-CS', desc: 'Three-year B.Sc Computer Science undergraduate curriculum structure.' },
    { id: 'degree-bsc-math', name: 'B.Sc Mathematics', code: 'BSC-MATH', desc: 'Three-year B.Sc Mathematics undergraduate curriculum structure.' },
    { id: 'degree-bsc-phy', name: 'B.Sc Physics', code: 'BSC-PHY', desc: 'Three-year B.Sc Physics undergraduate curriculum structure.' },
    { id: 'degree-bsc-chem', name: 'B.Sc Chemistry', code: 'BSC-CHEM', desc: 'Three-year B.Sc Chemistry undergraduate curriculum structure.' },
    { id: 'degree-bcom-gen', name: 'B.Com General', code: 'BCOM-GEN', desc: 'Three-year B.Com General undergraduate curriculum structure.' },
    { id: 'degree-bcom-ca', name: 'B.Com Computer Applications', code: 'BCOM-CA', desc: 'Three-year B.Com Computer Applications curriculum structure.' },
    { id: 'degree-bba', name: 'BBA', code: 'BBA', desc: 'Three-year Bachelor of Business Administration curriculum structure.' },
    { id: 'degree-ba', name: 'BA', code: 'BA', desc: 'Three-year Bachelor of Arts undergraduate curriculum structure.' },
  ];

  const branches: Omit<Branch, 'createdAt' | 'updatedAt'>[] = [
    ...btechBranchDefs.map((b) => ({
      branchId: b.id,
      programmeId: 'btech' as const,
      name: b.name,
      code: b.code,
      durationYears: 4,
      totalSemesters: 8,
      description: b.desc,
    })),
    ...degreeBranchDefs.map((b) => ({
      branchId: b.id,
      programmeId: 'degree' as const,
      name: b.name,
      code: b.code,
      durationYears: 3,
      totalSemesters: 6,
      description: b.desc,
    })),
  ];

  const curricula: Omit<Curriculum, 'createdAt' | 'updatedAt'>[] = [];
  for (const b of btechBranchDefs) {
    for (let sem = 1; sem <= 8; sem++) {
      curricula.push({
        curriculumId: makeCurriculumDocId('btech', b.id, 'R25', sem),
        programmeId: 'btech',
        branchId: b.id,
        university: 'JNTUH',
        regulation: 'R25',
        academicYear: Math.ceil(sem / 2),
        semester: sem,
        semesterLabel: getSemesterLabel(sem, 'btech'),
        status: 'syllabus_pending',
        syllabusId: '',
        subjectCount: 0,
      });
    }
  }
  for (const b of degreeBranchDefs) {
    for (let sem = 1; sem <= 6; sem++) {
      curricula.push({
        curriculumId: makeCurriculumDocId('degree', b.id, 'CBCS', sem),
        programmeId: 'degree',
        branchId: b.id,
        university: 'Pending Selection',
        regulation: 'CBCS',
        academicYear: Math.ceil(sem / 2),
        semester: sem,
        semesterLabel: getSemesterLabel(sem, 'degree'),
        status: 'syllabus_pending',
        syllabusId: '',
        subjectCount: 0,
      });
    }
  }

  return { programmes, branches, curricula };
}
