'use strict';
// brumbaugh.fyi: public site + admin API in one small Node server.
// Content lives in DATA_DIR/content.json, media in DATA_DIR/uploads.

const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const { marked } = require('marked');
const crypto = require('crypto');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const PORT = Number(process.env.PORT || 8080);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');        // served publicly
const ORIGINALS_DIR = path.join(DATA_DIR, 'originals');   // full-size originals, never served (may contain GPS data)
const TMP_DIR = path.join(DATA_DIR, 'tmp');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const CONTENT_FILE = path.join(DATA_DIR, 'content.json');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SECURE_COOKIE = process.env.SECURE_COOKIE !== 'false';
const SESSION_DAYS = Number(process.env.SESSION_DAYS || 30);
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 1024);

const COLLECTIONS = ['links', 'updates', 'posts', 'projects', 'bookmarks', 'goods', 'talent', 'media', 'photos', 'resume', 'books'];
const SINGLES = ['about', 'settings'];

// ---------- content store ----------
let content;
function loadContent() {
  const file = fs.existsSync(CONTENT_FILE) ? CONTENT_FILE : path.join(__dirname, 'seed.json');
  content = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const c of COLLECTIONS) if (!Array.isArray(content[c])) content[c] = [];
  for (const s of SINGLES) if (!content[s] || typeof content[s] !== 'object') content[s] = {};
  if (!fs.existsSync(CONTENT_FILE)) fs.writeFileSync(CONTENT_FILE, JSON.stringify(content, null, 2));
}

// ---------- startup checks ----------
// If something is wrong, don't exit (TrueNAS just shows "stopped" and the logs vanish).
// Instead stay up and show what's wrong in the browser and in the logs.
function startupProblems() {
  const problems = [];
  if (ADMIN_PASSWORD.length < 10) {
    problems.push(`ADMIN_PASSWORD is ${ADMIN_PASSWORD ? 'shorter than 10 characters' : 'not set'}. Set it in the app's YAML (environment section) to a passphrase of 10 or more characters, then save and restart the app.`);
  }
  const who = typeof process.getuid === 'function' ? `user ${process.getuid()}, group ${process.getgid()}` : 'the app user';
  try {
    for (const dir of [DATA_DIR, UPLOAD_DIR, ORIGINALS_DIR, TMP_DIR, BACKUP_DIR]) fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(DATA_DIR, `.write-test-${process.pid}`);
    fs.writeFileSync(probe, 'ok'); fs.unlinkSync(probe);
  } catch (e) {
    problems.push(`The data folder (${DATA_DIR} inside the container) can't be written to by ${who}: ${e.code || e.message}. ` +
      `On TrueNAS: Datasets → select the dataset mounted at /data (for example HomeLab/personal-site/data) → Permissions → Edit → set Owner user and group to "apps" (568), tick "Apply User" and "Apply Group", and Save. Then start the app again.`);
    return problems; // no point reading content if the folder is unusable
  }
  try { loadContent(); } catch (e) {
    problems.push(`Could not read ${CONTENT_FILE}: ${e.message}. If you edited it by hand, restore a copy from ${BACKUP_DIR}.`);
  }
  return problems;
}

