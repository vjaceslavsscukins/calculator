// «Мур-календарь»: отсчёт дней до встречи, картинка дня, мурчалка, путешествия, вопросы, хотелки.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { NOTES, SCENES, SPECIAL, COUPONS } from './content.mjs';
import { MOODS, COUNTRIES, PLAN_OPTIONS, TAGS, QUIZ } from './content2.mjs';
import { openStore } from './store.mjs';
import { generateImage } from './generate.mjs';
import { makeNotifier, esc } from './notify.mjs';
import { countryOf, suggestCountries, journeyScene, questionFor, careFor, predictionFor, moodById, moodReply, streakRewards, streakOf, clean } from './logic.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, 'public');
const env = process.env;
export const config = {
  port: Number(env.PORT) || 3000,
  start: env.START_DATE || '2026-12-07',
  meet: env.MEET_DATE || '2027-03-24',
  tz: env.TZ_NAME || 'Europe/Moscow',
  herName: env.HER_NAME || '',
  maxPerDay: Number(env.MAX_GENERATIONS_PER_DAY) || 3,
  maxTotalRub: Number(env.MAX_TOTAL_RUB) || 2000,
  clocks: env.HER_TZ && env.HIS_TZ ? { her: { tz: env.HER_TZ, city: env.HER_CITY || 'У тебя' }, his: { tz: env.HIS_TZ, city: env.HIS_CITY || 'У меня' } } : null,
};

const DAY = 864e5;
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: config.tz }).format(d);
const utc = (s) => Date.UTC(...s.split('-').map((x, i) => (i === 1 ? x - 1 : +x)));
export const dayIndex = (now = new Date()) => Math.max(0, Math.round((utc(ymd(now)) - utc(config.start)) / DAY));
export const dateOfDay = (n) => ymd(new Date(utc(config.start) + n * DAY));
export const daysLeft = (now = new Date()) => Math.round((utc(config.meet) - utc(ymd(now))) / DAY);
const specialFor = (n) => SPECIAL[dateOfDay(n).slice(5)] || null;
export const noteFor = (n) => specialFor(n)?.note || NOTES[n % NOTES.length];

const store = await openStore({ databaseUrl: env.DATABASE_URL, dataDir: env.DATA_DIR || path.join(HERE, 'data') });
const notify = makeNotifier(env);
const REF = path.join(HERE, 'ref', 'cats.jpg');

// --- страна на весь квартал ---
const getJourney = () => store.kvGet('journey');
async function sceneFor(day) {
  const sp = specialFor(day);
  if (sp) return sp.scene;
  return journeyScene(await getJourney(), day) || SCENES[day % SCENES.length]; // пока страну не выбрали, уютные домашние сцены
}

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
  const p = sceneFor(day)
    .then((scene) => generateImage({ scene, refPath: REF }))
    .then(async ({ webp, cost }) => { await store.put(day, webp, cost); lastError = ''; console.log(`day ${day}: картинка готова, ${cost} ₽`); return true; })
    .catch((e) => { failedAt.set(day, Date.now()); lastError = String(e.message || e); console.error(`day ${day}:`, lastError); return false; })
    .finally(() => inflight.delete(day));
  inflight.set(day, p);
  return p;
}
setInterval(() => { ensureImage(dayIndex()).catch(() => {}); }, 60_000).unref();

// --- утилиты HTTP ---
const MIME = { '.html': 'text/html; charset=utf-8', '.webp': 'image/webp', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const json = (res, code, obj, extra = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(obj)); };

async function readBody(req, limit = 20_000) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw Object.assign(new Error('слишком большой запрос'), { code: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw Object.assign(new Error('не удалось разобрать запрос'), { code: 400 }); }
}

