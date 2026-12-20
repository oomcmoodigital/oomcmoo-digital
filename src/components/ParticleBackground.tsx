import { useEffect, useRef } from 'react';
import { useTheme } from '../contexts/ThemeContext';
import brandBackdrop from '../assets/images/oomcmoo_cyber_backdrop_1797762618330.jpg';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  colorIdx: 0 | 1 | 2;
  phase: number;
}

export function ParticleBackground() {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const isMobile = window.innerWidth < 768;
    const count = isMobile ? 14 : 26;

    const palette: [string, string, string] =
      theme === 'brand-holo'
        ? ['56, 189, 248', '168, 85, 247', '244, 63, 94']
        : theme === 'classic'
          ? ['99, 102, 241', '148, 163, 184', '16, 185, 129']
          : ['14, 165, 233', '220, 38, 38', '2, 132, 199'];

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles: Particle[] = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.34,
      vy: (Math.random() - 0.5) * 0.28 - 0.06,
      radius: 1.8 + Math.random() * 3.1,
      alpha: theme === 'classic' ? 0.2 + Math.random() * 0.22 : 0.36 + Math.random() * 0.42,
      colorIdx: (i % 3) as 0 | 1 | 2,
      phase: Math.random() * Math.PI * 2,
    }));

    let rafId = 0;
    let hidden = document.hidden;

    const draw = (t: number) => {
      ctx.clearRect(0, 0, width, height);

      // Faint proximity links for a light futuristic mesh feel
      const maxDist = isMobile ? 90 : 125;
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxDist) {
            const lineAlpha = (1 - dist / maxDist) * (theme === 'brand-holo' ? 0.16 : 0.09);
            ctx.strokeStyle = `rgba(${palette[0]}, ${lineAlpha})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // Soft glowing floating orbs
      for (const p of particles) {
        if (!prefersReduced) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < -16) p.x = width + 16;
          if (p.x > width + 16) p.x = -16;
          if (p.y < -16) p.y = height + 16;
          if (p.y > height + 16) p.y = -16;
        }

        const pulse = prefersReduced ? 1 : 0.78 + 0.22 * Math.sin(t * 0.0018 + p.phase);
        const rgb = palette[p.colorIdx];
        const glowRadius = p.radius * 4.4;

        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowRadius);
        grad.addColorStop(0, `rgba(${rgb}, ${p.alpha * pulse})`);
        grad.addColorStop(0.35, `rgba(${rgb}, ${p.alpha * pulse * 0.32})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, glowRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, p.alpha * 1.2 * pulse)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (t: number) => {
      if (!hidden) {
        draw(t);
      }
      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleVisibility = () => {
      hidden = document.hidden;
    };

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', handleVisibility);
    if (prefersReduced) {
      draw(0);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.cancelAnimationFrame(rafId);
    };
  }, [theme]);

  return (
    <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
      {theme === 'brand-holo' && (
        <>
          <img
            src={brandBackdrop}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-65"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#040814]/65 via-[#040814]/38 to-[#040814]/88" />
        </>
      )}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
}
