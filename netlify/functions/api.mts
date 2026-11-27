import { getStore } from '@netlify/blobs';
import defaultContent from '../../src/content/default.json';

export const config = { path: '/api/*' };

const CHUNK = 3 * 1024 * 1024; // fixed upload / serve chunk (keeps every payload far below the 6 MB function limit)
const MAX_VIDEO = 150 * 1024 * 1024;
const MAX_PDF = 4 * 1024 * 1024;
const MAX_IMAGE = 3 * 1024 * 1024;
const FULL_RESPONSE_LIMIT = 4 * 1024 * 1024;
const SESSION_SECONDS = 60 * 60 * 24 * 7;

const ALLOWED: Record<string, { kind: 'video' | 'pdf' | 'image'; max: number }> = {
  'video/mp4': { kind: 'video', max: MAX_VIDEO },
  'video/webm': { kind: 'video', max: MAX_VIDEO },
  'video/quicktime': { kind: 'video', max: MAX_VIDEO },
  'application/pdf': { kind: 'pdf', max: MAX_PDF },
  'image/jpeg': { kind: 'image', max: MAX_IMAGE },
  'image/png': { kind: 'image', max: MAX_IMAGE },
  'image/webp': { kind: 'image', max: MAX_IMAGE },
};

const contentStore = () => getStore({ name: 'portfolio', consistency: 'strong' });
const mediaStore = () => getStore({ name: 'portfolio-media', consistency: 'strong' });

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });

/* ---------- auth ---------- */
const enc = new TextEncoder();

