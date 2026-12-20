import { useState, type ReactNode } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useParams, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { WalletProvider, useWallet } from './contexts/WalletContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { Home as HomeIcon, ShoppingBag, MessageSquare, User, Wallet, ShieldCheck, Menu } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import Home from './pages/Home';
import Ecommerce from './pages/Ecommerce';
import Chat from './pages/Chat';
import Profile from './pages/Profile';
import Security from './pages/Security';
import { TermsPage, PrivacyPage, ProhibitedItemsPage } from './pages/Legal';
import { Footer } from './components/Footer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WalletModal } from './components/WalletModal';
import { ParticleBackground } from './components/ParticleBackground';
import { FlashIntroLoader } from './components/FlashIntroLoader';
import { HudMenu } from './components/HudMenu';
import { playHudHover, playHudOpen, playHudSelect } from './lib/hudAudio';
import { shortenAddress } from './lib/wallets';
import { cn } from './lib/utils';
import brandLogo from './assets/images/oomcmoo_cyber_logo_1797762618926.jpg';

function JoinRedirect() {
  const { inviteId } = useParams();
  return <Navigate to={inviteId ? `/chat?invite=${encodeURIComponent(inviteId)}` : '/chat'} replace />;
}

function Navbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { user } = useAuth();
  const { wallet, openWalletModal } = useWallet();
  const { theme } = useTheme();
  const isBrandHolo = theme === 'brand-holo';

  const isAdmin =
    Boolean(user) &&
    user?.emailVerified === true &&
    user?.email?.toLowerCase() === 'oomcmoo@gmail.com';

  return (
    <nav className="app-navbar fixed bottom-0 left-0 right-0 border-t px-3 md:px-6 py-2 md:py-2.5 z-50 md:top-0 md:bottom-auto md:border-t-0 md:border-b transition-colors">
      <div className="max-w-7xl mx-auto flex justify-between items-center gap-2 md:gap-4">
        <Link
          to="/"
          onClick={playHudSelect}
          className="hidden md:flex items-center gap-2.5 shrink-0 group"
        >
          <img
            src={brandLogo}
            alt="oOMCMOo Digital"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-full object-cover border border-sky-400/50 shadow-sm group-hover:scale-105 transition-transform"
          />
          <span className="baseball-title text-2xl leading-none">
            oOMCMOo <span className="baseball-title-accent">Digital</span>
          </span>
        </Link>

        <div className="flex justify-around flex-1 md:flex-initial md:w-auto md:gap-2">
          <NavLink to="/" icon={<HomeIcon className="w-5 h-5" />} label="Home" exact />
          <NavLink to="/ecommerce" icon={<ShoppingBag className="w-5 h-5" />} label="Shop" />
          <NavLink to="/chat" icon={<MessageSquare className="w-5 h-5" />} label="Chat" />
          <NavLink to="/profile" icon={<User className="w-5 h-5" />} label="Profile" />
          {isAdmin && (
            <NavLink to="/security" icon={<ShieldCheck className="w-5 h-5" />} label="Security" />
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onMouseEnter={playHudHover}
            onClick={() => {
              playHudSelect();
              openWalletModal();
            }}
            className={cn(
              'hidden md:flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer',
              wallet
                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-600 dark:text-emerald-300'
                : isBrandHolo
                  ? 'bg-sky-950/60 border-sky-400/35 text-sky-100 hover:border-sky-300'
                  : 'bg-white/80 border-sky-200 text-slate-700 hover:border-sky-400 hover:text-sky-700'
            )}
          >
            <Wallet className="w-4 h-4" />
            <span>{wallet ? shortenAddress(wallet.address) : 'Wallet'}</span>
          </button>

          <button
            type="button"
            onMouseEnter={playHudHover}
            onClick={() => {
              playHudOpen();
              onOpenMenu();
            }}
            aria-label="Open holographic menu"
            className={cn(
              'flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer',
              isBrandHolo
                ? 'bg-sky-500/15 border-sky-400/45 text-sky-200 hover:bg-sky-500/25 hover:border-sky-300'
                : theme === 'sky-neon'
                  ? 'bg-white/90 border-sky-300 text-sky-700 hover:border-rose-400 hover:text-rose-600 shadow-sm'
                  : 'bg-white border-gray-200 text-gray-700 hover:border-indigo-400 hover:text-indigo-700'
            )}
          >
            <Menu className="w-4 h-4" />
            <span className="hidden sm:inline">Menu</span>
          </button>
        </div>
      </div>
    </nav>
  );
}

function NavLink({
  to,
  icon,
  label,
  exact,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  exact?: boolean;
}) {
  const location = useLocation();
  const { theme } = useTheme();
  const isActive = exact ? location.pathname === to : location.pathname.startsWith(to);

  return (
    <Link
      to={to}
      onMouseEnter={playHudHover}
      onClick={playHudSelect}
      className={cn(
        'flex flex-col md:flex-row items-center gap-1 md:gap-2 px-2.5 md:px-3 py-1.5 rounded-xl transition-colors group',
        isActive
          ? theme === 'brand-holo'
            ? 'text-sky-200 bg-sky-500/20 border border-sky-400/40'
            : theme === 'sky-neon'
              ? 'text-sky-700 bg-sky-100/80 border border-sky-300/60'
              : 'text-indigo-600 bg-indigo-50/80'
          : theme === 'brand-holo'
            ? 'text-slate-300 hover:text-sky-200 hover:bg-white/5 border border-transparent'
            : 'text-slate-500 hover:text-sky-600 hover:bg-sky-50/60 border border-transparent'
      )}
    >
      {icon}
      <span className="text-[10px] md:text-sm font-bold md:font-semibold uppercase md:normal-case tracking-wider md:tracking-normal">
        {label}
      </span>
    </Link>
  );
}

function AppShell() {
  const { introKey } = useTheme();
  const [hudOpen, setHudOpen] = useState(false);

  return (
    <div className="min-h-screen relative pb-20 md:pb-0 md:pt-[72px]">
      <ParticleBackground />
      <FlashIntroLoader forceReplayKey={introKey} />

      <div className="relative z-10 flex flex-col min-h-[calc(100vh-72px)]">
        <Navbar onOpenMenu={() => setHudOpen(true)} />
        <main className="max-w-7xl mx-auto w-full flex-1">
          <ErrorBoundary>
            <AnimatePresence mode="wait">
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/ecommerce" element={<Ecommerce />} />
                <Route path="/chat/:convId?" element={<Chat />} />
                <Route path="/join/:inviteId" element={<JoinRedirect />} />
                <Route path="/profile/:userId?" element={<Profile />} />
                <Route path="/security" element={<Security />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/prohibited-items" element={<ProhibitedItemsPage />} />
              </Routes>
            </AnimatePresence>
          </ErrorBoundary>
        </main>
        <Footer />
      </div>

      <HudMenu open={hudOpen} onClose={() => setHudOpen(false)} />
      <WalletModal />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <WalletProvider>
            <Router>
              <AppShell />
            </Router>
          </WalletProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