const problems = startupProblems();
if (problems.length) {
  for (const p of problems) console.error('STARTUP PROBLEM: ' + p);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Site needs attention</title><body style="font-family:system-ui,sans-serif;max-width:680px;margin:40px auto;padding:0 16px;line-height:1.6">
<h1 style="font-size:22px">The site couldn't start yet</h1><p>Fix the problem below, then restart the app. Nothing has been lost.</p>
<ol>${problems.map(p => `<li style="margin-bottom:12px">${esc(p)}</li>`).join('')}</ol></body>`;
  require('http').createServer((req, res) => { res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(page); })
    .listen(PORT, () => console.error(`Showing the problem page on port ${PORT}.`));
  setInterval(() => problems.forEach(p => console.error('STARTUP PROBLEM: ' + p)), 60000);
  return; // stop here; the rest of this file is the normal app (CommonJS allows a top-level return)
}

let saving = Promise.resolve();
function saveContent() {
  saving = saving.then(async () => {
    const json = JSON.stringify(content, null, 2);
    const tmp = CONTENT_FILE + '.tmp';
    await fsp.writeFile(tmp, json);
    await fsp.rename(tmp, CONTENT_FILE);
    // rolling backups, newest 50 kept
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    await fsp.writeFile(path.join(BACKUP_DIR, `content-${stamp}.json`), json);
    const files = (await fsp.readdir(BACKUP_DIR)).filter(f => f.startsWith('content-')).sort();
    for (const f of files.slice(0, Math.max(0, files.length - 50))) await fsp.unlink(path.join(BACKUP_DIR, f)).catch(() => {});
  });
  return saving;
}

const newId = () => crypto.randomBytes(6).toString('hex');

function publicContent() {
  const visible = arr => arr.filter(x => x && !x.hidden && !x.draft);
  const out = {};
  for (const c of COLLECTIONS) out[c] = visible(content[c]);
  out.updates = out.updates.map(({ _names, _count, autoKey, ...u }) => u);
  out.posts = out.posts
    .map(p => ({ ...p, bodyHtml: marked.parse(p.body || '') }))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  out.photos = out.photos
    .map(p => (p.post ? { ...p, postHtml: marked.parse(p.post) } : p))
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  out.about = { ...content.about, bodyHtml: marked.parse(content.about.body || '') };
  out.settings = { ...content.settings };
  if (content.settings.showVisits) {
    out.visits = Object.values(stats.days).reduce((a, d) => a + (d.views || 0), 0);
  }
  return out;
}

// ---------- auth ----------
const sessions = new Map(); // token -> expiry ms
const failures = new Map(); // ip -> {count, until}
const sha = s => crypto.createHash('sha256').update(String(s)).digest();

function getCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}
function isAuthed(req) {
  const t = getCookie(req, 'sid');
  if (!t || !sessions.has(t)) return false;
  if (sessions.get(t) < Date.now()) { sessions.delete(t); return false; }
  return true;
}
function requireAuth(req, res, next) {
  if (!isAuthed(req)) return res.status(401).json({ error: 'Not signed in' });
  // CSRF guard: the admin app always sends this header; cross-site forms cannot.
  if (req.method !== 'GET' && req.get('X-Admin') !== '1') return res.status(403).json({ error: 'Missing header' });
  next();
}

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '5mb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// ---------- visit counter ----------
// Counts page views and unique visitors per day. No cookies, and no IP addresses are stored:
// a visitor is a one-way hash of (IP + browser + a random value that changes every day), kept only for today.
// Your own visits are skipped while you're signed in to the editor on that device, and obvious bots are ignored.
const STATS_FILE = path.join(DATA_DIR, 'stats.json');
const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|curl|wget|python|httpclient|monitor|uptime|headless|lighthouse/i;
let stats = { days: {}, today: { day: '', salt: '', hashes: [] } };
try { stats = { ...stats, ...JSON.parse(fs.readFileSync(STATS_FILE, 'utf8')) }; } catch (e) {}
let todaySet = new Set(stats.today.hashes || []);
let statsDirty = false;
function localDay(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function rollDay() {
  const day = localDay();
  if (stats.today.day !== day) { stats.today = { day, salt: crypto.randomBytes(16).toString('hex'), hashes: [] }; todaySet = new Set(); }
  return day;
}
function bump(obj, key, cap) {
  if (!key) return;
  if (!(key in obj) && Object.keys(obj).length >= cap) key = '(other)';
  obj[key] = (obj[key] || 0) + 1;
}
function saveStats() {
  if (!statsDirty) return;
  statsDirty = false;
  stats.today.hashes = Array.from(todaySet);
  const tmp = STATS_FILE + '.tmp';
  fsp.writeFile(tmp, JSON.stringify(stats)).then(() => fsp.rename(tmp, STATS_FILE)).catch(e => console.warn('stats save failed:', e.message));
}
setInterval(saveStats, 30000).unref();
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { saveStats(); setTimeout(() => process.exit(0), 300); });

app.post('/api/hit', (req, res) => {
  res.status(204).end();
  const ua = req.get('user-agent') || '';
  if (!ua || BOT_UA.test(ua) || isAuthed(req)) return;
  const b = req.body || {};
  const page = String(b.path || '/').replace(/[^\w\/.-]/g, '').slice(0, 80) || '/';
  const day = rollDay();
  const d = stats.days[day] || (stats.days[day] = { views: 0, visitors: 0, paths: {}, refs: {} });
  d.views++;
  const hash = crypto.createHash('sha256').update(stats.today.salt + '|' + req.ip + '|' + ua).digest('hex').slice(0, 16);
  if (!todaySet.has(hash)) { todaySet.add(hash); d.visitors++; }
  bump(d.paths, page, 300);
  if (b.ref) {
    let host = '';
    try { host = new URL(String(b.ref)).hostname.replace(/^www\./, ''); } catch (e) {}
    if (host && host !== String(req.hostname || '').replace(/^www\./, '')) bump(d.refs, host.slice(0, 80), 100);
  }
  statsDirty = true;
});

app.get('/api/admin/stats', requireAuth, (req, res) => {
  rollDay();
  const days = Object.keys(stats.days).sort();
  const sum = (list, k) => list.reduce((a, day) => a + (stats.days[day][k] || 0), 0);
  const since = n => { const d = new Date(); d.setDate(d.getDate() - (n - 1)); return localDay(d); };
  const inLast = n => days.filter(d => d >= since(n));
  const top = (list, k) => {
    const t = {};
    for (const day of list) for (const [key, v] of Object.entries(stats.days[day][k] || {})) t[key] = (t[key] || 0) + v;
    return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, count]) => ({ name, count }));
  };
  const last30 = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = localDay(d);
    last30.push({ day: key, views: (stats.days[key] || {}).views || 0, visitors: (stats.days[key] || {}).visitors || 0 });
  }
  res.set('Cache-Control', 'no-store');
  res.json({
    today: { views: sum(inLast(1), 'views'), visitors: sum(inLast(1), 'visitors') },
    week: { views: sum(inLast(7), 'views'), visitors: sum(inLast(7), 'visitors') },
    month: { views: sum(inLast(30), 'views'), visitors: sum(inLast(30), 'visitors') },
    total: { views: sum(days, 'views'), visitors: sum(days, 'visitors') },
    since: days[0] || '',
    last30, pages: top(inLast(30), 'paths'), referrers: top(inLast(30), 'refs')
  });
});

app.get('/api/content', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.json(publicContent());
});

app.get('/api/session', (req, res) => res.json({ authed: isAuthed(req) }));

app.post('/api/login', (req, res) => {
  const ip = req.ip;
  const f = failures.get(ip) || { count: 0, until: 0 };
  if (f.until > Date.now()) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const ok = crypto.timingSafeEqual(sha(req.body && req.body.password), sha(ADMIN_PASSWORD));
  if (!ok) {
    const count = (f.until ? 0 : f.count) + 1; // a lockout that has expired starts the count over
    failures.set(ip, { count, until: count >= 5 ? Date.now() + 15 * 60 * 1000 : 0 });
    return res.status(401).json({ error: 'Wrong password' });
  }
  failures.delete(ip);
  const token = crypto.randomBytes(32).toString('hex');
  const maxAge = SESSION_DAYS * 864e5;
  sessions.set(token, Date.now() + maxAge);
  res.set('Set-Cookie', `sid=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge / 1000}${SECURE_COOKIE ? '; Secure' : ''}`);
  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => {
  const t = getCookie(req, 'sid');
  if (t) sessions.delete(t);
  res.set('Set-Cookie', 'sid=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/admin/content', requireAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(content);
});

// ---------- automatic updates ----------
// Posting to Photo365 or changing the site adds a line to Updates, next to the ones you write yourself.
// Several changes to the same section on the same day roll into one line. Automatic lines can be edited
// or deleted in the editor; once you edit or delete one it's left alone. Settings → "Add updates
// automatically" turns this off.
function dayKey(d = new Date()) { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function whenLabel(ymd) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || dayKey()); return m ? `${MON3[+m[2] - 1]} ${+m[3]}` : ''; }
function plainShort(t, n = 140) {
  const s = String(t || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*_>`]/g, '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s;
}
const itemName = x => String(x.title || x.name || x.label || '').trim();
const autoOn = () => content.settings.autoUpdates !== false;
function dismissed() { if (!Array.isArray(content.autoDismissed)) content.autoDismissed = []; return content.autoDismissed; }

