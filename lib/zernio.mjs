// Public OAuth client. Each Telegram user authorizes their own workspace via PKCE.
export const zernio = {
  id: "late_cid_78977c6a1febd4c42d63ad6bda1cc9415e847c7ce4850c4de2d831f6611b3ed3",
  zernio: true,
  pkce: true,
  scope: "posts:read posts:write accounts:read",
  authorize: "https://zernio.com/oauth/authorize",
  token: "https://zernio.com/api/oauth/token",
  redirect: "https://dhustle.vercel.app/api/integrations/callback",
};
export function threadBody(id, d) {
  const items = d.parts.map((content, i) => ({
    content,
    ...(!i && d.media
      ? { mediaItems: [{ type: d.image ? "image" : "video", url: d.media }] }
      : {}),
  }));
  return {
    publishNow: true,
    ...(items.length === 1 ? items[0] : { content: items[0].content }),
    platforms: [
      {
        platform: "threads",
        accountId: id,
        ...(items.length > 1
          ? { platformOptions: { threadItems: items } }
          : {}),
      },
    ],
  };
}
export async function zernioThreads(access, fetcher = fetch, profileId) {
  async function request(path, body, requestKey) {
    const res = await fetcher("https://api.zernio.com/v2/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + access,
        ...(body ? { "Idempotency-Key": requestKey } : {}),
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 402)
      throw Error(
        "user:Бесплатный лимит Zernio недоступен. Платный тариф не подключён.",
      );
    if (res.status === 401 || res.status === 403)
      throw Error(
        "user:Подключи Zernio заново и разреши доступ к аккаунтам и постам.",
      );
    if (!res.ok) {
      if (body && [400, 404, 409, 413, 422].includes(res.status)) {
        const failure = await res.json().catch(() => null);
        const reason = failure?.error?.code;
        const hints = new Map([
          [
            "duplicate_content",
            "Похожая публикация уже существует. Проверь профиль.",
          ],
          ["account_reconnect_required", "Подключи Threads заново."],
          ["account_scope_missing", "Проверь права на публикацию."],
          [
            "idempotency_conflict",
            "Запрос уже обрабатывается. Проверь профиль перед повтором.",
          ],
          ["invalid_field_value", "Проверь текст и формат медиа."],
        ]);
        throw Error(
          "user:Zernio отклонил запрос (" +
            res.status +
            "). " +
            (hints.get(reason) || "Проверь параметры публикации."),
        );
      }
      if (res.status === 429 || res.status >= 500) throw new Error("temporary");
      throw Error("provider");
    }
    return res.json();
  }
  const page = await request(
    "accounts?platform=threads" +
      (profileId ? "&profileId=" + encodeURIComponent(profileId) : ""),
  );
  if (
    profileId &&
    (page.pagination?.hasMore ||
      page.data.length > 1 ||
      page.data.some((a) => a.profileId !== profileId))
  )
    throw Error("workspace");
  const accounts = page.data.filter(
    (a) =>
      a.platform === "threads" &&
      (profileId
        ? a.isEnabled &&
          !a.needsReconnection &&
          a.platformStatus === "active" &&
          a.status === "connected" &&
          a.username
        : a.isActive &&
          a.isEnabled !== false &&
          !a.needsReconnection &&
          a.platformStatus !== "restricted" &&
          a.username) &&
      a.status !== "disconnected" &&
      a.id,
  );
  if (profileId && !accounts.length) return null;
  if (!accounts.length)
    throw Error(
      "user:Подключи Threads в Zernio → Connections и нажми «Проверить».",
    );
  if (accounts.length !== 1)
    throw Error(
      "user:Выбери рабочее пространство Zernio с одним активным аккаунтом Threads.",
    );
  const { id, username } = accounts[0];
  return {
    profile: { id, label: "@" + username.replace(/^@/, "") },
    async list() {
      const { data } = await request(
        "posts?platform=threads&accountId=" +
          encodeURIComponent(id) +
          "&status=published",
      );
      return {
        items: data
          .flatMap((p) =>
            (p.platforms || [])
              .filter(
                (a) =>
                  a.platform === "threads" &&
                  a.accountId === id &&
                  a.status === "published",
              )
              .map((a) => [
                (a.customContent || p.content || "Публикация").slice(0, 180),
                /^https:\/\/(www\.)?threads\.(net|com)\//.test(
                  a.platformPostUrl,
                )
                  ? a.platformPostUrl
                  : "https://www.threads.com/@" + encodeURIComponent(username),
              ]),
          )
          .slice(0, 12),
      };
    },
    async publish(d, container, requestKey = crypto.randomUUID()) {
      let post;
      try {
        post = container
          ? await request("posts/" + encodeURIComponent(container))
          : await request("posts", threadBody(id, d), requestKey);
      } catch (error) {
        if (
          error instanceof TypeError ||
          error.name === "TimeoutError" ||
          error.message === "temporary"
        )
          throw Object.assign(Error("temporary"), { retryZernio: true });
        throw error;
      }
      if (!post.id || (container && post.id !== container))
        throw Error("format");
      const leg = post.platforms?.find(
        (a) => a.platform === "threads" && a.accountId === id,
      );
      if (leg?.status === "published") {
        const url = /^https:\/\/(www\.)?threads\.(net|com)\//.test(
          leg.platformPostUrl,
        )
          ? leg.platformPostUrl
          : "";
        return {
          message:
            "Threads · @" +
            username +
            " · опубликовано" +
            (url ? " " + url : ""),
        };
      }
      if (["failed", "cancelled"].includes(leg?.status || post.status))
        throw Error(
          "user:Zernio не опубликовал ветку. Проверь причину в Posts.",
        );
      return { container: post.id };
    },
  };
}
