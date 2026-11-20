import React, { useEffect, useRef } from 'react';
import { AtmospherePresetId } from '../context/AudioContext';
import { useReducedMotionPref } from '../context/MotionPreferencesContext';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  angle: number;
  spin: number;
}

export interface AmbientFocusCanvasProps {
  mood: AtmospherePresetId | null;
  className?: string;
}

export function AmbientFocusCanvas({ mood, className = '' }: AmbientFocusCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = useReducedMotionPref();

  useEffect(() => {
    if (reducedMotion || !mood || mood === 'silent') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId: number | null = null;
    let width = 0;
    let height = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

    const count = mood === 'rain' ? 36 : mood === 'park' ? 24 : 18;
    const particles: Particle[] = Array.from({ length: count }).map((_, i) => {
      if (mood === 'rain') {
        return {
          x: Math.random() * (width || 400),
          y: Math.random() * (height || 400),
          vx: -0.6 - Math.random() * 0.4,
          vy: 2.8 + Math.random() * 1.8,
          size: 10 + Math.random() * 10,
          alpha: 0.14 + Math.random() * 0.16,
          angle: 0,
          spin: 0,
        };
      }
      if (mood === 'cafe') {
        return {
          x: (width || 400) * (0.2 + Math.random() * 0.6),
          y: (height || 400) * (0.45 + Math.random() * 0.55),
          vx: (Math.random() - 0.5) * 0.25,
          vy: -0.32 - Math.random() * 0.35,
          size: 16 + Math.random() * 20,
          alpha: 0.08 + Math.random() * 0.1,
          angle: i * 0.9,
          spin: 0.015 + Math.random() * 0.015,
        };
      }
      // park: drifting sakura petals
      return {
        x: Math.random() * (width || 400),
        y: Math.random() * (height || 400),
        vx: 0.35 + Math.random() * 0.45,
        vy: 0.4 + Math.random() * 0.45,
        size: 5 + Math.random() * 4,
        alpha: 0.22 + Math.random() * 0.22,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.025,
      };
    });

    let lastTime = performance.now();

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = null;
        return;
      }
      const dt = Math.min(40, now - lastTime) / 16.67;
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        if (mood === 'rain') {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y > height + 20) {
            p.y = -20;
            p.x = Math.random() * (width + 40);
          }
          if (p.x < -20) p.x = width + 10;

          ctx.strokeStyle = `rgba(59, 111, 214, ${p.alpha})`;
          ctx.lineWidth = 1.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - 2.2, p.y + p.size);
          ctx.stroke();
        } else if (mood === 'cafe') {
          p.angle += p.spin * dt;
          p.x += (p.vx + Math.sin(p.angle) * 0.22) * dt;
          p.y += p.vy * dt;
          if (p.y < -30) {
            p.y = height + 20;
            p.x = width * (0.2 + Math.random() * 0.6);
          }

          const fade = Math.max(0, Math.min(1, p.y / Math.max(1, height * 0.85)));
          const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.size);
          grad.addColorStop(0, `rgba(183, 121, 31, ${p.alpha * fade})`);
          grad.addColorStop(1, 'rgba(183, 121, 31, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (mood === 'park') {
          p.angle += p.spin * dt;
          p.x += (p.vx + Math.sin(p.angle * 0.8) * 0.25) * dt;
          p.y += p.vy * dt;
          if (p.y > height + 16 || p.x > width + 16) {
            if (Math.random() > 0.4) {
              p.y = -12;
              p.x = Math.random() * width;
            } else {
              p.x = -12;
              p.y = Math.random() * height * 0.7;
            }
          }

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          ctx.fillStyle = `rgba(236, 95, 140, ${p.alpha})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.56, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (!document.hidden && rafId === null) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else {
        start();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    start();

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      ro?.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [mood, reducedMotion]);

  if (reducedMotion || !mood || mood === 'silent') return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 w-full h-full ${className}`}
    />
  );
}