const hits = new Map();
function limited(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now(); const h = (hits.get(ip) || []).filter((t) => now - t < 600_000);
  h.push(now); hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return h.length > 120;
}
function isAdmin(req) {
  const t = env.ADMIN_TOKEN, got = String(req.headers['x-admin-token'] || '');
  if (!t || !got) return false;
  const a = crypto.createHash('sha256').update(t).digest(), b = crypto.createHash('sha256').update(got).digest();
  return crypto.timingSafeEqual(a, b);
}
const safeLink = (s) => { try { const u = new URL(String(s)); return /^https?:$/.test(u.protocol) ? u.href.slice(0, 500) : ''; } catch { return ''; } };
const WISH_CATS = { gift: 'Подарок', place: 'Место', food: 'Вкусное', us: 'Идея для нас', thing: 'Вещь' };

// --- данные страницы ---
async function visitDays() { return (await store.kvList('visit:')).map(([k]) => Number(k.slice(6))); }
async function wishes() { return (await store.kvList('wish:')).map(([, v]) => v).sort((a, b) => b.at - a.at); }
const mediaUrl = (s) => (s.mediaId ? `/api/media/${s.mediaId}` : null);
const wishOut = ({ id, text, cat, link, status, photoId, at }) => ({ id, text, cat, link, status, at, photo: photoId ? `/api/media/${photoId}` : null });

async function todayPayload() {
  const day = dayIndex();
  const [jr, ans, mood, qo, visits, used, wl] = await Promise.all([
    getJourney(), store.kvGet(`ans:${day}`), store.kvGet(`mood:${day}`), store.kvGet(`q:${day}`), visitDays(),
    store.kvGet('coupons-used'), wishes(),
  ]);
  const ready = (await store.get(day)) !== null;
  if (!ready) ensureImage(day).catch(() => {});
  const surprises = [];
  for (const [k, v] of await store.kvList('surprise:')) {
    const d = Number(k.slice(9)); if (d > day) continue;
    surprises.push({ day: d, date: dateOfDay(d), title: v.title, text: v.text, link: v.link || '', mime: v.mime || '', media: mediaUrl(v) });
  }
  surprises.sort((a, b) => b.day - a.day);
  const dnum = (k) => Number(k.split(':')[1]);
  const overrides = new Map((await store.kvList('q:')).map(([k, v]) => [dnum(k), v.text]));
  const answers = (await store.kvList('ans:')).map(([k, v]) => ({ day: dnum(k), date: dateOfDay(dnum(k)), q: questionFor(dnum(k), overrides.get(dnum(k))), text: v.text })).sort((x, y) => y.day - x.day);
  const moods = (await store.kvList('mood:')).map(([k, v]) => ({ day: dnum(k), date: dateOfDay(dnum(k)), e: moodById(v.id)?.e || '', label: moodById(v.id)?.label || '' })).sort((x, y) => y.day - x.day);
  const streak = streakOf([...visits, day], day);
  return {
    day, date: dateOfDay(day), daysLeft: daysLeft(), start: config.start, meet: config.meet,
    herName: config.herName, note: noteFor(day), special: !!specialFor(day),
    imageReady: ready, generating: inflight.has(day), coupons: COUPONS, allNotes: NOTES,
    couponsUsed: used?.list || [],
    journey: {
      chosen: countryOf(jr), plan: jr?.plan || null, planOptions: PLAN_OPTIONS,
      countries: COUNTRIES.map(({ id, name, flag, about }) => ({ id, name, flag, about })),
      quiz: QUIZ.map((q) => ({ id: q.id, q: q.q, options: q.tags.map((t) => ({ tag: t, label: TAGS[t] })) })),
    },
    question: { text: questionFor(day, qo?.text), answer: ans?.text || null },
    mood: { options: MOODS.map(({ id, e, label }) => ({ id, e, label })), chosen: mood?.id || null, reply: mood ? moodReply(mood.id, day) : '' },
    diary: { answers, moods }, surprises, wishes: wl.map(wishOut), wishCats: WISH_CATS,
    care: careFor(day), prediction: predictionFor(day),
    streak, rewards: streakRewards(streak), clocks: config.clocks,
  };
}

