import { google } from "googleapis";
import { panelUser, unauthorized } from "@/lib/panelAuth";
import { getOAuthClient } from "@/lib/googleDrive";
import { apps, scopesFor } from "@/lib/googleApps.mjs";
const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function handle(req, create) {
  const user = await panelUser(req);
  if (!user) return unauthorized();
  if (!user.google_refresh_token) return reply({ connected: false });
  const auth = getOAuthClient(user);
  const body = create ? await req.json() : {};
  const key = create ? body.app : new URL(req.url).searchParams.get("app");
  try {
    if (!key && !create) {
      const { token } = await auth.getAccessToken();
      const info = await auth.getTokenInfo(token);
      return reply({
        connected: true,
        granted: Object.keys(apps).filter((k) =>
          info.scopes.includes(scopesFor([k])[0]),
        ),
      });
    }
    if (!Object.hasOwn(apps, key))
      return reply({ error: "Неизвестное приложение" }, 400);
    const kind = apps[key][3];
    const drive = google.drive({ version: "v3", auth });
    if (create) {
      if (!kind || typeof body.title !== "string" || !body.title.trim())
        return reply({ error: "Введите название." }, 400);
      const { data } = await drive.files.create({
        requestBody: {
          name: body.title.trim().slice(0, 120),
          mimeType: "application/vnd.google-apps." + kind,
        },
        fields: "name,webViewLink",
      });
      return reply({ items: [[data.name, data.webViewLink]] });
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
        fields: "files(name,webViewLink)",
      });
      items = (data.files || []).map((f) => [f.name, f.webViewLink]);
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
      ]);
    } else if (key === "tasks") {
      const { data } = await google
        .tasks({ version: "v1", auth })
        .tasks.list({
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
          "https://contacts.google.com/person/" +
            p.resourceName.split("/").pop(),
        ]);
    } else if (key === "youtube") {
      const { data } = await google
        .youtube({ version: "v3", auth })
        .playlists.list({ mine: true, part: ["snippet"], maxResults: 15 });
      items = (data.items || []).map((p) => [
        p.snippet.title,
        "https://www.youtube.com/playlist?list=" + encodeURIComponent(p.id),
      ]);
    }
    return reply({ items });
  } catch (e) {
    const disabled = e.errors?.some((x) => x.reason === "accessNotConfigured");
    return reply(
      {
        error: disabled
          ? "Этот API нужно включить в Google Cloud."
          : e.code === 403
            ? "Проверьте разрешение и доступность API в Google Cloud."
            : "Не удалось получить данные. Подключите Google заново.",
      },
      502,
    );
  }
}
export const GET = (req) => handle(req, false);
export const POST = (req) => handle(req, true);
