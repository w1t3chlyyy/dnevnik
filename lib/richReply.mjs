// Use the raw Bot API because the installed grammY types predate RichMessage.
const paragraph = (text) => ({ type: "paragraph", text });
const button = (text, action) => ({
  type: "button",
  button: { text, style: "primary", ...action },
});
export const status = (text) => ({
  blocks: [paragraph(button(text, { disabled: {} }))],
});
export function answer(text, links) {
  const blocks = text.split(/\n\n+/).filter(Boolean).map(paragraph);
  for (const [url, label] of links)
    blocks.push(paragraph(button(label, { url })));
  return { blocks };
}
export function goalLabel(goal) {
  const value = Number(goal.current_value),
    target = Number(goal.target_value);
  const title = Array.from(goal.title).slice(0, 46).join("");
  return target > 0 && Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.floor((value * 100) / target))) +
        "% · " +
        title
    : title;
}
export function phase(name) {
  if (name === "get_weather") return "Узнаю погоду…";
  if (name === "search_products") return "Собираю ссылки…";
  if (name === "search_tickets") return "Ищу билеты…";
  if (name.startsWith("list_") || name.startsWith("get_")) return "Ищу…";
  return "Обновляю дневник…";
}
export async function richReply(ctx, work, prompt = "") {
  const links = new Map();
  const chat_id = ctx.chat.id;
  let message_id;
  async function send(rich_message) {
    const res = await fetch(
      "https://api.telegram.org/bot" +
        process.env.TELEGRAM_BOT_TOKEN +
        "/" +
        (message_id ? "editMessageText" : "sendRichMessage"),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(3800),
        body: JSON.stringify({
          chat_id,
          message_id,
          rich_message,
          ...(!message_id && ctx.msg?.is_topic_message
            ? { message_thread_id: ctx.msg.message_thread_id }
            : {}),
        }),
      },
    );
    const data = await res.json();
    if (!data.ok) throw Error("Telegram rejected rich message");
    message_id = data.result.message_id;
  }
  const initial = /придумай|сочини|пофантазируй|набросай идеи/iu.test(prompt)
    ? "Фантазирую…" : "Думаю…";
  let queue = send(status(initial)).catch(() => {});
  let last = Date.now(),
    label = initial;
  function update(next) {
    if (next === label || Date.now() - last < 1100) return;
    last = Date.now();
    label = next;
    queue = queue.then(() => message_id && send(status(next))).catch(() => {});
  }
  let text;
  try {
    text = await work(links, update);
    if (text?.delivered === true) {
      await queue;
      if (message_id) await ctx.api.deleteMessage(chat_id, message_id).catch(() => {});
      return;
    }
    if (!text?.trim()) throw Error("Empty reply");
  } catch {
    links.clear();
    text =
      "Не удалось получить ответ. Если меняли дневник, проверьте запись перед повтором.";
  }
  await queue;
  if (message_id) {
    try {
      await send(answer(text, links));
      return;
    } catch {
      await ctx.api.deleteMessage(chat_id, message_id).catch(() => {});
    }
  }
  const inline_keyboard = Array.from(links, ([url, text]) => [{ url, text }]);
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i += 2048) {
    await ctx.reply(
      chars.slice(i, i + 2048).join(""),
      i + 2048 >= chars.length && links.size
        ? { reply_markup: { inline_keyboard } }
        : {},
    );
  }
}
