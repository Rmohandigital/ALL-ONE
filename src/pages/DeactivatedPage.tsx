import { ShieldAlert, LogOut } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';

interface DeactivatedPageProps {
  email: string;
  onLogout: () => void;
}

export function DeactivatedPage({ email, onLogout }: DeactivatedPageProps) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm p-8 text-center">
        <div className="flex justify-center mb-6">
          <BrandLogo size="md" />
        </div>
        <div className="mx-auto w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-4">
          <ShieldAlert className="w-6 h-6 text-slate-700 dark:text-slate-200" />
        </div>
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Account deactivated
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Your ALL ONE account ({email}) is currently inactive. Please contact the platform Owner to restore access.
        </p>
        <button
          type="button"
          onClick={onLogout}
          className="mt-6 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>
    </div>
  );
}