function upsertAuto(key, fields, onlyIfExists) {
  if (dismissed().includes(key)) return;
  const have = content.updates.find(u => u.autoKey === key);
  if (have) { Object.assign(have, fields); return; }
  if (onlyIfExists) return;
  content.updates.unshift({ id: newId(), autoKey: key, auto: true, when: whenLabel(), title: '', detail: '', url: '', ...fields });
  // keep the list from growing forever: at most 300 automatic lines
  let autos = 0;
  content.updates = content.updates.filter(u => !u.autoKey || ++autos <= 300);
}
function addName(key, name) {
  const have = content.updates.find(u => u.autoKey === key);
  const names = have && Array.isArray(have._names) ? have._names.slice() : [];
  if (name && !names.includes(name)) names.push(name);
  return { names, count: (have && have._count || 0) + 1 };
}
function listNames(names) { return names.length > 5 ? names.slice(0, 5).join(', ') + ` and ${names.length - 5} more` : names.join(', '); }

const NOUNS = {
  projects: ['project', 'projects', 'Projects', '#/projects'],
  goods: ['item in Goods', 'items in Goods', 'Goods', '#/goods'],
  bookmarks: ['bookmark', 'bookmarks', 'Bookmarks', '#/bookmarks'],
  talent: ['skill', 'skills', 'my skills', '#/talent'],
  media: ['photo or video', 'photos and videos', 'Media', '#/media']
};
const strip = x => { const { id, ...rest } = x || {}; return JSON.stringify(rest); };

function photoLabel(date) {
  const start = content.settings.photo365Start;
  if (!start || date < start) return 'practice shot';
  return 'Day ' + (Math.round((new Date(date + 'T12:00:00') - new Date(start + 'T12:00:00')) / 864e5) + 1);
}

