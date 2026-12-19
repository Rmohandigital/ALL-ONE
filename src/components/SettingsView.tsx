import { useState, type FormEvent } from 'react';
import { Monitor, Moon, Sun, LogOut, CheckCircle2, AlertCircle, Mail } from 'lucide-react';
import { useTheme } from './ThemeProvider';
import { resendVerificationEmail, updateOwnProfilePreferences } from '../firebase/auth';
import { extractReadableError } from '../firebase/errors';
import { validateDisplayName } from '../utils/validation';
import type { ThemePreference, UserProfile } from '../types/academic';

interface SettingsViewProps {
  profile: UserProfile;
  emailVerified: boolean;
  onProfileUpdated: (nextName: string, nextTheme: ThemePreference) => void;
  onLogout: () => void;
}

export function SettingsView({
  profile,
  emailVerified,
  onProfileUpdated,
  onLogout,
}: SettingsViewProps) {
  const { theme, setTheme } = useTheme();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [saving, setSaving] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleThemeSelect = async (next: ThemePreference) => {
    setTheme(next);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await updateOwnProfilePreferences(profile.uid, { theme: next });
      onProfileUpdated(profile.displayName, next);
      setStatusMsg(`Theme updated to ${next}.`);
    } catch (err) {
      setErrorMsg(extractReadableError(err, 'Theme saved locally, but could not sync to Firestore.'));
    }
  };

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    const err = validateDisplayName(displayName);
    if (err) {
      setErrorMsg(err);
      return;
    }
    setSaving(true);
    try {
      await updateOwnProfilePreferences(profile.uid, { displayName: displayName.trim() });
      onProfileUpdated(displayName.trim(), theme);
      setStatusMsg('Account profile saved to Firestore.');
    } catch (error) {
      setErrorMsg(extractReadableError(error, 'Failed to update profile.'));
    } finally {
      setSaving(false);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setSendingVerify(true);
    try {
      await resendVerificationEmail();
      setStatusMsg('Verification email sent. Please check your inbox and refresh after confirming.');
    } catch (error) {
      setErrorMsg(extractReadableError(error, 'Could not send verification email.'));
    } finally {
      setSendingVerify(false);
    }
  };

  const themeOptions: { id: ThemePreference; label: string; description: string; icon: typeof Sun }[] = [
    { id: 'light', label: 'Light theme', description: 'Clean white and light grey with blue accents', icon: Sun },
    { id: 'dark', label: 'Dark theme', description: 'Slate dark surfaces for low-light reading', icon: Moon },
    { id: 'system', label: 'System theme', description: 'Match your device appearance automatically', icon: Monitor },
  ];

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your appearance preference, account details, and session security.
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 text-sm text-slate-900 dark:text-slate-100">
          <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div role="status" className="flex items-start gap-2.5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3.5 text-sm text-slate-900 dark:text-slate-100">
          <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Theme Preferences */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Appearance</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Your preference is saved to your browser and synced with your ALL ONE profile.
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {themeOptions.map((opt) => {
            const Icon = opt.icon;
            const selected = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleThemeSelect(opt.id)}
                className={`text-left p-4 rounded-xl border transition-colors ${
                  selected
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-blue-300 dark:hover:border-blue-700'
                }`}
              >
                <Icon className={`w-5 h-5 ${selected ? 'text-blue-600' : 'text-slate-500 dark:text-slate-400'}`} />
                <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {opt.label}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Account Settings */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Account Settings</h2>
        <form onSubmit={handleSaveAccount} className="mt-4 space-y-4">
          <div>
            <label htmlFor="settings-name" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Display name
            </label>
            <input
              id="settings-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full max-w-md rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-sm">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Registered email</p>
              <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 break-all">
                {profile.email}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Account role & status</p>
              <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                {profile.role} · {profile.isActive ? 'Active' : 'Inactive'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Email verification</p>
              <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                {emailVerified ? 'Verified' : 'Not yet verified'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">User ID</p>
              <p className="mt-0.5 font-mono text-xs text-slate-600 dark:text-slate-400 break-all">
                {profile.uid}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium transition-colors"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>

            {!emailVerified && (
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={sendingVerify}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-medium transition-colors"
              >
                <Mail className="w-4 h-4 text-blue-600" />
                <span>{sendingVerify ? 'Sending...' : 'Send Verification Email'}</span>
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Session / Logout */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Session</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sign out securely from this device. Your bookmarks and progress remain saved in Firebase.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout</span>
        </button>
      </section>
    </div>
  );
}
