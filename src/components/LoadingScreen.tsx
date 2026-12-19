import { BrandLogo } from './BrandLogo';

interface LoadingScreenProps {
  message?: string;
}

export function LoadingScreen({ message = 'Loading your academic workspace...' }: LoadingScreenProps) {
  return (
    <div
      className="min-h-screen bg-white dark:bg-slate-950 flex flex-col items-center justify-center p-6"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-6">
        <BrandLogo size="lg" />
        <div className="w-40 h-1 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
          <div className="h-full w-1/2 bg-blue-600 rounded-full animate-pulse" />
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-400">{message}</p>
      </div>
    </div>
  );
}
