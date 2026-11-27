import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Content, Reel } from '../types';
import { DEFAULT_CONTENT, safeUrl } from '../lib';

const CHUNK = 3 * 1024 * 1024; // must match the server

async function api(path: string, init?: RequestInit) {
  const r = await fetch(path, { credentials: 'same-origin', ...init });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as { error?: string }).error || `Request failed (${r.status})`);
  return data;
}

const uid = () => crypto.randomUUID();

async function uploadFile(file: File | Blob, name: string, type: string, onProgress?: (p: number) => void): Promise<string> {
  const id = uid();
  const total = Math.ceil(file.size / CHUNK);
  let url = '';
  for (let i = 0; i < total; i++) {
    const part = file.slice(i * CHUNK, Math.min(file.size, (i + 1) * CHUNK));
    const q = new URLSearchParams({ id, index: String(i), total: String(total), size: String(file.size), type, name });
    const d = await api(`/api/upload?${q}`, { method: 'POST', body: part, headers: { 'Content-Type': 'application/octet-stream' } });
    if (d.done) url = d.url;
    onProgress?.((i + 1) / total);
  }
  return url;
}

async function posterFromVideo(file: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const src = URL.createObjectURL(file);
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = src;
    const done = (b: Blob | null) => { URL.revokeObjectURL(src); resolve(b); };
    v.onerror = () => done(null);
    v.onloadeddata = () => { v.currentTime = Math.min(1.2, (v.duration || 2) / 2); };
    v.onseeked = () => {
      const scale = Math.min(1, 540 / v.videoWidth);
      const c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
      c.toBlob((b) => done(b), 'image/jpeg', 0.8);
    };
    setTimeout(() => done(null), 15000);
  });
}

const isUploaded = (u?: string) => Boolean(u && u.startsWith('/api/media/'));

