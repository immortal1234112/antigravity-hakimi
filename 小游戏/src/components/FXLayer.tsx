import React, { useEffect, useRef } from 'react';

export type ParticleType = 'refine' | 'overclock' | 'explode';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
  gravity: number;
}

// 全局事件总线，任意组件直接调用 spawnParticles(x, y, 'overclock') 即可
export function spawnParticles(x: number, y: number, type: ParticleType): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('cyber-fx-spawn', { detail: { x, y, type } }),
  );
}

// 全局炸炉震屏事件总线
export function triggerScreenShake(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('cyber-fx-shake'));
}

const PALETTES: Record<ParticleType, string[]> = {
  refine: ['#A855F7', '#22D3EE', '#E879F9', '#FFFFFF'],
  overclock: ['#F59E0B', '#FDE047', '#22D3EE', '#FFFFFF'],
  explode: ['#F43F5E', '#FB7185', '#9F1239', '#FCA5A5'],
};

export const FXLayer: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const handleSpawn = (e: Event) => {
      const { x, y, type } = (e as CustomEvent).detail as {
        x: number;
        y: number;
        type: ParticleType;
      };
      const colors = PALETTES[type];
      const count = type === 'overclock' ? 48 : type === 'explode' ? 40 : 28;

      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed =
          type === 'explode'
            ? 3 + Math.random() * 9
            : 2 + Math.random() * 6;
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (type === 'overclock' ? 2 : 0),
          size:
            type === 'overclock'
              ? 2.5 + Math.random() * 3.5
              : 2 + Math.random() * 3,
          color: colors[Math.floor(Math.random() * colors.length)],
          alpha: 1,
          decay: 0.018 + Math.random() * 0.02,
          gravity: type === 'explode' ? 0.25 : 0.08,
        });
      }
    };

    window.addEventListener('cyber-fx-spawn', handleSpawn);

    let rafId = 0;
    const loop = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const list = particlesRef.current;

      for (let i = list.length - 1; i >= 0; i -= 1) {
        const p = list[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.alpha -= p.decay;

        if (p.alpha <= 0) {
          list.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.shadowBlur = 10;
        ctx.shadowColor = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('cyber-fx-spawn', handleSpawn);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-50"
    />
  );
};
