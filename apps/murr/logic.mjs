// Чистые функции без обращений к диску и сети: удобно проверять тестами.
import { COUNTRIES, TAGS, TEXT_HINTS, TIMES, QUESTIONS, CARE, PREDICTIONS, MOODS, STREAK_REWARDS } from './content2.mjs';

// Страна выбирается один раз на весь квартал: из списка или своя.
// chosen: { id } для страны из списка или { custom: 'Название' } для своей.
export function countryOf(chosen) {
  if (!chosen) return null;
  if (chosen.id) { const c = COUNTRIES.find((x) => x.id === chosen.id); return c ? { id: c.id, name: c.name, flag: c.flag, custom: false } : null; }
  const name = clean(chosen.custom, 40);
  return name ? { id: 'custom', name, flag: '🌍', custom: true } : null;
}

// Сцена картинки дня: в стране каждый день новое место и другое время суток.
export function journeyScene(chosen, day) {
  const country = countryOf(chosen);
  if (!country) return null;
  const time = TIMES[Math.floor(day / 5) % TIMES.length];
  const style = 'Оба в лёгкой тёплой одежде, рядом друг с другом, очень нежные.';
  if (country.custom) return `путешествуют вместе по стране: ${country.name}. Они в красивом узнаваемом месте этой страны (каждый раз новое, известная достопримечательность или характерный городской вид), ${time}. ${style}`;
  const full = COUNTRIES.find((c) => c.id === country.id);
  return `${full.places[day % full.places.length]}, ${time}. Они путешествуют вместе по стране: ${country.name}. ${style}`;
}

export const questionFor = (day, override) => override || QUESTIONS[day % QUESTIONS.length];
export const careFor = (day) => CARE[day % CARE.length];
export const predictionFor = (day) => PREDICTIONS[(day * 7 + 3) % PREDICTIONS.length];
export const moodById = (id) => MOODS.find((m) => m.id === id) || null;
export const moodReply = (id, day) => { const m = moodById(id); return m ? m.replies[day % m.replies.length] : ''; };

export function streakRewards(streak) {
  return STREAK_REWARDS.map((r) => ({ ...r, open: streak >= r.days }));
}

// Серия заходов: считаем дни, в которые она заходила, подряд до сегодняшнего включительно.
// Один пропущенный день серию не обрывает (прощаем), два пропущенных подряд обрывают.
export function streakOf(daysSeen, today) {
  const seen = new Set(daysSeen);
  let n = 0, d = today;
  while (d >= 0) {
    if (seen.has(d)) { n++; d--; }
    else if (n > 0 && seen.has(d - 1)) d--; // один пропуск между заходами
    else break;
  }
  return n;
}

export const clean = (s, max = 1000) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// Подбор стран: tags — отмеченные варианты, text — её свободные пожелания.
export function suggestCountries(tags = [], text = '') {
  const want = new Set((Array.isArray(tags) ? tags : []).filter((t) => t in TAGS));
  const low = String(text || '').toLowerCase();
  for (const [tag, re] of TEXT_HINTS) if (re.test(low)) want.add(tag);
  if (!want.size) return [];
  return COUNTRIES
    .map((c, i) => { const hit = c.tags.filter((t) => want.has(t)); return { c, i, hit, score: hit.length - (want.has('calm') && c.tags.includes('active') ? 0.5 : 0) - (want.has('warm') && c.tags.includes('cold') ? 1 : 0) - (want.has('cold') && c.tags.includes('warm') ? 1 : 0) }; })
    .filter((x) => x.hit.length)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, 3)
    .map(({ c, hit }) => ({ id: c.id, name: c.name, flag: c.flag, about: c.about, why: hit.slice(0, 3).map((t) => TAGS[t]) }));
}
