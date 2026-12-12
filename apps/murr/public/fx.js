// Оживление страницы: цвета разделов, появление при прокрутке, подписи групп, плавающие сердечки.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TONES = [
    [/мурчалк/i, 'amber'], [/сюрприз/i, 'gold'], [/вопрос/i, 'rose'], [/как ты сегодня/i, 'lilac'],
    [/путешеств|стран/i, 'teal'], [/настроени/i, 'lilac'], [/ответ/i, 'rose'], [/хотелк/i, 'coral'], [/дневник/i, 'amber'], [/для тебя/i, 'peach'],
    [/купон/i, 'gold'], [/альбом/i, 'sage'], [/ачивк|награ/i, 'lilac'], [/идёт к тебе/i, 'rose'],
  ];
  const ICONS = [
    [/мурчалк/i, '🐾'], [/сюрприз/i, '🎁'], [/вопрос/i, '💭'], [/как ты сегодня/i, '😊'], [/путешеств|стран/i, '✈️'], [/настроени/i, '😊'], [/ответ/i, '💭'], [/хотелк/i, '🛍️'],
    [/дневник/i, '📖'], [/для тебя/i, '🌸'], [/купон/i, '🎟️'], [/альбом/i, '📷'], [/ачивк/i, '🏆'], [/идёт к тебе/i, '🐱'],
  ];
  const main = document.querySelector('main.wrap') || document.body;
  document.documentElement.classList.add('rv');

  // фоновые сердечки и искорки
  if (!still) {
    const amb = document.createElement('div'); amb.className = 'amb'; amb.setAttribute('aria-hidden', 'true');
    const glyphs = ['♥', '♥', '✦', '♥', '·'], colors = ['#f4a3b6', '#ffb25e', '#ffd0dc', '#d8b4ff'];
    for (let k = 0; k < 14; k++) {
      const i = document.createElement('i'), r = Math.random;
      i.textContent = glyphs[k % glyphs.length];
      i.style.cssText = `left:${r() * 100}%;font-size:${10 + r() * 16}px;--c:${colors[k % colors.length]};--d:${16 + r() * 14}s;--w:${-r() * 28}s;--s:${(r() - 0.5) * 70}px;--o:${0.18 + r() * 0.25}`;
      amb.appendChild(i);
    }
    document.body.prepend(amb);
  }

  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' }) : null;

  const seen = new WeakSet();
  const prep = () => {
    for (const box of main.querySelectorAll('.box')) {
      if (seen.has(box)) continue; seen.add(box);
      const title = box.querySelector('h2')?.textContent || '';
      const tone = TONES.find(([re]) => re.test(title));
      if (tone) box.dataset.tone = tone[1];
      const h2 = box.querySelector('h2'), icon = ICONS.find(([re]) => re.test(title));
      if (h2 && icon && !h2.querySelector('.ico')) { const s = document.createElement('span'); s.className = 'ico'; s.setAttribute('aria-hidden', 'true'); s.textContent = icon[1]; h2.prepend(s); }
      if (io) io.observe(box); else box.classList.add('in');
    }
    groups();
  };

  const groups = () => {
    const mark = (target, text) => {
      if (!target || target.previousElementSibling?.classList.contains('grp')) return;
      const g = document.createElement('div'); g.className = 'grp';
      const s = document.createElement('span'); s.textContent = '✦'; g.append(s, text);
      target.before(g);
    };
    mark(document.getElementById('s-q') || document.getElementById('s-mood'), 'Сегодня для тебя');
    mark(document.getElementById('s-trip'), 'Наши планы');
    mark(document.getElementById('s-wish'), 'Твои хотелки');
    mark(document.getElementById('couponsBox') && !document.getElementById('couponsBox').hidden ? document.getElementById('couponsBox') : null, 'Подарки от меня');
  };

  prep();
  new MutationObserver(prep).observe(main, { childList: true, subtree: true });
  // страховка: если что-то не успело показаться
  setTimeout(() => main.querySelectorAll('.box:not(.in)').forEach((b) => { const r = b.getBoundingClientRect(); if (r.top < innerHeight) b.classList.add('in'); }), 1500);
})();
