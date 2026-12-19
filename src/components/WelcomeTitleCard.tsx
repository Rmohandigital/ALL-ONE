import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Play, SkipForward } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface WelcomeTitleCardProps {
  displayName: string;
  roleLabel?: string;
  onComplete: () => void;
}

const TOTAL_DURATION_MS = 5600;
const SCENE_2_AT_MS = 1750;
const SCENE_3_AT_MS = 3550;
const FADE_OUT_AT_MS = 5050;

export function WelcomeTitleCard({
  displayName,
  roleLabel,
  onComplete,
}: WelcomeTitleCardProps) {
  const [scene, setScene] = useState<1 | 2 | 3>(1);
  const [exiting, setExiting] = useState(false);
  const [progressKey, setProgressKey] = useState(0);
  const completedRef = useRef(false);

  const safeName = (displayName || 'Student').trim().split(/\s+/)[0] || 'Student';

  const finish = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setExiting(true);
    window.setTimeout(() => {
      onComplete();
    }, 450);
  };

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setScene(3);
      const t = window.setTimeout(finish, 1800);
      return () => window.clearTimeout(t);
    }

    setProgressKey((k) => k + 1);
    const t2 = window.setTimeout(() => setScene(2), SCENE_2_AT_MS);
    const t3 = window.setTimeout(() => setScene(3), SCENE_3_AT_MS);
    const tFade = window.setTimeout(() => setExiting(true), FADE_OUT_AT_MS);
    const tDone = window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete();
      }
    }, TOTAL_DURATION_MS);

    return () => {
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(tFade);
      window.clearTimeout(tDone);
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to ALL ONE"
      className={`fixed inset-0 z-[100] flex flex-col justify-between bg-white text-slate-900 overflow-hidden transition-opacity duration-500 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle Architectural Blue Grid & Radial Glow Backdrop (White Base Keeps Exact Logo Crisp) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0 opacity-[0.045]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #2563eb 1px, transparent 1px), linear-gradient(to bottom, #2563eb 1px, transparent 1px)',
            backgroundSize: '56px 56px',
          }}
        />
        <div
          className="absolute -top-40 -right-40 w-[520px] h-[520px] rounded-full opacity-20"
          style={{
            background: 'radial-gradient(circle, #2563eb 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute -bottom-44 -left-44 w-[520px] h-[520px] rounded-full opacity-15"
          style={{
            background: 'radial-gradient(circle, #3b82f6 0%, transparent 70%)',
          }}
        />
        {/* Blue diagonal light sweep per scene */}
        <div
          key={`sweep-${scene}`}
          className="welcome-sweep absolute inset-y-0 left-0 w-72 bg-gradient-to-r from-transparent via-blue-500/15 to-transparent"
        />
      </div>

      {/* Top Cinematic Bar */}
      <div className="relative z-10 flex items-center justify-between px-6 sm:px-10 pt-6">
        <div className="flex items-center gap-2.5 text-xs font-medium tracking-wider uppercase text-slate-500">
          <span className="inline-flex h-2 w-2 rounded-full bg-blue-600 animate-pulse" />
          <span>ALL ONE · Academic Premiere</span>
        </div>

        <button
          type="button"
          onClick={finish}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-600 transition-colors"
        >
          <span>Skip Intro</span>
          <SkipForward className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Center Stage: 3 Kinetic Video-Style Scenes */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center">
        {/* Decorative Pulse Rings Behind Hero */}
        <div className="pointer-events-none absolute flex items-center justify-center" aria-hidden="true">
          <div className="welcome-ring w-72 h-72 sm:w-96 sm:h-96 rounded-full border border-blue-500/25" />
          <div
            className="welcome-ring w-52 h-52 sm:w-72 sm:h-72 rounded-full border border-blue-600/20 absolute"
            style={{ animationDelay: '0.7s' }}
          />
        </div>

        {scene === 1 && (
          <div key="scene-1" className="relative flex flex-col items-center gap-5 max-w-2xl">
            <div className="welcome-logo-hero">
              <BrandLogo size="lg" />
            </div>
            <div className="welcome-line-grow h-0.5 w-28 rounded-full bg-blue-600" />
            <p className="welcome-rise text-xs sm:text-sm font-medium uppercase tracking-[0.28em] text-blue-600">
              Your Complete University Workspace
            </p>
          </div>
        )}

        {scene === 2 && (
          <div key="scene-2" className="relative flex flex-col items-center gap-4 max-w-3xl">
            <BrandLogo size="sm" />
            <p className="welcome-rise text-xs font-semibold uppercase tracking-[0.28em] text-blue-600 mt-2">
              {roleLabel ? `Welcome · ${roleLabel}` : 'Welcome Aboard'}
            </p>
            <h1 className="welcome-rise text-4xl sm:text-6xl font-bold tracking-tight text-slate-900">
              Welcome, <span className="text-blue-600">{safeName}</span>
            </h1>
            <div className="welcome-line-grow h-1 w-32 rounded-full bg-blue-600 mt-1" />
            <p className="welcome-rise text-sm sm:text-base text-slate-600 max-w-xl leading-relaxed">
              Every B.Tech (JNTUH) and Degree branch syllabus is pre-loaded and ready — with instant AI answers for every unit and topic.
            </p>
          </div>
        )}

        {scene === 3 && (
          <div key="scene-3" className="relative flex flex-col items-center gap-5 max-w-3xl">
            <div className="welcome-logo-hero">
              <BrandLogo size="lg" />
            </div>
            <div className="welcome-rise space-y-2">
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900">
                Ready to Start Learning, {safeName}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto">
                8 B.Tech Branches (Sem I–VIII) · 8 Degree Branches (Sem I–VI) · Instant AI Topic Answers
              </p>
            </div>
            <button
              type="button"
              onClick={finish}
              className="welcome-rise mt-2 inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors"
            >
              <span>Enter Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Video-Style Playback Timeline */}
      <div className="relative z-10 px-6 sm:px-10 pb-7 space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Play className="w-3 h-3 text-blue-600 fill-blue-600" />
            <span className="tabular-nums">
              Chapter {scene} of 3 ·{' '}
              {scene === 1
                ? 'Brand Reveal'
                : scene === 2
                  ? 'Personal Welcome'
                  : 'Launching Workspace'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {([1, 2, 3] as const).map((idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  scene === idx ? 'w-6 bg-blue-600' : idx < scene ? 'w-2 bg-blue-400' : 'w-2 bg-slate-200'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="h-1 w-full rounded-full bg-slate-200 overflow-hidden">
          <div
            key={progressKey}
            className="h-full w-full bg-blue-600 origin-left"
            style={{
              animation: `welcomeProgressBar ${TOTAL_DURATION_MS}ms linear forwards`,
            }}
          />
        </div>
      </div>
    </div>
  );
}
