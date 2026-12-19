import {
  collection,
  deleteDoc,
  doc,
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
  AIProviderId,
  AIStudyContent,
  AuditLog,
  Curriculum,
  ExtractedSubjectDraft,
  ProgrammeId,
  QuestionBankEntry,
  SyllabusProcessingStatus,
  SyllabusRecord,
} from '../types/academic';
import {
  buildOfficialCurriculumSkeleton,
  getSemesterLabel,
  makeCurriculumDocId,
  sanitizeFirestoreId,
} from '../utils/academicLogic';
import { assertValidId, clampString, FIELD_LIMITS } from '../utils/validation';

// ---------------------------------------------------------------------------
// Audit Logging (Append-Only Owner History)
// ---------------------------------------------------------------------------
export async function logOwnerAction(input: {
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const logId = assertValidId(`log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, 'Log ID');
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      logId,
      actorUid: input.actorUid,
      actorEmail: clampString(input.actorEmail, 254),
      action: clampString(input.action, 80),
      targetType: clampString(input.targetType, 60),
      targetId: clampString(input.targetId || '', 128),
      summary: clampString(input.summary, 600),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  const path = 'auditLogs';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as AuditLog)
      .sort((a, b) => {
        const at = a.createdAt && 'toMillis' in a.createdAt ? a.createdAt.toMillis() : 0;
        const bt = b.createdAt && 'toMillis' in b.createdAt ? b.createdAt.toMillis() : 0;
        return bt - at;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Official Programme / Branch / Curriculum Skeleton (Syllabus Pending)
// ---------------------------------------------------------------------------
export async function initializeOfficialCurriculumStructure(
  actorUid: string,
  actorEmail: string
): Promise<{ programmes: number; branches: number; curricula: number }> {
  const skeleton = buildOfficialCurriculumSkeleton();

  const stage1 = writeBatch(db);
  for (const prog of skeleton.programmes) {
    stage1.set(
      doc(db, 'programmes', prog.programmeId),
      { ...prog, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      { merge: true }
    );
  }
  await stage1.commit();

  const stage2 = writeBatch(db);
  for (const branch of skeleton.branches) {
    stage2.set(
      doc(db, 'branches', branch.branchId),
      { ...branch, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
      { merge: true }
    );
  }
  await stage2.commit();

  // Only create missing curriculum docs so already-published curricula are never overwritten
  const existingCurricula = new Set<string>();
  for (const pid of ['btech', 'degree'] as ProgrammeId[]) {
    const snap = await getDocs(query(collection(db, 'curricula'), where('programmeId', '==', pid), limit(200)));
    snap.docs.forEach((d) => existingCurricula.add(d.id));
  }

  let createdCurricula = 0;
  const stage3 = writeBatch(db);
  for (const cur of skeleton.curricula) {
    if (existingCurricula.has(cur.curriculumId)) continue;
    stage3.set(doc(db, 'curricula', cur.curriculumId), {
      ...cur,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    createdCurricula++;
  }
  if (createdCurricula > 0) {
    await stage3.commit();
  }

  await logOwnerAction({
    actorUid,
    actorEmail,
    action: 'INITIALIZE_CURRICULUM_STRUCTURE',
    targetType: 'curricula',
    targetId: 'all',
    summary: `Initialized ${skeleton.branches.length} official branches and ${createdCurricula} pending curriculum slots (zero fabricated syllabus data).`,
  });

  return {
    programmes: skeleton.programmes.length,
    branches: skeleton.branches.length,
    curricula: createdCurricula,
  };
}

export async function syncCompleteCatalogToFirestore(
  actorUid: string,
  actorEmail: string,
  onProgress?: (label: string, percent: number) => void
): Promise<{ subjects: number; units: number; topics: number }> {
  const { getOfficialSyllabusCatalog } = await import('../data/officialSyllabusCatalog');
  const catalog = getOfficialSyllabusCatalog();

  const commitInChunks = async (ops: ((batch: ReturnType<typeof writeBatch>) => void)[]) => {
    const CHUNK = 400;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + CHUNK)) op(batch);
      await batch.commit();
    }
  };

  onProgress?.('Syncing programmes & branches...', 10);
  const metaOps: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const prog of catalog.programmes) {
    metaOps.push((batch) =>
      batch.set(
        doc(db, 'programmes', prog.programmeId),
        { ...prog, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
        { merge: true }
      )
    );
  }
  for (const branch of catalog.branches) {
    metaOps.push((batch) =>
      batch.set(
        doc(db, 'branches', branch.branchId),
        { ...branch, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
        { merge: true }
      )
    );
  }
  for (const cur of catalog.curricula) {
    metaOps.push((batch) =>
      batch.set(
        doc(db, 'curricula', cur.curriculumId),
        { ...cur, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
        { merge: true }
      )
    );
  }
  await commitInChunks(metaOps);

  onProgress?.(`Syncing ${catalog.subjects.length} subjects...`, 35);
  const subjOps = catalog.subjects.map((subj) => (batch: ReturnType<typeof writeBatch>) =>
    batch.set(
      doc(db, 'subjects', subj.subjectId),
      {
        subjectId: subj.subjectId,
        programmeId: subj.programmeId,
        branchId: subj.branchId,
        university: subj.university || '',
        academicYear: subj.academicYear || Math.ceil(subj.semester / 2),
        semester: subj.semester,
        semesterLabel: subj.semesterLabel,
        name: clampString(subj.name, FIELD_LIMITS.subjectName),
        code: clampString(subj.code, FIELD_LIMITS.subjectCode),
        regulation: clampString(subj.regulation, FIELD_LIMITS.regulation),
        credits: subj.credits,
        description: clampString(subj.description, FIELD_LIMITS.subjectDescription),
        dataStatus: subj.dataStatus,
        sourceDocument: clampString(subj.sourceDocument || '', 240),
        publicationStatus: 'published',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    )
  );
  await commitInChunks(subjOps);

  onProgress?.(`Syncing ${catalog.stats.totalUnits} units...`, 65);
  const unitOps: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const subj of catalog.subjects) {
    const units = catalog.unitsBySubject[subj.subjectId] || [];
    for (const u of units) {
      unitOps.push((batch) =>
        batch.set(
          doc(db, 'subjects', subj.subjectId, 'units', u.unitId),
          {
            unitId: u.unitId,
            subjectId: u.subjectId,
            programmeId: u.programmeId,
            unitNumber: u.unitNumber,
            title: clampString(u.title, FIELD_LIMITS.unitTitle),
            syllabusSummary: clampString(u.syllabusSummary, FIELD_LIMITS.syllabusSummary),
            publicationStatus: 'published',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        )
      );
    }
  }
  await commitInChunks(unitOps);

  onProgress?.(`Syncing ${catalog.stats.totalTopics} topics...`, 85);
  const topicOps: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  for (const subj of catalog.subjects) {
    const units = catalog.unitsBySubject[subj.subjectId] || [];
    for (const u of units) {
      const topics = catalog.topicsByUnit[u.unitId] || [];
      for (const t of topics) {
        topicOps.push((batch) =>
          batch.set(
            doc(db, 'subjects', subj.subjectId, 'units', u.unitId, 'topics', t.topicId),
            {
              topicId: t.topicId,
              subjectId: t.subjectId,
              unitId: t.unitId,
              programmeId: t.programmeId,
              title: clampString(t.title, FIELD_LIMITS.topicTitle),
              content: clampString(t.content, FIELD_LIMITS.topicContent),
              subtopics: (t.subtopics || []).slice(0, 40),
              isImportant: Boolean(t.isImportant),
              sourceType: 'syllabus',
              publicationStatus: 'published',
              orderIndex: t.orderIndex,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          )
        );
      }
    }
  }
  await commitInChunks(topicOps);

  await logOwnerAction({
    actorUid,
    actorEmail,
    action: 'SYNC_OFFICIAL_CATALOG',
    targetType: 'catalog',
    targetId: 'all',
    summary: `Synced complete JNTUH B.Tech & Osmania Degree catalog (${catalog.subjects.length} subjects, ${catalog.stats.totalUnits} units, ${catalog.stats.totalTopics} topics) to Firestore.`,
  });

  onProgress?.('Sync complete', 100);
  return {
    subjects: catalog.subjects.length,
    units: catalog.stats.totalUnits,
    topics: catalog.stats.totalTopics,
  };
}

export async function fetchCurriculaByProgramme(programmeId: ProgrammeId): Promise<Curriculum[]> {
  const path = 'curricula';
  try {
    const q = query(collection(db, path), where('programmeId', '==', programmeId), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Curriculum)
      .sort((a, b) => a.branchId.localeCompare(b.branchId) || a.semester - b.semester);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Syllabus PDFs (Owner-Only Collection + Optional Firebase Storage Upload)
// ---------------------------------------------------------------------------
export async function fetchAllSyllabuses(): Promise<SyllabusRecord[]> {
  const path = 'syllabuses';
  try {
    const q = query(collection(db, path), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as SyllabusRecord)
      .sort((a, b) => {
        const at = a.updatedAt && 'toMillis' in a.updatedAt ? a.updatedAt.toMillis() : 0;
        const bt = b.updatedAt && 'toMillis' in b.updatedAt ? b.updatedAt.toMillis() : 0;
        return bt - at;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function uploadSyllabusPdfToStorage(
  programmeId: ProgrammeId,
  branchId: string,
  syllabusId: string,
  file: File
): Promise<{ pdfUrl: string; storagePath: string; warning?: string }> {
  const safeName = `${syllabusId}-${file.name.replace(/[^a-zA-Z0-9._\-]/g, '_')}`;
  const storagePath = `syllabuses/${programmeId}/${branchId}/${safeName}`;
  try {
    const fileRef = storageRef(storage, storagePath);
    await uploadBytes(fileRef, file, { contentType: 'application/pdf' });
    const pdfUrl = await getDownloadURL(fileRef);
    return { pdfUrl, storagePath };
  } catch (err) {
    return {
      pdfUrl: '',
      storagePath: '',
      warning:
        err instanceof Error
          ? `PDF kept locally for AI reading, but Firebase Storage upload failed (${err.message}). Enable Storage and deploy storage.rules in Firebase Console to persist raw PDF downloads.`
          : 'Firebase Storage upload unavailable; PDF metadata saved without remote file link.',
    };
  }
}

export async function createSyllabusRecord(input: {
  syllabusId: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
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
  uploadedBy: string;
  actorEmail: string;
}): Promise<void> {
  const syllabusId = assertValidId(input.syllabusId, 'Syllabus ID');
  const path = `syllabuses/${syllabusId}`;
  try {
    await setDoc(doc(db, 'syllabuses', syllabusId), {
      syllabusId,
      title: clampString(input.title, 200),
      fileName: clampString(input.fileName, 220),
      fileSizeBytes: Math.max(0, Math.round(input.fileSizeBytes)),
      mimeType: 'application/pdf',
      contentHash: clampString(input.contentHash, 128),
      programmeId: input.programmeId,
      branchId: assertValidId(input.branchId, 'Branch ID'),
      university: clampString(input.university, 160),
      regulation: clampString(input.regulation, 60),
      academicYear: Math.max(1, Math.min(6, Math.round(input.academicYear))),
      semester: Math.max(1, Math.min(8, Math.round(input.semester))),
      pdfUrl: clampString(input.pdfUrl, 2000),
      storagePath: clampString(input.storagePath, 500),
      status: input.status,
      aiProvider: 'none' as AIProviderId,
      pageCount: 0,
      extractedSubjectCount: 0,
      extractedUnitCount: 0,
      extractedTopicCount: 0,
      extractionSummary: '',
      extractedDraftJson: '[]',
      warnings: [],
      errorMessage: '',
      uploadedBy: input.uploadedBy,
      publishedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logOwnerAction({
      actorUid: input.uploadedBy,
      actorEmail: input.actorEmail,
      action: 'UPLOAD_SYLLABUS_PDF',
      targetType: 'syllabus',
      targetId: syllabusId,
      summary: `Uploaded ${input.fileName} for ${input.programmeId.toUpperCase()} / ${input.branchId} Sem ${input.semester}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSyllabusRecord(
  syllabusId: string,
  updates: Partial<
    Pick<
      SyllabusRecord,
      | 'title'
      | 'university'
      | 'regulation'
      | 'academicYear'
      | 'semester'
      | 'pdfUrl'
      | 'storagePath'
      | 'status'
      | 'aiProvider'
      | 'pageCount'
      | 'extractedSubjectCount'
      | 'extractedUnitCount'
      | 'extractedTopicCount'
      | 'extractionSummary'
      | 'extractedDraftJson'
      | 'warnings'
      | 'errorMessage'
    >
  > & { markPublished?: boolean }
): Promise<void> {
  const path = `syllabuses/${syllabusId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.title !== undefined) payload.title = clampString(updates.title, 200);
  if (updates.university !== undefined) payload.university = clampString(updates.university, 160);
  if (updates.regulation !== undefined) payload.regulation = clampString(updates.regulation, 60);
  if (updates.academicYear !== undefined) payload.academicYear = Math.max(1, Math.min(6, Math.round(updates.academicYear)));
  if (updates.semester !== undefined) payload.semester = Math.max(1, Math.min(8, Math.round(updates.semester)));
  if (updates.pdfUrl !== undefined) payload.pdfUrl = clampString(updates.pdfUrl, 2000);
  if (updates.storagePath !== undefined) payload.storagePath = clampString(updates.storagePath, 500);
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.aiProvider !== undefined) payload.aiProvider = updates.aiProvider;
  if (updates.pageCount !== undefined) payload.pageCount = Math.max(0, Math.round(updates.pageCount));
  if (updates.extractedSubjectCount !== undefined) payload.extractedSubjectCount = Math.max(0, Math.round(updates.extractedSubjectCount));
  if (updates.extractedUnitCount !== undefined) payload.extractedUnitCount = Math.max(0, Math.round(updates.extractedUnitCount));
  if (updates.extractedTopicCount !== undefined) payload.extractedTopicCount = Math.max(0, Math.round(updates.extractedTopicCount));
  if (updates.extractionSummary !== undefined) payload.extractionSummary = clampString(updates.extractionSummary, 1500);
  if (updates.extractedDraftJson !== undefined) payload.extractedDraftJson = updates.extractedDraftJson.slice(0, 690000);
  if (updates.warnings !== undefined) payload.warnings = updates.warnings.slice(0, 40).map((w) => clampString(String(w), 400));
  if (updates.errorMessage !== undefined) payload.errorMessage = clampString(updates.errorMessage, 2000);
  if (updates.markPublished) payload.publishedAt = serverTimestamp();

  try {
    await updateDoc(doc(db, 'syllabuses', syllabusId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSyllabusRecord(
  syllabus: SyllabusRecord,
  actorUid: string,
  actorEmail: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'syllabuses', syllabus.syllabusId));
    if (syllabus.storagePath) {
      await deleteObject(storageRef(storage, syllabus.storagePath)).catch(() => {});
    }
    await logOwnerAction({
      actorUid,
      actorEmail,
      action: 'DELETE_SYLLABUS',
      targetType: 'syllabus',
      targetId: syllabus.syllabusId,
      summary: `Removed syllabus record ${syllabus.title} (${syllabus.fileName}).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `syllabuses/${syllabus.syllabusId}`);
  }
}

// ---------------------------------------------------------------------------
// Publish Owner-Approved Extraction to Permanent Firestore Collections
// ---------------------------------------------------------------------------
export async function publishExtractedSyllabus(params: {
  syllabus: SyllabusRecord;
  subjects: ExtractedSubjectDraft[];
  overwriteExisting: boolean;
  actorUid: string;
  actorEmail: string;
}): Promise<{ subjectsPublished: number; unitsPublished: number; topicsPublished: number; questionsPublished: number }> {
  const { syllabus, subjects, actorUid, actorEmail } = params;
  const programmeId = syllabus.programmeId;
  const branchId = syllabus.branchId;
  const regulation = syllabus.regulation || (programmeId === 'btech' ? 'R25' : 'CBCS');
  const university = syllabus.university || (programmeId === 'btech' ? 'JNTUH' : 'University');

  let subjectsPublished = 0;
  let unitsPublished = 0;
  let topicsPublished = 0;
  let questionsPublished = 0;

  for (let sIdx = 0; sIdx < subjects.length; sIdx++) {
    const subj = subjects[sIdx];
    const cleanName = clampString(subj.subjectName || `Subject ${sIdx + 1}`, FIELD_LIMITS.subjectName);
    const cleanCode = clampString((subj.subjectCode || `SUB${sIdx + 1}`).toUpperCase(), FIELD_LIMITS.subjectCode);
    const sem = Math.max(1, Math.min(programmeId === 'btech' ? 8 : 6, Math.round(subj.semester || syllabus.semester)));
    const subjectId = assertValidId(
      sanitizeFirestoreId(`${programmeId}-${branchId}-${cleanCode}-s${sem}`),
      'Subject ID'
    );

    // Stage subject write first (so nested unit rules can verify subject existence)
    await setDoc(doc(db, 'subjects', subjectId), {
      subjectId,
      programmeId,
      branchId,
      university,
      academicYear: Math.ceil(sem / 2),
      semester: sem,
      semesterLabel: getSemesterLabel(sem, programmeId),
      name: cleanName,
      code: cleanCode,
      regulation: clampString(regulation, FIELD_LIMITS.regulation),
      credits: Math.max(0, Math.min(20, Number(subj.credits) || 0)),
      description: clampString(subj.description || `Extracted from ${syllabus.fileName}`, FIELD_LIMITS.subjectDescription),
      dataStatus: 'verified',
      syllabusId: syllabus.syllabusId,
      sourceDocument: clampString(syllabus.fileName, 240),
      publicationStatus: 'published',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    subjectsPublished++;

    // Units + topics + syllabus/AI questions
    for (let uIdx = 0; uIdx < subj.units.length; uIdx++) {
      const unit = subj.units[uIdx];
      const unitNumber = Math.max(1, Math.min(12, Math.round(unit.unitNumber || uIdx + 1)));
      const unitId = assertValidId(`${subjectId}-u${unitNumber}`, 'Unit ID');

      await setDoc(doc(db, 'subjects', subjectId, 'units', unitId), {
        unitId,
        subjectId,
        programmeId,
        unitNumber,
        title: clampString(unit.unitTitle || `Unit ${unitNumber}`, FIELD_LIMITS.unitTitle),
        syllabusSummary: clampString(unit.syllabusSummary || '', FIELD_LIMITS.syllabusSummary),
        learningObjectives: (unit.learningObjectives || []).slice(0, 30).map((lo) => clampString(lo, 400)),
        sourcePage: clampString(unit.sourcePage || '', 60),
        publicationStatus: 'published',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      unitsPublished++;

      if (unit.topics.length > 0) {
        const topicBatch = writeBatch(db);
        unit.topics.slice(0, 50).forEach((topic, tIdx) => {
          const topicId = assertValidId(`${unitId}-t${tIdx + 1}`, 'Topic ID');
          topicBatch.set(doc(db, 'subjects', subjectId, 'units', unitId, 'topics', topicId), {
            topicId,
            subjectId,
            unitId,
            programmeId,
            title: clampString(topic.title, FIELD_LIMITS.topicTitle),
            content: clampString(topic.content || topic.title, FIELD_LIMITS.topicContent),
            subtopics: (topic.subtopics || []).slice(0, 40).map((st) => clampString(st, 200)),
            isImportant: Boolean(topic.isImportant),
            needsReview: Boolean(topic.needsReview),
            sourceType: 'syllabus',
            publicationStatus: 'published',
            orderIndex: tIdx,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          topicsPublished++;
        });
        await topicBatch.commit();
      }
    }

    // Save syllabus-listed & AI revision questions cleanly into questionBanks (strictly tagged!)
    const allQs = [
      ...(subj.syllabusQuestions || []).map((q, i) => ({ ...q, kind: 'syllabus_listed' as const, idx: i })),
      ...(subj.aiRevisionQuestions || []).map((q, i) => ({ ...q, kind: 'practice' as const, idx: i })),
    ];
    if (allQs.length > 0) {
      const qBatch = writeBatch(db);
      for (const q of allQs) {
        const questionBankId = assertValidId(
          sanitizeFirestoreId(`qb-${subjectId}-${q.sourceType === 'syllabus' ? 'syl' : 'ai'}-${q.idx + 1}`),
          'QuestionBank ID'
        );
        const unitId = q.unitNumber ? `${subjectId}-u${Math.min(12, Math.max(1, q.unitNumber))}` : '';
        qBatch.set(doc(db, 'questionBanks', questionBankId), {
          questionBankId,
          programmeId,
          branchId,
          subjectId,
          unitId,
          syllabusId: syllabus.syllabusId,
          question: clampString(q.question, 1500),
          answerOutline: clampString(q.answerHint || '', 4000),
          questionType: q.kind,
          marks: Math.max(1, Math.min(100, Math.round(q.marks || 5))),
          difficulty: q.difficulty || 'medium',
          sourceType: q.sourceType,
          publicationStatus: 'published',
          createdBy: actorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        questionsPublished++;
      }
      await qBatch.commit();
    }
  }

  // Update curriculum slot status
  const curriculumId = makeCurriculumDocId(programmeId, branchId, regulation, syllabus.semester);
  const curRef = doc(db, 'curricula', curriculumId);
  await setDoc(
    curRef,
    {
      curriculumId,
      programmeId,
      branchId,
      university,
      regulation,
      academicYear: Math.ceil(syllabus.semester / 2),
      semester: syllabus.semester,
      semesterLabel: getSemesterLabel(syllabus.semester, programmeId),
      status: 'published',
      syllabusId: syllabus.syllabusId,
      subjectCount: subjectsPublished,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  ).catch(async () => {
    await updateDoc(curRef, {
      university,
      regulation,
      status: 'published',
      syllabusId: syllabus.syllabusId,
      subjectCount: subjectsPublished,
      updatedAt: serverTimestamp(),
    });
  });

  // Update syllabus document to published
  await updateSyllabusRecord(syllabus.syllabusId, {
    status: 'published',
    extractedSubjectCount: subjectsPublished,
    extractedUnitCount: unitsPublished,
    extractedTopicCount: topicsPublished,
    extractionSummary: `Published ${subjectsPublished} subjects, ${unitsPublished} units, ${topicsPublished} topics, and ${questionsPublished} questions.`,
    extractedDraftJson: JSON.stringify(subjects),
    errorMessage: '',
    markPublished: true,
  });

  await logOwnerAction({
    actorUid,
    actorEmail,
    action: params.overwriteExisting ? 'REPUBLISH_SYLLABUS' : 'PUBLISH_SYLLABUS',
    targetType: 'syllabus',
    targetId: syllabus.syllabusId,
    summary: `Published ${subjectsPublished} subjects, ${unitsPublished} units, ${topicsPublished} topics (${questionsPublished} questions) from ${syllabus.fileName}.`,
  });

  return { subjectsPublished, unitsPublished, topicsPublished, questionsPublished };
}

// ---------------------------------------------------------------------------
// AI-Generated Study Content (Draft/Publish by Owner; Published-Only Read by Students)
// ---------------------------------------------------------------------------
export async function fetchAIStudyContentForProgramme(
  programmeId: ProgrammeId,
  publishedOnly: boolean
): Promise<AIStudyContent[]> {
  const path = 'aiStudyContent';
  try {
    const constraints = [where('programmeId', '==', programmeId)];
    if (publishedOnly) {
      constraints.push(where('publicationStatus', '==', 'published'));
    }
    const q = query(collection(db, path), ...constraints, limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AIStudyContent);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveAIStudyContent(
  entry: Omit<AIStudyContent, 'createdAt' | 'updatedAt'>,
  actorEmail: string
): Promise<string> {
  const contentId = assertValidId(entry.contentId, 'Content ID');
  const path = `aiStudyContent/${contentId}`;
  try {
    await setDoc(doc(db, 'aiStudyContent', contentId), {
      ...entry,
      contentId,
      unitTitle: clampString(entry.unitTitle, 200),
      simpleExplanation: clampString(entry.simpleExplanation, 8000),
      detailedExplanation: clampString(entry.detailedExplanation, 14000),
      importantExamTopics: entry.importantExamTopics.slice(0, 30).map((t) => clampString(t, 240)),
      revisionNotes: clampString(entry.revisionNotes, 10000),
      shortAnswerQuestions: entry.shortAnswerQuestions.slice(0, 20),
      longAnswerQuestions: entry.longAnswerQuestions.slice(0, 15),
      practiceQuestions: entry.practiceQuestions.slice(0, 20),
      sourceType: 'ai_generated',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logOwnerAction({
      actorUid: entry.generatedBy,
      actorEmail,
      action: entry.publicationStatus === 'published' ? 'PUBLISH_AI_STUDY_CONTENT' : 'SAVE_AI_STUDY_CONTENT_DRAFT',
      targetType: 'aiStudyContent',
      targetId: contentId,
      summary: `${entry.publicationStatus === 'published' ? 'Published' : 'Saved draft'} AI study guide for ${entry.unitTitle}.`,
    });
    return contentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateAIStudyContentStatus(
  contentId: string,
  publicationStatus: 'draft' | 'published',
  actorUid: string,
  actorEmail: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'aiStudyContent', contentId), {
      publicationStatus,
      updatedAt: serverTimestamp(),
    });
    await logOwnerAction({
      actorUid,
      actorEmail,
      action: publicationStatus === 'published' ? 'PUBLISH_AI_STUDY_CONTENT' : 'UNPUBLISH_AI_STUDY_CONTENT',
      targetType: 'aiStudyContent',
      targetId: contentId,
      summary: `Set AI study content ${contentId} to ${publicationStatus}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `aiStudyContent/${contentId}`);
  }
}

export async function deleteAIStudyContent(
  contentId: string,
  actorUid?: string,
  actorEmail?: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'aiStudyContent', contentId));
    if (actorUid && actorEmail) {
      await logOwnerAction({
        actorUid,
        actorEmail,
        action: 'DELETE_AI_STUDY_CONTENT',
        targetType: 'aiStudyContent',
        targetId: contentId,
        summary: `Deleted AI study content ${contentId}.`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `aiStudyContent/${contentId}`);
  }
}

// ---------------------------------------------------------------------------
// Question Banks
// ---------------------------------------------------------------------------
export async function fetchQuestionBankByProgramme(
  programmeId: ProgrammeId,
  publishedOnly: boolean
): Promise<QuestionBankEntry[]> {
  const path = 'questionBanks';
  try {
    const constraints = [where('programmeId', '==', programmeId)];
    if (publishedOnly) {
      constraints.push(where('publicationStatus', '==', 'published'));
    }
    const q = query(collection(db, path), ...constraints, limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as QuestionBankEntry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