// --- вложения сюрпризов ---
const AUDIO = new Set(['audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/webm', 'audio/aac', 'audio/x-m4a', 'audio/m4a', 'audio/wav']);
async function saveMedia(day, media) {
  const raw = Buffer.from(String(media.b64 || ''), 'base64');
  if (!raw.length) throw Object.assign(new Error('пустой файл'), { code: 400 });
  let mime = String(media.mime || ''), data = raw;
  if (mime.startsWith('image/')) { data = await sharp(raw).rotate().resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer(); mime = 'image/webp'; }
  else if (AUDIO.has(mime)) { if (raw.length > 5_000_000) throw Object.assign(new Error('аудио больше 5 МБ'), { code: 413 }); }
  else throw Object.assign(new Error('поддерживаются фото и аудио'), { code: 400 });
  const id = crypto.randomBytes(9).toString('hex');
  await store.blobPut(id, mime, data);
  await store.kvSet(`media:${id}`, { day, mime });
  return { id, mime };
}

async function saveWishPhoto(photo) {
  const raw = Buffer.from(String(photo?.b64 || ''), 'base64');
  if (!raw.length) return null;
  if (raw.length > 3_000_000) throw Object.assign(new Error('фото слишком большое'), { code: 413 });
  let data;
  try { data = await sharp(raw).rotate().resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(); }
  catch { throw Object.assign(new Error('это не похоже на фото'), { code: 400 }); }
  const id = crypto.randomBytes(9).toString('hex');
  await store.blobPut(id, 'image/webp', data);
  await store.kvSet(`media:${id}`, { day: 0, mime: 'image/webp' });
  return id;
}
async function dropPhoto(id) { if (id) { await store.blobDel(id); await store.kvDel(`media:${id}`); } }

// --- обои на телефон: картинка дня на размытом фоне, вертикально ---
async function wallpaper(img) {
  const W = 1170, H = 2532;
  const bg = await sharp(img).resize(W, H, { fit: 'cover' }).blur(40).modulate({ brightness: 0.6 }).toBuffer();
  const fg = await sharp(img).resize(W, W).toBuffer();
  return sharp(bg).composite([{ input: fg, top: Math.round((H - W) / 2) + 120, left: 0 }]).jpeg({ quality: 88 }).toBuffer();
}

