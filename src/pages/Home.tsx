import { type ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme, APP_THEMES } from '../contexts/ThemeContext';
import { motion } from 'motion/react';
import { MessageSquare, ShoppingBag, ArrowRight, RotateCcw, Palette, Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { playHudHover, playHudSelect } from '../lib/hudAudio';
import { cn } from '../lib/utils';
import brandLogo from '../assets/images/oomcmoo_cyber_logo_1797762618926.jpg';

export default function Home() {
  const { user, signIn } = useAuth();
  const { theme, setTheme, replayIntro } = useTheme();
  const navigate = useNavigate();
  const isBrandHolo = theme === 'brand-holo';

  return (
    <div className="min-h-[82vh] flex flex-col items-center justify-center px-6 py-12 text-center space-y-10">
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col items-center space-y-5"
      >
        {/* Brand Emblem */}
        <div
          className={cn(
            'relative p-1.5 rounded-full transition-all',
            isBrandHolo
              ? 'bg-gradient-to-br from-sky-400 via-purple-500 to-rose-500 shadow-[0_0_40px_rgba(56,189,248,0.45)]'
              : theme === 'sky-neon'
                ? 'bg-gradient-to-br from-sky-400 via-white to-rose-500 shadow-[0_8px_32px_rgba(14,165,233,0.28)]'
                : 'bg-gray-200/80 shadow-md'
          )}
        >
          <img
            src={brandLogo}
            alt="oOMCMOo Digital logo"
            referrerPolicy="no-referrer"
            className="w-24 h-24 md:w-28 md:h-28 rounded-full object-cover block"
          />
        </div>

        <h1 className="baseball-title text-5xl sm:text-6xl md:text-7xl">
          Social. Shopping.
          <br />
          <span className="baseball-title-accent">oOMCMOo Digital.</span>
        </h1>

        <p
          className={cn(
            'max-w-lg mx-auto text-base md:text-lg',
            isBrandHolo ? 'text-slate-200' : theme === 'sky-neon' ? 'text-slate-700' : 'text-gray-500'
          )}
        >
          Connect, trade, and stream in one futuristic hub with live switchable templates, encrypted chat, and creator-owned media.
        </p>
      </motion.div>

      {/* Primary Action */}
      {!user ? (
        <div className="flex flex-wrap items-center justify-center gap-4">
          <motion.button
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onMouseEnter={playHudHover}
            onClick={() => {
              playHudSelect();
              signIn();
            }}
            className={cn(
              'flex items-center gap-3 px-8 py-4 rounded-2xl font-bold text-base shadow-xl transition-colors cursor-pointer',
              theme === 'sky-neon'
                ? 'bg-gradient-to-r from-sky-600 to-rose-600 hover:from-sky-500 hover:to-rose-500 text-white shadow-sky-200/70'
                : isBrandHolo
                  ? 'bg-gradient-to-r from-sky-500 via-purple-600 to-rose-500 text-white shadow-sky-500/25'
                  : 'bg-gray-900 hover:bg-black text-white shadow-gray-200'
            )}
          >
            Get Started with Google
            <ArrowRight className="w-5 h-5" />
          </motion.button>
          <button
            type="button"
            onMouseEnter={playHudHover}
            onClick={() => {
              playHudSelect();
              navigate('/ecommerce');
            }}
            className="app-surface px-7 py-4 rounded-2xl font-bold text-base hover:border-sky-400 transition-colors cursor-pointer"
          >
            Browse Marketplace
          </button>
        </div>
      ) : (
        <div className="w-full max-w-2xl grid grid-cols-1 md:grid-cols-2 gap-5 text-left">
          <ActionCard
            title="Community & Chat"
            description="Create group chats, join open rooms, and invite people with custom links."
            icon={<MessageSquare className="w-7 h-7 text-sky-500" />}
            onClick={() => {
              playHudSelect();
              navigate('/chat');
            }}
            isBrandHolo={isBrandHolo}
          />
          <ActionCard
            title="Shop the Market"
            description="Browse unique products or list your own for sale."
            icon={<ShoppingBag className="w-7 h-7 text-rose-500" />}
            onClick={() => {
              playHudSelect();
              navigate('/ecommerce');
            }}
            isBrandHolo={isBrandHolo}
          />
        </div>
      )}

      {/* 3 Live Website Template Switcher */}
      <section className="w-full max-w-3xl space-y-4 pt-2" aria-label="Website template switcher">
        <div className="flex items-center justify-center gap-3 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-[0.18em] opacity-70">
            <Palette className="w-3.5 h-3.5" />
            Choose Website Template
          </span>
          <button
            type="button"
            onMouseEnter={playHudHover}
            onClick={() => {
              playHudSelect();
              replayIntro();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-current/20 hover:border-sky-400 hover:text-sky-500 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Replay Intro
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {APP_THEMES.map((t) => {
            const active = theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onMouseEnter={playHudHover}
                onClick={() => setTheme(t.id)}
                className={cn(
                  'app-surface rounded-2xl p-4 text-left space-y-3 transition-all cursor-pointer relative overflow-hidden',
                  active
                    ? isBrandHolo
                      ? 'ring-2 ring-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.28)]'
                      : 'ring-2 ring-sky-500 shadow-lg'
                    : 'hover:-translate-y-0.5 hover:border-sky-400/60'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    {t.swatches.map((hex) => (
                      <span
                        key={hex}
                        className="w-4 h-4 rounded-full border border-black/15 shadow-xs"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  {active && (
                    <span className="p-1 rounded-full bg-sky-500 text-white">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div className="space-y-0.5">
                  <div className="text-sm font-bold">{t.name}</div>
                  <div className="text-xs opacity-70 leading-snug">{t.tagline}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-3 gap-8 pt-2">
        <Stat label="Templates" value="3 Live" />
        <Stat label="HUD Audio" value="Synth" />
        <Stat label="Particles" value="Light" />
      </div>
    </div>
  );
}

function ActionCard({
  title,
  description,
  icon,
  onClick,
  isBrandHolo,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  onClick: () => void;
  isBrandHolo: boolean;
}) {
  return (
    <motion.button
      whileHover={{ y: -4 }}
      onMouseEnter={playHudHover}
      onClick={onClick}
      className="app-surface p-7 rounded-3xl text-left space-y-4 transition-shadow hover:shadow-xl cursor-pointer"
    >
      <div
        className={cn(
          'p-3 rounded-2xl w-fit border',
          isBrandHolo ? 'bg-slate-900/70 border-sky-400/25' : 'bg-white border-sky-100 shadow-sm'
        )}
      >
        {icon}
      </div>
      <div className="space-y-1">
        <h3 className="text-xl font-bold">{title}</h3>
        <p className="text-sm opacity-75 leading-relaxed">{description}</p>
      </div>
    </motion.button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <div className="text-xl md:text-2xl font-bold font-mono tabular-nums">{value}</div>
      <div className="text-[11px] uppercase tracking-widest opacity-60 font-bold">{label}</div>
    </div>
  );
}
