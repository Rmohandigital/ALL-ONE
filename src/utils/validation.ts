export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export const FIELD_LIMITS = {
  id: 128,
  displayName: 100,
  email: 254,
  photoURL: 2000,
  branchName: 140,
  branchCode: 30,
  branchDescription: 600,
  subjectName: 180,
  subjectCode: 40,
  regulation: 40,
  subjectDescription: 1500,
  semesterLabel: 40,
  unitTitle: 200,
  syllabusSummary: 3000,
  topicTitle: 220,
  topicContent: 6000,
  materialTitle: 200,
  materialDescription: 1000,
  url: 2000,
  storagePath: 500,
  paperTitle: 200,
  examYear: 20,
  questionText: 1500,
  answerHint: 3000,
} as const;

export function assertValidId(value: string, label: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > FIELD_LIMITS.id || !ID_PATTERN.test(trimmed)) {
    throw new Error(`${label} must be 1-${FIELD_LIMITS.id} alphanumeric, hyphen, or underscore characters.`);
  }
  return trimmed;
}

export function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Please enter your email address.';
  if (trimmed.length > FIELD_LIMITS.email) return 'Email address is too long.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return 'Please enter a valid email address.';
  return null;
}

export function validatePassword(password: string, isSignUp: boolean): string | null {
  if (!password) return 'Please enter your password.';
  if (isSignUp && password.length < 6) return 'Password must be at least 6 characters long.';
  return null;
}

export function validateDisplayName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Please enter your full name.';
  if (trimmed.length > FIELD_LIMITS.displayName) return `Name must be ${FIELD_LIMITS.displayName} characters or fewer.`;
  return null;
}
