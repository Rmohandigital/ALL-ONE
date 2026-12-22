import type { Timestamp } from 'firebase/firestore';

export type ProgrammeId = 'btech' | 'degree';
export type UserRole = 'Owner' | 'owner' | 'Student';
export type ThemePreference = 'light' | 'dark' | 'system';
export type DataStatus = 'verified' | 'sample' | 'syllabus_pending';
export type PublicationStatus = 'draft' | 'published' | 'syllabus_pending' | 'archived';
export type MaterialType = 'pdf' | 'notes' | 'slides' | 'link' | 'video';
export type ExamType = 'regular' | 'supplementary' | 'midterm' | 'model';
export type QuestionDifficulty = 'easy' | 'medium' | 'hard';
export type AIProviderId = 'gemini' | 'groq' | 'sambanova' | 'ollama' | 'none';
export type ContentSourceType = 'syllabus' | 'official_paper' | 'ai_generated';
export type MathDifficultyMode = 'beginner' | 'student' | 'expert';

export type SyllabusProcessingStatus =
  | 'uploaded'
  | 'queued'
  | 'reading_pdf'
  | 'extracting_subjects'
  | 'extracting_units'
  | 'extracting_topics'
  | 'validating'
  | 'awaiting_publication'
  | 'published'
  | 'failed';

export type NavSection =
  | 'dashboard'
  | 'subjects'
  | 'math-ai'
  | 'important-topics'
  | 'question-bank'
  | 'bookmarks'
  | 'progress'
  | 'settings';

