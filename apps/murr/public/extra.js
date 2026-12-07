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
const shrink = (file, max = 1200) => new Promise((ok, no) => {
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
    const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    ok({ b64: c.toDataURL('image/jpeg', 0.82).split(',')[1], mime: 'image/jpeg', preview: c.toDataURL('image/jpeg', 0.5) });
  };
  img.onerror = () => { URL.revokeObjectURL(url); no(new Error('не открылось фото')); };
  img.src = url;
});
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
  const J = T.journey, b = box('Наше путешествие', 'на весь квартал'), body = h('div');
  const choose = async (payload) => { const r = await post('/api/country', payload); if (r.ok) { J.chosen = r.chosen; J.plan = null; draw(false); } };
  const draw = (choosing) => {
    body.replaceChildren();
    if (J.chosen && !choosing) {
      body.append(h('p', { class: 'note hand', style: 'min-height:0;margin:8px 0' }, `${J.chosen.flag} ${J.chosen.name}`),
        h('p', { class: 'lead' }, 'Весь квартал котики путешествуют здесь, и картинки дня теперь оттуда. Каждый день новое место.'),
        h('h3', {}, 'Что сделаем там в первую очередь?'),
        h('div', { class: 'chips' }, J.planOptions.map((t, i) => h('button', { class: 'chip' + (J.plan === t ? ' on' : ''), on: { click: async () => { const r = await post('/api/plan', { pick: i }); if (r.ok) { J.plan = t; draw(false); } } } }, t))),
        J.plan ? h('p', { class: 'saved' }, 'Записал в твои хотелки, я прочитаю ♥') : null,
        h('div', { class: 'row' }, h('button', { class: 'btn ghost', on: { click: () => draw(true) } }, 'Выбрать другую страну')));
      return;
    }
    const other = h('input', { class: 'field', maxlength: 40, placeholder: 'Название страны' });
    const sel = new Set(), results = h('div', { class: 'cards' }), msg = h('p', { class: 'saved' });
    const wishes = h('textarea', { class: 'field', maxlength: 500, placeholder: 'Например: хочу на море, вкусно поесть и никуда не торопиться', style: 'margin-top:8px' });
    const card = (c, why) => h('div', { class: 'card open' }, h('div', { class: 'cardhd' }, h('span', { class: 'fl' }, c.flag), c.name),
      why ? h('p', { class: 'why' }, 'Подходит: ' + why.join(', ')) : null,
      h('ul', {}, c.about.map((l) => h('li', {}, l))), h('button', { class: 'btn', on: { click: () => choose({ id: c.id }) } }, 'Поехали сюда'));
    const quiz = J.quiz.map((q) => h('div', { class: 'qz' }, h('h3', {}, q.q), h('div', { class: 'chips' }, q.options.map((o) => {
      const chip = h('button', { class: 'chip', type: 'button', on: { click: () => { sel.has(o.tag) ? sel.delete(o.tag) : sel.add(o.tag); chip.classList.toggle('on', sel.has(o.tag)); } } }, o.label); return chip; }))));
    const go = h('button', { class: 'btn', on: { click: async () => {
      go.disabled = true; const r = await post('/api/suggest', { tags: [...sel], text: wishes.value }); go.disabled = false;
      if (!r.ok) { msg.textContent = r.error || 'Не получилось, попробуй ещё раз'; results.replaceChildren(); return; }
      msg.textContent = 'Вот что подходит тебе больше всего:'; results.replaceChildren(...r.list.map((c) => card(c, c.why)));
    } } }, 'Подобрать страны');
    body.append(h('p', { class: 'lead' }, 'Расскажи, как ты хочешь отдохнуть, и котик подберёт страны. Отмечай всё, что нравится.'),
      ...quiz, h('div', { class: 'qz' }, h('h3', {}, 'Свои пожелания'), wishes),
      h('div', { class: 'row' }, go), msg, results,
      h('details', { class: 'past' }, h('summary', {}, 'Или выбрать из всего списка'),
        h('div', { class: 'cards', style: 'margin-top:10px' }, J.countries.map((c) => h('details', { class: 'card' }, h('summary', {}, h('span', { class: 'fl' }, c.flag), c.name),
          h('ul', {}, c.about.map((l) => h('li', {}, l))), h('button', { class: 'btn', on: { click: () => choose({ id: c.id }) } }, 'Поехали сюда'))))),
      h('div', { class: 'given' }, h('h3', {}, 'Другая страна'), other,
        h('div', { class: 'row' }, h('button', { class: 'btn', on: { click: () => { if (other.value.trim()) choose({ custom: other.value }); } } }, 'Поедем сюда'))));
    if (J.chosen) body.append(h('div', { class: 'row' }, h('button', { class: 'btn ghost', on: { click: () => draw(false) } }, 'Оставить как было')));
  };
  draw(false); b.append(body);
  return b;
}

