import { useEffect, useRef } from 'react';

interface TokenFlowCanvasProps {
  tokenShares: [number, number, number, number];
  theme: 'dark' | 'light';
}

interface Particle {
  x: number;
  y: number;
  tier: number;
  speed: number;
}

export function TokenFlowCanvas({ tokenShares, theme }: TokenFlowCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sharesRef = useRef(tokenShares);
  sharesRef.current = tokenShares;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const readColors = () => {
      const cs = getComputedStyle(document.documentElement);
      return [
        cs.getPropertyValue('--tier-1').trim() || '#7ed6ff',
        cs.getPropertyValue('--tier-2').trim() || '#4fa8e8',
        cs.getPropertyValue('--tier-3').trim() || '#b9a6ff',
        cs.getPropertyValue('--tier-4').trim() || '#ff8a3d',
      ];
    };

    const colors = readColors();
    const pickTier = () => {
      const s = sharesRef.current;
      let r = Math.random();
      for (let i = 0; i < 3; i++) {
        if (r <= s[i]) return i;
        r -= s[i];
      }
      return 3;
    };

    let width = 0;
    let height = 0;
    let t = 0;
    let raf = 0;
    let visible = true;
    const particles: Particle[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      width = rect.width || 300;
      height = rect.height || 56;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (particles.length === 0) {
        for (let k = 0; k < 120; k++) {
          particles.push({
            x: Math.random() * width,
            y: Math.random(),
            tier: pickTier(),
            speed: 0.45 + Math.random() * 0.75,
          });
        }
      }
      drawFrame(0);
    };

    const drawFrame = (dt: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.x += p.speed * (36 + p.tier * 16) * dt;
        if (p.x > width + 8) {
          p.x = -8;
          p.tier = pickTier();
          p.y = Math.random();
        }
        const yy =
          height * 0.5 +
          (p.y - 0.5) * height * 0.76 +
          Math.sin(p.x * 0.025 + t * 2 + p.y * 6) * 4;
        ctx.fillStyle = colors[p.tier];
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(p.x, yy, 1.6 + p.tier * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const io = new IntersectionObserver((entries) => {
      visible = Boolean(entries[0]?.isIntersecting);
      if (visible && !reducedMotion && !raf) {
        raf = requestAnimationFrame(loop);
      }
    });
    io.observe(canvas);

    const loop = () => {
      raf = 0;
      if (!visible || reducedMotion) return;
      t += 0.016;
      drawFrame(0.016);
      raf = requestAnimationFrame(loop);
    };

    if (!reducedMotion) {
      raf = requestAnimationFrame(loop);
    }

    return () => {
      ro.disconnect();
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [theme]);

  return <canvas ref={canvasRef} className="tco-stream" aria-hidden="true" />;
}