/* ------------------------------ UI bits ------------------------------ */
const input = 'w-full rounded-lg border border-white/15 bg-[#0b0b0c] px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/50 focus:outline-none';

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="eyebrow">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && <span className="mt-1 block text-xs text-white/40">{hint}</span>}
    </label>
  );
}
const Text = ({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) =>
  <input className={input} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />;
const Area = ({ value, onChange, rows = 3 }: { value: string; onChange: (v: string) => void; rows?: number }) =>
  <textarea className={input} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />;

/** One item per line. */
function Lines({ value, onChange, rows = 4 }: { value: string[]; onChange: (v: string[]) => void; rows?: number }) {
  const [t, setT] = useState(value.join('\n'));
  return <textarea className={input} rows={rows} value={t} onChange={(e) => { setT(e.target.value); onChange(e.target.value.split('\n').map((s) => s.trim()).filter(Boolean)); }} />;
}
/** Comma separated. */
function Csv({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [t, setT] = useState(value.join(', '));
  return <input className={input} value={t} onChange={(e) => { setT(e.target.value); onChange(e.target.value.split(',').map((s) => s.trim()).filter(Boolean)); }} />;
}

const Btn = ({ children, onClick, kind = 'ghost', disabled, type = 'button' }: { children: ReactNode; onClick?: () => void; kind?: 'ghost' | 'solid' | 'danger'; disabled?: boolean; type?: 'button' | 'submit' }) => (
  <button type={type} disabled={disabled} onClick={onClick}
    className={`rounded-full px-4 py-2 text-sm font-medium transition disabled:opacity-40 ${kind === 'solid' ? 'bg-white text-black hover:bg-white/90' : kind === 'danger' ? 'border border-red-500/40 text-red-400 hover:bg-red-500/10' : 'border border-white/20 text-white hover:border-white hover:bg-white/10'}`}>{children}</button>
);

function Panel({ title, children, id }: { title: string; children: ReactNode; id: string }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-2xl border border-white/10 bg-[#080809] p-5 sm:p-7">
      <h2 className="display text-3xl">{title}</h2>
      <div className="mt-6 space-y-5">{children}</div>
    </section>
  );
}

function Move({ i, n, onMove, onDelete }: { i: number; n: number; onMove: (d: number) => void; onDelete: () => void }) {
  return (
    <div className="flex gap-2">
      <Btn onClick={() => onMove(-1)} disabled={i === 0}>↑</Btn>
      <Btn onClick={() => onMove(1)} disabled={i === n - 1}>↓</Btn>
      <Btn kind="danger" onClick={onDelete}>Remove</Btn>
    </div>
  );
}

function move<T>(arr: T[], i: number, d: number) {
  const j = i + d;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

/** File picker that uploads in chunks and reports progress. */
function Uploader({ label, accept, maxMB, onDone, busyText = 'Uploading' }: {
  label: string; accept: string; maxMB: number;
  onDone: (file: File, upload: (f: Blob, type: string, name: string) => Promise<string>) => Promise<void>; busyText?: string;
}) {
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    setErr('');
    if (f.size > maxMB * 1024 * 1024) { setErr(`File is ${(f.size / 1048576).toFixed(1)} MB. Max ${maxMB} MB.`); return; }
    setPct(0);
    try {
      await onDone(f, (blob, type, name) => uploadFile(blob, name, type, setPct));
    } catch (e) { setErr((e as Error).message); }
    setPct(null);
    if (ref.current) ref.current.value = '';
  };
  return (
    <div>
      <input ref={ref} type="file" accept={accept} className="sr-only" id={label} onChange={(e) => pick(e.target.files?.[0])} disabled={pct !== null} />
      <label htmlFor={label} className={`inline-block cursor-pointer rounded-full border border-white/20 px-4 py-2 text-sm hover:border-white hover:bg-white/10 ${pct !== null ? 'pointer-events-none opacity-50' : ''}`}>{label}</label>
      {pct !== null && <span className="ml-3 text-sm text-white/60">{busyText}… {Math.round(pct * 100)}%</span>}
      {err && <p role="alert" className="mt-2 text-sm text-red-400">{err}</p>}
    </div>
  );
}

/* ------------------------------ Login ------------------------------ */
function Login({ configured, onDone }: { configured: boolean; onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) }); onDone(); }
    catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  return (
    <main className="grid min-h-screen place-items-center bg-black px-5">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5">
        <p className="eyebrow">Private area</p>
        <h1 className="display text-5xl">Admin</h1>
        {!configured && <p role="alert" className="rounded-lg border border-amber-500/40 p-3 text-sm text-amber-300">The ADMIN_PASSWORD environment variable is not set on this site yet. Add it in Netlify → Site configuration → Environment variables, then redeploy.</p>}
        <Field label="Password"><input className={input} type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus /></Field>
        {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
        <button disabled={busy || !pw} className="w-full rounded-full bg-white py-3 text-sm font-medium text-black disabled:opacity-40">{busy ? 'Checking…' : 'Sign in'}</button>
        <a href="/" className="block text-center text-sm text-white/40 hover:text-white">← Back to site</a>
      </form>
    </main>
  );
}