function wishBox() {
  const b = box('Мои хотелки', 'я всё вижу'), list = h('ul', { class: 'wl' }), hint = b.querySelector('.hd span');
  const text = h('input', { class: 'field', maxlength: 300, placeholder: 'Чего хочется?' });
  const link = h('input', { class: 'field', maxlength: 500, placeholder: 'Ссылка, если есть', style: 'margin-top:8px' });
  const cat = h('div', { class: 'chips' });
  let cur = 'gift', photo = null;
  const pv = h('div', { class: 'pv' }), msg = h('p', { class: 'saved' });
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, on: { change: async () => {
    const f = file.files[0]; file.value = ''; if (!f) return;
    try { photo = await shrink(f); drawPv(); msg.textContent = ''; } catch (err) { msg.textContent = 'Фото не открылось, попробуй другое.'; }
  } } });
  const drawPv = () => pv.replaceChildren(...(photo ? [h('img', { src: photo.preview, alt: 'выбранное фото' }), h('button', { class: 'rm', type: 'button', on: { click: () => { photo = null; drawPv(); } } }, 'убрать фото')] : []));
  const pick = h('button', { class: 'btn ghost', type: 'button', on: { click: () => file.click() } }, 'Добавить фото');
  const drawCats = () => cat.replaceChildren(...Object.entries(T.wishCats).map(([id, name]) => h('button', { class: 'chip' + (id === cur ? ' on' : ''), type: 'button', on: { click: () => { cur = id; drawCats(); } } }, name)));
  const draw = () => {
    const done = T.wishes.filter((w) => w.status === 'done').length;
    hint.textContent = T.wishes.length ? `исполнено ${done} из ${T.wishes.length}` : 'я всё вижу';
    const sorted = [...T.wishes].sort((x, y) => (x.status === 'done') - (y.status === 'done'));
    list.replaceChildren(...sorted.map((w) => {
      const isDone = w.status === 'done';
      const tick = h('button', { class: 'wtick' + (isDone ? ' on' : ''), role: 'checkbox', 'aria-checked': String(isDone), 'aria-label': isDone ? 'Исполнено, снять отметку' : 'Отметить исполненным', on: { click: async () => {
        const next = !isDone; const r = await post('/api/wish/done', { id: w.id, done: next });
        if (r.ok) { w.status = next ? 'done' : 'new'; draw(); if (next) window.dispatchEvent(new CustomEvent('murr:burst', { detail: { x: innerWidth / 2, y: innerHeight / 2 } })); }
      } } }, isDone ? '✓' : '');
      return h('li', { class: isDone ? 'fulfilled' : '' },
        h('div', { class: 't' }, h('div', { class: 'wt' }, w.text), h('div', { class: 'k' }, [T.wishCats[w.cat] || '', w.status === 'soon' ? 'скоро ♥' : '', isDone ? 'исполнено ♥' : ''].filter(Boolean).join(' · ')),
          w.photo ? h('a', { href: w.photo, target: '_blank', rel: 'noopener', class: 'ph' }, h('img', { src: w.photo, alt: 'фото к хотелке', loading: 'lazy' })) : null,
          w.link ? h('a', { href: w.link, target: '_blank', rel: 'noopener noreferrer' }, 'ссылка') : null,
          h('button', { class: 'rm', on: { click: async () => { await post('/api/wish/delete', { id: w.id }); T.wishes = T.wishes.filter((x) => x.id !== w.id); draw(); } } }, 'убрать')),
        tick);
    }));
  };
  const add = h('button', { class: 'btn', on: { click: async () => {
    if (!text.value.trim()) return; add.disabled = true; msg.textContent = '';
    const r = await post('/api/wish', { text: text.value, cat: cur, link: link.value, photo: photo ? { b64: photo.b64, mime: photo.mime } : undefined }); add.disabled = false;
    if (r.ok) { T.wishes.unshift(r.wish || { id: r.id, text: text.value.trim(), cat: cur, link: link.value.trim(), status: 'new' }); text.value = ''; link.value = ''; photo = null; drawPv(); draw(); }
    else msg.textContent = r.error || 'Не получилось, попробуй ещё раз.';
  } } }, 'Добавить в список');
  drawCats(); draw();
  b.append(text, cat, link, h('div', { class: 'row' }, pick, add), file, pv, msg, list);
  return b;
}