function recordActivity(coll, before, after) {
  if (!autoOn() || coll === 'updates' || coll === 'links') return;
  const day = dayKey(), when = whenLabel();
  const prev = new Map((before || []).map(x => [x.id, x]));
  let resumeTouched = coll === 'resume' && (before || []).length !== after.length;
  for (const x of after) {
    const p = prev.get(x.id), isNew = !p, changed = !!p && strip(p) !== strip(x);
    if (!isNew && !changed) continue;
    if (x.hidden && coll !== 'resume') continue;
    const name = itemName(x);
    if (coll === 'photos') {
      const fields = { when: whenLabel(x.date), title: `Photo365: ${photoLabel(x.date)}`, detail: x.caption || plainShort(x.post), url: `#/photo365/day/${x.date}` };
      upsertAuto(`photo365:${x.date}`, fields, !isNew && !(p && p.date !== x.date));
    } else if (coll === 'posts') {
      if (x.draft) continue;
      const url = `#/writing/${encodeURIComponent(x.slug || x.id)}`;
      const published = content.updates.find(u => u.autoKey === `post:${x.id}`);
      if (isNew || p.draft) upsertAuto(`post:${x.id}`, { when, title: `New post: ${name || 'Untitled'}`, detail: x.summary || plainShort(x.body), url });
      else if (published && published.when === when) upsertAuto(`post:${x.id}`, { title: `New post: ${name || 'Untitled'}`, detail: x.summary || plainShort(x.body), url }, true);
      else {
        const key = `posts:edit:${day}`, { names } = addName(key, name);
        upsertAuto(key, { when, title: names.length > 1 ? 'Updated posts' : 'Updated a post', detail: listNames(names), url: names.length > 1 ? '#/writing' : url, _names: names });
      }
    } else if (coll === 'books') {
      if (!isNew && p.status === x.status) continue;
      const audio = x.format === 'Audiobook';
      if (x.status === 'Currently reading') upsertAuto(`book:${x.id}:reading`, { when, title: `${audio ? 'Started listening to' : 'Started reading'}: ${name}`, detail: x.author || '', url: '#/reading' });
      else if (x.status === 'Finished') upsertAuto(`book:${x.id}:finished`, { when, title: `${audio ? 'Finished listening to' : 'Finished reading'}: ${name}`, detail: [x.author, x.rating ? '★'.repeat(Number(x.rating)) : ''].filter(Boolean).join(' · '), url: '#/reading' });
      else if (x.status === 'Up next') {
        const key = `books:next:${day}`, { names } = addName(key, name);
        upsertAuto(key, { when, title: names.length > 1 ? `Added ${names.length} books to my reading list` : `Added to my reading list: ${name}`, detail: names.length > 1 ? listNames(names) : (x.author || ''), url: '#/reading', _names: names });
      }
    } else if (coll === 'resume') {
      resumeTouched = true;
    } else if (NOUNS[coll]) {
      const [one, many, label, url] = NOUNS[coll];
      if (isNew) {
        const key = `${coll}:add:${day}`, { names, count } = addName(key, name);
        upsertAuto(key, { when, url, _names: names, _count: count,
          title: count > 1 ? `Added ${count} new ${many}` : `Added a new ${one}${name ? ': ' + name : ''}`,
          detail: count > 1 ? listNames(names) : plainShort(x.description || x.note || x.detail || '') });
      } else {
        const added = content.updates.find(u => u.autoKey === `${coll}:add:${day}`);
        if (added && (added._names || []).includes(name)) continue;   // added today already says it
        const key = `${coll}:edit:${day}`, { names } = addName(key, name);
        upsertAuto(key, { when, url, _names: names, title: `Updated ${label}`, detail: listNames(names) });
      }
    }
  }
  if (resumeTouched) upsertAuto(`resume:${day}`, { when, title: 'Updated my resume', detail: '', url: '#/resume' });
}
function recordSingle(name, before, after) {
  if (!autoOn()) return;
  const day = dayKey(), when = whenLabel();
  const b = before || {}, a = after || {};
  if (name === 'about') {
    if (['heading', 'intro', 'body', 'photo'].some(k => (b[k] || '') !== (a[k] || ''))) upsertAuto(`about:${day}`, { when, title: 'Updated my About page', detail: '', url: '#/about' });
    if ((b.resumeSummary || '') !== (a.resumeSummary || '')) upsertAuto(`resume:${day}`, { when, title: 'Updated my resume', detail: '', url: '#/resume' });
  }
}
// When you edit an automatic line yourself it becomes yours; when you delete one it stays deleted.
function keepUserChanges(before, after) {
  const prev = new Map((before || []).map(x => [x.id, x]));
  const keys = new Set(after.map(x => x.autoKey).filter(Boolean));
  for (const p of before || []) if (p.autoKey && !keys.has(p.autoKey)) dismissed().push(p.autoKey);
  for (const x of after) {
    const p = prev.get(x.id);
    if (x.autoKey && p && ['when', 'title', 'detail', 'url'].some(k => (p[k] || '') !== (x[k] || ''))) {
      dismissed().push(x.autoKey);
      delete x.autoKey; delete x._names; delete x._count; x.auto = false;
    }
  }
  if (content.autoDismissed.length > 1000) content.autoDismissed = content.autoDismissed.slice(-1000);
}

app.put('/api/admin/collection/:name', requireAuth, async (req, res) => {
  const name = req.params.name;
  if (!COLLECTIONS.includes(name)) return res.status(404).json({ error: 'Unknown collection' });
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Expected a list' });
  const before = content[name];
  content[name] = req.body
    .filter(x => x && typeof x === 'object' && !Array.isArray(x))
    .map(x => ({ ...x, id: typeof x.id === 'string' && x.id ? x.id : newId() }));
  if (name === 'updates') keepUserChanges(before, content.updates);
  else recordActivity(name, before, content[name]);
  await saveContent();
  res.json(content[name]);
});

app.put('/api/admin/single/:name', requireAuth, async (req, res) => {
  const name = req.params.name;
  if (!SINGLES.includes(name)) return res.status(404).json({ error: 'Unknown section' });
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'Expected an object' });
  const before = content[name];
  content[name] = req.body;
  recordSingle(name, before, content[name]);
  await saveContent();
  res.json(content[name]);
});

app.post('/api/admin/preview', requireAuth, (req, res) => {
  res.json({ html: marked.parse(String((req.body && req.body.markdown) || '')) });
});

