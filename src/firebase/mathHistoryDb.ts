import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from './config';
import { handleFirestoreError, OperationType } from './errors';
import type {
  MathHistoryRecord,
  MathSolutionPayload,
  ProgrammeId,
} from '../types/academic';
import { assertValidId, clampString } from '../utils/validation';

function sanitizeHistoryProvider(val: string): 'groq' | 'sambanova' | 'ollama' | 'none' {
  if (val === 'groq' || val === 'sambanova' || val === 'ollama') return val;
  return 'none';
}

export async function fetchMathHistory(uid: string): Promise<MathHistoryRecord[]> {
  const path = `users/${uid}/mathHistory`;
  try {
    const q = query(
      collection(db, 'users', uid, 'mathHistory'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MathHistoryRecord);
  } catch (error) {
    // Fallback without orderBy if composite index is still initializing
    try {
      const qFallback = query(
        collection(db, 'users', uid, 'mathHistory'),
        where('userId', '==', uid),
        limit(30)
      );
      const snap = await getDocs(qFallback);
      return snap.docs
        .map((d) => d.data() as MathHistoryRecord)
        .sort((a, b) => {
          const aSec = (a.createdAt as unknown as { seconds?: number })?.seconds ?? 0;
          const bSec = (b.createdAt as unknown as { seconds?: number })?.seconds ?? 0;
          return bSec - aSec;
        });
    } catch {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }
}

export async function saveMathHistory(
  uid: string,
  input: {
    question: string;
    solution: MathSolutionPayload;
    programmeId?: ProgrammeId | '';
    subjectId?: string;
    subjectName?: string;
  }
): Promise<string> {
  const historyId = assertValidId(
    `mh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    'History ID'
  );
  const path = `users/${uid}/mathHistory/${historyId}`;

  const solutionJson = JSON.stringify(input.solution);
  if (solutionJson.length > 118000) {
    throw new Error('This solution is too large to save to history.');
  }

  try {
    await setDoc(doc(db, 'users', uid, 'mathHistory', historyId), {
      historyId,
      userId: uid,
      question: clampString(input.question, 2000),
      topicCategory: clampString(input.solution.topicCategory || 'Mathematics', 80),
      mode: input.solution.mode,
      programmeId: input.programmeId === 'btech' || input.programmeId === 'degree' ? input.programmeId : '',
      subjectId: clampString(input.subjectId || '', 128),
      subjectName: clampString(input.subjectName || '', 180),
      finalAnswerPlain: clampString(
        input.solution.step5FinalAnswer.plainText || input.solution.step5FinalAnswer.answerLatex || '',
        600
      ),
      verifiedByEngine: Boolean(input.solution.step6Verification.verifiedByEngine),
      providerUsed: sanitizeHistoryProvider(input.solution.providerUsed),
      solutionJson,
      createdAt: serverTimestamp(),
    });
    return historyId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMathHistory(uid: string, historyId: string): Promise<void> {
  const safeId = assertValidId(historyId, 'History ID');
  const path = `users/${uid}/mathHistory/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'mathHistory', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