function diaryBox() {
  const b = box('Мой дневник', 'всё, что ты выбрала'), D = T.diary, J = T.journey;
  const rows = [];
  rows.push(h('div', { class: 'given' }, h('h3', {}, 'Страна на квартал'),
    J.chosen ? [`${J.chosen.flag} ${J.chosen.name}`, J.plan ? h('div', { class: 'k' }, 'Первым делом там: ' + J.plan) : null] : 'Пока не выбрана, выбери в разделе «Наше путешествие».'));
  const done = T.wishes.filter((w) => w.status === 'done').length;
  rows.push(h('div', { class: 'given' }, h('h3', {}, 'Хотелки'), T.wishes.length ? `Записано ${T.wishes.length}, исполнено ${done}.` : 'Пока пусто.'));
  rows.push(h('div', { class: 'given' }, h('h3', {}, 'Настроение по дням'),
    D.moods.length ? h('div', { class: 'moods' }, D.moods.slice(0, 30).map((m) => h('span', { title: `${m.date}: ${m.label}` }, m.e))) : 'Пока ничего не отмечено.'));
  rows.push(h('details', { class: 'past' }, h('summary', {}, `Мои ответы на вопросы дня (${D.answers.length})`),
    h('div', {}, D.answers.map((a) => h('div', { class: 'given' }, h('small', {}, `${a.date}: ${a.q}`), h('div', {}, a.text))))));
  b.append(...rows);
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
  const J = T.journey, cpBox = $('couponsBox');
  const doneCount = () => T.wishes.filter((w) => w.status === 'done').length;
  const parts = [
    { id: 'q', title: 'Вопрос дня', el: questionBox(), sub: () => (T.question.answer ? 'ответ отправлен' : 'ждёт тебя') },
    { id: 'mood', title: 'Настроение', el: moodBox(), sub: () => 'как ты сегодня' },
    { id: 'trip', title: 'Путешествие', el: journeyBox(), sub: () => (J.chosen ? `${J.chosen.flag} ${J.chosen.name}` : 'выбрать страну') },
    { id: 'wish', title: 'Мои хотелки', el: wishBox(), sub: () => (T.wishes.length ? `исполнено ${doneCount()} из ${T.wishes.length}` : 'записать первую') },
    { id: 'cp', title: 'Купоны', el: (T.coupons || []).length ? cpBox : null, sub: () => 'подарки от меня' },
    { id: 'diary', title: 'Мой дневник', el: diaryBox(), href: '/diary', sub: () => 'всё, что ты выбрала, и отметки' },
    { id: 'care', title: 'Для тебя', el: careBox(), sub: () => 'заботка и предсказание' },
  ].filter((t) => t.el);
  const tiles = parts.map((t) => {
    t.el.id = t.el.id || 's-' + t.id;
    const body = [h('span', { class: 'tt' }, t.title), h('span', { class: 'sub' }, t.sub())];
    if (t.href) return h('a', { class: 'tile', href: t.href }, ...body);
    return h('button', { class: 'tile', type: 'button', on: { click: () => t.el.scrollIntoView({ behavior: 'smooth', block: 'start' }) } }, ...body);
  });
  const sur = surpriseBox(), foot = footBox();
  root.replaceChildren(...[sur, h('nav', { class: 'hub', 'aria-label': 'Разделы' }, ...tiles), ...parts.filter((t) => t.el !== cpBox).map((t) => t.el), foot].filter(Boolean));
  if (location.hash.startsWith('#s-')) setTimeout(() => $(location.hash.slice(1))?.scrollIntoView({ block: 'start' }), 150);
  if (T.streak > 1) $('streak').textContent = `Ты заходишь ${T.streak} ${plural(T.streak, ['день', 'дня', 'дней'])} подряд, котик в восторге ♥`;
  fetch('/api/visit', { method: 'POST' }).catch(() => {});
});
})();
