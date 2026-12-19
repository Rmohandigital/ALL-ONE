import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateProgressPercent,
  canAccessOwnerAdmin,
  countCompletedTopicsForSubject,
  filterBranchesByProgramme,
  filterSubjectsStrict,
  getSemesterLabel,
  getSemestersForProgramme,
  isValidSafeUrl,
  sanitizeFirestoreId,
  buildOfficialCurriculumSkeleton,
  detectDuplicateSubject,
} from './academicLogic';
import { validateDisplayName, validateEmail, validatePassword } from './validation';
import type { Branch, Subject, TopicProgress } from '../types/academic';

const mockBranches: Branch[] = [
  { branchId: 'btech-cse', programmeId: 'btech', name: 'CSE', code: 'CSE', durationYears: 4, totalSemesters: 8, description: '' },
  { branchId: 'btech-ece', programmeId: 'btech', name: 'ECE', code: 'ECE', durationYears: 4, totalSemesters: 8, description: '' },
  { branchId: 'degree-bcom', programmeId: 'degree', name: 'B.Com', code: 'BCOM', durationYears: 3, totalSemesters: 6, description: '' },
];

const mockSubjects: Subject[] = [
  {
    subjectId: 's1',
    programmeId: 'btech',
    branchId: 'btech-cse',
    semester: 1,
    semesterLabel: 'Year 1 · Sem I',
    name: 'Matrices and Calculus',
    code: 'R25MA101BS',
    regulation: 'R25',
    credits: 4,
    description: 'Linear algebra and calculus',
    dataStatus: 'sample',
    publicationStatus: 'published',
  },
  {
    subjectId: 's2',
    programmeId: 'degree',
    branchId: 'degree-bcom',
    semester: 1,
    semesterLabel: 'Year 1 · Sem I',
    name: 'Financial Accounting I',
    code: 'BCOM101',
    regulation: 'UG CBCS',
    credits: 5,
    description: 'Bookkeeping and trial balance',
    dataStatus: 'sample',
    publicationStatus: 'draft',
  },
];

test('strict programme separation keeps B.Tech and Degree completely isolated', () => {
  const btechBranches = filterBranchesByProgramme(mockBranches, 'btech');
  const degreeBranches = filterBranchesByProgramme(mockBranches, 'degree');
  assert.equal(btechBranches.length, 2);
  assert.equal(degreeBranches.length, 1);
  assert.equal(btechBranches.some((b) => b.programmeId === 'degree'), false);
  assert.equal(degreeBranches.some((b) => b.programmeId === 'btech'), false);

  const btechSubjects = filterSubjectsStrict(mockSubjects, 'btech', '', 'all', '');
  const degreeSubjects = filterSubjectsStrict(mockSubjects, 'degree', '', 'all', '');
  assert.deepEqual(btechSubjects.map((s) => s.subjectId), ['s1']);
  assert.deepEqual(degreeSubjects.map((s) => s.subjectId), ['s2']);

  // Draft subjects are hidden from students when publishedOnly=true
  assert.deepEqual(filterSubjectsStrict(mockSubjects, 'degree', '', 'all', '', true), []);
  assert.deepEqual(filterSubjectsStrict(mockSubjects, 'btech', '', 'all', '', true).map((s) => s.subjectId), ['s1']);
});

test('semester ranges and Roman numeral labels match programme duration', () => {
  assert.deepEqual(getSemestersForProgramme('btech'), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(getSemestersForProgramme('degree'), [1, 2, 3, 4, 5, 6]);
  assert.equal(getSemesterLabel(1, 'btech'), 'Year 1 · Sem I');
  assert.equal(getSemesterLabel(8, 'btech'), 'Year 4 · Sem VIII');
  assert.equal(getSemesterLabel(6, 'degree'), 'Year 3 · Sem VI');
  assert.equal(getSemesterLabel(9, 'degree'), 'Year 3 · Sem VI');
});

test('progress calculation and counting handle edge cases accurately', () => {
  assert.equal(calculateProgressPercent(0, 0), 0);
  assert.equal(calculateProgressPercent(1, 3), 33);
  assert.equal(calculateProgressPercent(5, 4), 100);

  const items: TopicProgress[] = [
    { progressId: 'p1', userId: 'u1', programmeId: 'btech', branchId: 'btech-cse', subjectId: 's1', unitId: 'u1', topicId: 't1', completed: true },
    { progressId: 'p2', userId: 'u1', programmeId: 'btech', branchId: 'btech-cse', subjectId: 's1', unitId: 'u1', topicId: 't2', completed: false },
    { progressId: 'p3', userId: 'u1', programmeId: 'degree', branchId: 'degree-bcom', subjectId: 's1', unitId: 'u1', topicId: 't3', completed: true },
  ];
  assert.equal(countCompletedTopicsForSubject(items, 's1', 'btech'), 1);
});

test('owner access guard accepts Owner/owner and rejects students and deactivated owners', () => {
  assert.equal(canAccessOwnerAdmin('Owner', true), true);
  assert.equal(canAccessOwnerAdmin('owner', true), true);
  assert.equal(canAccessOwnerAdmin('Owner', false), false);
  assert.equal(canAccessOwnerAdmin('owner', false), false);
  assert.equal(canAccessOwnerAdmin('Student', true), false);
  assert.equal(canAccessOwnerAdmin(undefined, true), false);
});

test('official curriculum skeleton marks all slots syllabus_pending without fabricating content', () => {
  const skeleton = buildOfficialCurriculumSkeleton();
  assert.equal(skeleton.programmes.length, 2);
  assert.equal(skeleton.branches.filter((b) => b.programmeId === 'btech').length, 8);
  assert.equal(skeleton.branches.filter((b) => b.programmeId === 'degree').length, 8);
  assert.equal(skeleton.curricula.filter((c) => c.programmeId === 'btech').length, 64);
  assert.equal(skeleton.curricula.filter((c) => c.programmeId === 'degree').length, 48);
  assert.equal(skeleton.curricula.every((c) => c.status === 'syllabus_pending' && c.subjectCount === 0), true);
});

test('duplicate subject detection matches by code or name inside the same programme/branch/semester', () => {
  const matchByCode = detectDuplicateSubject(mockSubjects, {
    programmeId: 'btech',
    branchId: 'btech-cse',
    regulation: 'R25',
    semester: 1,
    subjectCode: 'r25ma101bs',
    subjectName: 'Different Name',
  });
  assert.equal(matchByCode?.subjectId, 's1');

  const noCrossProgrammeMatch = detectDuplicateSubject(mockSubjects, {
    programmeId: 'degree',
    branchId: 'btech-cse',
    regulation: 'R25',
    semester: 1,
    subjectCode: 'R25MA101BS',
    subjectName: 'Matrices and Calculus',
  });
  assert.equal(noCrossProgrammeMatch, undefined);
});

test('validation and URL/ID sanitization enforce safe inputs', () => {
  assert.equal(validateEmail('student@example.com'), null);
  assert.notEqual(validateEmail('bad-email'), null);
  assert.equal(validatePassword('12345', true) !== null, true);
  assert.equal(validatePassword('123456', true), null);
  assert.equal(validateDisplayName('  '), 'Please enter your full name.');
  assert.equal(sanitizeFirestoreId('R25 CS/101!!'), 'r25-cs-101');
  assert.equal(isValidSafeUrl('https://example.com/notes.pdf'), true);
  assert.equal(isValidSafeUrl('javascript:alert(1)'), false);
});