// Import a content file: any of the collections and/or about/settings it contains replace (lists) or update (about/settings)
// what's here. Everything else is left alone, and the previous version is kept in data/backups as usual.
app.post('/api/admin/import-sections', requireAuth, async (req, res) => {
  const b = req.body || {};
  if (typeof b !== 'object' || Array.isArray(b)) return res.status(400).json({ error: 'That file is not a content file.' });
  const changed = [];
  const merge = new Set(Array.isArray(b._merge) ? b._merge : []);
  for (const c of COLLECTIONS) {
    if (!(c in b)) continue;
    if (!Array.isArray(b[c])) return res.status(400).json({ error: `"${c}" should be a list.` });
    const incoming = b[c].filter(x => x && typeof x === 'object' && !Array.isArray(x)).map(x => ({ ...x, id: typeof x.id === 'string' && x.id ? x.id : newId() }));
    const beforeImport = content[c];
    if (merge.has(c)) {
      // Add mode: items already here (same id, or same link) stay exactly as you edited them, in the file's order;
      // new ones are added; anything here that the file doesn't mention stays too, after them.
      const key = x => String(x.repo || x.url || x.link || x.title || '').toLowerCase().replace(/\/+$/, '');
      const used = new Set();
      const out = incoming.map(x => {
        const have = content[c].find(y => !used.has(y) && (y.id === x.id || (key(y) && key(y) === key(x))));
        if (have) { used.add(have); return have; }
        return x;
      });
      const added = out.filter(x => !used.has(x)).length;
      content[c] = out.concat(content[c].filter(y => !used.has(y)));
      changed.push(`${c} (+${added} new, ${used.size} kept)`);
    } else {
      content[c] = incoming;
      changed.push(`${c} (${content[c].length})`);
    }
    if (c === 'updates') keepUserChanges(beforeImport, content.updates); else recordActivity(c, beforeImport, content[c]);
  }
  for (const s of SINGLES) {
    if (!(s in b)) continue;
    if (!b[s] || typeof b[s] !== 'object' || Array.isArray(b[s])) return res.status(400).json({ error: `"${s}" should be a group of fields.` });
    const beforeSingle = content[s];
    content[s] = { ...content[s], ...b[s] };
    recordSingle(s, beforeSingle, content[s]);
    changed.push(`${s} (${Object.keys(b[s]).join(', ')})`);
  }
  if (!changed.length) return res.status(400).json({ error: 'Nothing in that file matches a section of the site.' });
  await saveContent();
  res.json({ changed });
});

