// Новые разделы страницы: сюрприз, вопрос, настроение, путешествие, хотелки, заботка, награды, часы.
(() => {
const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v; else if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const post = async (url, body) => { try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }); return await r.json(); } catch { return { error: 'нет связи' }; } };
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const plural = (n, f) => { const a = n % 10, b = n % 100; return f[a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? 1 : 2]; };
const box = (title, hint) => h('section', { class: 'box' }, h('div', { class: 'hd' }, h('h2', {}, title), hint ? h('span', {}, hint) : null));

let T, root;

function surpriseBox() {
  const today = T.surprises.find((s) => s.day === T.day), past = T.surprises.filter((s) => s.day !== T.day);
  if (!today && !past.length) return null;
  const card = (s) => h('div', { class: 'sur' },
    s.title ? h('h3', {}, s.title) : null, s.text ? h('p', { class: 'lead' }, s.text) : null,
    s.media && s.mime.startsWith('image/') ? h('img', { src: s.media, alt: '', loading: 'lazy' }) : null,
    s.media && s.mime.startsWith('audio/') ? h('audio', { controls: true, preload: 'none', src: s.media }) : null,
    s.link ? h('p', { class: 'lead' }, h('a', { href: s.link, target: '_blank', rel: 'noopener noreferrer' }, 'Открыть ссылку')) : null);
  const b = box('Сюрприз дня', today ? 'для тебя' : 'прошлые');
  if (today) {
    const key = 'opened-' + T.day, body = h('div');
    const open = () => { body.replaceChildren(card(today)); ls.set(key, true); };
    if (ls.get(key, false)) open();
    else body.append(h('button', { class: 'gift', on: { click: (e) => { open(); window.dispatchEvent(new CustomEvent('murr:burst', { detail: { x: e.clientX, y: e.clientY } })); } } }, 'Открыть подарок'));
    b.append(body);
  }
  if (past.length) b.append(h('details', { class: 'past' }, h('summary', {}, `Прошлые сюрпризы (${past.length})`), h('div', {}, past.map((s) => h('div', { class: 'given' }, h('small', {}, s.date), card(s))))));
  return b;
}

function questionBox() {
  const b = box('Вопрос дня', 'ответ увижу только я'), q = T.question;
  const ta = h('textarea', { class: 'field', maxlength: 1000, placeholder: 'Напиши, что думаешь' });
  ta.value = q.answer || '';
  const note = h('p', { class: 'saved' }, q.answer ? 'Ответ отправлен, я его прочитаю ♥' : '');
  const btn = h('button', { class: 'btn', on: { click: async () => {
    if (!ta.value.trim()) return;
    btn.disabled = true; const r = await post('/api/answer', { text: ta.value }); btn.disabled = false;
    note.textContent = r.ok ? 'Ответ отправлен, я его прочитаю ♥' : 'Не получилось отправить, попробуй ещё раз';
    if (r.ok) btn.textContent = 'Изменить ответ';
  } } }, q.answer ? 'Изменить ответ' : 'Ответить');
  b.append(h('p', { class: 'note hand', style: 'min-height:0;margin:8px 0 12px' }, q.text), ta, h('div', { class: 'row' }, btn), note);
  return b;
}

function moodBox() {
  const b = box('Как ты сегодня?', 'нажми, и котик ответит'), reply = h('p', { class: 'reply' }, T.mood.reply);
  const chips = h('div', { class: 'chips' });
  const draw = (chosen) => chips.replaceChildren(...T.mood.options.map((o) => h('button', { class: 'chip' + (o.id === chosen ? ' on' : ''), on: { click: async () => {
    const r = await post('/api/mood', { id: o.id }); if (!r.ok) return; reply.textContent = r.reply; draw(o.id);
  } } }, `${o.e} ${o.label}`)));
  draw(T.mood.chosen); b.append(chips, reply); return b;
}

function journeyBox() {
  const J = T.journey, from = new Date(J.weekStartDate + 'T00:00');
  const b = box('Наше путешествие', `неделя ${J.week + 1}`);
  const body = h('div');
  const pick = async (id) => { const r = await post('/api/country', { id }); if (r.ok) { J.chosen = id; J.country = J.options.find((o) => o.id === id) || J.country; draw(false); } };
  const draw = (choosing) => {
    body.replaceChildren();
    if (J.chosen && !choosing) {
      body.append(h('p', { class: 'note hand', style: 'min-height:0;margin:8px 0' }, `${J.country.flag} ${J.country.name}`),
        h('p', { class: 'lead' }, 'Эту неделю котики путешествуют здесь, и картинки дня тоже оттуда. Следующую страну выберешь в понедельник.'),
        h('div', { class: 'row' }, h('button', { class: 'btn ghost', on: { click: () => draw(true) } }, 'Выбрать другую')));
    } else {
      body.append(h('p', { class: 'lead' }, 'Куда отправимся на этой неделе? Выбери, и котики поедут туда вместе.'),
        h('div', { class: 'flags' }, J.options.map((o) => h('button', { class: 'flag' + (o.id === J.chosen ? ' on' : ''), on: { click: () => pick(o.id) } }, h('b', {}, o.flag), o.name))));
    }
  };
  draw(false); b.append(body);
  if (J.past.length) b.append(h('p', { class: 'saved' }, 'Уже побывали: ' + J.past.map((p) => `${p.flag} ${p.name}`).join(', ')));
  return b;
}

