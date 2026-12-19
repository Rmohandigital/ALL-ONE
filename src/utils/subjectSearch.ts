import type { Branch, ProgrammeId, Subject } from '../types/academic';

export interface RankedSubjectMatch {
  subject: Subject;
  branchName: string;
  branchCode: string;
  score: number;
  inActiveProgramme: boolean;
}

const SUBJECT_ABBREVIATIONS: Record<string, string[]> = {
  m1: ['mathematics', 'matrices', 'calculus'],
  m2: ['mathematics', 'ordinary differential', 'vector calculus'],
  m3: ['mathematics', 'probability', 'statistics', 'fourier'],
  m4: ['mathematics', 'complex', 'laplace'],
  ds: ['data structures'],
  dsa: ['data structures', 'algorithms'],
  daa: ['design and analysis of algorithms', 'algorithms'],
  dbms: ['database management'],
  os: ['operating system'],
  cn: ['computer networks'],
  ai: ['artificial intelligence'],
  ml: ['machine learning'],
  aiml: ['artificial intelligence', 'machine learning'],
  dl: ['deep learning'],
  nlp: ['natural language'],
  coa: ['computer organization', 'architecture'],
  co: ['computer organization'],
  toc: ['theory of computation', 'formal languages', 'automata'],
  flat: ['formal languages', 'automata'],
  cd: ['compiler design'],
  se: ['software engineering'],
  oop: ['object oriented'],
  oops: ['object oriented'],
  java: ['java'],
  py: ['python'],
  wt: ['web technologies'],
  cc: ['cloud computing'],
  cs: ['cyber security', 'computer science'],
  iot: ['internet of things'],
  bee: ['basic electrical'],
  edc: ['electronic devices'],
  dld: ['digital logic', 'switching theory'],
  stld: ['switching theory', 'digital logic'],
  dsp: ['digital signal processing'],
  em: ['electromagnetic'],
  vlsi: ['vlsi'],
  oopsjava: ['object oriented', 'java'],
  stats: ['statistics', 'probability'],
  prob: ['probability'],
  eng: ['english'],
  eco: ['economics'],
  acc: ['accounting'],
  fin: ['financial', 'finance'],
  mkt: ['marketing'],
  hr: ['human resource'],
  mgmt: ['management'],
};

function expandToken(token: string): string[] {
  const clean = token.toLowerCase().replace(/[^a-z0-9]/g, '');
  const expansions = SUBJECT_ABBREVIATIONS[clean];
  return expansions ? [token, ...expansions] : [token];
}

function tokenMatches(haystack: string, token: string): number {
  const candidates = expandToken(token);
  let best = 0;
  for (const cand of candidates) {
    if (!cand) continue;
    if (haystack === cand) return 40;
    if (haystack.startsWith(cand)) {
      best = Math.max(best, 28);
    } else {
      const wordBoundary = new RegExp(`(^|[\\s\\-_/()&.])${cand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
      if (wordBoundary.test(haystack)) {
        best = Math.max(best, 22);
      } else if (haystack.includes(cand)) {
        best = Math.max(best, 12);
      }
    }
  }
  return best;
}

/**
 * Ranks subjects instantaneously as the user types a name, code, abbreviation,
 * branch, semester, or description keyword.
 * Active-programme matches always rank ahead of cross-programme matches so
 * students never hit a dead end if they search while on the other tab.
 */
export function searchSubjectsInstant(
  subjects: Subject[],
  branches: Branch[],
  query: string,
  options: {
    activeProgramme: ProgrammeId;
    limit?: number;
    includeOtherProgramme?: boolean;
  }
): RankedSubjectMatch[] {
  const { activeProgramme, limit = 12, includeOtherProgramme = true } = options;
  const branchMap = new Map<string, Branch>();
  for (const b of branches) {
    branchMap.set(b.branchId, b);
  }

  const trimmed = query.trim().toLowerCase();
  const tokens = trimmed.split(/\s+/).filter(Boolean);

  if (tokens.length === 0) {
    const activeOnly = subjects
      .filter(
        (s) =>
          s.programmeId === activeProgramme &&
          (!s.publicationStatus || s.publicationStatus === 'published')
      )
      .slice(0, limit);
    return activeOnly.map((subject) => {
      const branch = branchMap.get(subject.branchId);
      return {
        subject,
        branchName: branch?.name || subject.branchId,
        branchCode: branch?.code || subject.branchId.toUpperCase(),
        score: 1,
        inActiveProgramme: true,
      };
    });
  }

  const matches: RankedSubjectMatch[] = [];
  for (const subject of subjects) {
    if (subject.publicationStatus && subject.publicationStatus !== 'published') continue;
    const inActiveProgramme = subject.programmeId === activeProgramme;
    if (!includeOtherProgramme && !inActiveProgramme) continue;

    const branch = branchMap.get(subject.branchId);
    const branchName = branch?.name || subject.branchId;
    const branchCode = branch?.code || subject.branchId;

    const nameLower = subject.name.toLowerCase();
    const codeLower = subject.code.toLowerCase();
    const branchLower = `${branchName} ${branchCode}`.toLowerCase();
    const semLower = `sem ${subject.semester} semester ${subject.semester} ${subject.semesterLabel}`.toLowerCase();
    const descLower = (subject.description || '').toLowerCase();
    const regLower = (subject.regulation || '').toLowerCase();

    let totalScore = 0;
    let allTokensMatched = true;

    for (const token of tokens) {
      const sName = tokenMatches(nameLower, token) * 3;
      const sCode = tokenMatches(codeLower, token) * 2.5;
      const sBranch = tokenMatches(branchLower, token) * 1.1;
      const sSem = tokenMatches(semLower, token) * 0.9;
      const sReg = tokenMatches(regLower, token) * 0.8;
      const sDesc = tokenMatches(descLower, token) * 0.5;
      const tokenBest = Math.max(sName, sCode, sBranch, sSem, sReg, sDesc);

      if (tokenBest === 0) {
        allTokensMatched = false;
        break;
      }
      totalScore += tokenBest;
    }

    if (!allTokensMatched) continue;

    // Exact full-phrase boosts
    if (nameLower === trimmed || codeLower === trimmed) totalScore += 120;
    else if (nameLower.startsWith(trimmed) || codeLower.startsWith(trimmed)) totalScore += 65;
    else if (nameLower.includes(trimmed)) totalScore += 35;

    // Prefer active programme matches
    if (inActiveProgramme) totalScore += 45;

    matches.push({
      subject,
      branchName,
      branchCode,
      score: totalScore,
      inActiveProgramme,
    });
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.subject.name.localeCompare(b.subject.name);
  });

  // Deduplicate identical subject names inside the exact same branch/sem if needed
  return matches.slice(0, limit);
}

/**
 * Splits text into normal and highlighted segments matching the search query tokens.
 */
export function highlightSearchParts(text: string, query: string): { text: string; match: boolean }[] {
  const tokens = query
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter((t) => t.length >= 1);
  if (tokens.length === 0 || !text) return [{ text, match: false }];

  const regex = new RegExp(`(${tokens.join('|')})`, 'gi');
  const parts = text.split(regex);
  return parts
    .filter((p) => p.length > 0)
    .map((part) => ({
      text: part,
      match: tokens.some((tok) => new RegExp(`^${tok}$`, 'i').test(part)),
    }));
}
