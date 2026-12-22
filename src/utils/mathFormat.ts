/**
 * Safe, zero-dependency mathematics & Markdown normalizer and block parser for ALL ONE.
 *
 * Goals:
 * 1. Convert literal escaped newlines (\n, \r\n) and tabs (\t) into real whitespace
 *    WITHOUT corrupting LaTeX commands (\neq, \nabla, \notin, \nu, \text, \times, \theta, \rho, \right...).
 * 2. Keep matrices, equations, and row operations cleanly separated on their own display lines.
 * 3. Auto-wrap bare LaTeX matrix/cases/aligned environments missing $$ delimiters.
 * 4. Parse normalized text into a typed block + inline AST so MathText renders safe React nodes
 *    (zero raw HTML injection except KaTeX with trust: false).
 */

export type InlineSegment =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'code'; value: string }
  | { type: 'inline-math'; value: string };

export type MathBlock =
  | { type: 'display-math'; value: string }
  | { type: 'heading'; level: 1 | 2 | 3 | 4; value: string }
  | { type: 'list-item'; ordered: boolean; marker: string; value: string }
  | { type: 'paragraph'; value: string }
  | { type: 'hr' };

const LATEX_N_COMMANDS = new Set([
  'nabla', 'natural', 'ne', 'nearrow', 'neg', 'neq', 'newline', 'nexists',
  'ngeq', 'ngtr', 'ni', 'nleq', 'nless', 'nmid', 'noindent', 'nonumber',
  'normalsize', 'not', 'notin', 'notni', 'nparallel', 'nprec', 'nshortmid',
  'nshortparallel', 'nsim', 'nsubseteq', 'nsucc', 'nsupseteq',
  'ntriangleleft', 'ntrianglelefteq', 'ntriangleright', 'ntrianglerighteq',
  'nu', 'nvdash', 'nvDash', 'nVdash', 'nVDash', 'nwarrow', 'null',
]);

const LATEX_T_COMMANDS = new Set([
  'tag', 'tan', 'tanh', 'tau', 'tbinom', 'text', 'textbf', 'textit',
  'textrm', 'textsf', 'textsc', 'texttt', 'textup', 'tfrac', 'therefore',
  'theta', 'Theta', 'thickapprox', 'thicksim', 'tilde', 'times', 'tiny',
  'to', 'top', 'trace', 'triangle', 'triangleq', 'triangleleft',
  'trianglelefteq', 'triangleright', 'trianglerighteq', 'tfrac', 'tt', 'twoheadrightarrow',
]);

const LATEX_R_COMMANDS = new Set([
  'rangle', 'rbrace', 'rbrack', 'rceil', 'Re', 'ref', 'renew', 'renewcommand',
  'rfloor', 'rgroup', 'rho', 'right', 'rightarrow', 'Rightarrow',
  'rightharpoondown', 'rightharpoonup', 'rightleftharpoons', 'rightrightarrows',
  'rightsquigarrow', 'rm', 'rmfamily', 'rVert', 'rvert', 'rule',
]);

const STRUCTURED_SECTION_LABELS = new Set([
  'QUESTION',
  'GIVEN',
  'GIVEN INFORMATION',
  'GIVEN DATA',
  'WHAT WE NEED TO FIND',
  'REQUIRED',
  'TO FIND',
  'FORMULA',
  'FORMULA OR METHOD',
  'METHOD',
  'SUBSTITUTION',
  'STEP-BY-STEP SOLUTION',
  'SOLUTION',
  'STEPS',
  'ROW OPERATIONS',
  'FINAL ANSWER',
  'ANSWER',
  'VERIFICATION',
  'CHECK',
  'VERIFICATION CHECK',
  'EXPLANATION',
  'SIMPLE EXPLANATION',
  'EASY EXPLANATION',
  'DETAILED ANSWER',
  'CONCLUSION',
]);