/* ------------------------------ Editor ------------------------------ */
function Editor({ onLogout }: { onLogout: () => void }) {
  const [draft, setDraft] = useState<Content | null>(null);
  const [saved, setSaved] = useState('');
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err' | 'busy'; text: string } | null>(null);
  const trash = useRef<string[]>([]); // uploaded media to delete after a successful save

  useEffect(() => {
    fetch('/api/content', { cache: 'no-store' }).then((r) => r.json()).then((d: Content) => { setDraft(d); setSaved(JSON.stringify(d)); }).catch(() => { setDraft(DEFAULT_CONTENT); setSaved(JSON.stringify(DEFAULT_CONTENT)); });
  }, []);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const upd = useCallback((fn: (d: Content) => void) => {
    setDraft((prev) => { if (!prev) return prev; const n = structuredClone(prev); fn(n); return n; });
    setDirty(true);
  }, []);
  const discard = (url?: string) => { if (isUploaded(url)) trash.current.push(url!); };

  const save = async () => {
    if (!draft) return;
    setStatus({ kind: 'busy', text: 'Saving…' });
    try {
      await api('/api/content', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) });
      const keep = new Set(JSON.stringify(draft).match(/\/api\/media\/[a-z0-9-]+/g) || []);
      for (const u of trash.current) if (!keep.has(u)) await api(u.replace('/api/media/', '/api/media/'), { method: 'DELETE' }).catch(() => {});
      trash.current = [];
      setSaved(JSON.stringify(draft)); setDirty(false);
      setStatus({ kind: 'ok', text: 'Saved. Changes are live for every visitor.' });
    } catch (e) { setStatus({ kind: 'err', text: (e as Error).message }); }
  };

  if (!draft) return <div className="min-h-screen bg-black p-10 text-white/50">Loading…</div>;
  const c = draft;
  const nav = [['Profile', 'profile'], ['CV', 'cv'], ['Oltre Il Logo', 'oltre'], ['Client case study', 'case'], ['Reels', 'reels'], ['Experience', 'exp'], ['About & skills', 'about']];

  const replaceVideo = async (file: File, up: (f: Blob, t: string, n: string) => Promise<string>, apply: (src: string, poster?: string) => void, oldSrc: string, oldPoster?: string) => {
    const src = await up(file, file.type || 'video/mp4', file.name);
    let poster: string | undefined;
    const pb = await posterFromVideo(file);
    if (pb) poster = await up(pb, 'image/jpeg', 'poster.jpg');
    discard(oldSrc); discard(oldPoster);
    apply(src, poster);
  };

  return (
    <div className="min-h-screen bg-black pb-32 text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex items-center gap-4">
            <span className="display text-2xl">Admin</span>
            <a href="/" target="_blank" className="text-sm text-white/50 hover:text-white">View site ↗</a>
          </div>
          <div className="flex items-center gap-3">
            {status && <span role="status" className={`text-sm ${status.kind === 'err' ? 'text-red-400' : status.kind === 'ok' ? 'text-emerald-400' : 'text-white/60'}`}>{status.text}</span>}
            {dirty && !status && <span className="text-sm text-amber-300">Unsaved changes</span>}
            <Btn kind="solid" onClick={save} disabled={!dirty || status?.kind === 'busy'}>Save &amp; publish</Btn>
            <Btn onClick={async () => { await api('/api/logout', { method: 'POST' }).catch(() => {}); onLogout(); }}>Log out</Btn>
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-4 overflow-x-auto px-5 pb-3 text-sm text-white/50">
          {nav.map(([l, id]) => <a key={id} href={`#${id}`} className="whitespace-nowrap hover:text-white">{l}</a>)}
        </nav>
      </header>

      <main className="mx-auto mt-8 max-w-5xl space-y-8 px-5" onChange={() => status && status.kind !== 'busy' && setStatus(null)}>
        {/* ---------- Profile ---------- */}
        <Panel id="profile" title="Profile & contact">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Name"><Text value={c.profile.name} onChange={(v) => upd((d) => { d.profile.name = v; })} /></Field>
            <Field label="Title"><Text value={c.profile.title} onChange={(v) => upd((d) => { d.profile.title = v; })} /></Field>
          </div>
          <Field label="Hero intro line"><Text value={c.profile.intro} onChange={(v) => upd((d) => { d.profile.intro = v; })} /></Field>
          <Field label="Professional summary"><Area rows={4} value={c.profile.summary} onChange={(v) => upd((d) => { d.profile.summary = v; })} /></Field>
          <Field label="Email" hint="Shown in the Contact section once filled in."><Text type="email" value={c.profile.email} onChange={(v) => upd((d) => { d.profile.email = v; })} /></Field>
          <div>
            <span className="eyebrow">Social / contact links</span>
            <div className="mt-2 space-y-3">
              {c.profile.social.map((s, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1.6fr_auto]">
                  <Text aria-label="Label" placeholder="Label" value={s.label} onChange={(v) => upd((d) => { d.profile.social[i].label = v; })} />
                  <Text aria-label="URL" placeholder="https://…" value={s.url} onChange={(v) => upd((d) => { d.profile.social[i].url = v; })} />
                  <Btn kind="danger" onClick={() => upd((d) => { d.profile.social.splice(i, 1); })}>Remove</Btn>
                </div>
              ))}
              <Btn onClick={() => upd((d) => { d.profile.social.push({ label: '', url: '' }); })}>+ Add link</Btn>
            </div>
          </div>
        </Panel>

        {/* ---------- CV ---------- */}
        <Panel id="cv" title="CV (PDF)">
          {c.cv ? (
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-white/10 p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{c.cv.filename}</p>
                <p className="text-xs text-white/40">Uploaded {new Date(c.cv.updatedAt).toLocaleString()}{dirty ? ' · click Save & publish to make it public' : ''}</p>
              </div>
              <a className="rounded-full border border-white/20 px-4 py-2 text-sm hover:bg-white/10" href={safeUrl(c.cv.url)} target="_blank" rel="noreferrer">Preview</a>
              <Btn kind="danger" onClick={() => upd((d) => { discard(d.cv?.url); d.cv = null; })}>Remove</Btn>
            </div>
          ) : <p className="text-sm text-white/50">No CV published. The “Download CV” buttons stay hidden until you upload one.</p>}
          <Uploader label={c.cv ? 'Replace CV' : 'Upload CV'} accept="application/pdf" maxMB={4}
            onDone={async (f, up) => {
              if (f.type !== 'application/pdf') throw new Error('Please choose a PDF file.');
              const url = await up(f, 'application/pdf', f.name);
              upd((d) => { discard(d.cv?.url); d.cv = { url, filename: f.name, updatedAt: new Date().toISOString() }; });
            }} />
          <p className="text-xs text-white/40">PDF up to 4 MB. After saving, visitors download it from the site without logging in.</p>
        </Panel>

        {/* ---------- Oltre ---------- */}
        <Panel id="oltre" title="Oltre Il Logo case study">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Channel name"><Text value={c.oltre.title} onChange={(v) => upd((d) => { d.oltre.title = v; })} /></Field>
            <Field label="Subtitle"><Text value={c.oltre.subtitle} onChange={(v) => upd((d) => { d.oltre.subtitle = v; })} /></Field>
            <Field label="My role"><Text value={c.oltre.role} onChange={(v) => upd((d) => { d.oltre.role = v; })} /></Field>
            <Field label="Period"><Text value={c.oltre.period} onChange={(v) => upd((d) => { d.oltre.period = v; })} /></Field>
          </div>
          <Field label="Channel URL"><Text value={c.oltre.channelUrl} onChange={(v) => upd((d) => { d.oltre.channelUrl = v; })} /></Field>
          <div>
            <span className="eyebrow">Stats</span>
            <div className="mt-2 space-y-3">
              {c.oltre.stats.map((s, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                  <Text aria-label="Value" value={s.display} onChange={(v) => upd((d) => { d.oltre.stats[i].display = v; })} />
                  <Text aria-label="Label" value={s.label} onChange={(v) => upd((d) => { d.oltre.stats[i].label = v; })} />
                  <Btn kind="danger" onClick={() => upd((d) => { d.oltre.stats.splice(i, 1); })}>Remove</Btn>
                </div>
              ))}
              <Btn onClick={() => upd((d) => { d.oltre.stats.push({ display: '', label: '' }); })}>+ Add stat</Btn>
            </div>
          </div>
          <div>
            <span className="eyebrow">Featured YouTube videos (first = main video)</span>
            <div className="mt-2 space-y-4">
              {c.oltre.videos.map((v, i) => (
                <div key={i} className="space-y-3 rounded-xl border border-white/10 p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="YouTube URL"><Text value={v.url} onChange={(val) => upd((d) => { d.oltre.videos[i].url = val; const m = val.match(/(?:youtu\.be\/|v=|embed\/)([\w-]{11})/); if (m) d.oltre.videos[i].id = m[1]; })} /></Field>
                    <Field label="Title (optional)" hint="Leave empty to use the real YouTube title automatically."><Text value={v.title || ''} onChange={(val) => upd((d) => { d.oltre.videos[i].title = val || undefined; })} /></Field>
                    <Field label="Views label (only if verified)"><Text value={v.views || ''} placeholder="e.g. 340K views" onChange={(val) => upd((d) => { d.oltre.videos[i].views = val || undefined; })} /></Field>
                    <Field label="Note"><Text value={v.note || ''} onChange={(val) => upd((d) => { d.oltre.videos[i].note = val || undefined; })} /></Field>
                  </div>
                  <Move i={i} n={c.oltre.videos.length} onMove={(dx) => upd((d) => move(d.oltre.videos, i, dx))} onDelete={() => upd((d) => { d.oltre.videos.splice(i, 1); })} />
                </div>
              ))}
              <Btn onClick={() => upd((d) => { d.oltre.videos.push({ id: '', url: '' }); })}>+ Add video</Btn>
            </div>
          </div>
          <Field label="Reported view counts line"><Area value={c.oltre.reportedViews} onChange={(v) => upd((d) => { d.oltre.reportedViews = v; })} /></Field>
          <Field label="What I did (one per line)"><Lines value={c.oltre.contribution} onChange={(v) => upd((d) => { d.oltre.contribution = v; })} /></Field>
          <Field label="Disclaimer"><Area value={c.oltre.disclaimer} onChange={(v) => upd((d) => { d.oltre.disclaimer = v; })} /></Field>
        </Panel>

        {/* ---------- Case study ---------- */}
        <Panel id="case" title="Client case study (RAG chatbot video)">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Eyebrow"><Text value={c.caseStudy.eyebrow} onChange={(v) => upd((d) => { d.caseStudy.eyebrow = v; })} /></Field>
            <Field label="Title"><Text value={c.caseStudy.title} onChange={(v) => upd((d) => { d.caseStudy.title = v; })} /></Field>
            <Field label="Client"><Text value={c.caseStudy.client} onChange={(v) => upd((d) => { d.caseStudy.client = v; })} /></Field>
            <Field label="Project"><Text value={c.caseStudy.project} onChange={(v) => upd((d) => { d.caseStudy.project = v; })} /></Field>
          </div>
          <Field label="Summary"><Area value={c.caseStudy.summary} onChange={(v) => upd((d) => { d.caseStudy.summary = v; })} /></Field>
          <Field label="Brief"><Area rows={5} value={c.caseStudy.brief} onChange={(v) => upd((d) => { d.caseStudy.brief = v; })} /></Field>
          <Field label="My contribution (one per line)"><Lines value={c.caseStudy.contribution} onChange={(v) => upd((d) => { d.caseStudy.contribution = v; })} /></Field>
          <Field label="Video structure (one per line)"><Lines value={c.caseStudy.highlights} onChange={(v) => upd((d) => { d.caseStudy.highlights = v; })} /></Field>
          <Uploader label="Replace case-study video" accept="video/mp4,video/webm,video/quicktime" maxMB={150}
            onDone={(f, up) => replaceVideo(f, up, (src, poster) => upd((d) => { d.caseStudy.src = src; if (poster) d.caseStudy.poster = poster; }), c.caseStudy.src, c.caseStudy.poster)} />
        </Panel>

        {/* ---------- Reels ---------- */}
        <Panel id="reels" title="Reels (carousel order = list order)">
          {c.reels.map((r, i) => (
            <ReelEditor key={r.id} r={r} i={i} n={c.reels.length}
              set={(fn) => upd((d) => fn(d.reels[i]))}
              onMove={(dx) => upd((d) => move(d.reels, i, dx))}
              onDelete={() => upd((d) => { const [x] = d.reels.splice(i, 1); discard(x.src); discard(x.poster); })}
              replace={(f, up) => replaceVideo(f, up, (src, poster) => upd((d) => { const x = d.reels[i]; x.src = src; x.preview = undefined; if (poster) x.poster = poster; }), r.src, r.poster)} />
          ))}
          <Uploader label="+ Add reel (upload video)" accept="video/mp4,video/webm,video/quicktime" maxMB={150}
            onDone={async (f, up) => {
              const src = await up(f, f.type || 'video/mp4', f.name);
              const pb = await posterFromVideo(f);
              const poster = pb ? await up(pb, 'image/jpeg', 'poster.jpg') : undefined;
              upd((d) => { d.reels.push({ id: uid(), title: f.name.replace(/\.[^.]+$/, ''), client: '', description: '', role: '', techniques: [], software: [], date: '', src, poster }); });
            }} />
          <p className="text-xs text-white/40">Videos up to 150 MB (H.264 MP4 recommended; ~25 MB or less loads fastest). The carousel shows exactly the reels listed here.</p>
        </Panel>

        {/* ---------- Experience ---------- */}
        <Panel id="exp" title="Experience">
          {c.experience.map((e, i) => (
            <div key={i} className="space-y-3 rounded-xl border border-white/10 p-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Role"><Text value={e.role} onChange={(v) => upd((d) => { d.experience[i].role = v; })} /></Field>
                <Field label="Organization"><Text value={e.org} onChange={(v) => upd((d) => { d.experience[i].org = v; })} /></Field>
                <Field label="Period"><Text value={e.period} onChange={(v) => upd((d) => { d.experience[i].period = v; })} /></Field>
              </div>
              <Field label="Bullets (one per line)"><Lines rows={5} value={e.bullets} onChange={(v) => upd((d) => { d.experience[i].bullets = v; })} /></Field>
              <Move i={i} n={c.experience.length} onMove={(dx) => upd((d) => move(d.experience, i, dx))} onDelete={() => upd((d) => { d.experience.splice(i, 1); })} />
            </div>
          ))}
          <Btn onClick={() => upd((d) => { d.experience.push({ role: '', org: '', period: '', bullets: [] }); })}>+ Add experience</Btn>
        </Panel>

        {/* ---------- About ---------- */}
        <Panel id="about" title="About, skills & education">
          <Field label="About paragraphs (one per line)"><Lines rows={6} value={c.about} onChange={(v) => upd((d) => { d.about = v; })} /></Field>
          <Field label="Areas of expertise (comma separated)"><Csv value={c.expertise} onChange={(v) => upd((d) => { d.expertise = v; })} /></Field>
          <Field label="Software & workflow (comma separated)"><Csv value={c.software} onChange={(v) => upd((d) => { d.software = v; })} /></Field>
          <div>
            <span className="eyebrow">Education</span>
            <div className="mt-2 space-y-3">
              {c.education.map((e, i) => (
                <div key={i} className="space-y-3 rounded-xl border border-white/10 p-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Text aria-label="Degree" placeholder="Degree" value={e.degree} onChange={(v) => upd((d) => { d.education[i].degree = v; })} />
                    <Text aria-label="School" placeholder="School" value={e.school} onChange={(v) => upd((d) => { d.education[i].school = v; })} />
                    <Text aria-label="Note" placeholder="Note" value={e.note} onChange={(v) => upd((d) => { d.education[i].note = v; })} />
                  </div>
                  <Move i={i} n={c.education.length} onMove={(dx) => upd((d) => move(d.education, i, dx))} onDelete={() => upd((d) => { d.education.splice(i, 1); })} />
                </div>
              ))}
              <Btn onClick={() => upd((d) => { d.education.push({ degree: '', school: '', note: '' }); })}>+ Add education</Btn>
            </div>
          </div>
        </Panel>
      </main>
      <span className="sr-only">{saved.length}</span>
    </div>
  );
}

