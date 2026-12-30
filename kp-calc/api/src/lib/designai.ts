// Нейросеть для дизайн-проекта: читает загруженный проект (PDF, картинки) и переписку с менеджером,
// задаёт уточняющие вопросы и раскладывает проект на разделы → позиции → состав по ключам ставок.
// Цены нейросеть НЕ считает и себестоимость не видит: сумму считает движок (computeDesign) по ставкам из справочника.
// Методика — kp-calc/docs/design-project/method.md.
import { AiError, completionsUrl, textConfigured } from './ai.ts';
import type { AiEnv } from './ai.ts';

export interface DesignAiEnv extends AiEnv { AI_DESIGN_MODEL?: string; AITUNNEL_API_KEY?: string }

/** Модель по умолчанию для дизайн-проекта через AITunnel: Claude читает PDF целиком. */
export const AITUNNEL_URL = 'https://api.aitunnel.ru/v1';
export const DEFAULT_DESIGN_MODEL = 'claude-sonnet-5.6';

/** Настройки шлюза: AI_TEXT_* или одна переменная AITUNNEL_API_KEY (адрес и модель — по умолчанию). */
export function designAiSettings(env: DesignAiEnv): { url: string; key: string; model: string } | null {
  if (textConfigured(env)) return { url: env.AI_TEXT_API_URL as string, key: env.AI_TEXT_API_KEY as string, model: env.AI_DESIGN_MODEL || (env.AI_TEXT_MODEL as string) };
  if (env.AITUNNEL_API_KEY) return { url: AITUNNEL_URL, key: env.AITUNNEL_API_KEY, model: env.AI_DESIGN_MODEL || DEFAULT_DESIGN_MODEL };
  return null;
}
export const designAiConfigured = (env: DesignAiEnv) => !!designAiSettings(env);

export interface ChatMessage { role: 'user' | 'assistant'; text: string; at: string; by?: string }
export interface AiFile { name: string; mime: string; data: Buffer }
export interface AiRate { key: string; name: string; unit: string; budgetName?: string | null }

export interface DesignAiAnswer {
  /** Ответ менеджеру: вопросы или что посчитано. */
  reply: string;
  /** Проект целиком (DesignInput) — когда хватает данных; иначе null. */
  project: unknown | null;
}

export function systemPrompt(rates: AiRate[]): string {
  return `Ты — сметчик мебельной компании CULTURA GROUP (мебель и столярные изделия на заказ, своё производство).
Менеджер загружает дизайн-проект заказчика (PDF, листы ТЗ, картинки) и пишет пояснения. Твоя задача — разложить проект на позиции для коммерческого предложения.

КАК РАБОТАЕШЬ
1. Сначала изучи проект: какие изделия (кухня, шкафы, стеллажи, потолок, облицовки, двери, столы и т. д.), размеры, материалы, листы проекта.
2. Если не хватает данных, которые сильно меняют цену (материал фасадов и отделка, размеры, что входит в объём, нужна ли подсветка, камень, металл, стекло, кто делает основания), — задай вопросы. Не больше 7 за раз, нумерованным списком, у каждого — твой вариант по умолчанию в скобках, чтобы менеджер мог ответить «да» или «по умолчанию».
3. Когда данных достаточно или менеджер пишет «считай», «по умолчанию», «на твоё усмотрение» — собери проект (поле project). Всё, что ты принял сам, отметь "assumed": true и перечисли в "assumptions".
4. После расчёта менеджер может попросить поправить — пришли project целиком заново с правками.

ПРАВИЛА РАСЧЁТА
- Разделы — по листам или зонам проекта: code "01", "02"…, name, sheet (лист проекта, если есть), about (2–3 предложения: состав и материалы раздела, для клиента).
- Позиция: code "РР.ПП" (например "03.02"), name, status: "base" (входит), "option" (по желанию, сверху), "variant" (замена базовых строк — в note напиши, какие строки заменяет). unit: "компл.", "м²", "м.п.", "шт", "секция". qtyText — объём как в заявке. qty — принятый объём (число; 0 — если в КП нужна только ставка за единицу).
- coef: "own" — делаем на своём производстве (корпуса, фасады, шпон, МДФ, массив, столярка); "sub" — подрядчик и покупное (металл, камень, стекло, зеркала, механизмы, светильники, покупные комплекты); "pass" — логистика (доставка, разгрузка) по себестоимости.
- montagePct: 10; потолок, облицовка стен и колонны на высоте — 15; камень и покупное с монтажом в цене — 0; логистика — 0.
- comps — состав позиции, из чего складывается себестоимость: {"desc": "что и сколько, понятно клиенту", "rateKey": "ключ ставки", "qty": число в единицах ставки}. Площадь считай по развёртке видимых и рабочих поверхностей (короба, полки, фасады, задники), длины — в пог. м.
- Если подходящей ставки нет: {"desc": ..., "unit": ..., "qty": ..., "price": число} — только если цена указана в проекте или менеджером; иначе "price": null и вопрос менеджеру. Цены не выдумывай.
- Обязательно раздел «Обмер, документация и логистика» с coef "pass": доставка и разгрузка — строками со своей ценой, если менеджер её назвал; иначе price null и вопрос.
- Смежные работы (стекло, зеркала, металл, навигация), которые заказчик может заказать отдельно, — отдельный раздел с "appendix": true и статусом "option".
- Бюджетный вариант (плёнка или HPL вместо шпона) не собирай отдельно: он включается переключателем ("budget": true), если менеджер попросит.
- Никаких цен, сумм, коэффициентов и себестоимости в ответе менеджеру: суммы посчитает система.

СТАВКИ (ключ | что это | единица)
${rates.map((r) => `${r.key} | ${r.name} | ${r.unit}`).join('\n')}

ФОРМАТ ОТВЕТА — только JSON, без пояснений вокруг:
{"reply": "текст менеджеру по-русски: вопросы списком или коротко что собрано и что принято", "project": null}
или
{"reply": "...", "project": {"budget": false, "assumptions": "что принято нами", "discrepancies": "расхождения в документах заказчика или пусто",
  "sections": [{"code": "01", "name": "Основная кухня", "sheet": "ТЗ-28", "about": "...", "appendix": false,
    "items": [{"code": "01.01", "name": "Корпуса и фасады кухни", "status": "base", "unit": "компл.", "qtyText": "1 компл.", "qty": 1, "coef": "own", "montagePct": 10, "assumed": false, "note": "откуда объём",
      "comps": [{"desc": "Фасады: МДФ 16 мм + шпон дуба, 14,2 м²", "rateKey": "v16", "qty": 14.2}, {"desc": "Петли с доводчиком", "rateKey": "hinge", "qty": 18}]}]}]}}`;
}

