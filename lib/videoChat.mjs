import { draft, names } from "./promotion.mjs";
import { randomUUID } from "node:crypto";

const aliases = {
  instagram: [
    "инстаграм",
    "инстаграмм",
    "инсту",
    "инста",
    "инст",
    "рилс",
    "instagram",
    "ig",
    "reels",
  ],
  threads: ["тредс", "тредз", "threads"],
  youtube: ["ютуб", "ютьюб", "ютубе", "youtube", "yt", "шортс", "shorts"],
  vk: ["вк", "vk", "вконтакте", "вк видео", "vk видео", "vk video"],
};
export async function choices(uid, channel) {
  const profiles = {};
  await Promise.all(
    Object.keys(aliases).map(async (key) => {
      try {
        const { profile } = await channel(uid, key);
        if (profile?.id && profile.label)
          profiles[key] = { id: String(profile.id), label: profile.label };
      } catch {}
    }),
  );
  return profiles;
}
export function selection(text, profiles) {
  const input = text
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, "")
    .replace(/^(?:опубликуй|выложи|отправь|загрузи|публикуй)\s+/, "");
  if (/^(?:(?:в|на) )?(?:сторис|сториз|stories)(?: (?:в )?(?:инстаграм|инсту|instagram))?$/.test(input))
    return profiles.instagram ? ["storyVideo"] : null;
  if (["везде", "во все", "во все соцсети"].includes(input))
    return Object.keys(profiles).length ? Object.keys(profiles) : null;
  const keys = [];
  for (const part of input.split(/\s*[,;+]\s*|\s+и\s+/)) {
    const name = part.replace(/^(в|на)\s+/, "").trim();
    const key = Object.keys(aliases).find((k) => aliases[k].includes(name));
    if (!key || !Object.hasOwn(profiles, key)) return null;
    keys.push(key);
  }
  return [...new Set(keys)];
}
export function makeJobs(uid, state, keys, now = Date.now()) {
  const at = new Date(now).toISOString();
  return keys.map((destination) => {
    const story = destination === "storyVideo";
    const key = story ? "instagram" : destination;
    const id = randomUUID(),
      profile = state.profiles[key];
    const title = Array.from(state.caption.split("\n")[0].trim() || "Видео")
      .slice(0, 90)
      .join("");
    const payload = draft({
      key,
      mode: story ? "storyVideo" : key === "instagram" ? "reel" : "video",
      target: state.target,
      title,
      text: story ? "" : state.caption,
      media:
        "https://larpixbot.vercel.app/api/promotion/media/" +
        id +
        "/" +
        randomUUID(),
      privacy: "public",
    });
    payload.fileId = state.fileId;
    if (key === "telegram") payload.media = state.fileId;
    return {
      id,
      owner_id: uid,
      chat_source: state.source,
      platform: key,
      profile_id: profile.id,
      destination: profile.label,
      payload,
      scheduled_at: at,
      due_at: at,
    };
  });
}
export function prompt(state) {
  const items = Object.entries(state.profiles).map(
    ([k, p]) => names[k] + " · " + p.label,
  );
  const options = items.length
    ? items.join("\n") +
      "\n\nНапиши название или несколько через запятую. Ответ сразу запустит публичную публикацию с подписью из видео."
    : "Подтверждённых профилей для загрузки нет. Проверь подключения в «Продвижении».";
  return (
    "Куда опубликовать видео?\n\n" +
    options +
    (state.profiles.instagram ? "\nInstagram — Reels с подписью. Для истории без подписи напиши «Сторис»." : "") +
    "\n\nВыбор действует 15 минут. Для Telegram напиши «ТГ @канал». Для сохранения — «На Диск». Отмена — «Отмена»."
  );
}
