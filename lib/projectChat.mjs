import { validPath } from "./projectReads.mjs";
import { privateRequest } from "./catalogChat.mjs";

const fileLink =
  /https:\/\/(?:www\.)?figma\.com\/(?:design|file|proto)\/([\w-]+)(?:[/?][^\s<>]*)?/i;
export function intent(raw, pending) {
  const text = raw.trim();
  if (
    /напомни|запиши цель|объясни|что такое|как (?:мне )?(?:экспорт|сделать)|не экспортируй/i.test(
      text,
    )
  )
    return null;
  const link = text.match(fileLink);
  const prev = pending?.until > Date.now() ? pending : null;
  const exporting =
    /экспорт|выгруз|скачай|export|пришли|скинь|сохрани|рендер/i.test(text);
  if (
    (exporting && (link || /figma|фигм|frame|фрейм/i.test(text))) ||
    (prev?.kind === "frame" && link)
  ) {
    const node =
      link && new URL(link[0]).searchParams.get("node-id")?.replace("-", ":");
    const name =
      link && prev && !exporting
        ? prev.name
        : text.replace(fileLink, "").match(/[«"“]([^»"”]+)[»"”]/)?.[1] ||
          text.replace(fileLink, "").match(/(?:frame|фрейм)\s*\d+/i)?.[0] ||
          text
            .replace(fileLink, "")
            .match(
              /(?:фрейм|frame|называется)\s+(.+?)(?=\s+(?:в |из |[-—]|экспорт)|[,.!?]|$)/i,
            )?.[1];
    return {
      kind: "frame",
      file: link?.[1],
      node,
      name: name || prev?.name,
      format:
        text.match(/\b(png|jpg|svg|pdf)\b/i)?.[1].toLowerCase() ||
        prev?.format ||
        "png",
    };
  }
  const full = text
    .replace(/(?:ветк[аиуе]|branch)\s+[\w./-]+/i, "")
    .match(
      /(?:^|\s|[«"(])(?:https?:\/\/)?(?:(github|gitlab)\.com\/)?([\w.-]+(?:\/[\w.-]+)+)/i,
    );
  const follow =
    prev?.kind === "commit" &&
    ((full && !text.includes(" ")) || /^[a-zA-Z][\w.-]*$/.test(text));
  if (
    !follow &&
    !/ком+ит(?!ет)|commits?|кто (?:последним )?запушил|последни[ехй]\s+изменени.*(?:репозитор|github|gitlab)/i.test(
      text,
    )
  )
    return null;
  if (
    !follow &&
    /сделай ком|создай ком|закоммит|отмени|откати|удали|напиши ком/i.test(text)
  )
    return null;
  const key = /gitlab|гитлаб/i.test(text)
    ? "gitlab"
    : /github|гитхаб/i.test(text)
      ? "github"
      : follow
        ? prev.key
        : undefined;
  const path = full?.[2]
    .replace(/\.$/, "")
    .split("/-/")[0]
    .split(/\/(?:tree|commit|issues|pull)\//)[0]
    .replace(/\.git$/, "");
  const branch =
    text.match(/(?:ветк[аиуе]|branch)\s+[«"]?([\w./-]+)/i)?.[1] ||
    (follow ? prev.branch : undefined);
  const short = text
    .replace(/\b(?:last|latest|show|my|repository|in|for|of)\b/gi, " ")
    .replace(/(?:github|gitlab|commits?|branch)\b/gi, "")
    .replace(/(?:ветк[аиуе])\s+[\w./-]+/i, "")
    .match(/[a-z_][\w.-]*/i)?.[0]
    ?.replace(/\.$/, "");
  const count = Math.min(
    10,
    Number(text.match(/(\d+)\s+(?:последн\S+\s+)?(?:ком+ит|commit)/i)?.[1]) ||
      (follow ? prev.count : 1),
  );
  return { kind: "commit", key, path, short, count, branch };
}
export function frames(root, name) {
  const found = [],
    stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (
      n?.type === "FRAME" &&
      n.name?.trim().toLowerCase() === name.trim().toLowerCase()
    )
      found.push(n.id);
    if (n?.children) for (const child of n.children) stack.push(child);
  }
  return found;
}
export function commitText(key, path, rows, count) {
  if (!Array.isArray(rows)) throw Error("format");
  if (!rows.length) return "В этой ветке нет коммитов.";
  return (
    path +
    "\n" +
    rows
      .slice(0, count)
      .map((r) => {
        const sha = r.sha || r.id;
        if (!/^[a-f0-9]{7,64}$/i.test(sha)) throw Error("format");
        const author =
          r.commit?.author?.name || r.author_name || r.author?.login;
        const date = r.commit?.author?.date || r.committed_date;
        const url =
          key === "github"
            ? "https://github.com/" + path + "/commit/"
            : "https://gitlab.com/" + path + "/-/commit/";
        return [
          (r.commit?.message || r.title || r.message || "")
            .split("\n")[0]
            .slice(0, 140),
          [author?.slice(0, 60), date].filter(Boolean).join(" · "),
          url + sha,
        ].join("\n");
      })
      .join("\n\n")
  );
}
export async function projectReply(
  ctx,
  user,
  q,
  { summary, action, read, send },
) {
  if (!privateRequest(ctx, user))
    return ctx.reply("Открой личный чат с ботом.");
  const reply = (text) =>
    ctx.reply(text.slice(0, 4000), {
      protect_content: true,
      link_preview_options: { is_disabled: true },
    });
  delete ctx.session.pendingProject;
  const ask = (message) => {
    ctx.session.pendingProject = { ...q, until: Date.now() + 600000 };
    return reply(message);
  };
  try {
    if (q.kind === "frame") {
      if (!q.file || (!q.name && !q.node))
        return ask(
          "Пришли ссылку на " +
            (q.name
              ? "файл Figma с фреймом «" + q.name + "»"
              : "нужный фрейм в Figma") +
            " в течение 10 минут.",
        );
      let node = q.node;
      if (!node) {
        const { document } = await read(ctx.from.id, "figma", { file: q.file });
        if (!document) throw Error("format");
        const matches = frames(document, q.name);
        if (matches.length !== 1)
          return ask(
            (matches.length
              ? "Нашёл несколько фреймов с таким названием."
              : "Не нашёл фрейм «" + q.name + "».") +
              " Скопируй ссылку на конкретный фрейм в Figma и пришли сюда.",
          );
        node = matches[0];
      }
      const { images } = await read(ctx.from.id, "figma", { ...q, node });
      if (!images?.[node])
        return reply(
          "Figma не вернула изображение. Проверь, что фрейм не пустой.",
        );
      return await send(ctx, images[node], q.format);
    }
    const info = await summary(ctx.from.id);
    const keys = info.connected.filter(
      (k) => ["github", "gitlab"].includes(k) && (!q.key || q.key === k),
    );
    if (!keys.length) throw Error(info.offline ? "provider" : "missing");
    let path = q.path,
      key = q.key || keys[0];
    if (!path && q.short) {
      const matches = (
        await Promise.all(
          keys.map(async (k) =>
            (await action(ctx.from.id, k, "list")).items
              .filter(
                ([p]) =>
                  p.split("/").at(-1).toLowerCase() === q.short.toLowerCase(),
              )
              .map(([p]) => [k, p]),
          ),
        )
      ).flat();
      if (matches.length === 1) [key, path] = matches[0];
      else if (matches.length > 1)
        return ask(
          "Уточни ссылкой, какой проект нужен.\n" +
            matches.map(([k, p]) => "https://" + k + ".com/" + p).join("\n"),
        );
    } else if (!q.key && keys.length > 1)
      return ask("Пришли ссылку на проект GitHub или GitLab.");
    if (!validPath(path))
      return ask(
        "Пришли ссылку на репозиторий или имя в формате владелец/проект.",
      );
    const rows = await read(ctx.from.id, key, { ...q, path });
    return await reply(commitText(key, path, rows, q.count));
  } catch (e) {
    const service = q.kind === "frame" ? "Figma" : q.key || "GitHub или GitLab";
    return reply(
      {
        missing: "Подключи " + service + " в разделе «Сервисы».",
        permission:
          "Проверь разрешения " + service + " и переподключи аккаунт.",
        quota: "Достигнут лимит запросов. Попробуй позже.",
        download:
          "Экспорт готов, но не удалось отправить файл в Telegram. Попробуй другой формат.",
      }[e.message] ||
        "Не удалось получить данные из " +
          service +
          ". Проверь ссылку и доступ к проекту.",
    );
  }
}
