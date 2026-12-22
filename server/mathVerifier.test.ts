import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyMathProblem } from './mathVerifier.ts';

test('1. Linear equation: verifies 2x + 5 = 15 with exact substitution', () => {
  const res = verifyMathProblem('Solve 2x + 5 = 15');
  assert.equal(res.checked, true);
  assert.equal(res.passed, true);
  assert.equal(res.category, 'linear_equation');
  assert.equal(res.computedResult, 'x = 5');
});

test('2. Quadratic equation (real roots): verifies x^2 - 5x + 6 = 0', () => {
  const res = verifyMathProblem('Solve x^2 - 5x + 6 = 0');
  assert.equal(res.checked, true);
  assert.equal(res.passed, true);
  assert.equal(res.category, 'quadratic_equation');
  assert.match(res.computedResult, /3/);
  assert.match(res.computedResult, /2/);
});

test('2b. Quadratic equation (complex conjugate roots): verifies x^2 + 4 = 0', () => {
  const res = verifyMathProblem('Solve x^2 + 4 = 0');
  assert.equal(res.checked, true);
  assert.equal(res.passed, true);
  assert.equal(res.category, 'quadratic_equation');
  assert.match(res.computedResult, /2i/);
});

test('3. Matrix determinant, trace, inverse, and eigenvalues', () => {
  const detRes = verifyMathProblem('Find determinant of [[1, 2], [3, 4]]');
  assert.equal(detRes.checked, true);
  assert.equal(detRes.passed, true);
  assert.equal(detRes.category, 'matrix');
  assert.match(detRes.computedResult, /det\(A\) = -2/);
  assert.match(detRes.computedResult, /tr\(A\) = 5/);

  const invRes = verifyMathProblem('Find inverse of [[4, 7], [2, 6]]');
  assert.equal(invRes.checked, true);
  assert.equal(invRes.passed, true);
  assert.match(invRes.checkDetails, /A·A⁻¹ = I/);

  const eigRes = verifyMathProblem('Find eigenvalues of [[2, 1], [1, 2]]');
  assert.equal(eigRes.checked, true);
  assert.equal(eigRes.passed, true);
  assert.match(eigRes.computedResult, /3/);
  assert.match(eigRes.computedResult, /1/);
});

test('4. Differentiation: symbolic derivative cross-checked with finite difference', () => {
  const res = verifyMathProblem('d/dx (x^3 + 2x)');
  assert.equal(res.checked, true);
  assert.equal(res.passed, true);
  assert.equal(res.category, 'differentiation');
  assert.match(res.computedResult, /3\s*\*\s*x\s*\^\s*2|x\^2/);
});

test('5. Integration: definite integral verified via Simpson rule', () => {
  const res = verifyMathProblem('integrate x^2 from 0 to 3');
  assert.equal(res.checked, true);
  assert.equal(res.passed, true);
  assert.equal(res.category, 'integration');
  assert.match(res.computedResult, /9/);
});

test('6. Differential equation word problem honestly returns unchecked', () => {
  const res = verifyMathProblem("Solve dy/dx + 2y = e^(-x) with y(0) = 1");
  assert.equal(res.checked, false);
  assert.equal(res.passed, null);
  assert.equal(res.category, 'none');
});

test('7. Probability word problem honestly returns unchecked', () => {
  const res = verifyMathProblem('Two fair dice are thrown. Find the probability that the sum is 8.');
  assert.equal(res.checked, false);
  assert.equal(res.passed, null);
});

test('8. Statistics arithmetic expression evaluates accurately', () => {
  const meanRes = verifyMathProblem('(4 + 8 + 6 + 5 + 3 + 4) / 6');
  assert.equal(meanRes.checked, true);
  assert.equal(meanRes.passed, true);
  assert.equal(meanRes.category, 'arithmetic');
  assert.equal(meanRes.computedResult, '5');
});

test('9. Trigonometric numeric identity check evaluates accurately', () => {
  const res = verifyMathProblem('(sin(0.5)^2 + cos(0.5)^2)');
  assert.equal(res.checked, true);
  assert.equal(res.passed, true);
  assert.equal(res.computedResult, '1');
});

test('10. Multi-step engineering math expression evaluates safely', () => {
  const res = verifyMathProblem('sqrt(3^2 + 4^2) * 2 + log10(1000)');
  assert.equal(res.checked, true);
  assert.equal(res.passed, true);
  assert.equal(res.computedResult, '13');
});

test('Security guard rejects unsafe expressions containing code/prototype keywords', () => {
  const attempts = [
    'import("fs")',
    'process.exit(1)',
    'constructor.prototype',
    '__proto__.polluted',
    'evaluate("1+1")',
  ];
  for (const expr of attempts) {
    const res = verifyMathProblem(expr);
    assert.equal(res.checked, false);
    assert.equal(res.passed, null);
  }
});
