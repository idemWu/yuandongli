"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";

interface Particle {
  x: number;
  y: number;
  radius: number;
  speedX: number;
  speedY: number;
  alpha: number;
}

const PARTICLE_COLOR = "59, 130, 246";
const PARTICLE_MIN_SIZE = 0.8;
const PARTICLE_MAX_SIZE = 2.3;

function createParticles(width: number, height: number, count: number): Particle[] {
  const particles: Particle[] = [];
  for (let index = 0; index < count; index += 1) {
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: PARTICLE_MIN_SIZE + Math.random() * (PARTICLE_MAX_SIZE - PARTICLE_MIN_SIZE),
      speedX: (Math.random() - 0.5) * 0.18,
      speedY: (Math.random() - 0.5) * 0.18,
      alpha: 0.22 + Math.random() * 0.45,
    });
  }
  return particles;
}

function ParticleCanvas({ reduceMotion }: { reduceMotion: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<number | null>(null);
  const particlesRef = useRef<Particle[]>([]);

  useEffect(() => {
    if (reduceMotion) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const setupCanvas = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const count = width < 768 ? 28 : 68;
      particlesRef.current = createParticles(width, height, count);
    };

    const draw = () => {
      const width = canvas.width;
      const height = canvas.height;

      context.clearRect(0, 0, width, height);

      for (const particle of particlesRef.current) {
        particle.x += particle.speedX;
        particle.y += particle.speedY;

        if (particle.x < -10) particle.x = width + 10;
        if (particle.x > width + 10) particle.x = -10;
        if (particle.y < -10) particle.y = height + 10;
        if (particle.y > height + 10) particle.y = -10;

        context.beginPath();
        context.fillStyle = `rgba(${PARTICLE_COLOR}, ${particle.alpha})`;
        context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        context.fill();
      }

      frameRef.current = window.requestAnimationFrame(draw);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (frameRef.current !== null) {
          window.cancelAnimationFrame(frameRef.current);
          frameRef.current = null;
        }
        return;
      }

      if (frameRef.current === null) {
        frameRef.current = window.requestAnimationFrame(draw);
      }
    };

    setupCanvas();
    frameRef.current = window.requestAnimationFrame(draw);

    window.addEventListener("resize", setupCanvas);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
      }
      window.removeEventListener("resize", setupCanvas);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [reduceMotion]);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 z-0 opacity-80" aria-hidden />;
}

