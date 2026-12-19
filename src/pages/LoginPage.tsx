import { useState, type FormEvent } from 'react';
import { BookOpen, Eye, EyeOff, GraduationCap, ShieldCheck, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import {
  formatAuthError,
  sendPasswordReset,
  signInWithEmail,
  signInWithGooglePopup,
  signUpWithEmail,
} from '../firebase/auth';
import { validateDisplayName, validateEmail, validatePassword } from '../utils/validation';
import type { UserProfile } from '../types/academic';

type AuthMode = 'signin' | 'signup' | 'forgot';

interface LoginPageProps {
  onAuthenticated: (profile: UserProfile, notice?: string) => void;
  externalError?: string;
}

export function LoginPage({ onAuthenticated, externalError = '' }: LoginPageProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg('');
    setInfoMsg('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const emailErr = validateEmail(email);
    if (emailErr) {
      setErrorMsg(emailErr);
      return;
    }

    if (mode === 'forgot') {
      setSubmitting(true);
      try {
        await sendPasswordReset(email);
        setInfoMsg(
          'Password reset email sent. Check your inbox (and spam folder) for instructions to set a new password.'
        );
      } catch (err) {
        setErrorMsg(formatAuthError(err));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'signup') {
      const nameErr = validateDisplayName(fullName);
      if (nameErr) {
        setErrorMsg(nameErr);
        return;
      }
    }

    const passErr = validatePassword(password, mode === 'signup');
    if (passErr) {
      setErrorMsg(passErr);
      return;
    }

    if (mode === 'signup' && password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const profile = await signInWithEmail(email, password);
        onAuthenticated(profile);
      } else {
        const { profile, verificationSent } = await signUpWithEmail(fullName, email, password);
        onAuthenticated(
          profile,
          verificationSent
            ? 'Account created. We sent a verification link to your email address.'
            : 'Account created successfully.'
        );
      }
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setGoogleSubmitting(true);
    try {
      const profile = await signInWithGooglePopup();
      onAuthenticated(profile);
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const busy = submitting || googleSubmitting;

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 grid lg:grid-cols-12">
      {/* Left: Auth Form Panel */}
      <main className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-12 bg-white dark:bg-slate-950">
        <div>
          <BrandLogo size="md" />
        </div>

        <div className="w-full max-w-md mx-auto my-6 lg:my-8">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.01em] text-slate-900 dark:text-slate-100">
            {mode === 'signin' && 'Sign in to ALL ONE'}
            {mode === 'signup' && 'Create your student account'}
            {mode === 'forgot' && 'Reset your password'}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {mode === 'signin' &&
              'Access your B.Tech (JNTUH R25) or Degree syllabus, bookmarks, and learning progress.'}
            {mode === 'signup' &&
              'Register with your email to save bookmarks and track unit progress across sessions.'}
            {mode === 'forgot' &&
              'Enter your registered email address and we will send you a password reset link.'}
          </p>

          {(errorMsg || externalError) && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 text-sm text-slate-900 dark:text-slate-100"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 text-blue-600 shrink-0" />
              <span>{errorMsg || externalError}</span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3 text-sm text-slate-900 dark:text-slate-100"
            >
              <CheckCircle2 className="w-4 h-4 mt-0.5 text-blue-600 shrink-0" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  disabled={busy}
                  required
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                disabled={busy}
                required
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 whitespace-nowrap"
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 pr-11 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    disabled={busy}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Confirm password
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  disabled={busy}
                  required
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium transition-colors whitespace-nowrap min-h-[44px]"
            >
              {submitting
                ? mode === 'signin'
                  ? 'Signing in...'
                  : mode === 'signup'
                    ? 'Creating account...'
                    : 'Sending reset link...'
                : mode === 'signin'
                  ? 'Sign In'
                  : mode === 'signup'
                    ? 'Create Account'
                    : 'Send Reset Link'}
            </button>
          </form>

          {mode !== 'forgot' && (
            <>
              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs text-slate-500 dark:text-slate-400">or</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={busy}
                className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-medium transition-colors whitespace-nowrap min-h-[44px]"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#2563EB"
                    d="M21.8 12.23c0-.72-.06-1.41-.18-2.07H12v3.92h5.5a4.7 4.7 0 0 1-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5Z"
                  />
                  <path
                    fill="#334155"
                    d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.98-3.46.98-2.66 0-4.91-1.8-5.72-4.21H2.87v2.64A10 10 0 0 0 12 22Z"
                  />
                  <path
                    fill="#64748B"
                    d="M6.28 13.74a6 6 0 0 1 0-3.48V7.62H2.87a10 10 0 0 0 0 8.76l3.41-2.64Z"
                  />
                  <path
                    fill="#1E40AF"
                    d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.07 2.99 14.76 2 12 2a10 10 0 0 0-9.13 5.62l3.41 2.64C7.09 7.85 9.34 6.05 12 6.05Z"
                  />
                </svg>
                <span>{googleSubmitting ? 'Connecting to Google...' : 'Continue with Google'}</span>
              </button>
            </>
          )}

          <div className="mt-6 text-sm text-center text-slate-600 dark:text-slate-400">
            {mode === 'signin' && (
              <>
                New to ALL ONE?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                >
                  Create Account
                </button>
              </>
            )}
            {mode === 'signup' && (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                >
                  Sign In
                </button>
              </>
            )}
            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Sign In
              </button>
            )}
          </div>
        </div>

        <footer className="text-xs text-slate-500 dark:text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>ALL ONE Academic Learning Platform</span>
          <span>Secured with Firebase</span>
        </footer>
      </main>

      {/* Right: Academic Overview Panel */}
      <aside className="hidden lg:flex lg:col-span-6 xl:col-span-7 bg-slate-50 dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 p-12 xl:p-16 flex-col justify-between">
        <div className="max-w-xl">
          <p className="text-sm font-medium text-blue-600 dark:text-blue-400">
            Structured Undergraduate Portal
          </p>
          <h2 className="mt-3 text-3xl xl:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
            One platform, two strictly separated academic programmes.
          </h2>
          <p className="mt-4 text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            Study unit-wise syllabus notes, important topics, question banks, and previous papers with persistent cloud progress tailored to your branch and semester.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 max-w-2xl my-8">
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
            <GraduationCap className="w-6 h-6 text-blue-600 mb-4" />
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              B.Tech Programme
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              JNTUH · R25 · 4 Years · Semesters I–VIII
            </p>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Dedicated branch catalog for CSE, ECE, EEE, Mechanical, and Civil engineering with isolated units and study materials.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
            <BookOpen className="w-6 h-6 text-blue-600 mb-4" />
            <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Degree Programme
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              UG CBCS · 3 Years · Semesters I–VI
            </p>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Separate undergraduate streams covering B.Sc Computer Science, B.Sc Mathematics, B.Com, BBA, and BA.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 max-w-xl text-sm text-slate-600 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-6">
          <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <p>
            Role-based access protects official syllabus records while your bookmarks, theme preference, and completed topics sync privately to your account.
          </p>
        </div>
      </aside>
    </div>
  );
}
