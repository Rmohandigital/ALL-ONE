import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes, deleteObject } from 'firebase/storage';
import { db, storage } from './config';
import { handleFirestoreError, OperationType } from './errors';
import type {
  Bookmark,
  Branch,
  DataStatus,
  ExamType,
  ImportantQuestion,
  MaterialType,
  Programme,
  ProgrammeId,
  QuestionDifficulty,
  QuestionPaper,
  StudyMaterial,
  Subject,
  Topic,
  TopicProgress,
  Unit,
  UserProfile,
  UserRole,
} from '../types/academic';
import {
  getSemesterLabel,
  isValidSafeUrl,
  makeBookmarkDocId,
  makeProgressDocId,
  sanitizeFirestoreId,
} from '../utils/academicLogic';
import { assertValidId, clampString, FIELD_LIMITS } from '../utils/validation';
import {
  SEED_BRANCHES,
  SEED_IMPORTANT_QUESTIONS,
  SEED_PROGRAMMES,
  SEED_QUESTION_PAPERS,
  SEED_STUDY_MATERIALS,
  SEED_SUBJECTS,
  SEED_TOPICS,
  SEED_UNITS,
} from '../data/seedCatalog';

// ---------------------------------------------------------------------------
// Programmes (B.Tech and Degree fetched separately by ID)
// ---------------------------------------------------------------------------
export async function fetchProgrammes(): Promise<Programme[]> {
  const results: Programme[] = [];
  for (const id of ['btech', 'degree'] as ProgrammeId[]) {
    const path = `programmes/${id}`;
    try {
      const snap = await getDoc(doc(db, 'programmes', id));
      if (snap.exists()) {
        results.push(snap.data() as Programme);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }
  return results;
}

export async function saveProgramme(programme: Omit<Programme, 'createdAt' | 'updatedAt'>, isNew: boolean): Promise<void> {
  const path = `programmes/${programme.programmeId}`;
  try {
    const ref = doc(db, 'programmes', programme.programmeId);
    if (isNew) {
      await setDoc(ref, {
        ...programme,
        name: clampString(programme.name, 120),
        university: clampString(programme.university, 160),
        regulation: clampString(programme.regulation, 60),
        description: clampString(programme.description, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: clampString(programme.name, 120),
        university: clampString(programme.university, 160),
        regulation: clampString(programme.regulation, 60),
        durationYears: Number(programme.durationYears),
        totalSemesters: Number(programme.totalSemesters),
        description: clampString(programme.description, 1000),
        isSampleData: Boolean(programme.isSampleData),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Branches (strictly scoped by programmeId)
// ---------------------------------------------------------------------------
export async function fetchBranchesByProgramme(programmeId: ProgrammeId): Promise<Branch[]> {
  const path = 'branches';
  try {
    const q = query(
      collection(db, path),
      where('programmeId', '==', programmeId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Branch).sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createBranch(input: {
  branchId?: string;
  programmeId: ProgrammeId;
  name: string;
  code: string;
  durationYears: number;
  totalSemesters: number;
  description: string;
}): Promise<string> {
  const branchId = assertValidId(
    input.branchId || `${input.programmeId}-${sanitizeFirestoreId(input.code)}`,
    'Branch ID'
  );
  const path = `branches/${branchId}`;
  try {
    await setDoc(doc(db, 'branches', branchId), {
      branchId,
      programmeId: input.programmeId,
      name: clampString(input.name, FIELD_LIMITS.branchName),
      code: clampString(input.code.toUpperCase(), FIELD_LIMITS.branchCode),
      durationYears: Number(input.durationYears),
      totalSemesters: Number(input.totalSemesters),
      description: clampString(input.description, FIELD_LIMITS.branchDescription),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return branchId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteBranch(branchId: string): Promise<void> {
  const path = `branches/${branchId}`;
  try {
    await deleteDoc(doc(db, 'branches', branchId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Subjects (strictly scoped by programmeId)
// ---------------------------------------------------------------------------
export async function fetchSubjectsByProgramme(programmeId: ProgrammeId, branchId?: string): Promise<Subject[]> {
  const path = 'subjects';
  try {
    const constraints = [where('programmeId', '==', programmeId)];
    if (branchId) {
      constraints.push(where('branchId', '==', branchId));
    }
    const q = query(collection(db, path), ...constraints, limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Subject)
      .sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createOrUpdateSubject(
  input: {
    subjectId?: string;
    programmeId: ProgrammeId;
    branchId: string;
    semester: number;
    name: string;
    code: string;
    regulation: string;
    credits: number;
    description: string;
    dataStatus: DataStatus;
  },
  isUpdate: boolean
): Promise<string> {
  const subjectId = assertValidId(
    input.subjectId || `${input.programmeId}-${sanitizeFirestoreId(input.code)}-${input.semester}`,
    'Subject ID'
  );
  const semester = Math.max(1, Math.min(input.programmeId === 'btech' ? 8 : 6, Math.round(Number(input.semester))));
  const semesterLabel = clampString(getSemesterLabel(semester, input.programmeId), FIELD_LIMITS.semesterLabel);
  const path = `subjects/${subjectId}`;

  try {
    const ref = doc(db, 'subjects', subjectId);
    if (isUpdate) {
      await updateDoc(ref, {
        semester,
        semesterLabel,
        name: clampString(input.name, FIELD_LIMITS.subjectName),
        code: clampString(input.code.toUpperCase(), FIELD_LIMITS.subjectCode),
        regulation: clampString(input.regulation, FIELD_LIMITS.regulation),
        credits: Number(input.credits),
        description: clampString(input.description, FIELD_LIMITS.subjectDescription),
        dataStatus: input.dataStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        subjectId,
        programmeId: input.programmeId,
        branchId: assertValidId(input.branchId, 'Branch ID'),
        semester,
        semesterLabel,
        name: clampString(input.name, FIELD_LIMITS.subjectName),
        code: clampString(input.code.toUpperCase(), FIELD_LIMITS.subjectCode),
        regulation: clampString(input.regulation, FIELD_LIMITS.regulation),
        credits: Number(input.credits),
        description: clampString(input.description, FIELD_LIMITS.subjectDescription),
        dataStatus: input.dataStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return subjectId;
  } catch (error) {
    handleFirestoreError(error, isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteSubject(subjectId: string): Promise<void> {
  const path = `subjects/${subjectId}`;
  try {
    await deleteDoc(doc(db, 'subjects', subjectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Units & Topics
// ---------------------------------------------------------------------------
export async function fetchUnitsForSubject(subjectId: string, programmeId: ProgrammeId): Promise<Unit[]> {
  const path = `subjects/${subjectId}/units`;
  try {
    const q = query(
      collection(db, 'subjects', subjectId, 'units'),
      where('programmeId', '==', programmeId),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Unit).sort((a, b) => a.unitNumber - b.unitNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createUnit(input: {
  unitId?: string;
  subjectId: string;
  programmeId: ProgrammeId;
  unitNumber: number;
  title: string;
  syllabusSummary: string;
}): Promise<string> {
  const subjectId = assertValidId(input.subjectId, 'Subject ID');
  const unitId = assertValidId(input.unitId || `${subjectId}-u${input.unitNumber}`, 'Unit ID');
  const path = `subjects/${subjectId}/units/${unitId}`;
  try {
    await setDoc(doc(db, 'subjects', subjectId, 'units', unitId), {
      unitId,
      subjectId,
      programmeId: input.programmeId,
      unitNumber: Math.max(1, Math.min(12, Math.round(Number(input.unitNumber)))),
      title: clampString(input.title, FIELD_LIMITS.unitTitle),
      syllabusSummary: clampString(input.syllabusSummary, FIELD_LIMITS.syllabusSummary),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return unitId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUnit(subjectId: string, unitId: string): Promise<void> {
  const path = `subjects/${subjectId}/units/${unitId}`;
  try {
    await deleteDoc(doc(db, 'subjects', subjectId, 'units', unitId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchTopicsForUnit(
  subjectId: string,
  unitId: string,
  programmeId: ProgrammeId
): Promise<Topic[]> {
  const path = `subjects/${subjectId}/units/${unitId}/topics`;
  try {
    const q = query(
      collection(db, 'subjects', subjectId, 'units', unitId, 'topics'),
      where('programmeId', '==', programmeId),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Topic).sort((a, b) => a.orderIndex - b.orderIndex);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createTopic(input: {
  topicId?: string;
  subjectId: string;
  unitId: string;
  programmeId: ProgrammeId;
  title: string;
  content: string;
  isImportant: boolean;
  orderIndex: number;
}): Promise<string> {
  const subjectId = assertValidId(input.subjectId, 'Subject ID');
  const unitId = assertValidId(input.unitId, 'Unit ID');
  const topicId = assertValidId(
    input.topicId || `${unitId}-t${Date.now().toString(36)}`,
    'Topic ID'
  );
  const path = `subjects/${subjectId}/units/${unitId}/topics/${topicId}`;
  try {
    await setDoc(doc(db, 'subjects', subjectId, 'units', unitId, 'topics', topicId), {
      topicId,
      subjectId,
      unitId,
      programmeId: input.programmeId,
      title: clampString(input.title, FIELD_LIMITS.topicTitle),
      content: clampString(input.content, FIELD_LIMITS.topicContent),
      isImportant: Boolean(input.isImportant),
      orderIndex: Math.max(0, Math.min(500, Math.round(Number(input.orderIndex)))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return topicId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTopicImportant(
  subjectId: string,
  unitId: string,
  topicId: string,
  isImportant: boolean
): Promise<void> {
  const path = `subjects/${subjectId}/units/${unitId}/topics/${topicId}`;
  try {
    await updateDoc(doc(db, 'subjects', subjectId, 'units', unitId, 'topics', topicId), {
      isImportant: Boolean(isImportant),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTopic(subjectId: string, unitId: string, topicId: string): Promise<void> {
  const path = `subjects/${subjectId}/units/${unitId}/topics/${topicId}`;
  try {
    await deleteDoc(doc(db, 'subjects', subjectId, 'units', unitId, 'topics', topicId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Bookmarks (User-private)
// ---------------------------------------------------------------------------
export async function fetchUserBookmarks(uid: string): Promise<Bookmark[]> {
  const path = `users/${uid}/bookmarks`;
  try {
    const q = query(collection(db, 'users', uid, 'bookmarks'), where('userId', '==', uid), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Bookmark);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleSubjectBookmark(
  uid: string,
  subject: Subject,
  currentlyBookmarked: boolean
): Promise<boolean> {
  const bookmarkId = makeBookmarkDocId(subject.subjectId);
  const path = `users/${uid}/bookmarks/${bookmarkId}`;
  const ref = doc(db, 'users', uid, 'bookmarks', bookmarkId);

  try {
    if (currentlyBookmarked) {
      await deleteDoc(ref);
      return false;
    }
    await setDoc(ref, {
      bookmarkId,
      userId: uid,
      subjectId: subject.subjectId,
      subjectName: clampString(subject.name, 160),
      subjectCode: clampString(subject.code, 40),
      programmeId: subject.programmeId,
      branchId: subject.branchId,
      semester: subject.semester,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(
      error,
      currentlyBookmarked ? OperationType.DELETE : OperationType.CREATE,
      path
    );
  }
}

// ---------------------------------------------------------------------------
// Topic Progress (User-private)
// ---------------------------------------------------------------------------
export async function fetchUserProgress(uid: string): Promise<TopicProgress[]> {
  const path = `users/${uid}/progress`;
  try {
    const q = query(collection(db, 'users', uid, 'progress'), where('userId', '==', uid), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TopicProgress);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function setTopicCompletion(
  uid: string,
  subject: Subject,
  unitId: string,
  topicId: string,
  completed: boolean,
  alreadyExists: boolean
): Promise<void> {
  const progressId = makeProgressDocId(subject.subjectId, topicId);
  const path = `users/${uid}/progress/${progressId}`;
  const ref = doc(db, 'users', uid, 'progress', progressId);
  try {
    if (alreadyExists) {
      await updateDoc(ref, {
        completed: Boolean(completed),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        progressId,
        userId: uid,
        programmeId: subject.programmeId,
        branchId: subject.branchId,
        subjectId: subject.subjectId,
        unitId,
        topicId,
        completed: Boolean(completed),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, alreadyExists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// ---------------------------------------------------------------------------
// Study Materials, Question Papers & Important Questions
// ---------------------------------------------------------------------------
export async function uploadAcademicFile(
  programmeId: ProgrammeId,
  subjectId: string,
  file: File
): Promise<{ url: string; storagePath: string }> {
  const maxBytes = 25 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error('File size must be under 25 MB.');
  }
  const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._\-]/g, '_')}`;
  const storagePath = `academic/${programmeId}/${subjectId}/${safeName}`;
  const fileRef = storageRef(storage, storagePath);
  await uploadBytes(fileRef, file);
  const url = await getDownloadURL(fileRef);
  return { url, storagePath };
}

export async function fetchStudyMaterials(
  programmeId: ProgrammeId,
  subjectId?: string
): Promise<StudyMaterial[]> {
  const path = 'studyMaterials';
  try {
    const constraints = [where('programmeId', '==', programmeId)];
    if (subjectId) constraints.push(where('subjectId', '==', subjectId));
    const q = query(collection(db, path), ...constraints, limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StudyMaterial);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createStudyMaterial(input: {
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
}): Promise<string> {
  if (!isValidSafeUrl(input.url)) {
    throw new Error('Material URL must start with http:// or https://.');
  }
  const materialId = assertValidId(`mat-${sanitizeFirestoreId(input.subjectId)}-${Date.now().toString(36)}`, 'Material ID');
  const path = `studyMaterials/${materialId}`;
  try {
    await setDoc(doc(db, 'studyMaterials', materialId), {
      materialId,
      programmeId: input.programmeId,
      branchId: input.branchId,
      subjectId: input.subjectId,
      unitId: clampString(input.unitId || '', FIELD_LIMITS.id),
      title: clampString(input.title, FIELD_LIMITS.materialTitle),
      description: clampString(input.description, FIELD_LIMITS.materialDescription),
      materialType: input.materialType,
      url: clampString(input.url, FIELD_LIMITS.url),
      storagePath: clampString(input.storagePath, FIELD_LIMITS.storagePath),
      uploadedBy: input.uploadedBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return materialId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteStudyMaterial(material: StudyMaterial): Promise<void> {
  const path = `studyMaterials/${material.materialId}`;
  try {
    await deleteDoc(doc(db, 'studyMaterials', material.materialId));
    if (material.storagePath) {
      await deleteObject(storageRef(storage, material.storagePath)).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchQuestionPapers(
  programmeId: ProgrammeId,
  subjectId?: string
): Promise<QuestionPaper[]> {
  const path = 'questionPapers';
  try {
    const constraints = [where('programmeId', '==', programmeId)];
    if (subjectId) constraints.push(where('subjectId', '==', subjectId));
    const q = query(collection(db, path), ...constraints, limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as QuestionPaper).sort((a, b) => b.examYear.localeCompare(a.examYear));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createQuestionPaper(input: {
  programmeId: ProgrammeId;
  branchId: string;
  subjectId: string;
  title: string;
  examYear: string;
  examType: ExamType;
  url: string;
  storagePath: string;
  uploadedBy: string;
}): Promise<string> {
  if (!isValidSafeUrl(input.url)) {
    throw new Error('Question paper URL must start with http:// or https://.');
  }
  const paperId = assertValidId(`qp-${sanitizeFirestoreId(input.subjectId)}-${Date.now().toString(36)}`, 'Paper ID');
  const path = `questionPapers/${paperId}`;
  try {
    await setDoc(doc(db, 'questionPapers', paperId), {
      paperId,
      programmeId: input.programmeId,
      branchId: input.branchId,
      subjectId: input.subjectId,
      title: clampString(input.title, FIELD_LIMITS.paperTitle),
      examYear: clampString(input.examYear, FIELD_LIMITS.examYear),
      examType: input.examType,
      url: clampString(input.url, FIELD_LIMITS.url),
      storagePath: clampString(input.storagePath, FIELD_LIMITS.storagePath),
      uploadedBy: input.uploadedBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return paperId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteQuestionPaper(paper: QuestionPaper): Promise<void> {
  const path = `questionPapers/${paper.paperId}`;
  try {
    await deleteDoc(doc(db, 'questionPapers', paper.paperId));
    if (paper.storagePath) {
      await deleteObject(storageRef(storage, paper.storagePath)).catch(() => {});
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchImportantQuestions(
  programmeId: ProgrammeId,
  subjectId?: string
): Promise<ImportantQuestion[]> {
  const path = 'importantQuestions';
  try {
    const constraints = [where('programmeId', '==', programmeId)];
    if (subjectId) constraints.push(where('subjectId', '==', subjectId));
    const q = query(collection(db, path), ...constraints, limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ImportantQuestion);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createImportantQuestion(input: {
  programmeId: ProgrammeId;
  branchId: string;
  subjectId: string;
  unitId?: string;
  question: string;
  answerHint: string;
  marks: number;
  difficulty: QuestionDifficulty;
  createdBy: string;
}): Promise<string> {
  const questionId = assertValidId(`iq-${sanitizeFirestoreId(input.subjectId)}-${Date.now().toString(36)}`, 'Question ID');
  const path = `importantQuestions/${questionId}`;
  try {
    await setDoc(doc(db, 'importantQuestions', questionId), {
      questionId,
      programmeId: input.programmeId,
      branchId: input.branchId,
      subjectId: input.subjectId,
      unitId: clampString(input.unitId || '', FIELD_LIMITS.id),
      question: clampString(input.question, FIELD_LIMITS.questionText),
      answerHint: clampString(input.answerHint, FIELD_LIMITS.answerHint),
      marks: Math.max(1, Math.min(100, Math.round(Number(input.marks)))),
      difficulty: input.difficulty,
      createdBy: input.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return questionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteImportantQuestion(questionId: string): Promise<void> {
  const path = `importantQuestions/${questionId}`;
  try {
    await deleteDoc(doc(db, 'importantQuestions', questionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Owner Administration (Users list & activation)
// ---------------------------------------------------------------------------
export async function fetchAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as UserProfile)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserByOwner(
  targetUid: string,
  updates: { isActive?: boolean; role?: UserRole; displayName?: string }
): Promise<void> {
  const path = `users/${targetUid}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.isActive !== undefined) payload.isActive = Boolean(updates.isActive);
  if (updates.role !== undefined) payload.role = updates.role;
  if (updates.displayName !== undefined) {
    payload.displayName = clampString(updates.displayName, FIELD_LIMITS.displayName);
  }

  try {
    await updateDoc(doc(db, 'users', targetUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Explicit Owner-Triggered Starter Catalog Seeding (Idempotent)
// ---------------------------------------------------------------------------
export async function seedStarterCatalog(ownerUid: string): Promise<number> {
  let written = 0;

  // Stage 1: Programmes & Branches first (rules verify parent existence)
  const stage1 = writeBatch(db);
  for (const prog of SEED_PROGRAMMES) {
    stage1.set(doc(db, 'programmes', prog.programmeId), {
      ...prog,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    written++;
  }
  for (const branch of SEED_BRANCHES) {
    stage1.set(doc(db, 'branches', branch.branchId), {
      ...branch,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    written++;
  }
  try {
    await stage1.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'programmes/branches');
  }

  // Stage 2: Subjects (verifies parent branch exists & programmeId matches)
  const stage2 = writeBatch(db);
  for (const subject of SEED_SUBJECTS) {
    stage2.set(doc(db, 'subjects', subject.subjectId), {
      ...subject,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    written++;
  }
  try {
    await stage2.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'subjects');
  }

  // Stage 3: Units (verifies parent subject exists)
  const stage3 = writeBatch(db);
  for (const unit of SEED_UNITS) {
    stage3.set(doc(db, 'subjects', unit.subjectId, 'units', unit.unitId), {
      ...unit,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    written++;
  }
  try {
    await stage3.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'subjects/units');
  }

  // Stage 4: Topics, Important Questions, Study Materials, Question Papers
  const stage4 = writeBatch(db);
  for (const topic of SEED_TOPICS) {
    stage4.set(doc(db, 'subjects', topic.subjectId, 'units', topic.unitId, 'topics', topic.topicId), {
      ...topic,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    written++;
  }
  for (const iq of SEED_IMPORTANT_QUESTIONS) {
    stage4.set(doc(db, 'importantQuestions', iq.questionId), {
      ...iq,
      createdBy: ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    written++;
  }
  for (const mat of SEED_STUDY_MATERIALS) {
    stage4.set(doc(db, 'studyMaterials', mat.materialId), {
      ...mat,
      uploadedBy: ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    written++;
  }
  for (const qp of SEED_QUESTION_PAPERS) {
    stage4.set(doc(db, 'questionPapers', qp.paperId), {
      ...qp,
      uploadedBy: ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    written++;
  }
  try {
    await stage4.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'topics/resources');
  }

  return written;
}