function ReelEditor({ r, i, n, set, onMove, onDelete, replace }: {
  r: Reel; i: number; n: number;
  set: (fn: (x: Reel) => void) => void; onMove: (d: number) => void; onDelete: () => void;
  replace: (f: File, up: (f: Blob, t: string, n: string) => Promise<string>) => Promise<void>;
}) {
  return (
    <div className="space-y-4 rounded-xl border border-white/10 p-4">
      <div className="flex items-center gap-4">
        {r.poster && <img src={safeUrl(r.poster)} alt="" className="h-20 w-12 rounded-md object-cover" />}
        <p className="eyebrow">Reel {String(i + 1).padStart(2, '0')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Project title"><Text value={r.title} onChange={(v) => set((x) => { x.title = v; })} /></Field>
        <Field label="Client or company"><Text value={r.client} onChange={(v) => set((x) => { x.client = v; })} /></Field>
        <Field label="My role and contribution"><Text value={r.role} onChange={(v) => set((x) => { x.role = v; })} /></Field>
        <Field label="Project date"><Text value={r.date} placeholder="e.g. November 2026" onChange={(v) => set((x) => { x.date = v; })} /></Field>
      </div>
      <Field label="Description"><Area value={r.description} onChange={(v) => set((x) => { x.description = v; })} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Editing techniques (comma separated)"><Csv value={r.techniques} onChange={(v) => set((x) => { x.techniques = v; })} /></Field>
        <Field label="Software (comma separated)"><Csv value={r.software} onChange={(v) => set((x) => { x.software = v; })} /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Uploader label="Replace video" accept="video/mp4,video/webm,video/quicktime" maxMB={150} onDone={replace} />
        <a className="text-sm text-white/50 hover:text-white" href={safeUrl(r.src)} target="_blank" rel="noreferrer">Preview video ↗</a>
      </div>
      <Move i={i} n={n} onMove={onMove} onDelete={onDelete} />
    </div>
  );
}

/* ------------------------------ Shell ------------------------------ */
export default function Admin() {
  const [s, setS] = useState<{ admin: boolean; configured: boolean } | null>(null);
  const check = useCallback(() => { api('/api/session').then(setS).catch(() => setS({ admin: false, configured: true })); }, []);
  useEffect(() => { document.title = 'Admin'; check(); }, [check]);
  if (!s) return <div className="min-h-screen bg-black" />;
  if (!s.admin) return <Login configured={s.configured} onDone={check} />;
  return <Editor onLogout={check} />;
}
