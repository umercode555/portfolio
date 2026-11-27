import { useEffect, useRef, useState } from 'react';
import type { Content } from './types';
import defaultContent from './content/default.json';

export const DEFAULT_CONTENT = defaultContent as unknown as Content;

/** Only allow http(s), mailto and same-site paths in hrefs / srcs. */
export function safeUrl(url: string | undefined | null): string {
  if (!url) return '#';
  const u = url.trim();
  if (u.startsWith('/') && !u.startsWith('//')) return u;
  if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
  return '#';
}

export function ytId(input: string): string | null {
  const m = input.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/) || input.match(/^([\w-]{11})$/);
  return m ? m[1] : null;
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export async function loadContent(): Promise<Content> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const r = await fetch('/api/content', { signal: ctrl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error('bad status');
    const data = await r.json();
    if (!data || !Array.isArray(data.reels)) throw new Error('bad shape');
    return data as Content;
  } catch {
    return DEFAULT_CONTENT; // API unavailable (e.g. static preview): show bundled content
  } finally {
    clearTimeout(timer);
  }
}

/** Adds `.in` once the element scrolls into view. */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) { el.classList.add('in'); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

/** Animates the first number found in `display` (e.g. "2,050,815+" or "4.68K") when scrolled into view. */
export function useCountUp(display: string) {
  const ref = useRef<HTMLSpanElement>(null);
  const [text, setText] = useState(display);
  useEffect(() => {
    const m = display.match(/[\d,]*\.?\d+/);
    const el = ref.current;
    if (!m || !el || prefersReducedMotion() || !('IntersectionObserver' in window)) { setText(display); return; }
    const raw = m[0];
    const target = parseFloat(raw.replace(/,/g, ''));
    const decimals = raw.includes('.') ? raw.split('.')[1].length : 0;
    const commas = raw.includes(',');
    const fmt = (n: number) => {
      const s = n.toFixed(decimals);
      return commas ? Number(s).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : s;
    };
    setText(display.replace(raw, fmt(0)));
    let raf = 0;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const dur = 1600;
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / dur);
        const eased = 1 - Math.pow(1 - p, 4);
        setText(display.replace(raw, fmt(target * eased)));
        if (p < 1) raf = requestAnimationFrame(step);
        else setText(display);
      };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.6 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [display]);
  return { ref, text };
}