function wishBox() {
  const b = box('Мои хотелки', 'я всё вижу'), list = h('ul', { class: 'wl' });
  const text = h('input', { class: 'field', maxlength: 300, placeholder: 'Чего хочется?' });
  const link = h('input', { class: 'field', maxlength: 500, placeholder: 'Ссылка, если есть', style: 'margin-top:8px' });
  const cat = h('div', { class: 'chips' });
  let cur = 'gift';
  const drawCats = () => cat.replaceChildren(...Object.entries(T.wishCats).map(([id, name]) => h('button', { class: 'chip' + (id === cur ? ' on' : ''), type: 'button', on: { click: () => { cur = id; drawCats(); } } }, name)));
  const ST = { new: '', soon: 'скоро ♥', done: 'исполнено ✔' };
  const draw = () => list.replaceChildren(...T.wishes.map((w) => h('li', {}, h('div', { class: 't' },
    h('div', {}, w.text), h('div', { class: 'k' }, T.wishCats[w.cat] || ''), w.link ? h('a', { href: w.link, target: '_blank', rel: 'noopener noreferrer' }, 'ссылка') : null),
    h('span', { class: 'st ' + w.status }, ST[w.status] || ''),
    h('button', { 'aria-label': 'Убрать', on: { click: async () => { await post('/api/wish/delete', { id: w.id }); T.wishes = T.wishes.filter((x) => x.id !== w.id); draw(); } } }, '×'))));
  const add = h('button', { class: 'btn', on: { click: async () => {
    if (!text.value.trim()) return; add.disabled = true;
    const r = await post('/api/wish', { text: text.value, cat: cur, link: link.value }); add.disabled = false;
    if (r.ok) { T.wishes.unshift({ id: r.id, text: text.value.trim(), cat: cur, link: link.value.trim(), status: 'new' }); text.value = ''; link.value = ''; draw(); }
  } } }, 'Добавить в список');
  drawCats(); draw();
  b.append(text, cat, link, h('div', { class: 'row' }, add), list);
  return b;
}

function careBox() {
  const b = box('Для тебя сегодня'), two = h('div', { class: 'two' });
  two.append(h('div', { class: 'given' }, h('h3', {}, 'Заботка дня'), T.care), h('div', { class: 'given' }, h('h3', {}, 'Предсказание котика'), T.prediction));
  b.append(two);
  const rw = h('div', { class: 'rw' }, T.rewards.map((r) => h('div', { class: r.open ? 'on' : '' }, h('b', {}, r.open ? r.title : `Награда за ${r.days} ${plural(r.days, ['день', 'дня', 'дней'])} подряд`), r.open ? r.text : `Заходи каждый день, осталось ${Math.max(0, r.days - T.streak)}.`)));
  b.append(h('h3', { style: 'margin-top:14px' }, 'Награды за заходы'), rw);
  return b;
}

function footBox() {
  const b = box('Ещё');
  if (T.imageReady) b.append(h('p', { class: 'lead' }, h('a', { class: 'btn', href: `/api/wallpaper/${T.day}`, download: '' }, 'Сохранить картинку дня как обои')));
  if (T.clocks) {
    const mk = (c) => h('div', {}, h('small', {}, c.city), h('b', {}, ''));
    const her = mk(T.clocks.her), his = mk(T.clocks.his), tick = () => {
      const f = (tz) => new Intl.DateTimeFormat('ru-RU', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date());
      her.querySelector('b').textContent = f(T.clocks.her.tz); his.querySelector('b').textContent = f(T.clocks.his.tz);
    };
    tick(); setInterval(tick, 20000); b.append(h('div', { class: 'clock' }, her, his));
  }
  return b.children.length > 1 ? b : null;
}

window.addEventListener('murr:today', (ev) => {
  T = ev.detail; root = $('extra'); if (!root) return;
  const parts = [surpriseBox(), questionBox(), moodBox(), journeyBox(), wishBox(), careBox(), footBox()].filter(Boolean);
  root.replaceChildren(...parts);
  if (T.streak > 1) $('streak').textContent = `Ты заходишь ${T.streak} ${plural(T.streak, ['день', 'дня', 'дней'])} подряд, котик в восторге ♥`;
  fetch('/api/visit', { method: 'POST' }).catch(() => {});
});
})();
