import { useEffect, useRef } from "react";
import "./heroParticles.css";

/** Glowing particles orbiting the centre of the hero. */
export default function HeroParticles() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const colors = ["45,212,191", "56,189,248", "250,204,21"];
    const dots = Array.from({ length: 46 }, (_, i) => ({
      angle: Math.random() * Math.PI * 2,
      orbit: 0.35 + Math.random() * 0.65,
      speed: 0.05 + Math.random() * 0.09, // radians per second
      size: 1 + Math.random() * 1.8,
      color: colors[i % 7 === 0 ? 2 : i % 2],
    }));
    let width = 0;
    let height = 0;
    let frame = 0;

    const draw = (time: number) => {
      const t = time / 1000;
      ctx.clearRect(0, 0, width, height);
      for (const d of dots) {
        const a = d.angle + t * d.speed;
        const x = width / 2 + Math.cos(a) * d.orbit * width * 0.52;
        const y = height / 2 + Math.sin(a) * d.orbit * height * 0.48;
        const shine = 0.55 + 0.45 * Math.sin(t * 1.8 + d.angle * 5);
        const glow = ctx.createRadialGradient(x, y, 0, x, y, d.size * 6);
        glow.addColorStop(0, `rgba(${d.color},${shine})`);
        glow.addColorStop(0.25, `rgba(${d.color},${shine * 0.45})`);
        glow.addColorStop(1, `rgba(${d.color},0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, d.size * 6, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!still) frame = requestAnimationFrame(draw);
    };

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      cancelAnimationFrame(frame);
      draw(performance.now());
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="hero-particles" />;
}