export type OwnerNavSection =
  | 'dashboard'
  | 'database'
  | 'ai-content'
  | 'students'
  | 'profile'
  | 'settings';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  role: UserRole;
  isActive: boolean;
  theme: ThemePreference;
  preferredProgramme?: '' | ProgrammeId;
  preferredBranchId?: string;
  createdAt?: Timestamp | Date | null;
  lastLogin?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface Programme {
  programmeId: ProgrammeId;
  name: string;
  code: 'BTECH' | 'DEGREE';
  university: string;
  regulation: string;
  durationYears: number;
  totalSemesters: number;
  description: string;
  isSampleData: boolean;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface Branch {
  branchId: string;
  programmeId: ProgrammeId;
  name: string;
  code: string;
  durationYears: number;
  totalSemesters: number;
  description: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface Curriculum {
  curriculumId: string;
  programmeId: ProgrammeId;
  branchId: string;
  university: string;
  regulation: string;
  academicYear: number;
  semester: number;
  semesterLabel: string;
  status: 'syllabus_pending' | 'draft' | 'published';
  syllabusId?: string;
  subjectCount: number;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface ExtractedTopicDraft {
  title: string;
  content: string;
  subtopics: string[];
  isImportant: boolean;
  needsReview: boolean;
  reviewNote?: string;
}

export interface ExtractedUnitDraft {
  unitNumber: number;
  unitTitle: string;
  syllabusSummary: string;
  learningObjectives: string[];
  sourcePage: string;
  topics: ExtractedTopicDraft[];
  needsReview: boolean;
  reviewNote?: string;
}

export interface ExtractedQuestionDraft {
  question: string;
  answerHint: string;
  marks: number;
  difficulty: QuestionDifficulty;
  sourceType: 'syllabus' | 'ai_generated';
  unitNumber?: number;
}

export interface ExtractedSubjectDraft {
  subjectName: string;
  subjectCode: string;
  credits: number;
  description: string;
  semester?: number;
  units: ExtractedUnitDraft[];
  syllabusQuestions: ExtractedQuestionDraft[];
  aiRevisionQuestions: ExtractedQuestionDraft[];
  needsReview: boolean;
  reviewNote?: string;
  isDuplicate?: boolean;
}

export interface SyllabusExtractionResult {
  programmeName: string;
  university: string;
  regulation: string;
  branchName: string;
  semester: number;
  academicYear: number;
  subjects: ExtractedSubjectDraft[];
  warnings: string[];
  pageCount: number;
  providerUsed: AIProviderId;
  elapsedMs?: number;
  extractedAtIso: string;
}

export interface SyllabusRecord {
  syllabusId: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  contentHash: string;
  programmeId: ProgrammeId;
  branchId: string;
  university: string;
  regulation: string;
  academicYear: number;
  semester: number;
  pdfUrl: string;
  storagePath: string;
  status: SyllabusProcessingStatus;
  aiProvider: AIProviderId;
  pageCount: number;
  extractedSubjectCount: number;
  extractedUnitCount: number;
  extractedTopicCount: number;
  extractionSummary: string;
  extractedDraftJson: string;
  warnings: string[];
  errorMessage: string;
  uploadedBy: string;
  publishedAt?: Timestamp | Date | null;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface Subject {
  subjectId: string;
  programmeId: ProgrammeId;
  branchId: string;
  university?: string;
  academicYear?: number;
  semester: number;
  semesterLabel: string;
  name: string;
  code: string;
  regulation: string;
  credits: number;
  description: string;
  dataStatus: DataStatus;
  syllabusId?: string;
  sourceDocument?: string;
  publicationStatus?: PublicationStatus;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface Unit {
  unitId: string;
  subjectId: string;
  programmeId: ProgrammeId;
  unitNumber: number;
  title: string;
  syllabusSummary: string;
  learningObjectives?: string[];
  sourcePage?: string;
  publicationStatus?: PublicationStatus;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface Topic {
  topicId: string;
  subjectId: string;
  unitId: string;
  programmeId: ProgrammeId;
  title: string;
  content: string;
  subtopics?: string[];
  isImportant: boolean;
  needsReview?: boolean;
  sourceType?: ContentSourceType;
  publicationStatus?: PublicationStatus;
  orderIndex: number;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface Bookmark {
  bookmarkId: string;
  userId: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  programmeId: ProgrammeId;
  branchId: string;
  semester: number;
  createdAt?: Timestamp | Date | null;
}

export interface TopicProgress {
  progressId: string;
  userId: string;
  programmeId: ProgrammeId;
  branchId: string;
  subjectId: string;
  unitId: string;
  topicId: string;
  completed: boolean;
  updatedAt?: Timestamp | Date | null;
}

export interface StudyMaterial {
  materialId: string;
  programmeId: ProgrammeId;
  branchId: string;
  subjectId: string;
  unitId?: string;
  title: string;
  description: string;
  materialType: MaterialType;
  url: string;
  storagePath: string;
  uploadedBy: string;
  sourceType?: ContentSourceType;
  publicationStatus?: PublicationStatus;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface QuestionPaper {
  paperId: string;
  programmeId: ProgrammeId;
  branchId: string;
  subjectId: string;
  title: string;
  examYear: string;
  examType: ExamType;
  url: string;
  storagePath: string;
  uploadedBy: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface ImportantQuestion {
  questionId: string;
  programmeId: ProgrammeId;
  branchId: string;
  subjectId: string;
  unitId?: string;
  question: string;
  answerHint: string;
  marks: number;
  difficulty: QuestionDifficulty;
  sourceType?: ContentSourceType;
  publicationStatus?: PublicationStatus;
  createdBy: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface QuestionBankEntry {
  questionBankId: string;
  programmeId: ProgrammeId;
  branchId: string;
  subjectId: string;
  unitId?: string;
  syllabusId?: string;
  question: string;
  answerOutline: string;
  questionType: 'short_answer' | 'long_answer' | 'practice' | 'syllabus_listed';
  marks: number;
  difficulty: QuestionDifficulty;
  sourceType: ContentSourceType;
  publicationStatus: PublicationStatus;
  createdBy: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface AIStudyContent {
  contentId: string;
  programmeId: ProgrammeId;
  branchId: string;
  subjectId: string;
  unitId: string;
  syllabusId: string;
  unitTitle: string;
  simpleExplanation: string;
  detailedExplanation: string;
  importantExamTopics: string[];
  revisionNotes: string;
  shortAnswerQuestions: { question: string; answer: string; marks: number }[];
  longAnswerQuestions: { question: string; answerOutline: string; marks: number }[];
  practiceQuestions: { question: string; hint: string; difficulty: QuestionDifficulty }[];
  sourceType: 'ai_generated';
  aiProvider: AIProviderId;
  publicationStatus: PublicationStatus;
  generatedBy: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface AuditLog {
  logId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt?: Timestamp | Date | null;
}

export interface AIProviderStatus {
  gemini: boolean;
  groq: boolean;
  sambanova: boolean;
  ollama?: boolean;
  primaryProvider: AIProviderId;
  backupProvider?: AIProviderId;
  disabledProviders?: string[];
  models?: {
    groq: string;
    sambanova: string;
    ollama?: string;
  };
  statusMessage: string;
}

export interface MathSolutionStep {
  stepNumber: number;
  title: string;
  equationLatex: string;
  operation: string;
  why: string;
  resultLatex: string;
}

export interface MathEngineVerification {
  checked: boolean;
  passed: boolean | null;
  category: string;
  method: string;
  computedResult: string;
  checkDetails: string;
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
  alternativeMethod?: {
    title: string;
    steps: string[];
    finalAnswerLatex: string;
    comparison: string;
  } | null;
  engineVerification: MathEngineVerification;
  mode: MathDifficultyMode;
  providerUsed: AIProviderId;
  failoverUsed?: boolean;
  elapsedMs: number;
}

export interface MathHistoryRecord {
  historyId: string;
  userId: string;
  programmeId: ProgrammeId;
  subjectId: string;
  subjectName: string;
  question: string;
  mode: MathDifficultyMode;
  topicCategory: string;
  finalAnswerPlain: string;
  finalAnswerLatex: string;
  verifiedByEngine: boolean;
  solutionJson: string;
  providerUsed: AIProviderId;
  createdAt?: Timestamp | Date | null;
}
