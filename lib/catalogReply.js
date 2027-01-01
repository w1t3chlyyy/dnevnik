import { serviceCheck } from "./serviceCheck.mjs";
import { names as platformNames } from "./promotion.mjs";
import { social, vkVideo } from "./connections";
import { listAnswer } from "./listQuestion.mjs";
import { askQwenRaw } from "./qwen";
import { InlineKeyboard } from "grammy";
import { google } from "googleapis";
import { getOAuthClient } from "./googleDrive";
import { googleData, googleFailure, grantedApps } from "./googleData.mjs";
import { apps } from "./googleApps.mjs";
import { services } from "./catalog.mjs";
import { action, summary } from "./connections";
import { itemPages, privateRequest, repositoryLists } from "./catalogChat.mjs";
import { readInbox } from "./inbox.mjs";

const base =
  process.env.MINIAPP_URL?.trim() || "https://dnevnik-nine.vercel.app";
const options = {
  protect_content: true,
  link_preview_options: { is_disabled: true },
};
export async function catalogReply(
  ctx,
  user,
  { key, create, title, pageToken, mail, question, profile, platforms },
) {
  if (!privateRequest(ctx, user))
    return ctx.reply("Личные данные доступны только в личном чате с ботом.");
  if (key === "publication") {
    const rows = await Promise.all(platforms.map(async (k) => {
      const name = platformNames[k] + " · ";
      try {
        if (k === "rutube") return name + "загрузка вручную через Студию";
        if (k === "telegram") return name + "нужны адресат и права бота на отправку";
        if (k === "youtube") {
          if (!user.google_refresh_token) return name + "подключи Google";
          const grants = await grantedApps(getOAuthClient(user), true);
          return name + (grants.includes("youtubeUpload")
            ? "разрешение на загрузку выдано"
            : "разреши загрузку видео в разделе «Продвижение»");
        }
        const account = k === "vk" ? await vkVideo(ctx.from.id) : await social(ctx.from.id, k);
        return name + account.profile.label + " · профиль доступен, право публикации не проверено";
      } catch (e) {
        if (k === "vk" && e.message?.includes("VK_OAUTH_ID")) return name + "VK ID ещё не настроен";
        return name + (e.message === "missing" ? "подключи аккаунт" : "не удалось проверить доступ");
      }
    }));
    return ctx.reply(["Возможности публикации", ...rows, "Ничего не опубликовано."].join("\n"), {
      ...options,
      reply_markup: new InlineKeyboard().webApp("Продвижение", new URL("/miniapp/services/promotion", base).href),
    });
  }
  if (key === "check") {
    const auth = user.google_refresh_token ? getOAuthClient(user) : null;
    const report = await serviceCheck({
      connections: () => summary(ctx.from.id),
      googleKeys: () => (auth ? grantedApps(auth, true) : []),
      read: (k) => action(ctx.from.id, k, "list"),
      googleRead: (k) => googleData(auth, k, false, { diagnostic: true }),
    });
    return ctx.reply(report, {
      ...options,
      reply_markup: new InlineKeyboard().webApp(
        "Сервисы",
        new URL("/miniapp/services", base).href,
      ),
    });
  }
  if (key === "status") {
    const connected = await summary(ctx.from.id).catch(() => null);
    const names = (keys) => keys.map((k) => services[k][0]).join(", ") || "нет";
    let googleStatus = "не подключён";
    if (user.google_refresh_token) {
      try {
        googleStatus = names(await grantedApps(getOAuthClient(user)));
      } catch (e) {
        googleStatus = googleFailure(e);
      }
    }
    return ctx.reply(
      "Разрешения Google · " +
        googleStatus +
        "\nДругие подключения OAuth · " +
        (connected && !connected.offline
          ? names(connected.connected)
          : "не удалось проверить"),
      {
        ...options,
        reply_markup: new InlineKeyboard().webApp(
          "Управлять доступом",
          new URL("/miniapp/services", base).href,
        ),
      },
    );
  }
  const setup = (text) =>
    ctx.reply(text, {
      ...options,
      reply_markup: new InlineKeyboard().webApp(
        "Сервисы",
        new URL("/miniapp/services", base).href,
      ),
    });
  if (profile) {
    try {
      const data = await social(ctx.from.id, key);
      return ctx.reply(services[key][0] + " · " + data.profile.label, options);
    } catch (e) {
      return setup(
        e.message === "missing"
          ? "Подключи " + services[key][0] + " в разделе «Продвижение»."
          : "Не удалось прочитать профиль. Проверь разрешения в разделе «Продвижение».",
      );
    }
  }
  if (key === "repositories") {
    const data = await repositoryLists(ctx.from.id, summary, action).catch(
      () => null,
    );
    if (!data || (data.offline && !data.results.length))
      return setup(
        "Не удалось проверить подключения GitHub и GitLab. Попробуй позже.",
      );
    if (!data.results.length)
      return setup(
        "Нет активного подключения GitHub или GitLab. Открой «Все сервисы», выбери аккаунт и подтверди доступ.",
      );
    for (const { key: source, items, error } of data.results) {
      const name = services[source][0];
      if (error) {
        await setup(name + " · " + error);
        continue;
      }
      if (!items.length) {
        await ctx.reply(name + " · доступных репозиториев нет.");
        continue;
      }
      for (const page of itemPages(name + " · репозитории (до 12)", items)) {
        const keyboard = new InlineKeyboard();
        for (const [label, url] of page.links) keyboard.url(label, url).row();
        await ctx.reply(page.text, {
          ...options,
          ...(page.links.length ? { reply_markup: keyboard } : {}),
        });
      }
    }
    if (data.offline)
      await ctx.reply("Часть подключений проверить не удалось.");
    return;
  }
  if (!Object.hasOwn(services, key))
    return ctx.reply("Уточни название сервиса.");
  const [label, , , site] = services[key];
  let result;
  try {
    if (apps[key]) {
      if (!user.google_refresh_token)
        return setup("Подключи " + label + " в разделе «Сервисы».");
      const auth = getOAuthClient(user);
      if (key === "gmail") {
        const text = await readInbox(
          google.gmail({ version: "v1", auth }).users,
          mail || { limit: 1 },
        );
        return ctx.reply(text, {
          ...options,
          reply_markup: new InlineKeyboard().url(
            "Открыть Gmail",
            "https://mail.google.com/",
          ),
        });
      }
      if (create && !title)
        return ctx.reply(
          'Укажи название в кавычках. Например, «Создай пустую таблицу Google "Бюджет"».',
        );
      result = await googleData(auth, key, create, { title, pageToken });
    } else {
      const info = await summary(ctx.from.id);
      if (info.offline && info.managed?.includes(key))
        return setup("Composio не ответил. Повтори запрос позже.");
      if (!info.enabled.includes(key)) {
        const keyboard = new InlineKeyboard();
        if (site?.startsWith("https://"))
          keyboard.url("Открыть " + label, site);
        else
          keyboard.webApp(
            "Открыть " + label,
            new URL(site || "/miniapp/services", base).href,
          );
        return ctx.reply(
          label +
            " · доступен переход в сервис. Чтение данных через аккаунт не настроено.",
          { reply_markup: keyboard },
        );
      }
      if (!info.connected.includes(key))
        return setup("Подключи " + label + " в разделе «Сервисы».");
      result = await action(ctx.from.id, key, "list");
    }
  } catch (e) {
    if (e.message === "quota")
      return ctx.reply("Достигнут лимит запросов Composio. Попробуй позже.");
    if (!apps[key])
      return setup(
        "Не удалось получить данные " + label + ". Проверь подключение.",
      );
    if (e.response?.status === 403 || e.code === 403) {
      try {
        const granted = await grantedApps(getOAuthClient(user));
        if (!granted.includes(key))
          return setup(
            "Google подключён, но нет разрешения для " +
              label +
              ". Выбери этот сервис и подтверди доступ.",
          );
      } catch {}
    }
    return setup(googleFailure(e));
  }
  if (result.error) return ctx.reply(result.error);
  const heading =
    key === "youtube"
      ? "Мои плейлисты YouTube"
      : create
        ? "Создано · " + label
        : label;
  if (!result.items.length)
    return ctx.reply(
      key === "youtube"
        ? "На выбранном канале нет собственных плейлистов. Сохранённые чужие подборки сюда не входят."
        : label +
            " · " +
            (apps[key]?.[1] || services[key][2]) +
            ". Список пуст.",
    );
  if (!create && !pageToken) {
    const answer = await listAnswer(
      question,
      result.items,
      result.total,
      askQwenRaw,
    ).catch(() => null);
    if (answer) {
      await ctx.reply(label + " · " + answer.text, options);
      if (!answer.items) return;
      result = { items: answer.items };
    }
  }
  const pages = itemPages(
    heading,
    result.items,
    pageToken ? null : result.total,
  );
  for (const [i, page] of pages.entries()) {
    const keyboard = new InlineKeyboard();
    for (const [name, url] of page.links) keyboard.url(name, url).row();
    if (
      i === pages.length - 1 &&
      result.next &&
      Buffer.byteLength(result.next) <= 61
    )
      keyboard.text("Следующие плейлисты", "yt:" + result.next);
    await ctx.reply(page.text, {
      ...options,
      ...(keyboard.inline_keyboard.some((r) => r.length)
        ? { reply_markup: keyboard }
        : {}),
    });
  }
}
