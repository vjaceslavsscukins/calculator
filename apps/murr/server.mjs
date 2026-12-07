// «Мур-календарь»: отсчёт дней до встречи, каждый день новая картинка с котиками и мурчалка.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOTES, SCENES, SPECIAL, COUPONS } from './content.mjs';
import { openStore } from './store.mjs';
import { generateImage } from './generate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, 'public');
const env = process.env;
export const config = {
  port: Number(env.PORT) || 3000,
  start: env.START_DATE || '2026-12-07',   // день №0
  meet: env.MEET_DATE || '2027-03-24',     // день встречи
  tz: env.TZ_NAME || 'Europe/Moscow',
  herName: env.HER_NAME || '',
  maxPerDay: Number(env.MAX_GENERATIONS_PER_DAY) || 3,   // защита от лишних трат
  maxTotalRub: Number(env.MAX_TOTAL_RUB) || 2000,
};

const DAY = 864e5;
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: config.tz }).format(d); // 2026-12-07
const utc = (s) => Date.UTC(...s.split('-').map((x, i) => (i === 1 ? x - 1 : +x)));
export const dayIndex = (now = new Date()) => Math.max(0, Math.round((utc(ymd(now)) - utc(config.start)) / DAY));
export const dateOfDay = (n) => ymd(new Date(utc(config.start) + n * DAY));
export const daysLeft = (now = new Date()) => Math.round((utc(config.meet) - utc(ymd(now))) / DAY);
const specialFor = (n) => SPECIAL[dateOfDay(n).slice(5)] || null;
export const noteFor = (n) => specialFor(n)?.note || NOTES[n % NOTES.length];
export const sceneFor = (n) => specialFor(n)?.scene || SCENES[n % SCENES.length];

const store = await openStore({ databaseUrl: env.DATABASE_URL, dataDir: env.DATA_DIR || path.join(HERE, 'data') });
const REF = path.join(HERE, 'ref', 'cats.jpg');

// --- генерация картинки дня: одна за раз, с паузой после ошибки и лимитами трат ---
const inflight = new Map();
const failedAt = new Map();
const attempts = new Map();
let lastError = '';

async function ensureImage(day) {
  if (await store.get(day)) return true;
  if (inflight.has(day)) return inflight.get(day);
  if (Date.now() - (failedAt.get(day) || 0) < 5 * 60_000) return false;
  if ((attempts.get(day) || 0) >= config.maxPerDay) return false;
  if ((await store.spent()) >= config.maxTotalRub) { lastError = 'достигнут лимит трат'; return false; }
  attempts.set(day, (attempts.get(day) || 0) + 1);
  const p = generateImage({ scene: sceneFor(day), refPath: REF })
    .then(async ({ webp, cost }) => { await store.put(day, webp, cost); lastError = ''; console.log(`day ${day}: картинка готова, ${cost} ₽`); return true; })
    .catch((e) => { failedAt.set(day, Date.now()); lastError = String(e.message || e); console.error(`day ${day}:`, lastError); return false; })
    .finally(() => inflight.delete(day));
  inflight.set(day, p);
  return p;
}

// в начале нового дня готовим картинку заранее, пока процесс не спит
setInterval(() => { ensureImage(dayIndex()).catch(() => {}); }, 60_000).unref();

// --- HTTP ---
const MIME = { '.html': 'text/html; charset=utf-8', '.webp': 'image/webp', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const json = (res, code, obj, extra = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(obj)); };

export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (p === '/healthz') return json(res, 200, { ok: true });

    if (p === '/api/today') {
      const day = dayIndex();
      const ready = await store.get(day) !== null;
      if (!ready) ensureImage(day).catch(() => {});
      return json(res, 200, {
        day, date: dateOfDay(day), daysLeft: daysLeft(), start: config.start, meet: config.meet,
        herName: config.herName, note: noteFor(day), special: !!specialFor(day),
        imageReady: ready, generating: inflight.has(day), coupons: COUPONS,
        allNotes: NOTES,
      });
    }

    if (p === '/api/album') {
      const today = dayIndex();
      const days = (await store.days()).filter((d) => d <= today);
      return json(res, 200, { days: days.map((d) => ({ day: d, date: dateOfDay(d), note: noteFor(d) })) });
    }

    const m = /^\/api\/image\/(\d+)$/.exec(p);
    if (m) {
      const day = Number(m[1]);
      if (day > dayIndex()) return json(res, 404, { error: 'ещё рано' });
      const img = await store.get(day);
      if (!img) return json(res, 404, { error: 'картинки пока нет' });
      res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400, immutable' });
      return res.end(img);
    }

    if (p === '/api/status' && env.ADMIN_TOKEN && req.headers['x-admin-token'] === env.ADMIN_TOKEN) {
      return json(res, 200, { store: store.kind, spentRub: await store.spent(), days: await store.days(), lastError, today: dayIndex() });
    }

    // статические файлы
    let rel = decodeURIComponent(p === '/' ? '/index.html' : p);
    const file = path.normalize(path.join(PUBLIC, rel));
    if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
    try {
      const body = await fs.readFile(file);
      const ext = path.extname(file);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      return res.end(body);
    } catch { res.writeHead(404); return res.end('Не найдено'); }
  } catch (e) {
    console.error(e); json(res, 500, { error: 'ошибка сервера' });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(config.port, () => console.log(`murr: порт ${config.port}, хранилище ${store.kind}, день ${dayIndex()}, до встречи ${daysLeft()}`));
}