export default function AIHeroPage() {
  const [isMounted, setIsMounted] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [mousePosition, setMousePosition] = useState({ x: 50, y: 30 });
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    setIsMounted(true);
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(mediaQuery.matches);
    const onChange = (event: MediaQueryListEvent) => setReduceMotion(event.matches);
    mediaQuery.addEventListener("change", onChange);

    return () => mediaQuery.removeEventListener("change", onChange);
  }, []);

  const onMouseMove = (event: React.MouseEvent<HTMLElement>) => {
    if (reduceMotion) return;
    if (frameRef.current !== null) return;

    const { currentTarget, clientX, clientY } = event;
    frameRef.current = window.requestAnimationFrame(() => {
      const rect = currentTarget.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * 100;
      const y = ((clientY - rect.top) / rect.height) * 100;
      setMousePosition({ x, y });
      frameRef.current = null;
    });
  };

  const glowStyle = useMemo(
    () =>
      ({
        "--glow-x": `${mousePosition.x}%`,
        "--glow-y": `${mousePosition.y}%`,
      }) as CSSProperties,
    [mousePosition.x, mousePosition.y],
  );

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#070B14] text-white" style={glowStyle}>
      <ParticleCanvas reduceMotion={reduceMotion} />

      <div className="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(circle_at_var(--glow-x)_var(--glow-y),rgba(59,130,246,0.26),transparent_34%)] transition-[background] duration-300" />
      <div className="grid-overlay pointer-events-none absolute inset-0 z-[1] opacity-50" />
      <div className="pointer-events-none absolute left-1/2 top-16 z-[1] h-[26rem] w-[26rem] -translate-x-1/2 rounded-full bg-violet-500/20 blur-[120px]" />

      <header className="relative z-10 border-b border-white/10">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
          <Link href="/" className="text-sm text-slate-300 transition hover:text-white">
            ← 返回首页
          </Link>
          <span className="rounded-full border border-blue-300/20 bg-blue-300/10 px-3 py-1 text-xs tracking-wide text-blue-200">
            AI HERO LAB
          </span>
        </div>
      </header>

      <main onMouseMove={onMouseMove} className="relative z-10 mx-auto flex min-h-[calc(100vh-74px)] w-full max-w-6xl items-center px-6 py-14">
        <section className="w-full max-w-3xl">
          <p
            className={`mb-4 inline-flex rounded-full border border-blue-300/30 bg-blue-300/10 px-4 py-1 text-sm tracking-wide text-blue-200 transition-all duration-700 ${isMounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"}`}
          >
            Build Smarter • Launch Faster
          </p>

          <h1
            className={`text-balance text-4xl font-semibold leading-tight tracking-tight text-white transition-all duration-700 md:text-6xl ${isMounted ? "translate-y-0 opacity-100" : "translate-y-5 opacity-0"}`}
          >
            让你的 AI 产品首页，
            <span className="bg-gradient-to-r from-blue-400 via-violet-300 to-cyan-300 bg-clip-text text-transparent">
              一眼就有未来感
            </span>
          </h1>

          <p
            className={`mt-6 max-w-2xl text-base leading-relaxed text-slate-300 transition-all delay-100 duration-700 md:text-lg ${isMounted ? "translate-y-0 opacity-100" : "translate-y-5 opacity-0"}`}
          >
            使用可组合的视觉模块、平滑的微交互和高性能动效，快速搭建一块具有科技气质的 Hero 区。既能打动用户，也能在面试场景中体现你的 UI
            审美与工程能力。
          </p>

          <div
            className={`mt-10 flex flex-wrap items-center gap-4 transition-all delay-200 duration-700 ${isMounted ? "translate-y-0 opacity-100" : "translate-y-5 opacity-0"}`}
          >
            <button
              type="button"
              className="hero-cta group relative inline-flex items-center gap-2 overflow-hidden rounded-xl border border-blue-200/25 bg-gradient-to-r from-blue-500 to-violet-500 px-6 py-3 text-sm font-medium text-white shadow-[0_0_0_0_rgba(59,130,246,0.6)] transition-all duration-300 hover:scale-[1.03] hover:shadow-[0_0_40px_6px_rgba(59,130,246,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070B14]"
            >
              <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent transition duration-500 group-hover:translate-x-full" />
              <span className="relative">开始搭建 Hero</span>
              <span className="relative transition-transform group-hover:translate-x-1">→</span>
            </button>

            <button
              type="button"
              className="rounded-xl border border-white/20 bg-white/5 px-6 py-3 text-sm font-medium text-slate-100 transition-all duration-300 hover:scale-[1.02] hover:border-blue-200/40 hover:bg-white/10"
            >
              查看演示案例
            </button>
          </div>

          <div
            className={`mt-10 grid max-w-xl grid-cols-1 gap-3 text-sm text-slate-300 transition-all delay-300 duration-700 sm:grid-cols-3 ${isMounted ? "translate-y-0 opacity-100" : "translate-y-5 opacity-0"}`}
          >
            <div className="rounded-lg border border-white/10 bg-white/5 px-4 py-3">50+ 可复用模块</div>
            <div className="rounded-lg border border-white/10 bg-white/5 px-4 py-3">120 FPS 优化策略</div>
            <div className="rounded-lg border border-white/10 bg-white/5 px-4 py-3">全端响应式适配</div>
          </div>
        </section>
      </main>

      <style jsx>{`
        .grid-overlay {
          background-image:
            linear-gradient(to right, rgba(148, 163, 184, 0.1) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(148, 163, 184, 0.1) 1px, transparent 1px);
          background-size: 36px 36px;
          mask-image: radial-gradient(circle at center, black 28%, transparent 90%);
        }

        @media (prefers-reduced-motion: reduce) {
          .hero-cta {
            transition: none;
          }
        }
      `}</style>
    </div>
  );
}
