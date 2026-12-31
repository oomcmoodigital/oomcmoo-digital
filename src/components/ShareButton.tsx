import { useEffect, useRef, useState } from 'react';
import { Check, Link2, Share2 } from 'lucide-react';
import { shareOrCopy, type ShareResult } from '../lib/share';
import { cn } from '../lib/utils';

interface ShareButtonProps {
  /** What is being shared, e.g. "Share profile", "Share post", "Share ad". */
  label: string;
  title: string;
  text?: string;
  url: string;
  className?: string;
  iconOnly?: boolean;
}

export function ShareButton({ label, title, text, url, className, iconOnly }: ShareButtonProps) {
  const [result, setResult] = useState<ShareResult | null>(null);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const handleShare = async () => {
    try {
      const outcome = await shareOrCopy({ title, text, url });
      setFailed(false);
      setResult(outcome);
    } catch {
      setFailed(true);
      setResult(null);
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setResult(null);
      setFailed(false);
    }, 2500);
  };

  const feedback = failed ? 'Copy failed' : result === 'copied' ? 'Link copied!' : result === 'shared' ? 'Shared!' : null;

  return (
    <button
      type="button"
      onClick={handleShare}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-colors',
        feedback
          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
          : 'bg-indigo-50 text-indigo-700 border border-indigo-100 hover:bg-indigo-100',
        iconOnly ? 'p-2.5' : 'px-3.5 py-2',
        className
      )}
    >
      {feedback ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
      {!iconOnly && <span>{feedback ?? label}</span>}
      {iconOnly && feedback && <span className="sr-only">{feedback}</span>}
    </button>
  );
}

export function CopyLinkButton({ url, className }: { url: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors',
        copied
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50',
        className
      )}
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
      {copied ? 'Link copied!' : 'Copy link'}
    </button>
  );
}
