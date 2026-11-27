import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Reel } from '../types';
import { prefersReducedMotion, safeUrl, useReveal } from '../lib';

/* ------------------------------------------------------------------
   3D smartphone carousel.
   Animation core is adapted from the original bank-card carousel:
   continuous progress + magnetic "dwell" easing, smoothstep keyframes
   (centre -> adjacent -> edge -> off-screen), perspective 1350px,
   inertia-damped mouse tilt, stacked layers for real thickness,
   and a single requestAnimationFrame loop. No animation libraries.
------------------------------------------------------------------- */

const D = 1350; // perspective distance (same as the original)
const AUTO_SPEED = 0.096; // progress units / second (original: 0.0016 per 60fps frame)
const THICKNESS = [-4.5, -3, -1.5, 0, 1.5, 3, 4.5];
const BEZEL = 0.04; // bezel as a fraction of phone width
const SCREEN_AR = 16 / 9; // 9:16 vertical screen
const PHONE_AR = (1 - 2 * BEZEL) * SCREEN_AR + 2 * BEZEL; // height / width

const mod = (n: number, m: number) => ((n % m) + m) % m;
const smooth = (t: number) => t * t * (3 - 2 * t);

function Phone({ reel, slot, w, h, setRef, setVideo, eager }: {
  reel: Reel; slot: number; w: number; h: number;
  setRef: (i: number, el: HTMLDivElement | null) => void;
  setVideo: (i: number, el: HTMLVideoElement | null) => void;
  eager: boolean;
}) {
  const b = w * BEZEL;
  const radius = w * 0.15;
  const screenW = w - 2 * b;
  const screenH = h - 2 * b;
  return (
    <div
      ref={(el) => setRef(slot, el)}
      data-slot={slot}
      className="absolute left-0 top-0"
      style={{ width: w, height: h, transformStyle: 'preserve-3d', willChange: 'transform', visibility: 'hidden' }}
    >
      {THICKNESS.map((z, idx) => {
        const first = idx === 0;
        const last = idx === THICKNESS.length - 1;
        if (first) {
          // back glass / metal with camera module
          return (
            <div key={idx} className="absolute inset-0 overflow-hidden"
              style={{
                transform: `translateZ(${z}px) rotateY(180deg)`, backfaceVisibility: 'hidden', borderRadius: radius,
                background: 'linear-gradient(145deg,#2c2c31 0%,#16161a 45%,#232328 100%)',
                border: '1px solid rgba(255,255,255,0.12)',
              }}>
              <div className="absolute" style={{ right: w * 0.09, top: w * 0.09, width: w * 0.44, height: w * 0.44, borderRadius: w * 0.11, background: 'linear-gradient(145deg,#1d1d21,#0b0b0d)', border: '1px solid rgba(255,255,255,0.14)' }}>
                {[[0.08, 0.08], [0.08, 0.5], [0.5, 0.29]].map(([x, y], i) => (
                  <span key={i} className="absolute rounded-full" style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: '38%', height: '38%', background: 'radial-gradient(circle at 35% 30%,#4a5160 0%,#0c0d10 55%,#000 100%)', boxShadow: '0 0 0 2px #25252a, inset 0 0 6px rgba(120,150,255,0.25)' }} />
                ))}
              </div>
              <div className="absolute inset-0" style={{ background: 'linear-gradient(115deg,transparent 30%,rgba(255,255,255,0.07) 48%,transparent 62%)' }} />
            </div>
          );
        }
        if (!last) {
          // frame slices that create the metal edge / thickness
          const t = idx / (THICKNESS.length - 1);
          const shade = Math.round(52 + Math.sin(t * Math.PI) * 38);
          return (
            <div key={idx} className="absolute inset-0 pointer-events-none"
              style={{ transform: `translateZ(${z}px)`, borderRadius: radius, background: `rgb(${shade},${shade},${shade + 6})`, border: `1px solid rgba(190,190,200,${0.25 + 0.3 * Math.sin(t * Math.PI)})` }} />
          );
        }
        return (
          <div key={idx} className="absolute inset-0 overflow-hidden"
            style={{
              transform: `translateZ(${z}px)`, backfaceVisibility: 'hidden', borderRadius: radius,
              background: '#050506', border: '1px solid rgba(255,255,255,0.18)',
              boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.18)',
            }}>
            <div className="absolute overflow-hidden bg-black" style={{ left: b, top: b, width: screenW, height: screenH, borderRadius: radius - b * 0.85 }}>
              <video
                ref={(el) => { if (el) el.muted = true; setVideo(slot, el); }}
                src={reel.preview || reel.src}
                poster={reel.poster}
                muted loop playsInline
                preload={eager ? 'auto' : 'metadata'}
                aria-hidden="true"
                tabIndex={-1}
                className="absolute inset-0 h-full w-full object-cover"
                disablePictureInPicture
              />
              {/* glass glare that follows the mouse */}
              <div className="pointer-events-none absolute inset-0"
                style={{ background: 'linear-gradient(112deg, transparent calc(var(--glare, 50) * 1% - 22%), rgba(255,255,255,0.13) calc(var(--glare, 50) * 1%), transparent calc(var(--glare, 50) * 1% + 22%))' }} />
              <div className="pointer-events-none absolute inset-0" style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.06)', borderRadius: 'inherit' }} />
              {/* dynamic island */}
              <div className="absolute left-1/2 -translate-x-1/2 rounded-full bg-black" style={{ top: screenW * 0.03, width: screenW * 0.3, height: screenW * 0.085 }} />
            </div>
            {/* side buttons */}
            <span className="absolute rounded-sm" style={{ right: -1, top: h * 0.24, width: 3, height: h * 0.1, background: '#55555c' }} />
            <span className="absolute rounded-sm" style={{ left: -1, top: h * 0.2, width: 3, height: h * 0.06, background: '#55555c' }} />
            <span className="absolute rounded-sm" style={{ left: -1, top: h * 0.29, width: 3, height: h * 0.08, background: '#55555c' }} />
          </div>
        );
      })}
    </div>
  );
}

