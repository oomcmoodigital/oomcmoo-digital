import { useEffect, useState } from 'react';
import { playIntroComplete } from '../lib/hudAudio';
import { useTheme } from '../contexts/ThemeContext';
import brandLogo from '../assets/images/oomcmoo_cyber_logo_1797762618926.jpg';

const SESSION_KEY = 'oomcmoo_intro_seen_v1';

const MILESTONES: { at: number; label: string }[] = [
  { at: 0, label: 'Preparing interface' },
  { at: 32, label: 'Loading holographic shell' },
  { at: 66, label: 'Tuning theme & particles' },
  { at: 96, label: 'Ready' },
];

export function FlashIntroLoader({ forceReplayKey }: { forceReplayKey: number }) {
  const { theme } = useTheme();
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [progress, setProgress] = useState(0);
  const [exiting, setExiting] = useState(false);

  // Trigger replay when user clicks Replay Intro
  useEffect(() => {
    if (forceReplayKey > 0) {
      setProgress(0);
      setExiting(false);
      setVisible(true);
    }
  }, [forceReplayKey]);

  useEffect(() => {
    if (!visible) return;

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setProgress(100);
      const t = window.setTimeout(() => {
        try {
          window.sessionStorage.setItem(SESSION_KEY, '1');
        } catch {
          // ignore
        }
        setVisible(false);
      }, 220);
      return () => window.clearTimeout(t);
    }

    const durationMs = 1550;
    const start = performance.now();
    let rafId = 0;
    let finishTimer = 0;
    let completed = false;

    const step = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      // Smooth ease-out-quart Flash progress curve
      const eased = 1 - Math.pow(1 - t, 3.2);
      const pct = Math.min(100, Math.round(eased * 100));
      setProgress(pct);

      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      } else if (!completed) {
        completed = true;
        playIntroComplete();
        setExiting(true);
        try {
          window.sessionStorage.setItem(SESSION_KEY, '1');
        } catch {
          // ignore
        }
        finishTimer = window.setTimeout(() => {
          setVisible(false);
        }, 420);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(finishTimer);
    };
  }, [visible, forceReplayKey]);

  const handleSkip = () => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // ignore
    }
    setExiting(true);
    window.setTimeout(() => setVisible(false), 180);
  };

  if (!visible) return null;

  const currentMilestone =
    [...MILESTONES].reverse().find((m) => progress >= m.at)?.label || 'Preparing interface';

  const ringRadius = 64;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const dashOffset = ringCircumference * (1 - progress / 100);
  const isLight = theme !== 'brand-holo';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Loading oOMCMOo Digital ${progress}%`}
      className={[
        'fixed inset-0 z-[120] flex flex-col items-center justify-center p-6 transition-all duration-300',
        isLight
          ? 'bg-gradient-to-br from-[#eef7ff] via-white to-[#fff1f2] text-[#0f2942]'
          : 'bg-[#040914] text-[#f0f9ff]',
        exiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100',
      ].join(' ')}
    >
      {/* Subtle HUD grid behind intro */}
      <div className="absolute inset-0 hud-grid-overlay opacity-45 pointer-events-none" />

      {exiting && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-sky-400/25 via-white/30 to-rose-500/25 flash-exit-burst pointer-events-none"
        />
      )}

      <button
        type="button"
        onClick={handleSkip}
        className="absolute top-6 right-6 px-4 py-2 text-xs font-mono uppercase tracking-widest border rounded-lg border-current/25 hover:border-current/60 transition-colors cursor-pointer"
      >
        Skip
      </button>

      <div className="relative flex flex-col items-center gap-7 max-w-md w-full">
        {/* Progress ring framing logo emblem */}
        <div className="relative w-40 h-40 flex items-center justify-center">
          <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 148 148">
            <circle
              cx="74"
              cy="74"
              r={ringRadius}
              fill="none"
              stroke={isLight ? 'rgba(14,165,233,0.18)' : 'rgba(56,189,248,0.18)'}
              strokeWidth="4"
            />
            <circle
              cx="74"
              cy="74"
              r={ringRadius}
              fill="none"
              stroke="url(#introRingGrad)"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={dashOffset}
            />
            <defs>
              <linearGradient id="introRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0ea5e9" />
                <stop offset="55%" stopColor={isLight ? '#0284c7' : '#38bdf8'} />
                <stop offset="100%" stopColor="#ef4444" />
              </linearGradient>
            </defs>
          </svg>

          <img
            src={brandLogo}
            alt="oOMCMOo Digital emblem"
            referrerPolicy="no-referrer"
            className="w-28 h-28 rounded-full object-cover shadow-lg border border-sky-400/40"
          />
        </div>

        {/* Baseball script brand title with neon glow */}
        <div className="text-center space-y-1">
          <h1 className="baseball-title text-4xl sm:text-5xl">
            oOMCMOo <span className="baseball-title-accent">Digital</span>
          </h1>
          <p className="text-xs font-mono tracking-widest opacity-70">{currentMilestone}</p>
        </div>

        {/* Flash-style segmented progress bar & tabular percentage */}
        <div className="w-full space-y-2.5">
          <div className="flex items-baseline justify-between font-mono tabular-nums">
            <span className="text-[11px] uppercase tracking-[0.22em] opacity-60">Loading</span>
            <span className="text-3xl font-bold text-sky-500">
              {String(progress).padStart(2, '0')}
              <span className="text-base text-rose-500 ml-0.5">%</span>
            </span>
          </div>
          <div
            className={[
              'h-2.5 w-full rounded-full overflow-hidden p-[2px]',
              isLight ? 'bg-sky-100' : 'bg-sky-950/80 border border-sky-400/25',
            ].join(' ')}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 via-sky-400 to-rose-500 transition-[width] duration-75"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
