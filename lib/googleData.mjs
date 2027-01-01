import { google as api } from "googleapis";
import { apps, scopesFor } from "./googleApps.mjs";

export async function grantedApps(auth, includeUpload = false) {
  const { token } = await auth.getAccessToken();
  const info = await auth.getTokenInfo(token);
  const keys = Object.keys(apps);
  if (includeUpload) keys.push("youtubeUpload");
  return keys.filter((k) => info.scopes.includes(scopesFor([k])[0]));
}

export async function googleData(
  auth,
  key,
  create = false,
  body = {},
  google = api,
) {
  if (!Object.hasOwn(apps, key)) throw Error("Unknown Google app");
  const kind = apps[key][3];
  const drive = google.drive({ version: "v3", auth });
  if (create) {
    if (!kind || typeof body.title !== "string" || !body.title.trim())
      return { error: "Введите название." };
    const { data } = await drive.files.create({
      requestBody: {
        name: body.title.trim().slice(0, 120),
        mimeType: "application/vnd.google-apps." + kind,
      },
      fields: "name,webViewLink",
    });
    return { items: [[data.name, data.webViewLink]] };
  }
  let items = [];
  if (kind || key === "drive") {
    const { data } = await drive.files.list({
      q:
        "trashed=false" +
        (kind
          ? " and mimeType='application/vnd.google-apps." + kind + "'"
          : ""),
      orderBy: "modifiedTime desc",
      pageSize: 10,
      fields: "files(name,webViewLink,modifiedTime,size)",
    });
    items = (data.files || []).map((f) => [
      f.name,
      f.webViewLink,
      ...(body.metrics
        ? [{ updated: f.modifiedTime, size: Number(f.size) }]
        : []),
    ]);
  } else if (key === "gmail") {
    const { data } = await google
      .gmail({ version: "v1", auth })
      .users.labels.get({
        userId: "me",
        id: "INBOX",
        fields: "messagesUnread",
      });
    items = [
      [
        "Непрочитанных во входящих · " + (data.messagesUnread ?? 0),
        "https://mail.google.com/",
        ...(body.metrics ? [{ unread: data.messagesUnread ?? 0 }] : []),
      ],
    ];
  } else if (key === "calendar") {
    const { data } = await google
      .calendar({ version: "v3", auth })
      .events.list({
        calendarId: "primary",
        singleEvents: true,
        orderBy: "startTime",
        timeMin: new Date().toISOString(),
        maxResults: 10,
        fields: "items(summary,start,htmlLink)",
      });
    items = (data.items || []).map((e) => [
      (e.start.date ||
        new Date(e.start.dateTime).toLocaleString("ru", {
          timeZone: "Europe/Moscow",
        }) + " МСК") +
        " · " +
        (e.summary || "Событие"),
      e.htmlLink,
      ...(body.metrics ? [{ date: e.start.date || e.start.dateTime }] : []),
    ]);
  } else if (key === "tasks") {
    const { data } = await google.tasks({ version: "v1", auth }).tasks.list({
      tasklist: "@default",
      showCompleted: false,
      maxResults: 15,
      fields: "items(title,webViewLink)",
    });
    items = (data.items || []).map((t) => [
      t.title,
      t.webViewLink || "https://tasks.google.com/",
    ]);
  } else if (key === "contacts") {
    const { data } = await google
      .people({ version: "v1", auth })
      .people.connections.list({
        resourceName: "people/me",
        personFields: "names",
        pageSize: 20,
      });
    items = (data.connections || [])
      .filter((p) => p.names?.length)
      .map((p) => [
        p.names[0].displayName,
        "https://contacts.google.com/person/" + p.resourceName.split("/").pop(),
      ]);
  } else if (key === "youtube") {
    const yt = google.youtube({ version: "v3", auth });
    const channel = body.diagnostic
      ? yt.channels
          .list(
            {
              mine: true,
              part: ["snippet"],
              fields: "items(snippet(title))",
            },
            { timeout: 7500 },
          )
          .then(({ data }) => data.items?.[0]?.snippet?.title || null)
          .catch(() => null)
      : null;
    const { data } = await yt.playlists.list(
      {
        mine: true,
        part: ["snippet", "contentDetails"],
        maxResults: 50,
        fields:
          "nextPageToken,pageInfo(totalResults),items(id,snippet(title),contentDetails(itemCount))",
        ...(body.pageToken ? { pageToken: body.pageToken } : {}),
      },
      { timeout: 10000 },
    );
    return {
      items: (data.items || []).map((p) => [
        p.snippet.title +
          (p.contentDetails
            ? " · " + p.contentDetails.itemCount + " видео"
            : ""),
        "https://www.youtube.com/playlist?list=" + encodeURIComponent(p.id),
        ...(body.metrics ? [{ videos: p.contentDetails?.itemCount }] : []),
      ]),
      ...(body.diagnostic ? { channel: await channel } : {}),
      total: data.pageInfo?.totalResults,
      next: data.nextPageToken,
    };
  }
  return { items };
}

export function googleFailure(e) {
  const reason =
    e.errors?.[0]?.reason || e.response?.data?.error?.errors?.[0]?.reason;
  if (reason === "youtubeSignupRequired")
    return "У выбранного аккаунта нет канала YouTube. Выбери аккаунт с каналом.";
  if (reason === "accessNotConfigured")
    return "API сервиса отключён в Google Cloud.";
  if (
    ["quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded"].includes(
      reason,
    ) ||
    e.code === 429
  )
    return "Google временно ограничил запросы. Попробуй позже.";
  if (e.code === 401 || e.response?.data?.error === "invalid_grant")
    return "Доступ Google истёк. Подключи аккаунт заново.";
  if (e.code === 403 || e.response?.status === 403)
    return "Google отклонил запрос. Проверь разрешение для этого сервиса и выбранный аккаунт.";
  return "Не удалось получить данные Google. Попробуй ещё раз позже.";
}
