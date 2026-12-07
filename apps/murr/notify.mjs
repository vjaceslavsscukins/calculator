// Сообщения вам в Telegram. Токен бота и chat_id — только в переменных окружения Render.
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function makeNotifier(env = process.env, fetchFn = globalThis.fetch) {
  const token = env.TELEGRAM_BOT_TOKEN, chat = env.TELEGRAM_CHAT_ID;
  return async function notify(html) {
    if (!token || !chat) { console.log('[tg пропущено]', html.replace(/<[^>]+>/g, '')); return false; }
    try {
      const r = await fetchFn(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text: html, parse_mode: 'HTML', disable_web_page_preview: true }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) console.error('telegram', r.status);
      return r.ok;
    } catch (e) { console.error('telegram:', e.message); return false; }
  };
}