const MATRIX_ENV_NAMES =
  'bmatrix|pmatrix|vmatrix|Bmatrix|Vmatrix|matrix|smallmatrix|cases|aligned|align\\*|align|gather\\*|gather|array';

const BARE_ENV_REGEX = new RegExp(
  `((?:\\[[A-Za-z0-9\\s|]+\\]|[A-Za-z][A-Za-z0-9'_]*(?:\\([^)]*\\))?|\\det\\([A-Za-z]\\)|\\|[A-Za-z]\\|)\\s*=\\s*)?\\\\begin\\{(${MATRIX_ENV_NAMES})\\}[\\s\\S]*?\\\\end\\{\\2\\}`,
  'g'
);

const MATH_TOKEN_SPLIT_REGEX =
  /(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s)\$)/g;

/**
 * Checks whether a single backslash escape like `\nfoo` is a real LaTeX command
 * or a literal escaped newline/tab/carriage-return emitted by an LLM.
 */
function isRealLatexCommand(rest: string, commandSet: Set<string>): boolean {
  const m = rest.match(/^([a-zA-Z]+)/);
  if (!m) return false;
  const word = m[1];
  if (commandSet.has(word)) return true;
  // Also allow prefixes when an exact command is immediately followed by `{` or `_` or `^` or non-letter
  // (already covered because word stops at non-letter).
  // Handle concatenated commands like `\neq1` (word is `neq`) -> covered.
  // Handle accidental `\nu_0` (word is `nu`) -> covered.
  // Handle `\nabla f` (word is `nabla`) -> covered.
  // Handle `\text{...}` (word is `text`) -> covered.
  return false;
}

/**
 * Converts literal escaped `\r\n`, `\n`, and `\t` into real newlines/spaces while preserving LaTeX commands.
 * Safe to run on BOTH backend (Node) and frontend (browser).
 */
export function cleanEscapedWhitespace(raw: string): string {
  if (!raw) return '';

  // First normalize actual CRLF / CR
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Protect inside LaTeX matrix/cases/aligned environments where `\\` is a row break
  // (e.g. `1 & 2 \\n & m` should NOT eat the `\n` as a literal newline).
  const envBlocks: string[] = [];
  const envProtectRegex = new RegExp(
    `\\\\begin\\{(${MATRIX_ENV_NAMES})\\}[\\s\\S]*?\\\\end\\{\\1\\}`,
    'g'
  );
  text = text.replace(envProtectRegex, (match) => {
    // Even inside a matrix, convert literal `\n` ONLY if preceded by a single odd backslash AND not followed by a LaTeX command
    // Actually inside matrices, AI sometimes emits `\\n` literally for a row break; replace `\r\n` and `\\n` safely only outside math envs.
    const idx = envBlocks.push(match) - 1;
    return `@@MATH_ENV_${idx}@@`;
  });

  // Replace literal `\\r\\n`, `\\n`, `\\t`, `\\r` carefully (single backslash + letter in JS string)
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '\\' && i + 1 < text.length) {
      const next = text[i + 1];

      // Handle escaped double-backslash followed by n/r/t (e.g. JSON double-escape artifact `\\n`)
      if (next === '\\' && i + 2 < text.length) {
        const after = text[i + 2];
        if (after === 'r' && text[i + 3] === '\\' && text[i + 4] === '\\' && text[i + 5] === 'n') {
          out += '\n';
          i += 6;
          continue;
        }
        if (after === 'n') {
          const rest = text.slice(i + 2);
          if (!isRealLatexCommand(rest, LATEX_N_COMMANDS)) {
            out += '\n';
            i += 3;
            continue;
          }
        }
        if (after === 't') {
          const rest = text.slice(i + 2);
          if (!isRealLatexCommand(rest, LATEX_T_COMMANDS)) {
            out += ' ';
            i += 3;
            continue;
          }
        }
        // Preserve normal `\\` (e.g., LaTeX line break)
        out += '\\\\';
        i += 2;
        continue;
      }

      if (next === 'r') {
        if (text[i + 2] === '\\' && text[i + 3] === 'n') {
          out += '\n';
          i += 4;
          continue;
        }
        const rest = text.slice(i + 1);
        if (!isRealLatexCommand(rest, LATEX_R_COMMANDS)) {
          // Only turn standalone `\r` into newline when not a LaTeX command
          out += '\n';
          i += 2;
          continue;
        }
      }

      if (next === 'n') {
        const rest = text.slice(i + 1);
        if (!isRealLatexCommand(rest, LATEX_N_COMMANDS)) {
          out += '\n';
          i += 2;
          continue;
        }
      }

      if (next === 't') {
        const rest = text.slice(i + 1);
        if (!isRealLatexCommand(rest, LATEX_T_COMMANDS)) {
          out += ' ';
          i += 2;
          continue;
        }
      }
    }

    out += text[i];
    i += 1;
  }

  // Restore protected matrix/cases/aligned environments
  out = out.replace(/@@MATH_ENV_(\d+)@@/g, (_, idxStr) => envBlocks[Number(idxStr)] || '');

  return out;
}

