import { createHmac } from "node:crypto";
import { privateRequest } from "./catalogChat.mjs";
const sites = {
  youtube: ["YouTube", "youtube.com", "youtu.be"],
  tiktok: ["TikTok", "tiktok.com"],
  pinterest: ["Pinterest", "pin.it", "pinterest.com", "pinterest.ru", "i.pinimg.com", "v.pinimg.com"],
  instagram: ["Instagram", "instagram.com"],
  threads: ["Threads", "threads.com", "threads.net"],
  soundcloud: ["SoundCloud", "soundcloud.com"],
  yandex: [
    "Яндекс Музыка",
    "music.yandex.ru",
    "music.yandex.com",
    "music.yandex.kz",
    "music.yandex.by",
  ],
  vk: ["ВК Музыка", "vk.com", "vk.ru", "vkvideo.ru"],
};
export function mediaIntent(text, reply) {
  if (reply && !/https?:/i.test(text) && /^(?:скачай|извлеки звук|вытащи звук|мп3|mp3|фото|видео|аудио|музыка)(?:\s|$)/i.test(text.trim())) {
    const link = (reply.text || reply.caption || "").match(/https?:\/\/[^\s<>"«»]+/i)?.[0];
    if (link) text += " " + link;
  }
  const raw = text.match(/https?:\/\/[^\s<>"«»]+/i)?.[0];
  if (!raw) return null;
  const rest = text.replace(raw, "").trim().toLowerCase();
  if (
    /напомни|добавь цель|не скачивай|опубликуй|запланируй|экспортируй/.test(
      rest,
    )
  )
    return null;
  const explicit =
    /скача|извлеки звук|вытащи звук|загрузи мне|сохрани (?:мне |в чат )?(?:фото|видео|трек|музыку|аудио)|пришли (?:мне )?(?:файл|фото|видео|трек|аудио)|download|\.save\b/.test(
      rest,
    );
  if (
    rest &&
    !explicit &&
    !/^(фото|музыка|видео|аудио|мп3|mp3|трек)[!?.: ]*$/.test(rest)
  )
    return null;
  let u;
  try {
    u = new URL(raw.replace(/[.,;!)]+$/, ""));
  } catch {
    return null;
  }
  if (u.port || u.username || u.password || raw.length > 2300) return null;
  u.protocol = "https:";
  u.hash = "";
  const site = Object.keys(sites).find((k) =>
    sites[k]
      .slice(1)
      .some((h) => u.hostname === h || u.hostname.endsWith("." + h)),
  );
  if (!site) return null;
  if (!explicit && site === "vk" && !/audio|music|wall/i.test(u.href))
    return null;
  const kind = /фото|картин|изображен|обложк|превью/.test(rest)
    ? "image"
    : /аудио|звук|трек|музык|песн|мп3|mp3/.test(rest)
      ? "audio"
      : /видео|ролик/.test(rest)
        ? "video"
        : "auto";
  return { site, kind, url: u.href, ...(/mp3|мп3/.test(rest) ? { mp3: true } : {}) };
}
export async function downloadMedia(ctx, user, q) {
  if (!privateRequest(ctx, user))
    return ctx.reply("Скачивание доступно в личном чате с ботом.");
  const name = sites[q.site][0];
  const progress = await ctx.reply(name + " · Проверяю доступность файла…");
  const body = JSON.stringify({
    ...q,
    uid: ctx.from.id,
    timestamp: Math.floor(Date.now() / 1000),
  });
  const signature = createHmac("sha256", process.env.TELEGRAM_BOT_TOKEN)
    .update("media-v1:" + body)
    .digest("hex");
  let status;
  try {
    const r = await fetch("https://dnevnik-nine.vercel.app/api/media", {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/json",
        "X-Media-Signature": signature,
      },
      redirect: "error",
      signal: AbortSignal.timeout(41000),
    });
    if (r.ok) status = (await r.json()).result;
  } catch {}
  if (status === "sent")
    return ctx.api
      .deleteMessage(ctx.chat.id, progress.message_id)
      .catch(() => {});
  const reason =
    {
      restricted: "Площадка ограничила доступ к файлу.",
      rate: "Площадка временно ограничила число запросов. Попробуй позже.",
      missing: "Публикация не найдена. Проверь ссылку.",
      timeout: "Площадка не успела передать файл.",
      conversion: "Не удалось обработать дорожки. Попробуй скачать оригинал.",
      size: "Файл больше 49 МБ.",
      telegram: "Telegram не подтвердил отправку файла.",
      unavailable:
        q.site === "soundcloud"
          ? "Не удалось получить разрешённую автором загрузку."
          : q.site === "vk" || q.site === "yandex"
            ? "Нет открытой ссылки на аудиофайл. Треки по подписке доступны в приложении."
            : "Не удалось получить открытый файл в нужном формате. Проверь ссылку и доступ к публикации.",
    }[status] || "Не удалось подтвердить загрузку. Повтори позже.";
  const options = {
    reply_markup: {
      inline_keyboard: [[{ text: "Открыть оригинал", url: q.url }]],
    },
  };
  return ctx.api
    .editMessageText(
      ctx.chat.id,
      progress.message_id,
      name + " · " + reason,
      options,
    )
    .catch(() => ctx.reply(reason));
}
