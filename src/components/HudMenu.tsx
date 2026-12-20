import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  X,
  Home as HomeIcon,
  ShoppingBag,
  MessageSquare,
  User,
  ShieldCheck,
  Volume2,
  VolumeX,
  Wallet,
  RotateCcw,
  LogOut,
  LogIn,
  Palette,
  FileText,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWallet } from '../contexts/WalletContext';
import { useTheme, APP_THEMES } from '../contexts/ThemeContext';
import { playHudClose, playHudHover, playHudSelect } from '../lib/hudAudio';
import { shortenAddress } from '../lib/wallets';
import { cn } from '../lib/utils';
import brandLogo from '../assets/images/oomcmoo_cyber_logo_1797762618926.jpg';

interface HudMenuProps {
  open: boolean;
  onClose: () => void;
}

export function HudMenu({ open, onClose }: HudMenuProps) {
  const { user, signIn, signOut } = useAuth();
  const { wallet, openWalletModal } = useWallet();
  const { theme, setTheme, soundEnabled, toggleSound, replayIntro } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const isAdmin =
    Boolean(user) &&
    user?.emailVerified === true &&
    user?.email?.toLowerCase() === 'oomcmoo@gmail.com';

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        playHudClose();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const closeWithSound = () => {
    playHudClose();
    onClose();
  };

  const navItems = [
    { to: '/', label: 'Home', icon: HomeIcon, exact: true },
    { to: '/ecommerce', label: 'Marketplace', icon: ShoppingBag },
    { to: '/chat', label: 'Chat', icon: MessageSquare },
    { to: '/profile', label: 'Profile', icon: User },
    ...(isAdmin ? [{ to: '/security', label: 'Security', icon: ShieldCheck }] : []),
  ];

  const isBrandHolo = theme === 'brand-holo';

  return (
    <div className="fixed inset-0 z-[90] flex justify-end" role="dialog" aria-modal="true" aria-label="Platform menu">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close menu"
        onClick={closeWithSound}
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-sm cursor-default"
      />

      {/* Holographic HUD Slide-Out Panel */}
      <aside className="hud-panel relative w-full max-w-sm h-full flex flex-col overflow-hidden">
        {/* Decorative holographic grid & flash scanline */}
        <div aria-hidden="true" className="absolute inset-0 hud-grid-overlay pointer-events-none opacity-60" />
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-32 hud-scanline pointer-events-none" />

        {/* Corner HUD brackets */}
        <span aria-hidden="true" className="absolute top-3 left-3 w-5 h-5 border-t-2 border-l-2 border-sky-400/80 pointer-events-none" />
        <span aria-hidden="true" className="absolute top-3 right-3 w-5 h-5 border-t-2 border-r-2 border-rose-500/80 pointer-events-none" />
        <span aria-hidden="true" className="absolute bottom-3 left-3 w-5 h-5 border-b-2 border-l-2 border-rose-500/80 pointer-events-none" />
        <span aria-hidden="true" className="absolute bottom-3 right-3 w-5 h-5 border-b-2 border-r-2 border-sky-400/80 pointer-events-none" />

        {/* Header */}
        <div className="relative flex items-center justify-between px-6 py-5 border-b border-current/15">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={brandLogo}
              alt="oOMCMOo Digital"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover border border-sky-400/50 shrink-0"
            />
            <span className="baseball-title text-2xl truncate">
              oOMCMOo <span className="baseball-title-accent">Digital</span>
            </span>
          </div>
          <button
            type="button"
            onClick={closeWithSound}
            aria-label="Close menu"
            className="p-2 rounded-xl border border-current/15 hover:border-sky-400 hover:text-sky-500 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="relative flex-1 overflow-y-auto px-6 py-5 space-y-7">
          {/* Navigation */}
          <nav className="space-y-1.5" aria-label="Drawer navigation">
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] opacity-55 pb-1">Navigate</p>
            {navItems.map(({ to, label, icon: Icon, exact }) => {
              const active = exact ? location.pathname === to : location.pathname.startsWith(to);
              return (
                <Link
                  key={to}
                  to={to}
                  onMouseEnter={playHudHover}
                  onClick={() => {
                    playHudSelect();
                    onClose();
                  }}
                  className={cn(
                    'flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-150 border',
                    active
                      ? isBrandHolo
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                        : 'bg-sky-500/12 border-sky-500/45 text-sky-700'
                      : 'border-transparent hover:border-sky-400/35 hover:translate-x-1'
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Website Template Switcher */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] opacity-55 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5" />
              Website Template
            </p>
            <div className="space-y-2">
              {APP_THEMES.map((t) => {
                const selected = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onMouseEnter={playHudHover}
                    onClick={() => setTheme(t.id)}
                    className={cn(
                      'w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-left transition-all border cursor-pointer',
                      selected
                        ? isBrandHolo
                          ? 'bg-sky-500/20 border-sky-400'
                          : 'bg-white border-sky-500 shadow-sm'
                        : 'border-current/15 hover:border-sky-400/50'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{t.name}</div>
                      <div className="text-[11px] opacity-65 truncate">{t.tagline}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                      {t.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="w-3.5 h-3.5 rounded-full border border-black/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Controls */}
          <div className="space-y-2">
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] opacity-55">Controls</p>
            <button
              type="button"
              onMouseEnter={playHudHover}
              onClick={() => {
                toggleSound();
              }}
              className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-current/15 hover:border-sky-400/50 text-sm font-semibold transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                {soundEnabled ? <Volume2 className="w-4 h-4 text-sky-500" /> : <VolumeX className="w-4 h-4 opacity-50" />}
                HUD Sound Effects
              </span>
              <span className="text-xs font-mono opacity-75">{soundEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onMouseEnter={playHudHover}
              onClick={() => {
                playHudSelect();
                onClose();
                openWalletModal();
              }}
              className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-current/15 hover:border-sky-400/50 text-sm font-semibold transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Wallet className="w-4 h-4 text-rose-500" />
                Wallet
              </span>
              <span className="text-xs font-mono opacity-75">
                {wallet ? shortenAddress(wallet.address) : 'Connect'}
              </span>
            </button>

            <button
              type="button"
              onMouseEnter={playHudHover}
              onClick={() => {
                playHudSelect();
                onClose();
                replayIntro();
              }}
              className="w-full flex items-center gap-2.5 px-4 py-3 rounded-xl border border-current/15 hover:border-sky-400/50 text-sm font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-sky-500" />
              Replay Loading Intro
            </button>
          </div>

          {/* Legal quick links */}
          <div className="space-y-1.5 pt-2 border-t border-current/10">
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] opacity-55 flex items-center gap-1.5 pb-1">
              <FileText className="w-3.5 h-3.5" />
              Policies
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold opacity-80">
              <Link to="/terms" onClick={() => onClose()} className="hover:text-sky-500">
                Terms
              </Link>
              <Link to="/privacy" onClick={() => onClose()} className="hover:text-sky-500">
                Privacy
              </Link>
              <Link to="/prohibited-items" onClick={() => onClose()} className="hover:text-sky-500">
                Prohibited Items
              </Link>
            </div>
          </div>
        </div>

        {/* Footer Auth Button */}
        <div className="relative px-6 py-4 border-t border-current/15">
          {user ? (
            <button
              type="button"
              onClick={() => {
                playHudClose();
                signOut();
                onClose();
                navigate('/');
              }}
              className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Log Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                playHudSelect();
                onClose();
                signIn();
              }}
              className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              Sign In with Google
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
