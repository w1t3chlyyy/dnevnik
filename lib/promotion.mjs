export const formats = {
  telegram: {
    message: "Сообщение",
    post: "Пост",
    photo: "Фото",
    video: "Видео",
  },
  instagram: {
    photo: "Пост",
    reel: "Reels",
    story: "Сторис · фото",
    storyVideo: "Сторис · видео",
  },
  threads: { thread: "Ветка", photo: "С фото", video: "С видео" },
  youtube: { short: "Shorts", video: "Видео" },
  vk: { video: "Видео" },
  rutube: { short: "Shorts", video: "Видео" },
};
export const names = {
  telegram: "Telegram",
  instagram: "Instagram",
  threads: "Threads",
  youtube: "YouTube",
  vk: "VK Видео",
  rutube: "RUTUBE",
};
export function profileIntent(text) {
  if (
    !/аккаунт|профил|никнейм|логин|username|юзернейм|(?:^|[^а-яё])ник(?:а|ом)?(?=$|[^а-яё])|кто я|подключ[её]н/i.test(
      text,
    ) ||
    /отключи|подключи |посты|публикаци/.test(text)
  )
    return;
  if (/инстаграм|инст[аеуы]|instagram/i.test(text)) return "instagram";
  if (/threads|тредс/i.test(text)) return "threads";
}
export function unbox(x) {
  for (let i = 0; i < 7; i++) {
    if (typeof x === "string") {
      x = JSON.parse(x);
      continue;
    }
    if (!x || x.error || x.successful === false) throw Error("execution");
    if (x.id || x.username || x.status_code || x.post_id || x.thread_id)
      return x;
    x = x.response_data ?? x.data ?? x.result ?? x.response;
  }
  throw Error("execution");
}
export function check(ok, message) {
  if (!ok) throw Error("user:" + message);
}
export function draft(input) {
  const { key, mode } = input;
  check(
    Object.hasOwn(formats, key) &&
      Object.hasOwn(formats[key], mode) &&
      key !== "rutube",
    "Выбери формат.",
  );
  const str = (x) => (typeof x === "string" ? x.trim() : "");
  const title = str(input.title),
    target = str(input.target);
  const tags = str(input.tags)
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((x) => "#" + x.replace(/^#+/, ""))
    .join(" ");
  const text = [str(input.text), tags].filter(Boolean).join("\n\n");
  const image = ["photo", "story"].includes(mode),
    video = ["reel", "video", "storyVideo"].includes(mode);
  const upload = ["youtube", "vk"].includes(key);
  const media = !upload && (image || video) ? str(input.media) : "";
  if (!upload && (image || video))
    check(
      /^https:\/\/[^\s]+$/i.test(media) && media.length < 3000,
      "Нужна публичная HTTPS-ссылка на файл.",
    );
  if (upload)
    check(
      title &&
        title.length <= 100 &&
        text.length <= 4500 &&
        !/[<>]/.test(title + text),
      "Нужен заголовок до 100 символов и описание до 4500 без угловых скобок.",
    );
  if (key === "telegram") {
    check(
      /^(@[\w]{5,32}|-\d{5,20})$/.test(target),
      "Укажи @имя или отрицательный ID группы или канала.",
    );
    check(
      (text || media) && text.length <= (media ? 1024 : 4096),
      "Проверь длину текста.",
    );
  }
  if (key === "instagram")
    check(
      text.length <= 2200 && (!mode.startsWith("story") || !text),
      "Сторис публикуются без подписи. Для постов максимум 2200 символов.",
    );
  const parts = text.split(/\n---\n/).map((x) => x.trim());
  if (key === "threads")
    check(
      parts.length <= 6 &&
        parts.every(
          (s, i) =>
            (s || (!i && media)) && new TextEncoder().encode(s).length <= 500,
        ),
      "До 6 частей, каждая до 500 байт. Разделитель — строка ---",
    );
  return {
    key,
    mode,
    title,
    text,
    parts,
    target,
    media,
    image,
    privacy: input.privacy === "public" ? "public" : "private",
  };
}
export async function telegramTarget(api, uid, target) {
  const chat = await api.getChat(target);
  check(
    ["channel", "group", "supergroup"].includes(chat.type),
    "Выбери группу или канал.",
  );
  const [owner, bot] = await Promise.all([
    api.getChatMember(chat.id, uid),
    api.getMe().then((me) => api.getChatMember(chat.id, me.id)),
  ]);
  for (const member of [owner, bot])
    check(
      member.status === "creator" ||
        (member.status === "administrator" &&
          (chat.type !== "channel" || member.can_post_messages)),
      "Тебе и боту нужны права администратора с публикацией.",
    );
  return { id: String(chat.id), label: chat.title + " · " + chat.id };
}
export async function publishSocial(d, profile, call) {
  const media = d.media
    ? { [d.image ? "image_url" : "video_url"]: d.media }
    : {};
  if (d.key === "threads") {
    let id;
    for (const [i, text] of d.parts.entries()) {
      try {
        const data = await call(
          i ? "THREADS_CREATE_REPLY" : "THREADS_CREATE_POST",
          {
            media_type: i || !d.media ? "TEXT" : d.image ? "IMAGE" : "VIDEO",
            ...(text ? { text } : {}),
            ...(i ? { reply_to_id: id, reply_source: "owned" } : media),
          },
        );
        id = data.post_id || data.thread_id || data.id;
        if (!id) throw Error();
      } catch {
        throw Error(
          "user:Не подтверждена часть " +
            (i + 1) +
            ". Уже подтверждено " +
            i +
            ". Проверь профиль перед повтором.",
        );
      }
    }
    return { message: "Опубликовано частей: " + d.parts.length };
  }
  const ig_user_id = profile.id;
  const { id } = await call("INSTAGRAM_POST_IG_USER_MEDIA", {
    ig_user_id,
    ...media,
    ...(d.text ? { caption: d.text } : {}),
    ...(d.mode === "photo"
      ? {}
      : { media_type: d.mode === "reel" ? "REELS" : "STORIES" }),
  });
  check(id, "Instagram не подтвердил создание публикации.");
  return { container: id };
}
export async function finishInstagram(container, profile, call) {
  const { status_code } = await call("INSTAGRAM_GET_POST_STATUS", {
    creation_id: container,
    fields: "status_code",
  });
  if (status_code === "IN_PROGRESS") return { container };
  check(
    status_code === "FINISHED",
    "Instagram не подготовил медиа. Проверь формат и доступность ссылки.",
  );
  const result = await call("INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH", {
    creation_id: container,
    ig_user_id: profile.id,
  });
  check(result.id, "Проверь публикацию в Instagram перед повтором.");
  return { message: "Instagram подтвердил публикацию · " + result.id };
}
const destinations = {
    rutube: /рутуб|rutube/i,
    youtube: /ютуб|youtube/i,
    threads: /тредс|threads/i,
    instagram: /инстаграм|инст[ауе]|instagram|сторис|рилс/i,
    vk: /(?:^|[^а-яёa-z])(?:вк|vk)(?=$|[^а-яёa-z])|вконтакте/i,
    telegram: /телеграм|telegram|в тг|в канал|в чат/i,
};
export function publicationQuestion(text) {
  if (!/сможешь|можешь|умеешь|можно ли|получится ли|возможно ли|можно выложить/i.test(text)
      || !/вылож|публик|загруз|залить|размест|запост|отправить/i.test(text)
      || /напомни|«|"/i.test(text)) return [];
  return Object.keys(destinations).filter(k => destinations[k].test(text));
}

export function promotionIntent(text) {
  if (
    !/опубликуй|выложи|загрузи|залей|размести|запости|отправь|напиши пост|сделай пост/i.test(
      text,
    ) ||
    /напомни|не отправляй|не публикуй/i.test(text)
  )
    return;
  const service = Object.keys(destinations).find(k => destinations[k].test(text));
  if (!service) return;
  const target =
    service === "telegram" ? text.match(/@[\w]{5,32}/)?.[0] : undefined;
  const content =
    text.match(/[«"]([^»"]+)[»"]/)?.[1] || text.match(/:\s+([\s\S]+)/)?.[1];
  return { service, target, content };
}

export function scheduledTime(input, now = Date.now()) {
  if (!input.publishAt) return null;
  const ms = Date.parse(input.publishAt);
  check(
    ["telegram", "instagram", "threads", "youtube"].includes(input.key),
    "Расписание для этой площадки недоступно.",
  );
  check(
    ms >= now + 120000 && ms <= now + 90 * 86400000,
    "Выбери время от 2 минут до 90 дней вперёд.",
  );
  return new Date(ms).toISOString();
}
export function youtubeStatus(d) {
  return d.publishAt
    ? { privacyStatus: "private", publishAt: d.publishAt }
    : { privacyStatus: d.privacy };
}
export async function deliver(uid, d, expected, container, channel, requestKey) {
  const { api, profile, call, upload, publish } = await channel(
    uid,
    d.key,
    d.target,
  );
  check(profile.id === expected, "Аккаунт изменился. Проверь получателя.");
  if (publish) return publish(d, container, requestKey);
  if (upload) return upload(d);
  if (api) {
    const id = Number(profile.id);
    const result = d.media
      ? await api[d.image ? "sendPhoto" : "sendVideo"](id, d.media, {
          caption: d.text,
        })
      : await api.sendMessage(id, d.text);
    return {
      message: "Отправлено в " + profile.label + " · №" + result.message_id,
    };
  }
  return container
    ? finishInstagram(container, profile, call)
    : publishSocial(d, profile, call);
}
