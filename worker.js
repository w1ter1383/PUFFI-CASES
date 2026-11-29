/**
 * PUFFI CASES Telegram bot webhook for Cloudflare Workers.
 * Set secrets/variables in Cloudflare: BOT_TOKEN, WEB_APP_URL, WEBHOOK_SECRET.
 * After deploy open: https://<worker-domain>/setup?key=<WEBHOOK_SECRET>
 */
const api = (token, method, body) => fetch(`https://api.telegram.org/bot${token}/${method}`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {})
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.BOT_TOKEN || !env.WEB_APP_URL || !env.WEBHOOK_SECRET) {
      return new Response('Missing BOT_TOKEN, WEB_APP_URL or WEBHOOK_SECRET', { status: 500 });
    }

    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'PUFFI CASES bot', mode: 'demo' });
    }

    // One-time setup: registers the Telegram webhook and the global Mini App menu button.
    if (url.pathname === '/setup') {
      if (url.searchParams.get('key') !== env.WEBHOOK_SECRET) return new Response('Forbidden', { status: 403 });
      const webhookUrl = `${url.origin}/webhook`;
      const [hookRes, menuRes] = await Promise.all([
        api(env.BOT_TOKEN, 'setWebhook', {
          url: webhookUrl,
          secret_token: env.WEBHOOK_SECRET,
          allowed_updates: ['message'],
          drop_pending_updates: true
        }),
        api(env.BOT_TOKEN, 'setChatMenuButton', {
          menu_button: { type: 'web_app', text: 'PUFFI CASES', web_app: { url: env.WEB_APP_URL } }
        })
      ]);
      const hook = await hookRes.json();
      const menu = await menuRes.json();
      if (!hook.ok || !menu.ok) return Response.json({ ok: false, webhook: hook, menu }, { status: 502 });
      return Response.json({ ok: true, message: 'Telegram webhook and PUFFI CASES menu button configured', webhook: webhookUrl });
    }

    if (url.pathname !== '/webhook' || request.method !== 'POST') return new Response('PUFFI CASES bot is alive');
    if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.WEBHOOK_SECRET) {
      return new Response('Forbidden', { status: 403 });
    }

    let update;
    try { update = await request.json(); } catch { return new Response('Bad JSON', { status: 400 }); }
    const message = update.message;
    if (!message?.chat?.id || typeof message.text !== 'string') return new Response('ok');

    const chatId = message.chat.id;
    const text = message.text.trim();
    const firstName = message.from?.first_name || 'игрок';
    const keyboard = {
      inline_keyboard: [[{
        text: '☁ Открыть PUFFI CASES',
        web_app: { url: env.WEB_APP_URL }
      }]]
    };

    let reply;
    if (/^\/(start|app)(@\w+)?(?:\s|$)/i.test(text)) {
      reply = `Привет, ${firstName}! ☁️\n\nДобро пожаловать в PUFFI CASES.\nОткрывай демо-кейсы, пробуй игры, выполняй задания и поднимайся в рейтинге.\n\nСейчас работает тестовый режим: очки и предметы виртуальные, платежи и вывод не подключены.`;
      await api(env.BOT_TOKEN, 'sendMessage', { chat_id: chatId, text: reply, reply_markup: keyboard });
    } else if (/^\/paysupport(@\w+)?(?:\s|$)/i.test(text)) {
      reply = 'Поддержка PUFFI CASES\n\nДемоверсия не принимает платежи: Stars не списываются, пополнение и вывод отключены. Когда платежи будут подключены, здесь появятся инструкции поддержки.';
      await api(env.BOT_TOKEN, 'sendMessage', { chat_id: chatId, text: reply });
    } else if (/^\/help(@\w+)?(?:\s|$)/i.test(text)) {
      reply = 'Команды PUFFI CASES:\n/start — запустить приложение\n/app — открыть Mini App\n/help — помощь\n/paysupport — поддержка платежей\n\nВсе очки и предметы сейчас демонстрационные.';
      await api(env.BOT_TOKEN, 'sendMessage', { chat_id: chatId, text: reply, reply_markup: keyboard });
    }
    return new Response('ok');
  }
};
