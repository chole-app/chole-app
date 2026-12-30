"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Real ball colours, each with a shaded edge so white balls also show on the light theme. */
const COLOURS = [
  { light: "#ffffff", base: "#f1f1ec", edge: "#a9a9a2" },
  { light: "#ffd9a8", base: "#ff9a2e", edge: "#c96508" },
] as const;

/** Rockets: launch time (s), where across the screen they burst (0-1) and how high (0-1 from the top). */
const ROCKETS = [
  { at: 0, x: 0.5, y: 0.24 },
  { at: 0.35, x: 0.2, y: 0.34 },
  { at: 0.65, x: 0.8, y: 0.3 },
  { at: 1.1, x: 0.35, y: 0.18 },
  { at: 1.4, x: 0.68, y: 0.2 },
  { at: 1.85, x: 0.5, y: 0.3 },
];
const RISE = 0.6;
const BALLS_PER_BURST = 30;
const BALL_LIFE = 2.4;
const GRAVITY = 900;
const DURATION = Math.max(...ROCKETS.map((r) => r.at)) + RISE + BALL_LIFE;

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  colour: number;
  age: number;
}

/** One shaded ball, drawn once per colour and then stamped: far cheaper than a gradient per ball per frame. */
function ballSprite({ light, base, edge }: (typeof COLOURS)[number]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const fill = g.createRadialGradient(23, 20, 2, 32, 32, 31);
    fill.addColorStop(0, light);
    fill.addColorStop(0.65, base);
    fill.addColorStop(1, edge);
    g.fillStyle = fill;
    g.beginPath();
    g.arc(32, 32, 31, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

/**
 * Fireworks made of ping-pong balls, over the whole screen (dialogs included) for a few seconds.
 * Never blocks taps, and is skipped for players who ask their device for less motion.
 * `onDone` must be stable: a new function restarts the show.
 */
function BallFireworks({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onDone();
      return;
    }
    const sprites = COLOURS.map(ballSprite);
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const stamp = (x: number, y: number, r: number, colour: number, alpha: number) => {
      g.globalAlpha = alpha;
      g.drawImage(sprites[colour], x - r, y - r, r * 2, r * 2);
    };

    let balls: Ball[] = [];
    const burst = new Set<number>();
    let elapsed = 0;
    let last: number | null = null;
    let frame = 0;

    const tick = (now: number) => {
      // Capped, so a stalled tab resumes smoothly instead of jumping.
      const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.05);
      last = now;
      elapsed += dt;
      g.clearRect(0, 0, w, h);

      ROCKETS.forEach((rocket, i) => {
        const p = (elapsed - rocket.at) / RISE;
        if (p < 0 || burst.has(i)) return;
        const x = rocket.x * w;
        const top = rocket.y * h;
        if (p < 1) {
          // Rising ball, slowing towards the top, with a short trail of smaller ones.
          for (let k = 4; k >= 0; k--) {
            const q = Math.max(0, p - k * 0.05);
            stamp(x, h - (h - top) * (1 - (1 - q) ** 2), 8 - k * 1.3, i % 2, 1 - k * 0.2);
          }
          return;
        }
        burst.add(i);
        const power = Math.min(520, Math.max(300, w * 0.6));
        for (let k = 0; k < BALLS_PER_BURST; k++) {
          const angle = (k / BALLS_PER_BURST) * Math.PI * 2 + Math.random() * 0.2;
          const speed = power * (0.35 + Math.random() * 0.65);
          balls.push({
            x,
            y: top,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 120,
            r: 5 + Math.random() * 5,
            colour: k % 2,
            age: 0,
          });
        }
      });

      balls = balls.filter((b) => b.age < BALL_LIFE);
      for (const b of balls) {
        b.age += dt;
        b.vx *= 1 - 0.8 * dt;
        b.vy += GRAVITY * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        // They are ping-pong balls: bounce off the bottom of the screen.
        if (b.y > h - b.r && b.vy > 0) {
          b.y = h - b.r;
          b.vy *= -0.72;
        }
        stamp(b.x, b.y, b.r, b.colour, Math.max(0, Math.min(1, (BALL_LIFE - b.age) / 0.5)));
      }

      if (elapsed < DURATION) frame = requestAnimationFrame(tick);
      else onDone();
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [onDone]);

  return createPortal(
    <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[60] size-full" />,
    document.body,
  );
}

const START_EVENT = "chole:fireworks";

/** Starts the fireworks from anywhere in the app. */
export const startFireworks = () => window.dispatchEvent(new Event(START_EVENT));

/** Sits in the app layout, so a show goes on while the player moves to another page. */
export function FireworksHost() {
  const [show, setShow] = useState(0); // 0 = nothing playing; a new number restarts the show
  const end = useCallback(() => setShow(0), []);
  useEffect(() => {
    const start = () => setShow((n) => n + 1);
    window.addEventListener(START_EVENT, start);
    return () => window.removeEventListener(START_EVENT, start);
  }, []);
  return show > 0 ? <BallFireworks key={show} onDone={end} /> : null;
}