export default function PhoneCarousel({ reels, onOpen, modalOpen }: { reels: Reel[]; onOpen: (r: Reel) => void; modalOpen: boolean }) {
  const N = reels.length;
  const S = N === 0 ? 0 : N === 1 ? 1 : N >= 5 ? N : N * Math.ceil(5 / N);
  const slots = useMemo(() => Array.from({ length: S }, (_, i) => i), [S]);

  const secRef = useReveal<HTMLDivElement>();
  const stageRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const playing = useRef<boolean[]>([]);
  const offsets = useRef<number[]>([]);

  const progress = useRef(0);
  const target = useRef<number | null>(null);
  const mouse = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const paused = useRef({ hover: false, focus: false, offscreen: false, hidden: false, modal: false });
  const drag = useRef<{ id: number; x: number; y: number; start: number; moved: boolean; slot: number | null; lastX: number; lastT: number; vel: number } | null>(null);
  const dims = useRef({ w: 300, h: 515, vw: 1200, vh: 800 });
  const reduced = useRef(false);
  const activeRef = useRef(0);

  const [size, setSize] = useState({ w: 300, h: 515, stageH: 640 });
  const [active, setActive] = useState(0);

  // ---- responsive metrics ----
  useEffect(() => {
    reduced.current = prefersReducedMotion();
    const calc = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const stageH = Math.round(Math.min(720, Math.max(520, vh * 0.8)));
      // centre phone is magnified by D/(D-400) ≈ 1.42 by perspective; size the base accordingly
      let h = Math.min(stageH * 0.58, 560);
      let w = h / PHONE_AR;
      const maxW = (vw * 0.7) / 1.42;
      if (w > maxW) { w = maxW; h = w * PHONE_AR; }
      w = Math.round(w); h = Math.round(h);
      dims.current = { w, h, vw, vh };
      setSize({ w, h, stageH });
    };
    calc();
    window.addEventListener('resize', calc);
    return () => window.removeEventListener('resize', calc);
  }, []);

  // ---- pause conditions ----
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { paused.current.offscreen = !e.isIntersecting; }, { threshold: 0.05 });
    io.observe(el);
    const vis = () => { paused.current.hidden = document.hidden; };
    document.addEventListener('visibilitychange', vis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', vis); };
  }, []);

  // ---- global mouse tilt (inertia-damped in the loop) ----
  useEffect(() => {
    const move = (e: MouseEvent) => {
      mouse.current.tx = Math.max(-1, Math.min(1, (e.clientX - window.innerWidth / 2) / (window.innerWidth / 2)));
      mouse.current.ty = Math.max(-1, Math.min(1, (e.clientY - window.innerHeight / 2) / (window.innerHeight / 2)));
    };
    const leave = () => { mouse.current.tx = 0; mouse.current.ty = 0; };
    window.addEventListener('mousemove', move);
    document.addEventListener('mouseleave', leave);
    return () => { window.removeEventListener('mousemove', move); document.removeEventListener('mouseleave', leave); };
  }, []);

  // ---- main render loop ----
  useEffect(() => {
    if (S === 0) return;
    let raf = 0;
    let last = performance.now();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const p = paused.current;
      if (p.offscreen || p.hidden) return;

      const { w: W, h: H, vw } = dims.current;
      const m = mouse.current;
      const k = 1 - Math.pow(1 - 0.08, dt * 60);
      m.x += (m.tx - m.x) * k;
      m.y += (m.ty - m.y) * k;

      // ---- progress ----
      const dragging = drag.current?.moved === true;
      if (S > 1 && !dragging) {
        if (target.current !== null) {
          if (reduced.current) { progress.current = target.current; target.current = null; }
          else {
            progress.current += (target.current - progress.current) * (1 - Math.pow(1 - 0.075, dt * 60));
            if (Math.abs(target.current - progress.current) < 0.002) { progress.current = target.current; target.current = null; }
          }
        } else if (!reduced.current && !p.hover && !p.focus && !p.modal) {
          progress.current += AUTO_SPEED * dt;
        }
      }

      const cp = progress.current;
      const rounded = Math.round(cp);
      const diff = cp - rounded;
      // magnetic dwell at the front, then accelerate to the next phone (original easing)
      const eased = Math.sign(diff) * Math.pow(Math.abs(diff) * 2, 4.2) / 2;
      const virtual = dragging || target.current !== null ? cp : rounded + eased;

      const act = mod(rounded, S);
      if (act !== activeRef.current) { activeRef.current = act; setActive(act % N); }

      stageRef.current?.style.setProperty('--glare', String(50 + m.x * 34));

      const half = S / 2;
      for (let i = 0; i < S; i++) {
        const el = slotRefs.current[i];
        if (!el) continue;
        let offset = i - virtual;
        while (offset > half) offset -= S;
        while (offset < -half) offset += S;
        let o2 = i - rounded; // integer slot offset used for tap targets
        while (o2 > half) o2 -= S;
        while (o2 < -half) o2 += S;
        offsets.current[i] = o2;
        const abs = Math.abs(offset);
        const sign = Math.sign(offset);

        if (abs > 3) { el.style.visibility = 'hidden'; continue; }
        el.style.visibility = 'visible';

        const x1 = W * 1.05;
        let x = 0, z = 0, rot = 0;
        if (abs <= 1) {
          const e = smooth(abs);
          x = sign * e * x1;
          z = 400 + e * (220 - 400);
          rot = e * 62;
        } else if (abs <= 2) {
          const e = smooth(abs - 1);
          const zEnd = -60;
          const sEnd = D / (D - zEnd);
          const xEnd = Math.max(x1 + 10, vw / 2 / sEnd + W * 0.1);
          x = sign * (x1 + e * (xEnd - x1));
          z = 220 + e * (zEnd - 220);
          rot = 62 + e * (82 - 62);
        } else {
          const e = smooth(Math.min(abs - 2, 1));
          const zStart = -60, zEnd = -250;
          const s2 = D / (D - zStart);
          const x2 = Math.max(x1 + 10, vw / 2 / s2 + W * 0.1);
          const s3 = D / (D - zEnd);
          const x3 = (vw / 2 + W * s3 + 100) / s3;
          x = sign * (x2 + e * (x3 - x2));
          z = zStart + e * (zEnd - zStart);
          rot = 82 + e * (100 - 82);
        }

        const center = Math.max(0, 1 - abs);
        const tiltY = reduced.current ? 0 : m.x * 14 * center;
        const tiltX = reduced.current ? 0 : -m.y * 10 * center;
        el.style.zIndex = String(Math.round(z) + 500);
        el.style.transform = `translate3d(${x.toFixed(2)}px,0,${z.toFixed(2)}px) rotateY(${(-sign * rot + tiltY).toFixed(2)}deg) rotateX(${tiltX.toFixed(2)}deg) rotateZ(${(-1.5 * center).toFixed(2)}deg)`;

        // only decode video for phones near the centre
        const v = videoRefs.current[i];
        if (v) {
          const want = !reduced.current && abs <= 2.2 && !p.modal;
          if (want !== playing.current[i]) {
            playing.current[i] = want;
            if (want) v.play().catch(() => { playing.current[i] = false; });
            else v.pause();
          }
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [S, N]);

  // ---- navigation ----
  const go = useCallback((delta: number) => {
    if (S < 2) return;
    const base = target.current ?? Math.round(progress.current);
    target.current = base + delta;
  }, [S]);

  const open = useCallback((slot: number) => onOpen(reels[slot % N]), [N, onOpen, reels]);
  useEffect(() => { paused.current.modal = modalOpen; }, [modalOpen]);

  // ---- pointer: swipe / drag / tap ----
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = (e.target as HTMLElement).closest('[data-slot]') as HTMLElement | null;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: progress.current, moved: false, slot: el ? Number(el.dataset.slot) : null, lastX: e.clientX, lastT: performance.now(), vel: 0 };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.moved) {
      if (Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(e.clientY - d.y)) {
        d.moved = true;
        target.current = null;
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ }
      } else return;
    }
    const sens = dims.current.w * 1.3;
    progress.current = d.start - dx / sens;
    const now = performance.now();
    const dtm = Math.max(1, now - d.lastT);
    d.vel = d.vel * 0.7 + ((e.clientX - d.lastX) / dtm) * 0.3; // px/ms
    d.lastX = e.clientX; d.lastT = now;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId) return;
    if (d.moved) {
      const sens = dims.current.w * 1.3;
      const projected = progress.current - (d.vel * 220) / sens; // inertia
      const base = Math.round(d.start);
      const t = Math.max(base - 1, Math.min(base + 1, Math.round(projected)));
      target.current = t;
    } else if (d.slot !== null) {
      const off = offsets.current[d.slot] ?? 0;
      if (off === 0) open(d.slot);
      else if (Math.abs(off) <= 1) go(off);
    }
  };
  const onPointerCancel = () => { if (drag.current?.moved) target.current = Math.round(progress.current); drag.current = null; };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(activeRef.current); }
  };

  const goTo = (reelIdx: number) => {
    if (S < 2) return;
    const cur = Math.round(progress.current);
    const curReel = mod(cur, S) % N;
    let delta = reelIdx - curReel;
    if (delta > N / 2) delta -= N;
    if (delta < -N / 2) delta += N;
    target.current = (target.current ?? cur) + delta;
  };

  if (N === 0) return null;
  const reel = reels[active] ?? reels[0];
  const has = (v?: string | string[]) => (Array.isArray(v) ? v.length > 0 : Boolean(v && v.trim()));

  return (
    <section id="reels" aria-labelledby="reels-title" className="relative border-t hair">
      <div className="px-5 pt-24 sm:px-8 sm:pt-32">
      <div ref={secRef} className="reveal mx-auto max-w-7xl">
        <p className="eyebrow">Short-form &amp; client reels</p>
        <h2 id="reels-title" className="display mt-4 text-5xl sm:text-7xl">Reel portfolio</h2>
        <p className="mt-5 max-w-xl text-[1.05rem] leading-relaxed text-mute">
          Swipe, drag or use the arrows. Tap the front phone to watch the full video in a clean, large player.
        </p>
      </div>
      </div>

      <div
        ref={stageRef}
        role="region"
        aria-roledescription="carousel"
        aria-label="Reel portfolio carousel. Use left and right arrow keys to change reel, Enter to open the video."
        tabIndex={0}
        onKeyDown={onKey}
        onFocus={() => { paused.current.focus = true; }}
        onBlur={() => { paused.current.focus = false; }}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') paused.current.hover = true; }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') paused.current.hover = false; }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        className="relative mt-4 w-full cursor-grab select-none overflow-hidden active:cursor-grabbing"
        style={{ height: size.stageH, perspective: `${D}px`, touchAction: 'pan-y', background: 'radial-gradient(50% 55% at 50% 52%, rgba(255,255,255,0.055), transparent 70%)' }}
      >
        <div className="absolute left-1/2 top-1/2" style={{ width: size.w, height: size.h, marginLeft: -size.w / 2, marginTop: -size.h / 2, transformStyle: 'preserve-3d' }}>
          {slots.map((i) => (
            <Phone
              key={i}
              slot={i}
              reel={reels[i % N]}
              w={size.w}
              h={size.h}
              eager={i < 3}
              setRef={(idx, el) => { slotRefs.current[idx] = el; }}
              setVideo={(idx, el) => { videoRefs.current[idx] = el; }}
            />
          ))}
        </div>
        {/* floor glow */}
        <div aria-hidden className="pointer-events-none absolute bottom-6 left-1/2 h-10 w-[min(520px,70vw)] -translate-x-1/2 rounded-[50%] bg-white/[0.05] blur-2xl" />
      </div>

      <div className="px-5 pb-24 sm:px-8 sm:pb-32">
      <div className="mx-auto max-w-7xl">
        <div className="flex items-center justify-center gap-5">
          <button onClick={() => go(-1)} disabled={N < 2} aria-label="Previous reel" className="grid h-12 w-12 place-items-center rounded-full border border-white/20 transition hover:border-white hover:bg-white/10 disabled:opacity-30">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
          <div className="flex items-center gap-2" role="tablist" aria-label="Choose reel">
            {reels.map((r, i) => (
              <button key={r.id} role="tab" aria-selected={i === active} aria-label={`Reel ${i + 1}: ${r.title}`} onClick={() => goTo(i)}
                className={`h-2 rounded-full transition-all ${i === active ? 'w-8 bg-accent' : 'w-2 bg-white/30 hover:bg-white/60'}`} />
            ))}
          </div>
          <button onClick={() => go(1)} disabled={N < 2} aria-label="Next reel" className="grid h-12 w-12 place-items-center rounded-full border border-white/20 transition hover:border-white hover:bg-white/10 disabled:opacity-30">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
          </button>
        </div>

        {/* project details — update with the selected phone */}
        <div key={reel.id} aria-live="polite" className="mx-auto mt-12 grid max-w-4xl gap-8 rounded-3xl border hair bg-panel p-6 sm:p-10 md:grid-cols-[1.4fr_1fr]" style={{ animation: 'fadeUp .5s ease both' }}>
          <div>
            <p className="eyebrow">{String(active + 1).padStart(2, '0')} / {String(N).padStart(2, '0')}{has(reel.client) ? ` · ${reel.client}` : ''}</p>
            <h3 className="display mt-3 text-4xl sm:text-5xl">{reel.title}</h3>
            {has(reel.description) && <p className="mt-4 leading-relaxed text-[#c9c9cc]">{reel.description}</p>}
            <button onClick={() => open(active)} className="btn btn-solid mt-7">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
              Watch full video
            </button>
          </div>
          <dl className="space-y-5 text-sm">
            {has(reel.role) && <div><dt className="eyebrow">My role</dt><dd className="mt-1.5 text-[#d6d6d8]">{reel.role}</dd></div>}
            {has(reel.techniques) && <div><dt className="eyebrow">Editing techniques</dt><dd className="mt-2 flex flex-wrap gap-1.5">{reel.techniques.map((t) => <span key={t} className="rounded-full border border-white/15 px-3 py-1 text-xs text-[#d6d6d8]">{t}</span>)}</dd></div>}
            {has(reel.software) && <div><dt className="eyebrow">Software</dt><dd className="mt-2 flex flex-wrap gap-1.5">{reel.software.map((t) => <span key={t} className="rounded-full border border-white/15 px-3 py-1 text-xs text-[#d6d6d8]">{t}</span>)}</dd></div>}
            {has(reel.date) && <div><dt className="eyebrow">Project date</dt><dd className="mt-1.5 text-[#d6d6d8]">{reel.date}</dd></div>}
          </dl>
        </div>
        <p className="sr-only" aria-live="polite">Showing reel {active + 1} of {N}: {reel.title}</p>
      </div>
      </div>
      <style>{`@keyframes fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}} @media (prefers-reduced-motion: reduce){[style*="fadeUp"]{animation:none!important}}`}</style>
    </section>
  );
}

/** Large clean player: no phone frame, no 3D. */
export function VideoModal({ reel, onClose }: { reel: Reel | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const vref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (reel && !d.open) d.showModal();
    if (!reel && d.open) d.close();
  }, [reel]);
  return (
    <dialog
      ref={ref}
      className="player"
      aria-label={reel ? `Video player: ${reel.title}` : 'Video player'}
      onClose={() => { vref.current?.pause(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
    >
      {reel && (
        <div className="relative flex max-h-[100dvh] w-full flex-col items-center justify-center gap-3 p-3 sm:p-6">
          <button onClick={() => ref.current?.close()} aria-label="Close video" className="absolute right-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-full bg-white/10 backdrop-blur transition hover:bg-white/25 sm:right-6 sm:top-6">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
          <video
            ref={vref}
            key={reel.id}
            src={safeUrl(reel.src)}
            poster={reel.poster}
            controls autoPlay playsInline
            controlsList="nodownload"
            className="max-h-[calc(100dvh-5.5rem)] max-w-full rounded-xl bg-black shadow-2xl"
          />
          <p className="text-center text-sm text-mute">{reel.title}{reel.client ? ` · ${reel.client}` : ''}</p>
        </div>
      )}
    </dialog>
  );
}
