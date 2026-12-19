import test from 'node:test';
import assert from 'node:assert/strict';
import { highlightSearchParts, searchSubjectsInstant } from './subjectSearch.ts';
import type { Branch, Subject } from '../types/academic.ts';

const BRANCHES: Branch[] = [
  {
    branchId: 'btech-cse',
    programmeId: 'btech',
    name: 'Computer Science and Engineering',
    code: 'CSE',
    durationYears: 4,
    totalSemesters: 8,
    description: 'CSE branch',
  },
  {
    branchId: 'degree-bsc-cs',
    programmeId: 'degree',
    name: 'B.Sc Computer Science',
    code: 'BSC-CS',
    durationYears: 3,
    totalSemesters: 6,
    description: 'Degree CS branch',
  },
];

const SUBJECTS: Subject[] = [
  {
    subjectId: 'sub-m1',
    programmeId: 'btech',
    branchId: 'btech-cse',
    semester: 1,
    semesterLabel: 'Year 1 · Sem I',
    name: 'Matrices and Calculus',
    code: 'MA101BS',
    regulation: 'R25',
    credits: 4,
    description: 'Eigenvalues, differential calculus, and partial derivatives.',
    dataStatus: 'verified',
    publicationStatus: 'published',
  },
  {
    subjectId: 'sub-ds',
    programmeId: 'btech',
    branchId: 'btech-cse',
    semester: 3,
    semesterLabel: 'Year 2 · Sem III',
    name: 'Data Structures',
    code: 'CS301PC',
    regulation: 'R25',
    credits: 3,
    description: 'Linked lists, stacks, queues, trees, and graphs.',
    dataStatus: 'verified',
    publicationStatus: 'published',
  },
  {
    subjectId: 'sub-os',
    programmeId: 'btech',
    branchId: 'btech-cse',
    semester: 4,
    semesterLabel: 'Year 2 · Sem IV',
    name: 'Operating Systems',
    code: 'CS402PC',
    regulation: 'R25',
    credits: 3,
    description: 'Process scheduling, deadlocks, memory management.',
    dataStatus: 'verified',
    publicationStatus: 'published',
  },
  {
    subjectId: 'sub-deg-dbms',
    programmeId: 'degree',
    branchId: 'degree-bsc-cs',
    semester: 4,
    semesterLabel: 'Year 2 · Sem IV',
    name: 'Database Management Systems',
    code: 'CS401T',
    regulation: 'CBCS',
    credits: 4,
    description: 'ER diagrams, SQL, normalization, transactions.',
    dataStatus: 'verified',
    publicationStatus: 'published',
  },
];

test('matches subject names instantly with partial queries', () => {
  const results = searchSubjectsInstant(SUBJECTS, BRANCHES, 'data', {
    activeProgramme: 'btech',
  });
  assert.ok(results.length >= 1);
  assert.equal(results[0].subject.subjectId, 'sub-ds');
  assert.equal(results[0].inActiveProgramme, true);
});

test('expands common academic abbreviations like m1, os, and dbms', () => {
  const m1 = searchSubjectsInstant(SUBJECTS, BRANCHES, 'm1', { activeProgramme: 'btech' });
  assert.equal(m1[0]?.subject.subjectId, 'sub-m1');

  const os = searchSubjectsInstant(SUBJECTS, BRANCHES, 'os', { activeProgramme: 'btech' });
  assert.equal(os[0]?.subject.subjectId, 'sub-os');

  const dbms = searchSubjectsInstant(SUBJECTS, BRANCHES, 'dbms', { activeProgramme: 'btech' });
  assert.equal(dbms[0]?.subject.subjectId, 'sub-deg-dbms');
  assert.equal(dbms[0]?.inActiveProgramme, false);
});

test('matches by exact subject code and ranks active programme ahead', () => {
  const code = searchSubjectsInstant(SUBJECTS, BRANCHES, 'CS402PC', { activeProgramme: 'btech' });
  assert.equal(code[0]?.subject.subjectId, 'sub-os');

  const empty = searchSubjectsInstant(SUBJECTS, BRANCHES, '', { activeProgramme: 'btech' });
  assert.ok(empty.every((m) => m.inActiveProgramme));
});

test('highlightSearchParts marks matching tokens without dropping characters', () => {
  const parts = highlightSearchParts('Data Structures', 'data');
  assert.equal(parts.map((p) => p.text).join(''), 'Data Structures');
  assert.equal(parts.some((p) => p.match && p.text.toLowerCase() === 'data'), true);
});
