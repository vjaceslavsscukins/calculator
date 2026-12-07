// Генерация картинки дня через AITunnel. Ключ — только из переменной окружения AITUNNEL_API_KEY.
import fs from 'node:fs/promises';
import sharp from 'sharp';

const BASE = process.env.AITUNNEL_BASE_URL || 'https://api.aitunnel.ru/v1';
const MODEL = process.env.AITUNNEL_IMAGE_MODEL || 'gpt-image-2.6-sunburst';

export function buildPrompt(scene) {
  return [
    'Новая милая фотография тех же двух котиков с референса: серый пушистый полосатый кот и белый пушистый кот.',
    'Это те же самые персонажи, внешность и пропорции сохраняй. Их нежная привязанность друг к другу очевидна.',
    `Сцена: оба ${scene}.`,
    'Тёплый уютный свет, фотореалистично, мягкая глубина резкости, квадратный кадр.',
    'Без текста, без букв, без надписей, без водяных знаков.',
  ].join(' ');
}

export async function generateImage({ scene, refPath }) {
  const key = process.env.AITUNNEL_API_KEY;
  if (!key) throw new Error('AITUNNEL_API_KEY не задан');
  const form = new FormData();
  form.set('model', MODEL);
  form.set('prompt', buildPrompt(scene));
  form.set('n', '1');
  form.set('size', '1024x1024');
  form.append('image[]', new Blob([await fs.readFile(refPath)], { type: 'image/jpeg' }), 'cats.jpg');
  const res = await fetch(`${BASE}/images/edits`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form,
    signal: AbortSignal.timeout(300_000),
  });
  if (!res.ok) throw new Error(`AITunnel ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const cost = Number(res.headers.get('cost-rub')) || 0;
  const b64 = (await res.json())?.data?.[0]?.b64_json;
  if (!b64) throw new Error('AITunnel не вернул картинку');
  const webp = await sharp(Buffer.from(b64, 'base64')).resize(900, 900).webp({ quality: 82 }).toBuffer();
  return { webp, cost };
}
