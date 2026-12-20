// Zero-dependency Web Audio API synthesizer for subtle futuristic HUD sound effects

let audioCtx: AudioContext | null = null;
const SFX_STORAGE_KEY = 'oomcmoo_sfx_enabled';

export function getSavedSoundEnabled(): boolean {
  try {
    const val = window.localStorage.getItem(SFX_STORAGE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setSavedSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SFX_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  startFreq: number,
  endFreq: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
  delaySec = 0
): void {
  if (!getSavedSoundEnabled()) return;
  const ctx = getContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(startFreq, endFreq) * 2.4, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // Audio playback safely ignored if browser blocks autoplay
  }
}

export function playHudOpen(): void {
  playTone(260, 880, 0.16, 'sawtooth', 0.045, 0);
  playTone(520, 1240, 0.14, 'triangle', 0.04, 0.06);
  playTone(980, 1480, 0.12, 'sine', 0.035, 0.11);
}

export function playHudClose(): void {
  playTone(860, 220, 0.17, 'sawtooth', 0.038, 0);
  playTone(440, 160, 0.12, 'sine', 0.032, 0.04);
}

export function playHudHover(): void {
  playTone(680, 920, 0.045, 'sine', 0.02, 0);
}

export function playHudSelect(): void {
  playTone(540, 1080, 0.075, 'triangle', 0.04, 0);
  playTone(1080, 1320, 0.065, 'sine', 0.032, 0.055);
}

export function playIntroComplete(): void {
  playTone(330, 660, 0.14, 'triangle', 0.035, 0);
  playTone(494, 988, 0.18, 'sine', 0.038, 0.09);
  playTone(659, 1318, 0.24, 'sine', 0.04, 0.18);
}