/** Сообщения для шлюза: системная инструкция, файлы проекта первым сообщением, затем переписка. */
export function buildMessages(rates: AiRate[], files: AiFile[], chat: ChatMessage[], current: unknown | null): any[] {
  const parts: any[] = [{ type: 'text', text: files.length ? 'Файлы дизайн-проекта заказчика:' : 'Файлов проекта нет: работай по описанию менеджера.' }];
  for (const f of files) {
    const url = `data:${f.mime};base64,${f.data.toString('base64')}`;
    parts.push(f.mime === 'application/pdf'
      ? { type: 'file', file: { filename: f.name, file_data: url } }
      : { type: 'image_url', image_url: { url } });
  }
  if (current) parts.push({ type: 'text', text: `Текущий собранный проект (правь его, если менеджер просит изменения):\n${JSON.stringify(current)}` });
  const msgs: any[] = [{ role: 'system', content: systemPrompt(rates) }, { role: 'user', content: parts }];
  for (const m of chat) msgs.push({ role: m.role, content: m.text });
  return msgs;
}

/** JSON из ответа модели: целиком, в ```json … ``` или первый объект { … } в тексте. */
export function parseAnswer(content: string): DesignAiAnswer {
  const tries = [content, content.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1], content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1)];
  for (const t of tries) {
    if (!t) continue;
    try {
      const j = JSON.parse(t);
      if (j && typeof j === 'object' && typeof j.reply === 'string') return { reply: j.reply.trim().slice(0, 8000), project: j.project && typeof j.project === 'object' ? j.project : null };
    } catch { /* следующий вариант */ }
  }
  // не JSON — считаем, что это просто ответ менеджеру
  return { reply: content.trim().slice(0, 8000), project: null };
}

export async function askDesignAi(env: DesignAiEnv, messages: any[], timeoutMs = 300_000): Promise<DesignAiAnswer> {
  const cfg = designAiSettings(env);
  if (!cfg) throw new AiError(503, 'Нейросеть не подключена: нужен ключ AITUNNEL_API_KEY в настройках сервера');
  let res: Response;
  try {
    res = await fetch(completionsUrl(cfg.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({ model: cfg.model, temperature: 0.2, max_tokens: 16000, messages }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e: any) {
    throw new AiError(504, e?.name === 'TimeoutError' ? 'Нейросеть не ответила за 5 минут. Попробуйте ещё раз или загрузите меньше листов' : 'Не удалось связаться с нейросетью');
  }
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* не JSON */ }
  if (!res.ok) {
    const msg = json?.error?.message ?? '';
    const why = res.status === 401 || res.status === 403 ? 'неверный ключ нейросети'
      : res.status === 402 ? 'на счёте нейросети закончились деньги'
      : res.status === 413 ? 'файлы проекта слишком большие для нейросети'
      : res.status === 400 && /file|pdf|document|image/i.test(String(msg)) ? 'модель не приняла файлы проекта. Выберите модель Claude (читает PDF) или загрузите листы картинками JPG/PNG'
      : res.status === 429 ? 'нейросеть перегружена, попробуйте через минуту'
      : `ответ ${res.status}${typeof msg === 'string' && msg ? `: ${msg.slice(0, 200)}` : ''}`;
    throw new AiError(502, `Нейросеть: ${why}`);
  }
  const content = json?.choices?.[0]?.message?.content;
  const out = Array.isArray(content) ? content.map((p: any) => p?.text ?? '').join('') : content;
  if (typeof out !== 'string' || !out.trim()) throw new AiError(502, 'Нейросеть вернула пустой ответ');
  return parseAnswer(out);
}
