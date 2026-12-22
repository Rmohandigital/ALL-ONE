import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import katex from 'katex';
import {
  cleanEscapedWhitespace,
  normalizeMathMarkdown,
  parseInlineSegments,
  parseMathBlocks,
} from './mathFormat.ts';

function assertNoLiteralEscapedNewline(output: string) {
  // No literal backslash followed by n outside real LaTeX commands
  assert.equal(/\\n(?!(?:eq|abla|otin|u\b|u_|atural|ormalsize|eg\b|i\b|exists|leq|geq|mid|parallel|sim|ewline))/i.test(output), false, `Found literal \\n in: ${output}`);
}

function assertKatexRendersCleanly(latex: string, displayMode: boolean) {
  const html = katex.renderToString(latex, {
    displayMode,
    throwOnError: true,
    trust: false,
    strict: 'ignore',
  });
  assert.ok(html.includes('katex'), `Expected valid KaTeX output for: ${latex}`);
}

describe('mathFormat — literal escaped whitespace handling', () => {
  it('converts literal \\n and \\r\\n into real newlines while preserving LaTeX commands', () => {
    const raw =
      'Step 1: Given $x \\neq 0$ and $\\nabla f(x)$ with $a \\notin B$ and $\\nu = 2$.\\nStep 2: Multiply $\\text{area} = 3 \\times 4$ with $\\theta = \\frac{\\pi}{2}$.\\r\\nFINAL ANSWER: $12$';
    const cleaned = cleanEscapedWhitespace(raw);

    assert.ok(cleaned.includes('\\neq 0'), 'must preserve \\neq');
    assert.ok(cleaned.includes('\\nabla f'), 'must preserve \\nabla');
    assert.ok(cleaned.includes('\\notin B'), 'must preserve \\notin');
    assert.ok(cleaned.includes('\\nu = 2'), 'must preserve \\nu');
    assert.ok(cleaned.includes('\\text{area}'), 'must preserve \\text');
    assert.ok(cleaned.includes('\\times 4'), 'must preserve \\times');
    assert.ok(cleaned.includes('\\theta'), 'must preserve \\theta');
    assert.ok(cleaned.includes('\nStep 2:'), 'must convert literal \\n to newline');
    assert.ok(cleaned.includes('\nFINAL ANSWER:'), 'must convert literal \\r\\n to newline');
    assertNoLiteralEscapedNewline(cleaned);
  });

  it('converts double-escaped \\\\n from JSON responses outside matrix environments', () => {
    const raw = 'QUESTION\\\\nFind the rank.\\\\nSTEP-BY-STEP SOLUTION\\\\nCompute row echelon form.';
    const cleaned = cleanEscapedWhitespace(raw);
    assert.equal(cleaned, 'QUESTION\nFind the rank.\nSTEP-BY-STEP SOLUTION\nCompute row echelon form.');
  });
});

