import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { getSavedSoundEnabled, setSavedSoundEnabled, playHudSelect } from '../lib/hudAudio';

export type AppTheme = 'sky-neon' | 'classic' | 'brand-holo';

export interface ThemeMeta {
  id: AppTheme;
  name: string;
  tagline: string;
  swatches: [string, string, string];
}

export const APP_THEMES: ThemeMeta[] = [
  {
    id: 'sky-neon',
    name: 'Sky / Red / White',
    tagline: 'Bright sky & crimson neon baseball titles',
    swatches: ['#0ea5e9', '#dc2626', '#ffffff'],
  },
  {
    id: 'brand-holo',
    name: 'Brand Hologram',
    tagline: 'oOMCMOo Digital crest, cyber-grid & neon glow',
    swatches: ['#040814', '#38bdf8', '#a855f7'],
  },
  {
    id: 'classic',
    name: 'Clean Studio',
    tagline: 'Minimalist white & indigo layout',
    swatches: ['#f9fafb', '#4f46e5', '#10b981'],
  },
];

const THEME_STORAGE_KEY = 'oomcmoo_theme_v1';

function readInitialTheme(): AppTheme {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'sky-neon' || saved === 'classic' || saved === 'brand-holo') {
      return saved;
    }
  } catch {
    // Ignore storage issues
  }
  return 'sky-neon';
}

interface ThemeContextType {
  theme: AppTheme;
  setTheme: (next: AppTheme) => void;
  soundEnabled: boolean;
  toggleSound: () => void;
  introKey: number;
  replayIntro: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(readInitialTheme);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(getSavedSoundEnabled);
  const [introKey, setIntroKey] = useState(0);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'brand-holo') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage issues
    }
  }, [theme]);

  const setTheme = (next: AppTheme) => {
    setThemeState(next);
    playHudSelect();
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      setSavedSoundEnabled(next);
      return next;
    });
  };

  const replayIntro = () => {
    setIntroKey((k) => k + 1);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, soundEnabled, toggleSound, introKey, replayIntro }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}
