// OAuth clients. Only configured providers appear as connectable.
export const providers = {
  threads: {
    authorize: "https://threads.net/oauth/authorize",
    token: "https://graph.threads.net/oauth/access_token",
    threads: true,
    scope: "threads_basic,threads_content_publish",
    api: "https://graph.threads.net/v1.0/me/threads?fields=id,text,permalink&limit=12",
    map: (r) => r.data.map((p) => [p.text || p.id, p.permalink]),
  },
  vk: {
    authorize: "https://id.vk.com/authorize",
    token: "https://id.vk.com/oauth2/auth",
    scope: "video",
    pkce: true,
    vkid: true,
    api: "https://api.vk.com/method/users.get?v=5.199",
    map: (d) =>
      d.response.map((u) => [
        u.first_name + " " + u.last_name,
        "https://vk.com/id" + u.id,
      ]),
  },
  github: {
    authorize: "https://github.com/login/oauth/authorize",
    token: "https://github.com/login/oauth/access_token",
    scope: "read:user",
    api: "https://api.github.com/user/repos?sort=updated&per_page=12",
    map: (d) => d.map((r) => [r.full_name, r.html_url]),
  },
  notion: {
    authorize: "https://api.notion.com/v1/oauth/authorize",
    token: "https://api.notion.com/v1/oauth/token",
    extra: { owner: "user" },
    basic: true,
    json: true,
    api: "https://api.notion.com/v1/search",
    post: { page_size: 12 },
    headers: { "Notion-Version": "2022-06-28" },
    map: (d) =>
      d.results.map((p) => [
        p.title?.[0]?.plain_text ||
          Object.values(p.properties || {}).find((f) => f.type === "title")
            ?.title?.[0]?.plain_text ||
          "Страница",
        p.url,
      ]),
  },
  slack: {
    authorize: "https://slack.com/oauth/v2/authorize",
    token: "https://slack.com/api/oauth.v2.access",
    scope: "channels:read",
    api: "https://slack.com/api/conversations.list?types=public_channel&limit=20",
    map: (d) =>
      d.channels.map((c) => [
        "#" + c.name,
        "https://slack.com/app_redirect?channel=" + c.id,
      ]),
  },
  zoom: {
    authorize: "https://zoom.us/oauth/authorize",
    token: "https://zoom.us/oauth/token",
    basic: true,
    api: "https://api.zoom.us/v2/users/me/meetings?type=upcoming",
    map: (d) => d.meetings.map((m) => [m.topic, m.join_url]),
  },
  miro: {
    authorize: "https://miro.com/oauth/authorize",
    token: "https://api.miro.com/v1/oauth/token",
    api: "https://api.miro.com/v2/boards?limit=12",
    map: (d) => d.data.map((b) => [b.name, b.viewLink]),
  },
  figma: {
    authorize: "https://www.figma.com/oauth",
    token: "https://api.figma.com/v1/oauth/token",
    basic: true,
    scope: "current_user:read file_content:read",
    api: "https://api.figma.com/v1/me",
    map: (d) => [[d.handle, "https://www.figma.com/files/"]],
  },
  canva: {
    authorize: "https://www.canva.com/api/oauth/authorize",
    token: "https://api.canva.com/rest/v1/oauth/token",
    basic: true,
    pkce: true,
    scope: "design:meta:read",
    api: "https://api.canva.com/rest/v1/designs",
    map: (d) => d.items.map((i) => [i.title || "Дизайн", i.urls.view_url]),
  },
  gitlab: {
    authorize: "https://gitlab.com/oauth/authorize",
    token: "https://gitlab.com/oauth/token",
    scope: "read_api",
    api: "https://gitlab.com/api/v4/projects?membership=true&per_page=12",
    map: (d) => d.map((r) => [r.path_with_namespace, r.web_url]),
  },
  todoist: {
    authorize: "https://todoist.com/oauth/authorize",
    token: "https://todoist.com/oauth/access_token",
    scope: "data:read",
    api: "https://api.todoist.com/api/v1/tasks",
    map: (d) =>
      d.results
        .slice(0, 12)
        .map((t) => [t.content, "https://app.todoist.com/app/task/" + t.id]),
  },
  dropbox: {
    authorize: "https://www.dropbox.com/oauth2/authorize",
    token: "https://api.dropboxapi.com/oauth2/token",
    extra: { token_access_type: "offline" },
    scope: "files.metadata.read",
    api: "https://api.dropboxapi.com/2/files/list_folder",
    post: { path: "", limit: 12 },
    map: (d) =>
      d.entries.map((f) => [
        f.name,
        "https://www.dropbox.com/home" +
          f.path_display.split("/").map(encodeURIComponent).join("/"),
      ]),
  },
};
