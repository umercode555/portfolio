import { useEffect, useState, type ReactNode } from 'react';
import type { Content, OltreVideo } from '../types';
import { safeUrl, useCountUp, useReveal, ytId } from '../lib';

const Arrow = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 17L17 7M8 7h9v9" /></svg>
);
const Play = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg>
);
const Download = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14" /></svg>
);

function Reveal({ children, className = '', delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useReveal<HTMLDivElement>();
  return <div ref={ref} className={`reveal ${className}`} style={delay ? { transitionDelay: `${delay}ms` } : undefined}>{children}</div>;
}

function SectionHead({ eyebrow, title, id, children }: { eyebrow: string; title: ReactNode; id: string; children?: ReactNode }) {
  return (
    <Reveal className="mb-12 sm:mb-16">
      <p className="eyebrow">{eyebrow}</p>
      <h2 id={id} className="display mt-4 text-5xl sm:text-7xl">{title}</h2>
      {children}
    </Reveal>
  );
}

/* ------------------------------ Header ------------------------------ */
export function Header({ c }: { c: Content }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const links = [['Featured', '#featured'], ['Client work', '#client-work'], ['Reels', '#reels'], ['Experience', '#experience'], ['About', '#about'], ['Contact', '#contact']];
  return (
    <header className={`fixed inset-x-0 top-0 z-40 px-5 transition-colors sm:px-8 ${scrolled || open ? 'bg-black/80 backdrop-blur-xl border-b hair' : ''}`}>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between">
        <a href="#top" className="flex items-center gap-2.5 text-[0.95rem] font-medium tracking-tight">
          <span className="rec-dot h-2 w-2 rounded-full bg-accent" aria-hidden />
          {c.profile.name}
        </a>
        <nav aria-label="Primary" className="hidden items-center gap-7 text-sm text-mute lg:flex">
          {links.map(([l, h]) => <a key={h} href={h} className="transition hover:text-white">{l}</a>)}
          {c.cv && <a href="/api/cv" className="btn btn-solid !py-2 !px-4 !text-[0.82rem]"><Download />CV</a>}
        </nav>
        <button className="grid h-11 w-11 place-items-center rounded-full border border-white/15 lg:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">{open ? <path d="M18 6L6 18M6 6l12 12" /> : <path d="M4 8h16M4 16h16" />}</svg>
        </button>
      </div>
      {open && (
        <nav aria-label="Mobile" className="border-t hair pb-6 pt-3 lg:hidden">
          {links.map(([l, h]) => <a key={h} href={h} onClick={() => setOpen(false)} className="block border-b hair py-3.5 text-lg">{l}</a>)}
          {c.cv && <a href="/api/cv" className="btn btn-solid mt-5 w-full"><Download />Download CV</a>}
        </nav>
      )}
    </header>
  );
}

/* ------------------------------- Hero ------------------------------- */
export function Hero({ c }: { c: Content }) {
  const p = c.profile;
  return (
    <section id="top" className="spot relative flex min-h-[100svh] items-center overflow-hidden px-5 pb-16 pt-28 sm:px-8">
      <div className="mx-auto w-full max-w-7xl">
        <Reveal>
          <p className="eyebrow flex items-center gap-3"><span className="rec-dot h-2 w-2 rounded-full bg-accent" aria-hidden />{p.title}</p>
          <h1 className="display mt-6 text-[clamp(4.2rem,16vw,12rem)]">{p.name}</h1>
          <p className="display mt-6 max-w-3xl text-[clamp(1.6rem,3.6vw,2.6rem)] italic text-[#cfcfd2]">{p.intro}</p>
          <p className="mt-8 max-w-2xl text-[1.05rem] leading-relaxed text-mute">{p.summary}</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <a href="#featured" className="btn btn-solid">View work</a>
            {c.cv && <a href="/api/cv" className="btn btn-ghost"><Download />Download CV</a>}
            <a href="#contact" className="btn btn-ghost">Contact</a>
          </div>
        </Reveal>
        <Reveal delay={150} className="mt-16 grid max-w-3xl grid-cols-3 gap-6 border-t hair pt-8 sm:mt-24">
          {[['10+', 'years editing'], ['34', 'long-form videos edited'], ['2M+', 'channel views']].map(([n, l]) => (
            <div key={l}>
              <div className="display text-4xl sm:text-6xl">{n}</div>
              <div className="eyebrow mt-2 !tracking-[0.12em]">{l}</div>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

/* --------------------------- YouTube player --------------------------- */
function YouTubeCard({ v, big, index }: { v: OltreVideo; big?: boolean; index: number }) {
  const id = ytId(v.url) || v.id;
  const [playing, setPlaying] = useState(false);
  const [thumb, setThumb] = useState<string | null>(`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`);
  const [title, setTitle] = useState<string | null>(v.title || null);

  useEffect(() => {
    if (v.title) { setTitle(v.title); return; }
    let live = true;
    fetch(`/api/ytmeta?id=${encodeURIComponent(id)}`).then((r) => r.json()).then((d) => { if (live && d.title) setTitle(d.title); }).catch(() => {});
    return () => { live = false; };
  }, [id, v.title]);

  const label = title || (index === 0 ? 'Top-performing video' : `Featured video ${index + 1}`);
  return (
    <figure className="group">
      <div className="relative aspect-video overflow-hidden rounded-2xl border hair bg-panel">
        {playing ? (
          <iframe
            className="absolute inset-0 h-full w-full"
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1`}
            title={label}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button onClick={() => setPlaying(true)} aria-label={`Play video: ${label}`} className="absolute inset-0 block h-full w-full">
            {thumb && (
              <img
                src={thumb} alt="" loading="lazy" decoding="async"
                onError={() => setThumb((t) => (t && t.includes('maxresdefault') ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null))}
                className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.03]"
              />
            )}
            <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
            <span className={`absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-accent text-black transition group-hover:scale-110 ${big ? 'h-20 w-20' : 'h-14 w-14'}`}>
              <Play size={big ? 28 : 20} />
            </span>
            {v.views && <span className="absolute left-4 top-4 rounded-full bg-black/70 px-3 py-1.5 text-xs font-medium backdrop-blur">{v.views}</span>}
          </button>
        )}
      </div>
      <figcaption className="mt-3 flex items-start justify-between gap-4">
        <div>
          <p className={`font-medium leading-snug ${big ? 'text-lg' : 'text-[0.95rem]'}`}>{label}</p>
          {(v.note || v.views) && <p className="mt-1 text-sm text-mute">{[v.views, v.note].filter(Boolean).join(' · ')}</p>}
        </div>
        <a href={safeUrl(v.url)} target="_blank" rel="noopener noreferrer" className="mt-1 shrink-0 text-sm text-mute transition hover:text-white" aria-label={`Open on YouTube: ${label}`}>YouTube<span className="ml-1 inline-block align-middle"><Arrow /></span></a>
      </figcaption>
    </figure>
  );
}

function Stat({ display, label }: { display: string; label: string }) {
  const { ref, text } = useCountUp(display);
  return (
    <div className="border-t hair pt-5">
      <span ref={ref} className="display block text-[clamp(2.2rem,5vw,4rem)] tabular-nums">{text}</span>
      <span className="eyebrow mt-2 block !tracking-[0.1em]">{label}</span>
    </div>
  );
}

/* ----------------------- Oltre Il Logo case study ----------------------- */
export function Oltre({ c }: { c: Content }) {
  const o = c.oltre;
  const [main, ...rest] = o.videos;
  return (
    <section id="featured" aria-labelledby="oltre-title" className="relative border-t hair px-5 py-24 sm:px-8 sm:py-32">
      <div className="mx-auto max-w-7xl">
        <SectionHead eyebrow="Featured work · Channel case study" id="oltre-title" title={<>{o.title}<span className="block text-[0.5em] italic text-mute">{o.subtitle}</span></>} />

        <Reveal className="mb-14 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {o.stats.map((s) => <Stat key={s.label} {...s} />)}
        </Reveal>

        {main && (
          <div className="grid gap-8 lg:grid-cols-3 lg:gap-10">
            <Reveal className="lg:col-span-2"><YouTubeCard v={main} big index={0} /></Reveal>
            <div className="grid content-start gap-8">
              {rest.map((v, i) => <Reveal key={v.id + i} delay={(i + 1) * 100}><YouTubeCard v={v} index={i + 1} /></Reveal>)}
            </div>
          </div>
        )}

        <Reveal className="mt-16 grid gap-10 border-t hair pt-12 md:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="eyebrow">{o.period}</p>
            <h3 className="display mt-3 text-3xl sm:text-4xl">{o.role}</h3>
            <p className="mt-5 max-w-xl leading-relaxed text-[#c9c9cc]">{o.reportedViews}</p>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-mute">{o.disclaimer}</p>
            <a href={safeUrl(o.channelUrl)} target="_blank" rel="noopener noreferrer" className="btn btn-accent mt-8">Visit the channel<Arrow /></a>
          </div>
          <div>
            <p className="eyebrow">What I did</p>
            <ul className="mt-4 divide-y hair border-y hair">
              {o.contribution.map((t) => <li key={t} className="py-3.5 text-[0.98rem] text-[#d6d6d8]">{t}</li>)}
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------------- Fiverr RAG case study ---------------------- */
export function CaseStudy({ c }: { c: Content }) {
  const k = c.caseStudy;
  return (
    <section id="client-work" aria-labelledby="case-title" className="relative border-t hair px-5 py-24 sm:px-8 sm:py-32">
      <div className="mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[1fr_auto] lg:gap-24">
        <Reveal>
          <p className="eyebrow">{k.eyebrow}</p>
          <h2 id="case-title" className="display mt-4 text-5xl sm:text-7xl">{k.title}</h2>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#d6d6d8]">{k.summary}</p>

          <dl className="mt-10 grid max-w-xl grid-cols-2 gap-6 border-y hair py-6 text-sm">
            <div><dt className="eyebrow">Client</dt><dd className="mt-1.5 text-[#e4e4e6]">{k.client}</dd></div>
            <div><dt className="eyebrow">Project</dt><dd className="mt-1.5 text-[#e4e4e6]">{k.project}</dd></div>
          </dl>

          <h3 className="eyebrow mt-10">The brief</h3>
          <p className="mt-3 max-w-xl leading-relaxed text-[#c9c9cc]">{k.brief}</p>

          <div className="mt-10 grid gap-10 sm:grid-cols-2">
            <div>
              <h3 className="eyebrow">My contribution</h3>
              <ul className="mt-4 space-y-3">
                {k.contribution.map((t) => <li key={t} className="flex gap-3 text-[0.96rem] text-[#d6d6d8]"><span className="mt-[0.6em] h-1 w-1 shrink-0 rounded-full bg-accent" />{t}</li>)}
              </ul>
            </div>
            <div>
              <h3 className="eyebrow">Video structure</h3>
              <ol className="mt-4 space-y-3">
                {k.highlights.map((t, i) => <li key={t} className="flex gap-3 text-[0.96rem] text-[#d6d6d8]"><span className="eyebrow !text-accent mt-[0.2em]">{String(i + 1).padStart(2, '0')}</span>{t}</li>)}
              </ol>
            </div>
          </div>
        </Reveal>

        <Reveal delay={120} className="mx-auto w-full max-w-[340px] lg:max-w-[380px]">
          <div className="overflow-hidden rounded-[1.75rem] border border-white/15 bg-panel p-2 shadow-[0_30px_80px_-30px_rgba(255,255,255,0.12)]">
            <video
              key={k.src}
              src={safeUrl(k.src)}
              poster={k.poster ? safeUrl(k.poster) : undefined}
              controls playsInline preload="metadata"
              className="aspect-[9/16] w-full rounded-[1.3rem] bg-black object-contain"
              aria-label={`${k.title} — full video`}
            />
          </div>
          <p className="mt-3 text-center text-xs text-mute">Full video · sound on</p>
        </Reveal>
      </div>
    </section>
  );
}

/* ----------------- Experience, about, skills, education ----------------- */
export function Experience({ c }: { c: Content }) {
  return (
    <section id="experience" aria-labelledby="exp-title" className="border-t hair px-5 py-24 sm:px-8 sm:py-32">
      <div className="mx-auto max-w-7xl">
        <SectionHead eyebrow="Experience" id="exp-title" title="Where I’ve worked" />
        <div className="divide-y hair border-y hair">
          {c.experience.map((e) => (
            <Reveal key={e.role + e.period} className="grid gap-6 py-10 md:grid-cols-[0.8fr_1.6fr] md:gap-12">
              <div>
                <p className="eyebrow">{e.period}</p>
                <h3 className="display mt-3 text-3xl">{e.role}</h3>
                <p className="mt-2 text-sm text-mute">{e.org}</p>
              </div>
              <ul className="space-y-3">
                {e.bullets.map((b) => <li key={b} className="flex gap-3 leading-relaxed text-[#d0d0d3]"><span className="mt-[0.65em] h-1 w-1 shrink-0 rounded-full bg-accent" />{b}</li>)}
              </ul>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

export function About({ c }: { c: Content }) {
  return (
    <section id="about" aria-labelledby="about-title" className="border-t hair px-5 py-24 sm:px-8 sm:py-32">
      <div className="mx-auto grid max-w-7xl gap-16 lg:grid-cols-2">
        <div>
          <SectionHead eyebrow="About me" id="about-title" title="Editing for retention" />
          <Reveal className="space-y-5 text-[1.05rem] leading-relaxed text-[#c9c9cc]">
            {c.about.map((p) => <p key={p}>{p}</p>)}
          </Reveal>
        </div>
        <div className="space-y-14 lg:pt-[9.5rem]">
          <Reveal>
            <h3 className="eyebrow">Areas of expertise</h3>
            <ul className="mt-5 flex flex-wrap gap-2">
              {c.expertise.map((t) => <li key={t} className="rounded-full border border-white/15 px-4 py-2 text-sm text-[#dcdcde]">{t}</li>)}
            </ul>
          </Reveal>
          <Reveal>
            <h3 className="eyebrow">Software &amp; workflow</h3>
            <ul className="mt-5 divide-y hair border-y hair">
              {c.software.map((t) => <li key={t} className="py-3.5 text-[#dcdcde]">{t}</li>)}
            </ul>
          </Reveal>
          <Reveal>
            <h3 className="eyebrow">Education</h3>
            <div className="mt-5 space-y-5">
              {c.education.map((e) => (
                <div key={e.degree} className="border-l-2 border-accent pl-5">
                  <p className="font-medium">{e.degree}</p>
                  <p className="mt-1 text-sm text-mute">{e.school}{e.note ? ` · ${e.note}` : ''}</p>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ Contact ------------------------------ */
export function Contact({ c }: { c: Content }) {
  const p = c.profile;
  const links = p.social.filter((s) => s.url && safeUrl(s.url) !== '#');
  return (
    <section id="contact" aria-labelledby="contact-title" className="spot border-t hair px-5 py-24 sm:px-8 sm:py-36">
      <div className="mx-auto max-w-7xl">
        <Reveal>
          <p className="eyebrow">Contact</p>
          <h2 id="contact-title" className="display mt-4 text-[clamp(3rem,10vw,8rem)]">Let’s work<br />together.</h2>
          <p className="mt-8 max-w-xl text-lg text-mute">Open to video editing roles and long-term collaborations.</p>
          <div className="mt-10 flex flex-wrap gap-3">
            {p.email && <a href={`mailto:${p.email}`} className="btn btn-solid">{p.email}</a>}
            {links.map((s) => <a key={s.url} href={safeUrl(s.url)} target="_blank" rel="noopener noreferrer me" className="btn btn-ghost">{s.label}<Arrow /></a>)}
            {c.cv && <a href="/api/cv" className="btn btn-ghost"><Download />Download CV</a>}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Footer({ c }: { c: Content }) {
  return (
    <footer className="border-t hair px-5 py-8 text-sm text-mute sm:px-8">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <span>© {new Date().getFullYear()} {c.profile.name} — {c.profile.title}</span>
        <a href="#top" className="transition hover:text-white">Back to top ↑</a>
      </div>
    </footer>
  );
}