async function hmac(message: string): Promise<string> {
  const secret = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || '';
  const key = await crypto.subtle.importKey('raw', enc.encode('portfolio-session:' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function passwordMatches(input: string): Promise<boolean> {
  const real = process.env.ADMIN_PASSWORD || '';
  if (!real) return false;
  // compare HMACs so length / timing never leaks the password
  return safeEqual(await hmac('pw:' + input), await hmac('pw:' + real));
}

async function makeToken(): Promise<string> {
  const exp = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
  return `${exp}.${await hmac('session:' + exp)}`;
}

async function isAdmin(req: Request): Promise<boolean> {
  if (!process.env.ADMIN_PASSWORD) return false;
  const cookie = req.headers.get('cookie') || '';
  const m = cookie.match(/(?:^|;\s*)admin=([^;]+)/);
  if (!m) return false;
  const [exp, sig] = decodeURIComponent(m[1]).split('.');
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return safeEqual(sig, await hmac('session:' + exp));
}

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

const cookieHeader = (value: string, maxAge: number) =>
  `admin=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

/* ---------- content validation ---------- */
function validContent(c: any): boolean {
  if (!c || typeof c !== 'object') return false;
  const arrays = ['reels', 'about', 'experience', 'expertise', 'software', 'education'];
  if (!arrays.every((k) => Array.isArray(c[k]))) return false;
  if (!c.profile || typeof c.profile !== 'object' || !Array.isArray(c.profile.social)) return false;
  if (!c.oltre || !Array.isArray(c.oltre.videos) || !Array.isArray(c.oltre.stats)) return false;
  if (!c.caseStudy || typeof c.caseStudy !== 'object') return false;
  if (c.cv !== null && (typeof c.cv !== 'object' || typeof c.cv.url !== 'string')) return false;
  return true;
}

/* ---------- media ---------- */
interface Meta { id: string; size: number; type: string; name: string; chunks: number; createdAt: string }
const ID_RE = /^[a-z0-9-]{8,48}$/;

async function readMeta(id: string): Promise<Meta | null> {
  if (!ID_RE.test(id)) return null;
  return (await mediaStore().get(`${id}/meta`, { type: 'json' })) as Meta | null;
}

async function readRange(meta: Meta, start: number, end: number): Promise<Uint8Array> {
  const store = mediaStore();
  const first = Math.floor(start / CHUNK);
  const last = Math.floor(end / CHUNK);
  const parts: Uint8Array[] = [];
  for (let i = first; i <= last; i++) {
    const buf = await store.get(`${meta.id}/${i}`, { type: 'arrayBuffer' });
    if (!buf) throw new Error('missing chunk ' + i);
    const chunkStart = i * CHUNK;
    const from = Math.max(start, chunkStart) - chunkStart;
    const to = Math.min(end, chunkStart + buf.byteLength - 1) - chunkStart;
    parts.push(new Uint8Array(buf, from, to - from + 1));
  }
  const out = new Uint8Array(end - start + 1);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

async function serveMedia(req: Request, meta: Meta, extra: Record<string, string> = {}): Promise<Response> {
  const base: Record<string, string> = {
    'Content-Type': meta.type,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  };
  const range = req.headers.get('range');
  let start = 0;
  let end = meta.size - 1;
  let partial = false;

  if (range) {
    const m = range.match(/^bytes=(\d*)-(\d*)$/);
    if (!m || (m[1] === '' && m[2] === '')) {
      return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${meta.size}` } });
    }
    if (m[1] === '') {
      start = Math.max(0, meta.size - Number(m[2]));
    } else {
      start = Number(m[1]);
      if (m[2] !== '') end = Math.min(end, Number(m[2]));
    }
    if (start > end || start >= meta.size) {
      return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${meta.size}` } });
    }
    partial = true;
  } else if (meta.size > FULL_RESPONSE_LIMIT) {
    partial = true; // large file without Range: answer with the first window, browsers continue with Range requests
  }

  if (partial) end = Math.min(end, start + CHUNK - 1);
  const body = await readRange(meta, start, end);
  if (!partial) return new Response(body as unknown as BodyInit, { status: 200, headers: { ...base, 'Content-Length': String(body.length) } });
  return new Response(body as unknown as BodyInit, {
    status: 206,
    headers: { ...base, 'Content-Range': `bytes ${start}-${end}/${meta.size}`, 'Content-Length': String(body.length) },
  });
}

async function deleteMedia(id: string) {
  const meta = await readMeta(id);
  if (!meta) return;
  const store = mediaStore();
  await store.delete(`${id}/meta`);
  for (let i = 0; i < meta.chunks; i++) await store.delete(`${id}/${i}`);
}

/* ---------- router ---------- */
export default async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const method = req.method;

  try {
    if (method !== 'GET' && method !== 'HEAD' && !sameOrigin(req)) return json({ error: 'Bad origin' }, 403);

    // ----- public -----
    if (path === 'content' && method === 'GET') {
      let data: unknown = null;
      try { data = await contentStore().get('content', { type: 'json' }); } catch { data = null; }
      return json(validContent(data) ? data : defaultContent);
    }

    if (path === 'cv' && (method === 'GET' || method === 'HEAD')) {
      let data: any = null;
      try { data = await contentStore().get('content', { type: 'json' }); } catch { data = null; }
      const cv = validContent(data) ? data.cv : (defaultContent as any).cv;
      const id = cv?.url?.split('/').pop();
      const meta = id ? await readMeta(id) : null;
      if (!cv || !meta) return json({ error: 'No CV published' }, 404);
      const filename = String(cv.filename || 'CV.pdf').replace(/[^\w.\- ]+/g, '_');
      return serveMedia(req, meta, {
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-cache',
      });
    }

    if (path.startsWith('media/') && (method === 'GET' || method === 'HEAD')) {
      const id = path.slice('media/'.length).replace(/\.[a-z0-9]+$/i, '');
      const meta = await readMeta(id);
      if (!meta) return json({ error: 'Not found' }, 404);
      return serveMedia(req, meta, { 'Cache-Control': 'public, max-age=31536000, immutable' });
    }

    if (path === 'ytmeta' && method === 'GET') {
      const id = url.searchParams.get('id') || '';
      if (!/^[\w-]{11}$/.test(id)) return json({ error: 'Bad id' }, 400);
      try {
        const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}&format=json`);
        if (!r.ok) return json({ title: null }, 200, { 'Cache-Control': 'public, max-age=300' });
        const d: any = await r.json();
        return json({ title: d.title ?? null }, 200, { 'Cache-Control': 'public, max-age=86400' });
      } catch {
        return json({ title: null }, 200, { 'Cache-Control': 'public, max-age=300' });
      }
    }

    // ----- auth -----
    if (path === 'login' && method === 'POST') {
      if (!process.env.ADMIN_PASSWORD) return json({ error: 'ADMIN_PASSWORD is not configured on the server.' }, 503);
      const body: any = await req.json().catch(() => ({}));
      if (typeof body.password !== 'string' || !(await passwordMatches(body.password))) {
        await new Promise((r) => setTimeout(r, 700));
        return json({ error: 'Wrong password' }, 401);
      }
      return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader(encodeURIComponent(await makeToken()), SESSION_SECONDS) });
    }
    if (path === 'logout' && method === 'POST') {
      return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader('', 0) });
    }
    if (path === 'session' && method === 'GET') {
      return json({ admin: await isAdmin(req), configured: Boolean(process.env.ADMIN_PASSWORD) });
    }

    // ----- admin only -----
    if (!(await isAdmin(req))) return json({ error: 'Unauthorized' }, 401);

    if (path === 'content' && method === 'PUT') {
      const raw = await req.text();
      if (raw.length > 400_000) return json({ error: 'Content too large' }, 413);
      let data: unknown;
      try { data = JSON.parse(raw); } catch { return json({ error: 'Invalid JSON' }, 400); }
      if (!validContent(data)) return json({ error: 'Invalid content shape' }, 400);
      await contentStore().setJSON('content', data);
      return json({ ok: true });
    }

    if (path === 'upload' && method === 'POST') {
      const p = url.searchParams;
      const id = p.get('id') || '';
      const index = Number(p.get('index'));
      const total = Number(p.get('total'));
      const size = Number(p.get('size'));
      const type = p.get('type') || '';
      const name = (p.get('name') || 'file').slice(0, 120);
      const rule = ALLOWED[type];
      if (!ID_RE.test(id) || !rule) return json({ error: 'Bad upload request or unsupported file type' }, 400);
      if (!Number.isInteger(index) || !Number.isInteger(total) || total < 1 || index < 0 || index >= total) return json({ error: 'Bad chunk numbers' }, 400);
      if (!Number.isFinite(size) || size < 1 || size > rule.max) return json({ error: `File too large (max ${Math.round(rule.max / 1048576)} MB for this type)` }, 413);
      if (total !== Math.ceil(size / CHUNK)) return json({ error: 'Chunk count mismatch' }, 400);

      const body = new Uint8Array(await req.arrayBuffer());
      const expected = index === total - 1 ? size - CHUNK * (total - 1) : CHUNK;
      if (body.length !== expected) return json({ error: 'Chunk size mismatch' }, 400);
      const store = mediaStore();
      await store.set(`${id}/${index}`, body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer);

      if (index === total - 1) {
        const meta: Meta = { id, size, type, name, chunks: total, createdAt: new Date().toISOString() };
        await store.setJSON(`${id}/meta`, meta);
        return json({ ok: true, done: true, url: `/api/media/${id}`, meta });
      }
      return json({ ok: true, done: false });
    }

    if (path.startsWith('media/') && method === 'DELETE') {
      await deleteMedia(path.slice('media/'.length));
      return json({ ok: true });
    }

    return json({ error: 'Not found' }, 404);
  } catch (err) {
    console.error('api error', err);
    return json({ error: 'Server error' }, 500);
  }
};