app.get('/api/admin/export', requireAuth, (req, res) => {
  res.set('Content-Disposition', `attachment; filename="brumbaugh-content-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(content);
});

// uploads
const upload = multer({ dest: TMP_DIR, limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 50 } });
const IMAGE_TYPES = /^image\/(jpeg|png|webp|gif|avif|heic|heif|tiff)$/;
const VIDEO_TYPES = /^video\//;

async function processFile(file) {
  const id = `${new Date().toISOString().slice(0, 10)}-${newId()}`;
  const ext = (path.extname(file.originalname || '').toLowerCase().replace(/[^.a-z0-9]/g, '') || '').slice(0, 6);
  if (IMAGE_TYPES.test(file.mimetype) && file.mimetype !== 'image/gif') {
    try {
      const img = sharp(file.path, { failOn: 'none' }).rotate(); // rotate() applies EXIF orientation; output has no metadata
      const meta = await img.metadata();
      await img.clone().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toFile(path.join(UPLOAD_DIR, `${id}.webp`));
      await img.clone().resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toFile(path.join(UPLOAD_DIR, `${id}-thumb.webp`));
      await fsp.rename(file.path, path.join(ORIGINALS_DIR, `${id}${ext || '.img'}`));
      const big = await sharp(path.join(UPLOAD_DIR, `${id}.webp`)).metadata();
      return { type: 'image', url: `/uploads/${id}.webp`, thumb: `/uploads/${id}-thumb.webp`, width: big.width, height: big.height, takenAt: exifDate(meta), name: file.originalname };
    } catch (e) {
      console.warn('Image processing failed, keeping original:', e.message);
    }
  }
  const kind = VIDEO_TYPES.test(file.mimetype) ? 'video' : (file.mimetype.startsWith('image/') ? 'image' : 'file');
  const safeExt = ext || (kind === 'video' ? '.mp4' : '');
  await fsp.rename(file.path, path.join(UPLOAD_DIR, `${id}${safeExt}`));
  return { type: kind, url: `/uploads/${id}${safeExt}`, thumb: kind === 'image' ? `/uploads/${id}${safeExt}` : '', name: file.originalname };
}

function exifDate(meta) {
  // sharp exposes raw EXIF; pull DateTimeOriginal (YYYY:MM:DD) if present
  if (!meta || !meta.exif) return '';
  const m = meta.exif.toString('latin1').match(/(\d{4}):(\d{2}):(\d{2}) \d{2}:\d{2}:\d{2}/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

app.post('/api/admin/upload', requireAuth, upload.array('files', 50), async (req, res) => {
  try {
    const results = [];
    for (const f of req.files || []) results.push(await processFile(f));
    res.json(results);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Upload failed: ' + e.message });
  }
});

// ---------- Photo365: the original phone app stays in charge ----------
// The Photo365 app (photo365/ in the GitHub repo) saves posts to entries.json on GitHub and photos to Cloudinary.
// This server shows that app unchanged at /photo365/, and copies its posts into this site's Photo365 every few
// minutes so the home page, calendar and timeline stay current. Edits and deletions in the app carry over too.
const LEGACY_REPO = process.env.PHOTO365_REPO || 'stephan-brumbaugh/PersonalSite';
const LEGACY_BRANCH = process.env.PHOTO365_BRANCH || 'main';
const PHOTO365_CLOUD = process.env.PHOTO365_CLOUD_NAME || 'lq3xdpot';
const PHOTO365_IMG_BASE = process.env.PHOTO365_IMAGE_BASE || `https://res.cloudinary.com/${PHOTO365_CLOUD}/image/upload/`;
const SYNC_MINUTES = Number(process.env.PHOTO365_SYNC_MINUTES || 5);

// Newest commit on the branch, from git's own endpoint (no API rate limit). Files are then read at that exact
// commit, so a post shows up as soon as it is committed instead of waiting out GitHub's 5-minute file cache.
let headSha = { sha: '', at: 0 };
async function latestSha() {
  if (headSha.sha && Date.now() - headSha.at < 20000) return headSha.sha;
  try {
    const r = await fetch(`https://github.com/${LEGACY_REPO}.git/info/refs?service=git-upload-pack`, { headers: { 'User-Agent': 'git/2.40 brumbaugh.fyi' } });
    const t = await r.text();
    const m = t.match(new RegExp(`([0-9a-f]{40}) refs/heads/${LEGACY_BRANCH}\\b`));
    if (m) headSha = { sha: m[1], at: Date.now() };
  } catch (e) { /* fall back to the last known commit, or the branch name */ }
  return headSha.sha || LEGACY_BRANCH;
}
function rawUrl(sha, file) { return `https://raw.githubusercontent.com/${LEGACY_REPO}/${sha}/${file.replace(/^\/+/, '')}`; }

let syncing = null;
async function syncPhoto365() {
  if (syncing) return syncing;
  syncing = (async () => {
    const report = { added: 0, updated: 0, removed: 0, keptOnCloudinary: 0, errors: [] };
    const sha = await latestSha();
    const r = await fetch(process.env.PHOTO365_IMPORT_URL || rawUrl(sha, 'photo365/entries.json'), { cache: 'no-store' });
    if (!r.ok) throw new Error(`Could not read entries.json (${r.status})`);
    const json = await r.json();
    const entries = (Array.isArray(json) ? json : (json.entries || [])).filter(e => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date || ''));
    const byDate = new Map(content.photos.map(p => [p.date, p]));
    const photosBefore = content.photos.slice();
    let changed = false;
    for (const e of entries) {
      const id = String(e.public_id || '').split('/').map(encodeURIComponent).join('/');
      const remote = e.url || (id ? `${PHOTO365_IMG_BASE}${e.version ? 'v' + e.version + '/' : ''}${id}` : '');
      const source = remote;
      const have = byDate.get(e.date);
      if (have && have.importedFrom !== 'photo365') continue;          // a day you made in this editor wins
      const isLocal = have && have.image && !/^https?:/.test(have.image);
      const sameImage = have && (have.source === source || (!have.source && isLocal)); // earlier one-time imports had no source
      if (sameImage && isLocal && (have.caption || '') === (e.caption || '') && (have.post || '') === (e.post || '') && have.source === source) continue;
      let image = have ? have.image : '', thumb = have ? have.thumb : '';
      if (remote && !(sameImage && isLocal)) {                           // new or replaced photo, or a download that failed last time
        try {
          const ir = await fetch(remote);
          if (!ir.ok) throw new Error(`image ${ir.status}`);
          const tmp = path.join(TMP_DIR, `import-${newId()}`);
          await fsp.writeFile(tmp, Buffer.from(await ir.arrayBuffer()));
          const img = await processFile({ path: tmp, mimetype: (ir.headers.get('content-type') || 'image/jpeg').split(';')[0], originalname: `${e.date}.jpg` });
          image = img.url; thumb = img.thumb || img.url;
        } catch (err) {
          report.keptOnCloudinary++;
          report.errors.push(`${e.date}: ${err.message}`);
          image = remote; thumb = remote.replace('/image/upload/', '/image/upload/c_fill,w_640,h_640,q_auto,f_auto/');
        }
      }
      const item = { id: have ? have.id : newId(), date: e.date, image, thumb, caption: e.caption || '', post: e.post || '', importedFrom: 'photo365', source };
      if (have) { content.photos[content.photos.indexOf(have)] = item; report.updated++; }
      else { content.photos.push(item); report.added++; }
      byDate.set(e.date, item);
      changed = true;
    }
    // A day deleted in the app disappears here too (only days that came from the app).
    const live = new Set(entries.map(e => e.date));
    const before = content.photos.length;
    content.photos = content.photos.filter(p => p.importedFrom !== 'photo365' || live.has(p.date));
    report.removed = before - content.photos.length;
    if (report.removed) changed = true;
    if (changed) { recordActivity('photos', photosBefore, content.photos); await saveContent(); }
    return report;
  })();
  try { return await syncing; } finally { syncing = null; }
}
if (SYNC_MINUTES > 0) {
  const run = () => syncPhoto365().then(r => { if (r.added || r.updated || r.removed) console.log('Photo365 sync:', JSON.stringify(r)); })
    .catch(e => console.warn('Photo365 sync failed:', e.message));
  setTimeout(run, 5000);
  setInterval(run, SYNC_MINUTES * 60000).unref();
}

app.post('/api/admin/import-photo365', requireAuth, async (req, res) => {
  try { res.json(await syncPhoto365()); } catch (e) { res.status(502).json({ error: e.message }); }
});

app.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: `File is larger than ${MAX_UPLOAD_MB} MB` });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