describe('mathFormat — all 6 required mathematical test cases', () => {
  it('1. Matrix rank problem with row operations renders matrices and ops on separate lines', () => {
    const input =
      'QUESTION\\nFind the rank of the matrix.\\n' +
      'A = \\begin{bmatrix} 1 & 2 & 3 \\\\ 2 & 4 & 6 \\\\ 1 & 1 & 0 \\end{bmatrix}\\n' +
      'STEP-BY-STEP SOLUTION\\nApply row operations:\\n' +
      '$R_2 \\rightarrow R_2 - 2R_1$, $R_3 \\rightarrow R_3 - R_1$\\n' +
      '$$\\begin{bmatrix} 1 & 2 & 3 \\\\ 0 & 0 & 0 \\\\ 0 & -1 & -3 \\end{bmatrix}$$\\n' +
      'FINAL ANSWER\\n$\\operatorname{rank}(A) = 2$';

    const normalized = normalizeMathMarkdown(input);
    assertNoLiteralEscapedNewline(normalized);

    const blocks = parseMathBlocks(input);
    const displayBlocks = blocks.filter((b) => b.type === 'display-math');
    assert.equal(displayBlocks.length, 2, 'should have 2 separate display matrix blocks');

    for (const dm of displayBlocks) {
      assertKatexRendersCleanly(dm.value, true);
    }

    // Verify row operations were split onto separate lines rather than jammed together
    const opParagraph = blocks.find((b) => b.type === 'paragraph' && b.value.includes('R_2'));
    assert.ok(opParagraph && opParagraph.type === 'paragraph');
    assert.ok(opParagraph.value.includes('\n'), 'chained row operations should be on separate lines');

    // Verify headings are structured
    const headings = blocks.filter((b) => b.type === 'heading').map((b) => b.value);
    assert.deepEqual(headings, ['QUESTION', 'STEP-BY-STEP SOLUTION', 'FINAL ANSWER']);
  });

  it('2. Gaussian elimination separates augmented matrices and steps', () => {
    const input =
      '### Given System\n$$\\begin{bmatrix} 1 & 1 & 1 & | & 6 \\\\ 0 & 2 & 5 & | & -4 \\\\ 2 & 5 & -1 & | & 27 \\end{bmatrix}$$\n' +
      'Perform $R_3 \\rightarrow R_3 - 2R_1$:\n' +
      '\\[\\begin{bmatrix} 1 & 1 & 1 & | & 6 \\\\ 0 & 2 & 5 & | & -4 \\\\ 0 & 3 & -3 & | & 15 \\end{bmatrix}\\]';

    const blocks = parseMathBlocks(input);
    const displayBlocks = blocks.filter((b) => b.type === 'display-math');
    assert.equal(displayBlocks.length, 2);
    for (const dm of displayBlocks) {
      assertKatexRendersCleanly(dm.value, true);
    }
  });

  it('3. Gauss-Jordan method preserves row-reduced echelon form matrices cleanly', () => {
    const input =
      '**FORMULA OR METHOD**\nGauss-Jordan reduction to $[I | A^{-1}]$.\n\n' +
      '$$\\begin{bmatrix} 1 & 0 & 0 \\\\ 0 & 1 & 0 \\\\ 0 & 0 & 1 \\end{bmatrix}$$\n\n' +
      '**VERIFICATION**\n$A A^{-1} = I$';
    const blocks = parseMathBlocks(input);
    const headings = blocks.filter((b) => b.type === 'heading').map((b) => b.value);
    assert.deepEqual(headings, ['FORMULA OR METHOD', 'VERIFICATION']);
    const dm = blocks.find((b) => b.type === 'display-math');
    assert.ok(dm && dm.type === 'display-math');
    assertKatexRendersCleanly(dm.value, true);
  });

  it('4. 2x2 system of linear equations renders fractions and solution clearly', () => {
    const input =
      'QUESTION\\nSolve $2x + 3y = 12$ and $x - y = 1$.\\n' +
      'STEP-BY-STEP SOLUTION\\n' +
      '1. From equation (2): $x = y + 1$.\\n' +
      '2. Substitute into (1): $2(y + 1) + 3y = 12 \\Rightarrow 5y = 10 \\Rightarrow y = 2$.\\n' +
      '3. Thus $x = 3$.\\n' +
      'FINAL ANSWER\\n$$(x, y) = (3, 2)$$';
    const blocks = parseMathBlocks(input);
    assert.equal(blocks.filter((b) => b.type === 'list-item').length, 3);
    const dm = blocks.find((b) => b.type === 'display-math');
    assert.ok(dm && dm.type === 'display-math');
    assertKatexRendersCleanly(dm.value, true);
  });

  it('5. Differentiation renders powers, fractions, and final derivative cleanly', () => {
    const input =
      'Find $\\frac{d}{dx}\\left(x^3 + \\frac{1}{\\sqrt{x}}\\right)$.\n\n' +
      '$$\\frac{d}{dx}\\left(x^3 + x^{-1/2}\\right) = 3x^2 - \\frac{1}{2}x^{-3/2}$$';
    const blocks = parseMathBlocks(input);
    const dm = blocks.find((b) => b.type === 'display-math');
    assert.ok(dm && dm.type === 'display-math');
    assertKatexRendersCleanly(dm.value, true);
    const inlineSegs = parseInlineSegments('Find $\\frac{d}{dx}(x^3)$ here.');
    assert.equal(inlineSegs[1]?.type, 'inline-math');
    assertKatexRendersCleanly(inlineSegs[1].value, false);
  });

  it('6. Integration renders limits, differentials, and constant of integration cleanly', () => {
    const input =
      '$$\\int_{0}^{2} (3x^2 + 2x)\\,dx = \\left[x^3 + x^2\\right]_{0}^{2} = (8 + 4) - 0 = 12$$';
    const blocks = parseMathBlocks(input);
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0]?.type, 'display-math');
    assertKatexRendersCleanly(blocks[0].value, true);
  });
});

describe('mathFormat — resilience & inline markdown safety', () => {
  it('handles malformed or unclosed LaTeX gracefully without throwing', () => {
    const malformed = 'Incomplete equation $$\\frac{1}{2 + \\begin{bmatrix} 1 & 2 and regular text **bold**';
    const blocks = parseMathBlocks(malformed);
    assert.ok(blocks.length >= 1);
    // KaTeX with throwOnError: false must not throw
    assert.doesNotThrow(() => katex.renderToString('\\frac{1}{', { throwOnError: false, trust: false }));
  });

  it('parses inline bold, code, and math tokens safely without raw HTML', () => {
    const segs = parseInlineSegments('**Formula:** use `det(A)` where $A \\neq 0$ and <script>alert(1)</script>');
    assert.equal(segs[0]?.type, 'bold');
    assert.equal(segs[0]?.value, 'Formula:');
    assert.ok(segs.some((s) => s.type === 'code' && s.value === 'det(A)'));
    assert.ok(segs.some((s) => s.type === 'inline-math' && s.value === 'A \\neq 0'));
    // Untrusted HTML stays plain text node
    assert.ok(segs.some((s) => s.type === 'text' && s.value.includes('<script>')));
  });
});