// --- сервер ---
export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (p === '/healthz') return json(res, 200, { ok: true });

    if (req.method === 'POST' && p.startsWith('/api/') && limited(req)) return json(res, 429, { error: 'слишком часто' });

    if (req.method === 'GET' && p === '/api/today') return json(res, 200, await todayPayload());

    if (req.method === 'GET' && p === '/api/album') {
      const today = dayIndex();
      const days = (await store.days()).filter((d) => d <= today);
      return json(res, 200, { days: days.map((d) => ({ day: d, date: dateOfDay(d), note: noteFor(d) })) });
    }

    let m = /^\/api\/image\/(\d+)$/.exec(p);
    if (req.method === 'GET' && m) {
      const day = Number(m[1]);
      if (day > dayIndex()) return json(res, 404, { error: 'ещё рано' });
      const img = await store.get(day);
      if (!img) return json(res, 404, { error: 'картинки пока нет' });
      res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=86400, immutable' });
      return res.end(img);
    }
    m = /^\/api\/wallpaper\/(\d+)$/.exec(p);
    if (req.method === 'GET' && m) {
      const day = Number(m[1]);
      const img = day <= dayIndex() ? await store.get(day) : null;
      if (!img) return json(res, 404, { error: 'картинки пока нет' });
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Disposition': `attachment; filename="murr-${dateOfDay(day)}.jpg"`, 'Cache-Control': 'public, max-age=86400' });
      return res.end(await wallpaper(img));
    }
    m = /^\/api\/media\/([a-f0-9]{18})$/.exec(p);
    if (req.method === 'GET' && m) {
      const meta = await store.kvGet(`media:${m[1]}`);
      if (!meta || meta.day > dayIndex()) return json(res, 404, { error: 'нет' });
      const b = await store.blobGet(m[1]);
      if (!b) return json(res, 404, { error: 'нет' });
      res.writeHead(200, { 'Content-Type': b.mime, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
      return res.end(b.data);
    }

    // --- запись от неё ---
    if (req.method === 'POST' && p === '/api/visit') {
      const day = dayIndex();
      if (!(await store.kvGet(`visit:${day}`))) {
        await store.kvSet(`visit:${day}`, { at: Date.now() });
        const st = streakOf([...(await visitDays()), day], day);
        notify(`♥ Она зашла в календарь. День ${day + 1}, до встречи ${daysLeft()}. Заходов подряд: ${st}.`);
      }
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/answer') {
      const b = await readBody(req), text = clean(b.text, 1000), day = dayIndex();
      if (!text) return json(res, 400, { error: 'пустой ответ' });
      await store.kvSet(`ans:${day}`, { text, at: Date.now() });
      const q = questionFor(day, (await store.kvGet(`q:${day}`))?.text);
      notify(`💬 <b>Вопрос дня:</b> ${esc(q)}\n<b>Её ответ:</b> ${esc(text)}`);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/mood') {
      const b = await readBody(req), day = dayIndex(), md = moodById(b.id);
      if (!md) return json(res, 400, { error: 'неизвестное настроение' });
      await store.kvSet(`mood:${day}`, { id: md.id, at: Date.now() });
      const care = ['sad', 'miss', 'angry', 'tired'].includes(md.id) ? '\nНапиши ей сегодня что-нибудь тёплое.' : '';
      notify(`${md.e} Настроение у неё сегодня: <b>${esc(md.label)}</b>.${care}`);
      return json(res, 200, { ok: true, reply: moodReply(md.id, day) });
    }
    if (req.method === 'POST' && p === '/api/country') {
      const b = await readBody(req);
      const next = b.id ? { id: String(b.id) } : { custom: clean(b.custom, 40) };
      const c = countryOf(next);
      if (!c) return json(res, 400, { error: 'такой страны нет в списке' });
      const prev = countryOf(await getJourney());
      await store.kvSet('journey', { ...next, plan: prev && prev.id === c.id && prev.name === c.name ? (await getJourney()).plan || null : null, at: Date.now() });
      notify(`✈️ Она выбрала страну на весь квартал: <b>${esc(c.name)}</b> ${c.flag}${c.custom ? '\n(своя страна, нет в моём списке)' : ''}`);
      return json(res, 200, { ok: true, chosen: c });
    }
    if (req.method === 'POST' && p === '/api/suggest') {
      const b = await readBody(req), text = clean(b.text, 500);
      const tags = (Array.isArray(b.tags) ? b.tags : []).filter((t) => t in TAGS);
      const list = suggestCountries(tags, text);
      if (!list.length) return json(res, 400, { error: 'расскажи хотя бы пару слов или отметь что-нибудь' });
      notify(`🧭 Она подбирает страну.\nОтметила: ${esc(tags.map((t) => TAGS[t]).join(', ') || 'ничего')}${text ? `\nНаписала: ${esc(text)}` : ''}\nПредложено: ${esc(list.map((x) => x.name).join(', '))}`);
      return json(res, 200, { ok: true, list });
    }
    if (req.method === 'POST' && p === '/api/plan') {
      const b = await readBody(req), jr = await getJourney(), c = countryOf(jr), pick = PLAN_OPTIONS[Number(b.pick)];
      if (!c || !pick) return json(res, 400, { error: 'сначала выбери страну' });
      await store.kvSet('journey', { ...jr, plan: pick });
      const id = crypto.randomBytes(4).toString('hex');
      await store.kvSet(`wish:${id}`, { id, text: `${c.name}: ${pick}`, cat: 'us', link: '', status: 'new', at: Date.now() });
      notify(`🧭 Страна ${esc(c.name)}. Что она хочет сделать там в первую очередь: <b>${esc(pick)}</b>`);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/wish') {
      const b = await readBody(req, 4_500_000), text = clean(b.text, 300);
      if (!text) return json(res, 400, { error: 'напиши, чего хочется' });
      const cat = WISH_CATS[b.cat] ? b.cat : 'gift';
      if ((await wishes()).length >= 200) return json(res, 400, { error: 'список заполнен' });
      const id = crypto.randomBytes(4).toString('hex'), link = safeLink(b.link);
      const photoId = b.photo ? await saveWishPhoto(b.photo) : null;
      const w = { id, text, cat, link, status: 'new', photoId, at: Date.now() };
      await store.kvSet(`wish:${id}`, w);
      notify(`🛍 <b>Новая хотелка</b> (${esc(WISH_CATS[cat])}): ${esc(text)}${photoId ? '\nс фото, оно видно в админке' : ''}${link ? '\n' + esc(link) : ''}`);
      return json(res, 200, { ok: true, id, wish: wishOut(w) });
    }
    if (req.method === 'POST' && p === '/api/wish/done') {
      const b = await readBody(req);
      if (!/^[a-f0-9]{8}$/.test(String(b.id))) return json(res, 400, { error: 'не получилось' });
      const w = await store.kvGet(`wish:${b.id}`);
      if (!w) return json(res, 404, { error: 'такой хотелки нет' });
      const done = !!b.done;
      await store.kvSet(`wish:${b.id}`, { ...w, status: done ? 'done' : 'new', doneAt: done ? Date.now() : null });
      if (done) notify(`✔️ Хотелка исполнена: <b>${esc(w.text)}</b>`);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/wish/delete') {
      const b = await readBody(req);
      if (/^[a-f0-9]{8}$/.test(String(b.id))) { const w = await store.kvGet(`wish:${b.id}`); await dropPhoto(w?.photoId); await store.kvDel(`wish:${b.id}`); }
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/coupon') {
      const b = await readBody(req), i = Number(b.i);
      if (!Number.isInteger(i) || i < 0 || i >= COUPONS.length) return json(res, 400, { error: 'нет такого купона' });
      const cur = new Set((await store.kvGet('coupons-used'))?.list || []);
      b.used ? cur.add(i) : cur.delete(i);
      await store.kvSet('coupons-used', { list: [...cur] });
      if (b.used) notify(`🎟 Она использовала купон: <b>${esc(COUPONS[i].title)}</b>`);
      return json(res, 200, { ok: true });
    }

    // --- ваш раздел ---
    if (p.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return json(res, 401, { error: 'нужен токен' });
      if (req.method === 'GET' && p === '/api/admin/overview') {
        const today = dayIndex();
        const get = async (pre) => (await store.kvList(pre)).map(([k, v]) => [Number(k.split(':')[1]), v]).sort((a, b) => b[0] - a[0]);
        const answers = [], moods = [];
        for (const [d, v] of await get('ans:')) answers.push({ day: d, date: dateOfDay(d), q: questionFor(d, (await store.kvGet(`q:${d}`))?.text), text: v.text });
        for (const [d, v] of await get('mood:')) moods.push({ day: d, date: dateOfDay(d), mood: moodById(v.id)?.label || v.id, e: moodById(v.id)?.e || '' });
        const surprises = (await get('surprise:')).map(([d, v]) => ({ day: d, date: dateOfDay(d), title: v.title, text: v.text, link: v.link || '', mime: v.mime || '', media: mediaUrl(v) })).sort((a, b) => a.day - b.day);
        const journey = countryOf(await getJourney());
        return json(res, 200, { today, todayDate: dateOfDay(today), start: config.start, answers, moods, surprises, journey, wishes: (await wishes()).map(wishOut), wishCats: WISH_CATS,
          status: { store: store.kind, spentRub: await store.spent(), days: await store.days(), lastError, telegram: !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) } });
      }
      if (req.method === 'POST' && p === '/api/admin/surprise') {
        const b = await readBody(req, 8_000_000), day = Number(b.day);
        if (!Number.isInteger(day) || day < 0 || day > 400) return json(res, 400, { error: 'день вне диапазона' });
        const title = clean(b.title, 120), text = clean(b.text, 1500), link = safeLink(b.link);
        const prev = await store.kvGet(`surprise:${day}`);
        let media = prev && !b.removeMedia ? { id: prev.mediaId, mime: prev.mime } : null;
        if (b.media) { media = await saveMedia(day, b.media); if (prev?.mediaId) { await store.blobDel(prev.mediaId); await store.kvDel(`media:${prev.mediaId}`); } }
        else if (prev?.mediaId && b.removeMedia) { await store.blobDel(prev.mediaId); await store.kvDel(`media:${prev.mediaId}`); }
        if (!title && !text && !media && !link) return json(res, 400, { error: 'сюрприз пустой' });
        await store.kvSet(`surprise:${day}`, { title: title || 'Сюрприз дня', text, link, mediaId: media?.id || null, mime: media?.mime || '', at: Date.now() });
        return json(res, 200, { ok: true });
      }
      if (req.method === 'POST' && p === '/api/admin/surprise/delete') {
        const b = await readBody(req), day = Number(b.day), prev = await store.kvGet(`surprise:${day}`);
        if (prev?.mediaId) { await store.blobDel(prev.mediaId); await store.kvDel(`media:${prev.mediaId}`); }
        await store.kvDel(`surprise:${day}`);
        return json(res, 200, { ok: true });
      }
      if (req.method === 'POST' && p === '/api/admin/wish') {
        const b = await readBody(req), w = await store.kvGet(`wish:${b.id}`);
        if (!w || !['new', 'soon', 'done'].includes(b.status)) return json(res, 400, { error: 'не получилось' });
        await store.kvSet(`wish:${b.id}`, { ...w, status: b.status });
        return json(res, 200, { ok: true });
      }
      if (req.method === 'POST' && p === '/api/admin/question') {
        const b = await readBody(req), day = Number(b.day), text = clean(b.text, 300);
        if (!Number.isInteger(day) || day < 0) return json(res, 400, { error: 'день вне диапазона' });
        text ? await store.kvSet(`q:${day}`, { text }) : await store.kvDel(`q:${day}`);
        return json(res, 200, { ok: true });
      }
      if (req.method === 'POST' && p === '/api/admin/test-telegram') {
        return json(res, 200, { sent: await notify('✅ Мур-календарь на связи. Сюда будут приходить её ответы и хотелки.') });
      }
      return json(res, 404, { error: 'нет такого' });
    }

    // --- статические файлы ---
    const rel = decodeURIComponent(p === '/' ? '/index.html' : p === '/admin' ? '/admin.html' : p === '/diary' ? '/diary.html' : p);
    const file = path.normalize(path.join(PUBLIC, rel));
    if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
    try {
      const body = await fs.readFile(file);
      const ext = path.extname(file);
      const noCache = ext === '.html' || path.basename(file) === 'sw.js';
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': noCache ? 'no-cache' : 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      return res.end(body);
    } catch { res.writeHead(404); return res.end('Не найдено'); }
  } catch (e) {
    if (e.code === 413 || e.code === 400) return json(res, e.code, { error: e.message });
    console.error(e); json(res, 500, { error: 'ошибка сервера' });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(config.port, () => console.log(`murr: порт ${config.port}, хранилище ${store.kind}, день ${dayIndex()}, до встречи ${daysLeft()}`));
}