/**
 * Normalizes matrix environments, display math blocks, row operations, and whitespace
 * so every matrix and equation renders cleanly on its own centered line.
 */
export function normalizeMathMarkdown(raw: string): string {
  if (!raw) return '';

  let text = cleanEscapedWhitespace(raw);

  // Convert \[ ... \] and \( ... \) tokens cleanly while auto-wrapping bare environments outside math tokens
  const protectedTokens: string[] = [];
  const stash = (token: string): string => {
    const idx = protectedTokens.push(token) - 1;
    return `@@MTOK_${idx}@@`;
  };

  // First stash existing valid delimited math expressions
  text = text.replace(MATH_TOKEN_SPLIT_REGEX, (match) => {
    if (match.startsWith('$$') && match.endsWith('$$')) {
      const inner = match.slice(2, -2).trim();
      return `\n\n${stash(`$$\n${inner}\n$$`)}\n\n`;
    }
    if (match.startsWith('\\[') && match.endsWith('\\]')) {
      const inner = match.slice(2, -2).trim();
      return `\n\n${stash(`$$\n${inner}\n$$`)}\n\n`;
    }
    if (match.startsWith('\\(') && match.endsWith('\\)')) {
      const inner = match.slice(2, -2).trim();
      // Upgrade matrix/cases environments mistakenly wrapped in \( ... \) to display math
      if (/\\begin\{(bmatrix|pmatrix|vmatrix|Bmatrix|Vmatrix|matrix|cases|aligned|array)\}/.test(inner)) {
        return `\n\n${stash(`$$\n${inner}\n$$`)}\n\n`;
      }
      return stash(`$${inner}$`);
    }
    if (match.startsWith('$') && match.endsWith('$')) {
      const inner = match.slice(1, -1).trim();
      // Upgrade matrix/cases environments mistakenly wrapped in single $ ... $ to display math
      if (/\\begin\{(bmatrix|pmatrix|vmatrix|Bmatrix|Vmatrix|matrix|cases|aligned|array)\}/.test(inner)) {
        return `\n\n${stash(`$$\n${inner}\n$$`)}\n\n`;
      }
      return stash(match);
    }
    return match;
  });

  // Auto-wrap bare \begin{bmatrix}...\end{bmatrix} (and similar) that lacked delimiters
  text = text.replace(BARE_ENV_REGEX, (match) => {
    return `\n\n${stash(`$$\n${match.trim()}\n$$`)}\n\n`;
  });

  // Separate chained row operations on the same line when outside math tokens
  // e.g. "Apply row operations: R_2 -> R_2 - 2R_1, R_3 -> R_3 - R_1"
  // or "$$R_2 \to ...$$, $$R_3 \to ...$$" (handled naturally by display block newlines above)
  text = text.replace(
    /(R_?\d\s*(?:\\rightarrow|\\to|->|→)\s*[^,;\n]+?)\s*[,;]\s*(?=(?:R_?\d\s*(?:\\rightarrow|\\to|->|→)|R_?\d\s*(?:\\leftrightarrow|<->|↔)))/g,
    '$1\n'
  );
  // Also handle inline swap + replace e.g. "R_1 <-> R_2, R_2 -> R_2 - R_1"
  text = text.replace(
    /(R_?\d\s*(?:\\leftrightarrow|<->|↔)\s*R_?\d)\s*[,;]\s*(?=R_?\d)/g,
    '$1\n'
  );

  // Separate multiple inline row-op math placeholders separated by comma/semicolon/"and"
  // ONLY when the placeholder is an inline row operation containing R_... \to / \rightarrow
  text = text.replace(
    /(@@MTOK_(\d+)@@)\s*(?:,|;|\band\b)\s*(?=@@MTOK_(\d+)@@)/gi,
    (full, tokA, idxAStr, idxBStr) => {
      const a = protectedTokens[Number(idxAStr)] || '';
      const b = protectedTokens[Number(idxBStr)] || '';
      const isRowOp = (s: string) => /R_?\{?\d\}?\s*(?:\\rightarrow|\\to|\\leftrightarrow|->|<->|→|↔)/.test(s);
      if (isRowOp(a) && isRowOp(b)) {
        return `${tokA}\n`;
      }
      return full;
    }
  );

  // Also ensure a row-op line followed directly by a matrix placeholder sits on its own line
  text = text.replace(
    /(@@MTOK_(\d+)@@)\s+(?=@@MTOK_(\d+)@@)/g,
    (full, tokA, idxAStr, idxBStr) => {
      const a = protectedTokens[Number(idxAStr)] || '';
      const b = protectedTokens[Number(idxBStr)] || '';
      if (b.startsWith('$$') || a.startsWith('$$')) {
        return `${tokA}\n\n`;
      }
      return full;
    }
  );

  // Restore protected math tokens
  text = text.replace(/@@MTOK_(\d+)@@/g, (_, idxStr) => protectedTokens[Number(idxStr)] || '');

  // Ensure display math blocks never share a line with prose
  text = text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

/**
 * Checks if a trimmed line is a standalone structured section heading like "STEP-BY-STEP SOLUTION:" or "**FINAL ANSWER**".
 */
function matchStructuredSectionHeading(line: string): string | null {
  const cleaned = line
    .replace(/^\*\*|\*\*$/g, '')
    .replace(/:$/, '')
    .trim();
  if (!cleaned) return null;
  if (cleaned === cleaned.toUpperCase() && STRUCTURED_SECTION_LABELS.has(cleaned)) {
    return cleaned;
  }
  const stepMatch = line.match(/^\*{0,2}(Step\s+\d+\s*[:\-–].*?)\*{0,2}$/i);
  if (stepMatch && line.length <= 120) {
    return stepMatch[1].trim();
  }
  return null;
}

/**
 * Parses normalized math markdown into typed blocks so React renders safe nodes with no XSS risk.
 */
export function parseMathBlocks(raw: string): MathBlock[] {
  const normalized = normalizeMathMarkdown(raw);
  if (!normalized) return [];

  const blocks: MathBlock[] = [];
  const mathPlaceholders: string[] = [];

  // Pull out display math blocks (`$$...$$`) first so multiline matrices are NEVER split on `\n`!
  const withPlaceholders = normalized.replace(/\$\$([\s\S]*?)\$\$/g, (_, inner) => {
    const idx = mathPlaceholders.push(String(inner).trim()) - 1;
    return `\n\n@@DISPLAY_MATH_${idx}@@\n\n`;
  });

  const chunks = withPlaceholders.split(/\n{2,}/);

  for (const chunk of chunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;

    // Split chunk line-by-line so headings, display math, lists, and paragraphs stay separate
    const lines = trimmed.split('\n');
    let paragraphBuffer: string[] = [];

    const flushParagraph = () => {
      if (paragraphBuffer.length === 0) return;
      const value = paragraphBuffer.join('\n').trim();
      if (value) blocks.push({ type: 'paragraph', value });
      paragraphBuffer = [];
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        flushParagraph();
        continue;
      }

      const displayMatch = line.match(/^@@DISPLAY_MATH_(\d+)@@$/);
      if (displayMatch) {
        flushParagraph();
        const latex = mathPlaceholders[Number(displayMatch[1])] ?? '';
        if (latex) blocks.push({ type: 'display-math', value: latex });
        continue;
      }

      // Horizontal rule
      if (/^[-*_]{3,}$/.test(line)) {
        flushParagraph();
        blocks.push({ type: 'hr' });
        continue;
      }

      // Markdown heading (# .. ####)
      const mdHeading = line.match(/^(#{1,4})\s+(.+)$/);
      if (mdHeading) {
        flushParagraph();
        const level = Math.min(4, Math.max(1, mdHeading[1].length)) as 1 | 2 | 3 | 4;
        blocks.push({ type: 'heading', level, value: mdHeading[2].trim() });
        continue;
      }

      // Structured section label (e.g. QUESTION, GIVEN INFORMATION, FINAL ANSWER, Step 1: ...)
      const secHeading = matchStructuredSectionHeading(line);
      if (secHeading) {
        flushParagraph();
        blocks.push({ type: 'heading', level: 4, value: secHeading });
        continue;
      }

      // Unordered list item (- item, * item, • item)
      const ulMatch = line.match(/^[-*•]\s+(.+)$/);
      if (ulMatch) {
        flushParagraph();
        blocks.push({ type: 'list-item', ordered: false, marker: '•', value: ulMatch[1].trim() });
        continue;
      }

      // Ordered list item (1. item or 1) item)
      const olMatch = line.match(/^(\d+[\.\)])\s+(.+)$/);
      if (olMatch) {
        flushParagraph();
        blocks.push({ type: 'list-item', ordered: true, marker: olMatch[1], value: olMatch[2].trim() });
        continue;
      }

      // If line contains an embedded display math placeholder, split around it cleanly
      if (line.includes('@@DISPLAY_MATH_')) {
        const parts = line.split(/(@@DISPLAY_MATH_\d+@@)/g);
        for (const p of parts) {
          const pm = p.trim();
          if (!pm) continue;
          const dm = pm.match(/^@@DISPLAY_MATH_(\d+)@@$/);
          if (dm) {
            flushParagraph();
            const latex = mathPlaceholders[Number(dm[1])] ?? '';
            if (latex) blocks.push({ type: 'display-math', value: latex });
          } else {
            paragraphBuffer.push(pm);
          }
        }
        continue;
      }

      paragraphBuffer.push(line);
    }

    flushParagraph();
  }

  return blocks;
}

const INLINE_TOKEN_REGEX =
  /(\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s)\$|`[^`\n]+`|\*\*[^*\n]+\*\*)/g;

/**
 * Parses inline math (`$...$`), bold (`**...**`), and inline code (`` `...` ``) safely.
 */
export function parseInlineSegments(text: string): InlineSegment[] {
  if (!text) return [];
  const segments: InlineSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_TOKEN_REGEX)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, start) });
    }
    const token = match[0];
    if (token.startsWith('$') && token.endsWith('$') && token.length > 2) {
      segments.push({ type: 'inline-math', value: token.slice(1, -1).trim() });
    } else if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      segments.push({ type: 'bold', value: token.slice(2, -2) });
    } else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      segments.push({ type: 'code', value: token.slice(1, -1) });
    } else {
      segments.push({ type: 'text', value: token });
    }
    lastIndex = start + token.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return segments;
}

/**
 * Ensures standalone LaTeX strings passed into solver fields (e.g. `formulaLatex`, `answerLatex`)
 * have no literal escaped newlines and display cleanly even when delimiters are missing.
 */
export function sanitizeMathField(raw: string): string {
  if (!raw) return '';
  return cleanEscapedWhitespace(raw).trim();
}
