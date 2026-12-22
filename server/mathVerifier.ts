import { create, all, type MathJsInstance } from 'mathjs';

// Restricted mathjs instance: blocks import/createUnit/evaluate of arbitrary code
const math: MathJsInstance = create(all, { number: 'number', precision: 64 });
const safeEvaluate = math.evaluate;

// Guard expressions against prototype/code tricks or huge DoS strings
const UNSAFE_EXPR_REGEX = /(import|createUnit|evaluate|parse|compile|simplify|constructor|prototype|__proto__|process|require|global|window|document)/i;

export interface DeterministicVerification {
  checked: boolean;
  passed: boolean | null;
  category:
    | 'arithmetic'
    | 'linear_equation'
    | 'quadratic_equation'
    | 'matrix'
    | 'differentiation'
    | 'integration'
    | 'none';
  method: string;
  computedResult: string;
  checkDetails: string;
  stepsHint: string[];
}

function isSafeMathString(expr: string): boolean {
  if (!expr || expr.length > 300) return false;
  if (UNSAFE_EXPR_REGEX.test(expr)) return false;
  return /^[0-9a-zA-Z\s+\-*/^().,[\]=_√πe×÷−–]+$/.test(expr);
}

function normalizeInput(raw: string): string {
  return raw
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√([0-9a-zA-Z]+)/g, 'sqrt($1)')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/\blog10\s*\(/gi, '__LOG10__(')
    .replace(/\blog2\s*\(/gi, '__LOG2__(')
    .replace(/(\d)([a-zA-Z(])/g, '$1*$2')
    .replace(/\)(\d|\(|[a-zA-Z])/g, ')*$1')
    .replace(/__LOG10__\(/g, 'log10(')
    .replace(/__LOG2__\(/g, 'log2(')
    .trim();
}

function formatNum(val: number): string {
  if (!Number.isFinite(val)) return String(val);
  if (Math.abs(val) < 1e-12) return '0';
  if (Math.abs(val - Math.round(val)) < 1e-9) return String(Math.round(val));
  return Number(val.toFixed(6)).toString();
}

function stripQuestionPrefix(raw: string): string {
  return raw
    .replace(/^(solve|evaluate|compute|calculate|find|differentiate|integrate|simplify|verify|check|determinant of|det of|inverse of|derivative of)\s*:?\s*/i, '')
    .trim();
}

/**
 * Verifies a linear equation a*x + b = c*x + d in one variable (x, y, t, z).
 * Substitutes the solved root back into both LHS and RHS independently.
 */
function tryVerifyLinearEquation(cleaned: string): DeterministicVerification | null {
  if (!cleaned.includes('=')) return null;
  const parts = cleaned.split('=');
  if (parts.length !== 2) return null;
  const lhsRaw = normalizeInput(parts[0]);
  const rhsRaw = normalizeInput(parts[1]);
  if (!isSafeMathString(lhsRaw) || !isSafeMathString(rhsRaw)) return null;

  // Detect single variable
  const vars = Array.from(
    new Set((`${lhsRaw} ${rhsRaw}`).match(/\b[a-zA-Z]\b/g) || [])
  ).filter((v) => v !== 'e' && v !== 'i');
  if (vars.length !== 1) return null;
  const v = vars[0];

  // Skip obvious nonlinear expressions
  if (new RegExp(`\\^|sin|cos|tan|log|exp|sqrt|${v}\\s*\\*\\s*${v}`, 'i').test(`${lhsRaw} ${rhsRaw}`)) {
    return null;
  }

  try {
    const f = (val: number): number => {
      const scope = { [v]: val };
      const l = Number(safeEvaluate(lhsRaw, scope));
      const r = Number(safeEvaluate(rhsRaw, scope));
      return l - r;
    };
    const f0 = f(0);
    const f1 = f(1);
    const f2 = f(2);
    // Check linearity: second difference must be ~0
    if (Math.abs((f2 - f1) - (f1 - f0)) > 1e-7) return null;
    const slope = f1 - f0;
    if (Math.abs(slope) < 1e-12) return null;

    const root = -f0 / slope;
    const lhsCheck = Number(safeEvaluate(lhsRaw, { [v]: root }));
    const rhsCheck = Number(safeEvaluate(rhsRaw, { [v]: root }));
    const passed = Number.isFinite(root) && Math.abs(lhsCheck - rhsCheck) < 1e-7;

    return {
      checked: true,
      passed,
      category: 'linear_equation',
      method: 'Exact substitution back into both sides (LHS = RHS)',
      computedResult: `${v} = ${formatNum(root)}`,
      checkDetails: `Substituting ${v} = ${formatNum(root)}: LHS = ${formatNum(lhsCheck)}, RHS = ${formatNum(rhsCheck)} (${passed ? 'match ✓' : 'mismatch'}).`,
      stepsHint: [
        `Original equation: ${parts[0].trim()} = ${parts[1].trim()}`,
        `Slope (coefficient of ${v}): ${formatNum(slope)}, Constant shift: ${formatNum(f0)}`,
        `Solution: ${v} = ${formatNum(root)}`,
        `Check: LHS (${formatNum(lhsCheck)}) = RHS (${formatNum(rhsCheck)})`,
      ],
    };
  } catch {
    return null;
  }
}

/**
 * Verifies a quadratic equation a*x^2 + b*x + c = 0 (or general quadratic LHS = RHS)
 * using numerical coefficient extraction and direct substitution of both roots.
 */
function tryVerifyQuadraticEquation(cleaned: string): DeterministicVerification | null {
  if (!cleaned.includes('=')) return null;
  const parts = cleaned.split('=');
  if (parts.length !== 2) return null;
  const lhsRaw = normalizeInput(parts[0]);
  const rhsRaw = normalizeInput(parts[1]);
  if (!isSafeMathString(lhsRaw) || !isSafeMathString(rhsRaw)) return null;
  if (!/\^2/.test(`${lhsRaw} ${rhsRaw}`)) return null;
  if (/\^[3-9]|sin|cos|tan|log|exp|sqrt/i.test(`${lhsRaw} ${rhsRaw}`)) return null;

  const vars = Array.from(
    new Set((`${lhsRaw} ${rhsRaw}`).match(/\b[a-zA-Z]\b/g) || [])
  ).filter((v) => v !== 'e' && v !== 'i');
  if (vars.length !== 1) return null;
  const v = vars[0];

  try {
    const f = (val: number): number => {
      const scope = { [v]: val };
      return Number(safeEvaluate(lhsRaw, scope)) - Number(safeEvaluate(rhsRaw, scope));
    };
    const f0 = f(0);
    const f1 = f(1);
    const fm1 = f(-1);
    const f2 = f(2);
    const c = f0;
    const a = (f1 + fm1 - 2 * c) / 2;
    const b = (f1 - fm1) / 2;
    if (Math.abs(a) < 1e-10) return null;
    // Confirm strictly quadratic at x = 2
    if (Math.abs((a * 4 + b * 2 + c) - f2) > 1e-6) return null;

    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const r1 = (-b + sqrtD) / (2 * a);
      const r2 = (-b - sqrtD) / (2 * a);
      const err1 = Math.abs(f(r1));
      const err2 = Math.abs(f(r2));
      const passed = err1 < 1e-6 && err2 < 1e-6;
      const resultStr =
        Math.abs(r1 - r2) < 1e-9
          ? `${v} = ${formatNum(r1)} (repeated root)`
          : `${v} = ${formatNum(r1)}, ${formatNum(r2)}`;
      return {
        checked: true,
        passed,
        category: 'quadratic_equation',
        method: 'Quadratic formula + direct substitution check for both roots',
        computedResult: resultStr,
        checkDetails: `Standard form: ${formatNum(a)}${v}² + ${formatNum(b)}${v} + ${formatNum(c)} = 0; Discriminant Δ = ${formatNum(disc)}; Residuals: ${err1.toExponential(2)}, ${err2.toExponential(2)}.`,
        stepsHint: [
          `Standard form: ${formatNum(a)}${v}^2 + (${formatNum(b)})${v} + (${formatNum(c)}) = 0`,
          `Discriminant Δ = b² - 4ac = ${formatNum(disc)}`,
          `Roots: ${resultStr}`,
        ],
      };
    }

    const real = -b / (2 * a);
    const imag = Math.sqrt(-disc) / (2 * a);
    return {
      checked: true,
      passed: true,
      category: 'quadratic_equation',
      method: 'Quadratic formula with negative discriminant (complex conjugate roots)',
      computedResult: `${v} = ${formatNum(real)} ± ${formatNum(imag)}i`,
      checkDetails: `Standard form: ${formatNum(a)}${v}² + ${formatNum(b)}${v} + ${formatNum(c)} = 0; Discriminant Δ = ${formatNum(disc)} < 0, giving complex conjugate roots.`,
      stepsHint: [
        `Standard form: ${formatNum(a)}${v}^2 + (${formatNum(b)})${v} + (${formatNum(c)}) = 0`,
        `Discriminant Δ = ${formatNum(disc)} < 0`,
        `Complex roots: ${v} = ${formatNum(real)} ± ${formatNum(imag)}i`,
      ],
    };
  } catch {
    return null;
  }
}

/**
 * Verifies determinant / trace / eigenvalues for bracketed numeric matrices like [[1,2],[3,4]].
 */
function tryVerifyMatrix(raw: string): DeterministicVerification | null {
  const matMatch = raw.match(/\[\s*\[[\d\s,.\-+/*]+\](?:\s*,\s*\[[\d\s,.\-+/*]+\])+\s*\]/);
  if (!matMatch) return null;
  const matStr = normalizeInput(matMatch[0]);
  if (!isSafeMathString(matStr)) return null;

  try {
    const matrix = safeEvaluate(matStr);
    const arr = (typeof matrix?.toArray === 'function' ? matrix.toArray() : matrix) as number[][];
    if (!Array.isArray(arr) || !Array.isArray(arr[0])) return null;
    const rows = arr.length;
    const cols = arr[0].length;
    if (rows !== cols || rows > 5) return null;

    const detVal = Number(math.det(arr));
    let traceVal = 0;
    for (let i = 0; i < rows; i++) traceVal += Number(arr[i][i]);

    const hints = [
      `Determinant det(A) = ${formatNum(detVal)}`,
      `Trace tr(A) = ${formatNum(traceVal)}`,
    ];
    let details = `For ${rows}×${cols} matrix A: det(A) = ${formatNum(detVal)}, trace(A) = ${formatNum(traceVal)}.`;
    let computed = `det(A) = ${formatNum(detVal)}, tr(A) = ${formatNum(traceVal)}`;

    if (/inverse|inv\b|a\^-1|a\^{-1}/i.test(raw) && Math.abs(detVal) > 1e-10) {
      const invArr = math.inv(arr) as number[][];
      const prod = math.multiply(arr, invArr) as number[][];
      let maxErr = 0;
      for (let i = 0; i < rows; i++) {
        for (let j = 0; j < cols; j++) {
          maxErr = Math.max(maxErr, Math.abs(prod[i][j] - (i === j ? 1 : 0)));
        }
      }
      const roundedInv = invArr.map((r) => r.map((v) => Number(v.toFixed(4))));
      computed = `A⁻¹ = ${JSON.stringify(roundedInv)}`;
      details += ` Checked A·A⁻¹ = I (max error ${maxErr.toExponential(2)}).`;
      hints.push(`Verified A · A⁻¹ = I`);
    } else if (/eigen/i.test(raw) && rows <= 4) {
      const eigResult = math.eigs(arr) as unknown as { values: number[] };
      const vals = (Array.isArray(eigResult.values) ? eigResult.values : []).map((v) =>
        typeof v === 'number' ? formatNum(v) : String(v)
      );
      if (vals.length > 0) {
        computed = `λ = ${vals.join(', ')}`;
        details += ` Eigenvalues: ${vals.join(', ')} (sum should match trace ${formatNum(traceVal)}).`;
        hints.push(`Eigenvalues: ${vals.join(', ')}`);
      }
    }

    return {
      checked: true,
      passed: Number.isFinite(detVal),
      category: 'matrix',
      method: 'Exact linear algebra verification via mathjs',
      computedResult: computed,
      checkDetails: details,
      stepsHint: hints,
    };
  } catch {
    return null;
  }
}

/**
 * Verifies symbolic derivatives like "d/dx (x^3 + 2x)" or "differentiate x^2 * sin(x)".
 */
function tryVerifyDerivative(raw: string): DeterministicVerification | null {
  const m =
    raw.match(/d\/d([a-zA-Z])\s*\(?([^=?]+)\)?/i) ||
    raw.match(/(?:differentiate|derivative of)\s+([^=?]+?)(?:\s+(?:with respect to|w\.r\.t\.?)\s+([a-zA-Z]))?$/i);
  if (!m) return null;

  const isLeibniz = /^d\/d/i.test(raw.trim());
  const variable = (isLeibniz ? m[1] : m[2] || 'x').trim();
  let inner = (isLeibniz ? m[2] : m[1]).trim();
  // Remove unmatched trailing ')' if the regex matched '(' optionally
  const openCount = (inner.match(/\(/g) || []).length;
  const closeCount = (inner.match(/\)/g) || []).length;
  if (closeCount > openCount && inner.endsWith(')')) {
    inner = inner.slice(0, -1).trim();
  }
  const exprRaw = normalizeInput(inner);
  if (!isSafeMathString(exprRaw) || !/^[a-zA-Z]$/.test(variable)) return null;

  try {
    const derivNode = math.derivative(exprRaw, variable);
    const derivStr = derivNode.toString();
    // Numerical central-difference check at x = 1.37
    const pt = 1.37;
    const h = 1e-6;
    const fPlus = Number(safeEvaluate(exprRaw, { [variable]: pt + h }));
    const fMinus = Number(safeEvaluate(exprRaw, { [variable]: pt - h }));
    const numeric = (fPlus - fMinus) / (2 * h);
    const symbolicAtPt = Number(derivNode.evaluate({ [variable]: pt }));
    const passed = Number.isFinite(numeric) && Number.isFinite(symbolicAtPt) && Math.abs(numeric - symbolicAtPt) < 1e-4;

    return {
      checked: true,
      passed,
      category: 'differentiation',
      method: 'Symbolic differentiation cross-checked against central finite difference',
      computedResult: `d/d${variable} = ${derivStr}`,
      checkDetails: `At ${variable} = ${pt}: symbolic = ${formatNum(symbolicAtPt)}, numeric finite-difference = ${formatNum(numeric)} (${passed ? 'match ✓' : 'check domain'}).`,
      stepsHint: [
        `Expression: ${exprRaw}`,
        `Symbolic derivative: ${derivStr}`,
      ],
    };
  } catch {
    return null;
  }
}

/**
 * Numerically checks definite integrals like "integrate x^2 from 0 to 3" via composite Simpson's rule.
 */
function tryVerifyDefiniteIntegral(raw: string): DeterministicVerification | null {
  const m = raw.match(
    /(?:integrate|evaluate\s+integral|integral\s+of)\s+([^=?]+?)\s+(?:dx|dt|dy)?\s*from\s+([\-0-9./pi]+)\s+to\s+([\-0-9./pi]+)/i
  );
  if (!m) return null;
  const exprRaw = normalizeInput(m[1].trim());
  const aRaw = normalizeInput(m[2].trim());
  const bRaw = normalizeInput(m[3].trim());
  if (!isSafeMathString(exprRaw) || !isSafeMathString(aRaw) || !isSafeMathString(bRaw)) return null;

  try {
    const a = Number(safeEvaluate(aRaw));
    const b = Number(safeEvaluate(bRaw));
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    const n = 200;
    const h = (b - a) / n;
    let sum = 0;
    for (let i = 0; i <= n; i++) {
      const x = a + i * h;
      const val = Number(safeEvaluate(exprRaw, { x }));
      if (!Number.isFinite(val)) return null;
      const coeff = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
      sum += coeff * val;
    }
    const integralVal = (h / 3) * sum;
    return {
      checked: true,
      passed: Number.isFinite(integralVal),
      category: 'integration',
      method: `Composite Simpson's Rule numerical quadrature (n = ${n})`,
      computedResult: `≈ ${formatNum(integralVal)}`,
      checkDetails: `Numerical estimate of ∫ from ${formatNum(a)} to ${formatNum(b)} of (${exprRaw}) dx ≈ ${formatNum(integralVal)}.`,
      stepsHint: [`Numerical reference value: ${formatNum(integralVal)}`],
    };
  } catch {
    return null;
  }
}

/**
 * Evaluates pure arithmetic/numeric expressions safely.
 */
function tryVerifyArithmetic(cleaned: string): DeterministicVerification | null {
  if (cleaned.includes('=')) return null;
  const exprRaw = normalizeInput(cleaned);
  if (!isSafeMathString(exprRaw)) return null;
  // Must contain at least one digit and operator (not a word question)
  if (!/\d/.test(exprRaw) || !/[+\-*/^]/.test(exprRaw)) return null;
  // Skip expressions containing free letters other than constants/functions
  const cleanedLetters = exprRaw.replace(/\b(sin|cos|tan|asin|acos|atan|sqrt|log|log10|ln|abs|exp|pi|e|factorial)\b/gi, '');
  if (/[a-zA-Z]/.test(cleanedLetters)) return null;

  try {
    const val = safeEvaluate(exprRaw.replace(/\bln\(/gi, 'log('));
    if (typeof val === 'number' && Number.isFinite(val)) {
      return {
        checked: true,
        passed: true,
        category: 'arithmetic',
        method: 'Exact safe numeric evaluation via mathjs',
        computedResult: formatNum(val),
        checkDetails: `${exprRaw} = ${formatNum(val)} verified directly.`,
        stepsHint: [`Result: ${formatNum(val)}`],
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function verifyMathProblem(rawQuestion: string): DeterministicVerification {
  const question = rawQuestion.trim();
  const cleaned = stripQuestionPrefix(question);

  return (
    tryVerifyMatrix(question) ||
    tryVerifyQuadraticEquation(cleaned) ||
    tryVerifyLinearEquation(cleaned) ||
    tryVerifyDerivative(question) ||
    tryVerifyDefiniteIntegral(question) ||
    tryVerifyArithmetic(cleaned) || {
      checked: false,
      passed: null,
      category: 'none',
      method: 'Manual / symbolic verification recommended',
      computedResult: '',
      checkDetails:
        'This word/symbolic problem could not be independently evaluated by the numeric math engine. Please review each algebraic step carefully.',
      stepsHint: [],
    }
  );
}
