import { services } from "./catalog.mjs";
import { apps } from "./googleApps.mjs";
function readDetail(key, data) {
  if (key === "gmail") return "счётчик непрочитанных доступен";
  if (key === "youtube") {
    const title = data.channel?.replace(/[\r\n]+/g, " ").slice(0, 80);
    return (title ? title + " · " : "") +
      "своих плейлистов " + (data.total ?? data.items.length);
  }
  if (data.items.length) return "в выборке " + data.items.length;
  return ({
    calendar: "нет будущих событий в основном календаре",
    tasks: "нет открытых задач в основном списке",
    contacts: "нет имён в первой выборке",
  })[key] || (apps[key]?.[2] === "drive.file"
    ? "нет доступных приложению файлов" : "список пуст");
}

export function checkRequest(text) {
  return (
    /(?:проверь|протестируй|диагностик|работают ли|есть ли доступ).*(?:подключени|все сервисы|всем сервисам|интеграци|доступ к сервисам)/i.test(
      text,
    ) && !/напомни|запиши/i.test(text)
  );
}
async function bounded(fn) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(fn),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error("timeout")), 13500);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
export async function serviceCheck({
  connections,
  googleKeys,
  read,
  googleRead,
}) {
  const [info, keys] = await Promise.all([
    bounded(connections).catch(() => null),
    bounded(googleKeys).catch(() => null),
  ]);
  const rows = [];
  if (!info || info.offline)
    rows.push("Не удалось получить часть подключений.");
  if (!keys) rows.push("Google · проверь авторизацию.");
  const checks = [...new Set([...(keys || []), ...(info?.connected || [])])]
    .filter((k) => k !== "youtubeUpload");
  const outcomes = await Promise.all(
    checks.map(async (key) => {
      const name = services[key]?.[0] || key;
      try {
        const data = await bounded(() =>
          apps[key] ? googleRead(key) : read(key),
        );
        if (data.error || !Array.isArray(data.items)) throw Error("format");
        return "✓ " + name + " · " + readDetail(key, data);
      } catch (e) {
        return (
          "× " +
          name +
          " · " +
          ({
            missing: "подключи заново",
            quota: "лимит запросов",
            timeout: "нет ответа",
            format: "неизвестный ответ",
            401: "подключи заново",
            403: "проверь разрешения",
            429: "лимит запросов",
          }[e.code || e.message] || "чтение не подтверждено")
        );
      }
    }),
  );
  rows.push(...outcomes);
  if (checks.some((k) => apps[k]?.[2] === "drive.file"))
    rows.push("Диск показывает только файлы, созданные через приложение или открытые для него.");
  if (!checks.length && !rows.length) rows.push("Нет подключённых аккаунтов.");
  const missing = [...new Set([
    ...(keys ? Object.keys(apps) : []),
    ...(info?.offline ? [] : info?.enabled || []),
  ])].filter((k) => !checks.includes(k));
  if (missing.length)
    rows.push("Без подключения или прав на чтение · " +
      missing.map((k) => services[k]?.[0] || k).join(", "));
  if (keys)
    rows.push("YouTube · " + (keys.includes("youtubeUpload")
      ? "разрешение на загрузку выдано" : "нет разрешения на загрузку"));
  return [
    "Проверка чтения из чата · " + outcomes.filter((x) => x.startsWith("✓")).length + " из " + checks.length,
    ...rows,
    "Публикации и изменения не выполнялись.",
  ].join("\n");
}
