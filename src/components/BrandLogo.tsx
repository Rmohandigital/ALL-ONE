import { useState } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  sm: 'h-11 w-auto',
  md: 'h-16 w-auto',
  lg: 'h-24 w-auto',
};

export function BrandLogo({ size = 'md', className = '' }: BrandLogoProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center rounded-lg bg-white px-2 py-1 shrink-0 ${className}`}
    >
      {failed ? (
        <span className="font-bold tracking-tight text-slate-900 whitespace-nowrap text-lg">
          ALL <span className="text-blue-600">ONE</span>
        </span>
      ) : (
        <img
          src="/assets/aistudio/all-one-logo_779c5f24.webp"
          alt="ALL ONE Logo"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`${SIZE_CLASSES[size]} max-w-full object-contain select-none`}
        />
      )}
    </div>
  );
}
