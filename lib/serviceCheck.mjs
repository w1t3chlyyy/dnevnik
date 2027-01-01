import { services } from "./catalog.mjs";
import { apps } from "./googleApps.mjs";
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
  const checks = [...new Set([...(keys || []), ...(info?.connected || [])])];
  const outcomes = await Promise.all(
    checks.map(async (key) => {
      const name = services[key]?.[0] || key;
      try {
        const data = await bounded(() =>
          apps[key] ? googleRead(key) : read(key),
        );
        if (data.error || !Array.isArray(data.items)) throw Error("format");
        return "✓ " + name + (data.items.length ? "" : " · список пуст");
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
  if (!checks.length && !rows.length) rows.push("Нет подключённых аккаунтов.");
  return [
    "Проверка чтения из чата",
    ...rows,
    "Публикации и изменения не выполнялись.",
  ].join("\n");
}