// ---------- book lookup (cover + short synopsis) ----------
// Only runs when you press "Find cover & synopsis" in the editor. Google Books first, Open Library as a fallback.
const GOOGLE_BOOKS = process.env.BOOKS_API_URL || 'https://www.googleapis.com/books/v1/volumes';
const OPEN_LIBRARY = process.env.OPENLIBRARY_URL || 'https://openlibrary.org';
const COVER_HOSTS = (process.env.COVER_HOSTS || 'books.google.com,books.googleusercontent.com,covers.openlibrary.org,archive.org').split(',');

function shortSynopsis(text) {
  const plain = String(text || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')
    .replace(/&(mdash|ndash|hellip|rsquo|lsquo|rdquo|ldquo|quot|apos|nbsp|amp);/g, (m, n) =>
      ({ mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', quot: '"', apos: "'", nbsp: ' ', amp: '&' }[n]))
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (m, n) => String.fromCodePoint(n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : Number(n)))
    .replace(/\s+/g, ' ').trim();
  if (plain.length <= 340) return plain;
  const sentences = plain.match(/[^.!?]+[.!?]+["')\]]*\s*/g) || [plain];
  let out = '';
  for (const s of sentences) { if ((out + s).length > 340 && out) break; out += s; }
  return (out || plain.slice(0, 330) + '…').trim();
}

const LOOKUP_HEADERS = { 'User-Agent': 'brumbaugh.fyi personal site (book lookup)' };
const GOOGLE_KEY = process.env.GOOGLE_BOOKS_API_KEY || ''; // optional; without one Google often answers 429 (too many requests)

async function googleLookup(title, author) {
  const q = [title && `intitle:${title}`, author && `inauthor:${author}`].filter(Boolean).join(' ');
  const r = await fetch(`${GOOGLE_BOOKS}?q=${encodeURIComponent(q)}&maxResults=8&printType=books${GOOGLE_KEY ? '&key=' + encodeURIComponent(GOOGLE_KEY) : ''}`, { headers: LOOKUP_HEADERS });
  if (!r.ok) throw new Error(`Google Books ${r.status}`);
  const j = await r.json();
  return (j.items || []).map(it => {
    const v = it.volumeInfo || {};
    const ids = v.industryIdentifiers || [];
    const isbn = ((ids.find(i => i.type === 'ISBN_13') || ids.find(i => i.type === 'ISBN_10') || {}).identifier) || '';
    const links = v.imageLinks || {};
    let cover = links.extraLarge || links.large || links.medium || links.thumbnail || links.smallThumbnail || '';
    cover = cover.replace(/^http:/, 'https:').replace(/&edge=curl/, '');
    if (!cover && isbn) cover = `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`;
    return { title: v.title || '', subtitle: v.subtitle || '', author: (v.authors || []).join(', '), year: String(v.publishedDate || '').slice(0, 4), isbn, synopsis: shortSynopsis(v.description), cover };
  });
}

async function openLibrarySearch(params) {
  params.set('limit', '8');
  params.set('fields', 'key,title,subtitle,author_name,first_publish_year,isbn,cover_i');
  const r = await fetch(`${OPEN_LIBRARY}/search.json?${params}`, { headers: LOOKUP_HEADERS });
  if (!r.ok) throw new Error(`Open Library ${r.status}`);
  return (await r.json()).docs || [];
}

async function openLibraryLookup(title, author) {
  // Strict first, then looser: title+author fields, then one combined search, then the title alone.
  const tries = [];
  if (author) tries.push(new URLSearchParams({ title, author }));
  tries.push(new URLSearchParams({ q: [title, author].filter(Boolean).join(' ') }));
  if (author) tries.push(new URLSearchParams({ title }));
  let docs = [];
  for (const params of tries) { docs = await openLibrarySearch(params); if (docs.length) break; }
  const out = docs.map(d => ({
    title: d.title || '', subtitle: d.subtitle || '', author: (d.author_name || []).join(', '), year: d.first_publish_year ? String(d.first_publish_year) : '',
    isbn: (d.isbn || [])[0] || '', synopsis: '', key: d.key,
    cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : ''
  }));
  // Open Library keeps the description on the work page; fetch it for the top results.
  await Promise.all(out.slice(0, 4).map(async b => {
    try {
      const w = await (await fetch(`${OPEN_LIBRARY}${b.key}.json`, { headers: LOOKUP_HEADERS })).json();
      b.synopsis = shortSynopsis(typeof w.description === 'string' ? w.description : (w.description && w.description.value));
    } catch (e) {}
  }));
  return out.map(({ key, ...b }) => b);
}

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

app.get('/api/admin/book-lookup', requireAuth, async (req, res) => {
  const title = String(req.query.title || '').trim().slice(0, 200);
  const author = String(req.query.author || '').trim().slice(0, 200);
  if (!title) return res.status(400).json({ error: 'Type the title first.' });
  let results = [];
  const errors = [];
  // Open Library first: free, no key, and doesn't rate-limit like Google's keyless access.
  try { results = await openLibraryLookup(title, author); } catch (e) { errors.push(e.message); }
  if (!results.length) {
    try { results = await googleLookup(title, author); } catch (e) { errors.push(e.message); }
  } else if (results.slice(0, 4).some(b => !b.synopsis)) {
    // Borrow Google's (usually better) descriptions for matching titles; skip quietly if Google says no.
    try {
      const g = await googleLookup(title, author);
      for (const b of results) {
        if (b.synopsis) continue;
        const m = g.find(x => x.synopsis && norm(x.title) === norm(b.title));
        if (m) b.synopsis = m.synopsis;
      }
    } catch (e) {}
  }
  if (!results.length && errors.length >= 2) return res.status(502).json({ error: 'Book lookup failed: ' + errors.join('; ') + '. Try again in a minute.' });
  res.json(results.slice(0, 8));
});

// Downloads a chosen cover onto the NAS so the site doesn't depend on the book sites staying up.
app.post('/api/admin/fetch-image', requireAuth, async (req, res) => {
  let u;
  try { u = new URL(String((req.body && req.body.url) || '')); } catch (e) { return res.status(400).json({ error: 'Bad image address' }); }
  const allowed = x => (x.protocol === 'https:' || process.env.ALLOW_HTTP_COVERS === 'true') && COVER_HOSTS.some(h => x.hostname === h || x.hostname.endsWith('.' + h));
  if (!allowed(u)) return res.status(400).json({ error: 'Covers can only be fetched from Google Books or Open Library.' });
  try {
    // Follow redirects by hand so every hop stays on the allowed hosts (Open Library covers redirect to archive.org).
    let r;
    for (let hop = 0; hop < 5; hop++) {
      r = await fetch(u, { redirect: 'manual' });
      if (r.status < 300 || r.status >= 400) break;
      u = new URL(r.headers.get('location') || '', u);
      if (!allowed(u)) throw new Error('redirected off the book sites');
    }
    if (!r.ok) throw new Error(`cover ${r.status}`);
    const type = (r.headers.get('content-type') || '').split(';')[0];
    if (!type.startsWith('image/')) throw new Error('not an image');
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 1000) throw new Error('no cover available');
    const tmp = path.join(TMP_DIR, `cover-${newId()}`);
    await fsp.writeFile(tmp, buf);
    res.json(await processFile({ path: tmp, mimetype: type, originalname: 'cover.jpg' }));
  } catch (e) {
    res.status(502).json({ error: 'Could not download the cover (' + e.message + ').' });
  }
});

// ---------- the original Photo365 app, served unchanged from the GitHub repo ----------
// Files under photo365/ (and the shared assets/ it uses) are read from the repo at its newest commit,
// so the phone app, its share pages and its Instagram sharing behave exactly as they did on GitHub Pages.
const legacyCache = new Map(); // `${sha}:${path}` -> { type, body }
async function serveLegacy(req, res, next) {
  let p = decodeURIComponent(req.path);
  if (p === '/photo365') return res.redirect(301, '/photo365/');
  if (p.endsWith('/')) p += 'index.html';
  if (p.includes('..') || !/^\/(photo365|assets)\/[\w\-./ ]+$/.test(p)) return next();
  try {
    const sha = await latestSha();
    const key = `${sha}:${p}`;
    let hit = legacyCache.get(key);
    if (!hit) {
      const r = await fetch(rawUrl(sha, p));
      if (r.status === 404) return next();
      if (!r.ok) throw new Error(`GitHub ${r.status}`);
      hit = { body: Buffer.from(await r.arrayBuffer()) };
      if (legacyCache.size > 500) legacyCache.clear();
      legacyCache.set(key, hit);
    }
    res.type(path.extname(p) || '.html');
    // pages, data and scripts are always re-checked (the app updates itself); icons and css can be cached briefly
    res.set('Cache-Control', /\.(png|jpe?g|webp|svg|ico|woff2?)$/i.test(p) ? 'public, max-age=86400' : 'no-cache');
    if (p.endsWith('/sw.js')) res.set('Service-Worker-Allowed', '/photo365/');
    res.send(hit.body);
  } catch (e) {
    console.warn('Photo365 app file failed:', p, e.message);
    res.status(502).type('text').send('Photo365 is temporarily unavailable (could not reach GitHub). Try again in a minute.');
  }
}
app.get(['/photo365', '/photo365/*', '/assets/*'], serveLegacy);
// Android "Share → Photo365" is normally caught by the app's service worker; if it wasn't, open the upload page.
app.post('/photo365/share-target', (req, res) => res.redirect(303, '/photo365/add.html'));
app.get('/resume.html', (req, res) => res.redirect(301, '/#/resume'));

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '365d', immutable: true }));
app.use('/admin', express.static(path.join(__dirname, 'admin'), { maxAge: 0 }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0 }));

app.listen(PORT, () => console.log(`brumbaugh.fyi running on :${PORT} (data: ${DATA_DIR})`));
