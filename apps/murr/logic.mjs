// Чистые функции без обращений к диску и сети: удобно проверять тестами.
import { COUNTRIES, QUESTIONS, CARE, PREDICTIONS, MOODS, STREAK_REWARDS } from './content2.mjs';

export const weekOf = (day) => Math.floor(day / 7);

// Три страны на выбор для недели. chosen: { "0": "italy", "1": "japan" }.
// Страны, уже выбранные в прошлые недели, не предлагаются, пока не кончится список.
export function journeyOptions(week, chosen = {}) {
  const used = new Set(Object.entries(chosen).filter(([w]) => Number(w) < week).map(([, id]) => id));
  let pool = COUNTRIES.filter((c) => !used.has(c.id));
  if (pool.length < 3) pool = COUNTRIES;
  const start = (week * 3) % pool.length;
  return [0, 1, 2].map((i) => pool[(start + i) % pool.length]);
}

export function countryForWeek(week, chosen = {}) {
  const id = chosen[week];
  return COUNTRIES.find((c) => c.id === id) || journeyOptions(week, chosen)[0];
}

export function journeyScene(country, day) {
  const place = country.places[day % country.places.length];
  return `${place}. Они путешествуют вместе по стране: ${country.name}. Оба в лёгкой тёплой одежде, рядом друг с другом, очень нежные`;
}

export const questionFor = (day, override) => override || QUESTIONS[day % QUESTIONS.length];
export const careFor = (day) => CARE[day % CARE.length];
export const predictionFor = (day) => PREDICTIONS[(day * 7 + 3) % PREDICTIONS.length];
export const moodById = (id) => MOODS.find((m) => m.id === id) || null;
export const moodReply = (id, day) => { const m = moodById(id); return m ? m.replies[day % m.replies.length] : ''; };

export function streakRewards(streak) {
  return STREAK_REWARDS.map((r) => ({ ...r, open: streak >= r.days }));
}

// Серия подряд: сколько дней подряд (до сегодняшнего включительно) есть заходы.
export function streakOf(daysSeen, today) {
  const seen = new Set(daysSeen);
  let n = 0;
  while (seen.has(today - n)) n++;
  return n;
}

export const clean = (s, max = 1000) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
