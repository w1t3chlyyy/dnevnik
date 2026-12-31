import { services } from "./catalog.mjs";
import { apps } from "./googleApps.mjs";

export const catalogTool = {
  type: "function",
  function: {
    name: "list_connected_service",
    description:
      "Показать личные данные из выбранного сервиса по явному запросу. YouTube — свои плейлисты, Gmail — входящие, Drive — файлы дневника, Calendar — ближайшие события, Tasks — открытые задачи, Contacts — контакты Google. Для остальных — доступные списки или переход. Только чтение.",
    parameters: {
      type: "object",
      properties: { service: { type: "string", enum: Object.keys(services) } },
      required: ["service"],
    },
  },
};

const aliases = {
  youtube:
    /плей\s*лист|плэй\s*лист|ют[ую]б|ю[ -]т[ую]б|youtube|playlist|you tube/,
  calendar: /календар|google calendar/,
  tasks: /google tasks|гугл задач|задач.*(?:гугл|google)|google задач/,
  contacts: /google contacts|(?:гугл|google).*контакт|контакт.*(?:гугл|google)/,
  sheets: /таблиц|google sheets/,
  docs: /документ|google docs/,
  slides: /презентаци|google slides/,
  forms: /google forms|гугл форм|форм[уыа].*(?:гугл|google)/,
  drive: /гугл диск|google drive|диск[ае]?.*(?:гугл|google)|мои файлы/,
  github: /гитхаб/,
  notion: /ноушен/,
  zoom: /зум/,
  figma: /фигм/,
  vk: /вконтакте/,
  yandex: /яндекс.*почт|почт.*яндекс/,
  mailru: /mail\.ru/,
  instagram: /инстаграм/,
};

export function catalogRequest(text) {
  const s = text.toLowerCase().replace(/ё/g, "е");
  if (
    /(какие|список|покажи|что).*(сервис|подключен|подключён|интеграци|приложени)/.test(
      s,
    ) &&
    !/плейлист|youtube|ютуб|почт|gmail/.test(s)
  )
    return { key: "status" };
  if (
    /напомни|запиши|сохрани|добавь цель|поставь цель|переведи|отправь|удали|опубликуй|расскажи про/.test(
      s,
    )
  )
    return null;
  const named = Object.keys(services).find(
    (k) =>
      k !== "gmail" &&
      (aliases[k]?.test(s) ||
        (k.length > 3 && new RegExp("(^|[^a-z])" + k + "([^a-z]|$)").test(s))),
  );
  if (!named) return null;
  if (/письм|почт|gmail/.test(s) && !["yandex", "mailru"].includes(named))
    return null;
  if (
    ["docs", "sheets", "slides", "forms"].includes(named) &&
    !/гугл|google|docs|sheets|slides|forms|пуст|мои|список/.test(s)
  )
    return null;
  if (
    named === "youtube" &&
    !/лист|playlist/.test(s) &&
    /найди|ролик|видео|подписк/.test(s)
  )
    return null;
  if (/создай|создать|сделай/.test(s)) {
    if (
      !apps[named]?.[3] ||
      !/(гугл|google|пуст[уао]|docs|sheets|slides|forms)/.test(s)
    )
      return null;
    const title = text.match(/[«"]([^»"]+)[»"]/)?.[1]?.trim();
    return { key: named, create: true, title };
  }
  if (
    !/покаж|вывед|пришли|открой|дай|каки|мои|моих|мне|есть|сколько|список|доступ|провер|посмотр|что|плей\s*лист|playlist|list my|ютуб|youtube/.test(
      s,
    ) &&
    s.split(/\s+/).length > 3
  )
    return null;
  return { key: named };
}

export function privateRequest(ctx, user) {
  return (
    ctx.chat?.type === "private" &&
    ctx.chat.id === ctx.from?.id &&
    String(user.telegram_id) === String(ctx.from.id) &&
    !ctx.businessConnectionId &&
    !ctx.msg?.business_connection_id
  );
}

export function itemPages(label, items, total) {
  const pages = [];
  for (let i = 0; i < items.length; i += 8) {
    const rows = items.slice(i, i + 8);
    pages.push({
      text:
        label +
        " · " +
        (i + 1) +
        "–" +
        (i + rows.length) +
        " из " +
        (total ?? items.length) +
        "\n\n" +
        rows
          .map(
            ([title], j) =>
              i +
              j +
              1 +
              ". " +
              Array.from(String(title || "Без названия"))
                .slice(0, 220)
                .join(""),
          )
          .join("\n"),
      links: rows.flatMap(([title, url], j) =>
        /^https:\/\//.test(url)
          ? [
              [
                String(i + j + 1) +
                  ". " +
                  Array.from(String(title || "Открыть"))
                    .slice(0, 38)
                    .join(""),
                url,
              ],
            ]
          : [],
      ),
    });
  }
  return pages;
}
