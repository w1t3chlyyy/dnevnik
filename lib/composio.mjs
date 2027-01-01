import { unbox } from "./promotion.mjs";
import { tools, operation, unwrap } from "./projectReads.mjs";
import { createHmac } from "node:crypto";
import { services } from "./catalog.mjs";

// Only these read actions are callable. No tool names or parameters from the model.
export const reads = {
  github: [
    "GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER",
    { per_page: 12, sort: "updated" },
  ],
  notion: ["NOTION_SEARCH_NOTION_PAGE", {}],
  slack: ["SLACK_LIST_ALL_CHANNELS", {}],
  trello: ["TRELLO_GET_MEMBERS_BOARDS_BY_ID_MEMBER", { idMember: "me" }],
  todoist: ["TODOIST_GET_ALL_TASKS", {}],
  zoom: ["ZOOM_LIST_MEETINGS", { user_id: "me" }],
  gitlab: ["GITLAB_GET_PROJECTS", { membership: true }],
  figma: ["FIGMA_GET_CURRENT_USER", {}],
  miro: ["MIRO_GET_BOARDS2", {}],
  canva: ["CANVA_LIST_USER_DESIGNS", {}],
  dropbox: ["DROPBOX_LIST_FILES_IN_FOLDER", { path: "" }],
  instagram: [
    "INSTAGRAM_GET_IG_USER_MEDIA",
    { ig_user_id: "me", fields: "id,caption,permalink,timestamp" },
  ],
};
export function managed(k) {
  return Boolean(
    process.env.COMPOSIO_API_KEY?.trim() && Object.hasOwn(reads, k),
  );
}
function identity(uid) {
  if (!/^[1-9]\d*$/.test(String(uid))) throw Error("identity");
  return (
    "dn_" +
    createHmac("sha256", process.env.TELEGRAM_BOT_TOKEN)
      .update("composio:" + uid)
      .digest("hex")
      .slice(0, 32)
  );
}
async function api(path, body, method = body ? "POST" : "GET") {
  const res = await fetch("https://backend.composio.dev/api/v3.1/" + path, {
    method,
    headers: {
      "x-api-key": process.env.COMPOSIO_API_KEY.trim(),
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(9500),
  });
  if (!res.ok) {
    console.warn("Composio HTTP", method, path.split("/")[0], res.status);
    throw Error(res.status === 429 ? "quota" : "provider");
  }
  return res.status === 204 ? {} : res.json();
}
export async function accounts(uid) {
  const owner = identity(uid);
  const data = await api(
    "connected_accounts?user_ids=" +
      owner +
      "&statuses=ACTIVE&account_type=PRIVATE&limit=100",
  );
  if (!Array.isArray(data.items)) throw Error("provider");
  return data.items.filter(
    (a) =>
      a.user_id === owner &&
      a.status === "ACTIVE" &&
      a.account_type !== "SHARED" &&
      !a.is_disabled &&
      managed(a.toolkit?.slug) &&
      a.id,
  );
}
const base = "tool_router/session";
async function session(user_id, keys, account, slug) {
  const s = await api(base, {
    user_id,
    instant: false,
    toolkits: { enable: keys },
    workbench: { enable: false },
    tools: Object.fromEntries(
      keys.map((k) => [k, { enable: [slug || reads[k][0]] }]),
    ),
    ...(account
      ? {
          connected_accounts: { [keys[0]]: [account] },
          manage_connections: { enable: false },
        }
      : {}),
  });
  if (!s.session_id) throw Error("session");
  return base + "/" + encodeURIComponent(s.session_id);
}
export async function probe() {
  const keys = Object.keys(reads);
  const id = await session("dnevnik_healthcheck", keys);
  const data = await api(id + "/toolkits?limit=50");
  const available = data.items?.map((t) => t.slug) || [];
  const listed = await api(
    "connected_accounts?user_ids=dnevnik_healthcheck&statuses=ACTIVE&account_type=PRIVATE&limit=100",
  );
  // An unauthenticated session exposes metadata tools, not a provider catalogue.
  const slugs = keys
    .flatMap((k) => [
      reads[k][0],
      ...(tools[k] || []),
      ...(socialTools[k] || []),
    ])
    .join(",");
  const definitions = await api(
    "tools?tool_slugs=" + encodeURIComponent(slugs) + "&limit=50",
  );
  const actions = new Set(definitions.items.map((t) => t.slug));
  return {
    session: true,
    accounts: Array.isArray(listed.items),
    toolkits: keys.filter((k) => available.includes(k)),
    missing: slugs.split(",").filter((slug) => !actions.has(slug)),
    noAuth: keys.filter(
      (k) =>
        !data.items.some(
          (t) => t.slug === k && t.composio_managed_auth_schemes?.length,
        ),
    ),
  };
}
export async function managedAction(uid, k, op, metrics = false) {
  if (!managed(k)) throw Error("configuration");
  const owner = identity(uid);
  if (op === "connect") {
    const id = await session(owner, [k]);
    const link = await api(id + "/link", { toolkit: k });
    const url = new URL(link.redirect_url);
    if (url.protocol !== "https:" || !/(^|\.)composio\.dev$/.test(url.hostname))
      throw Error("link");
    return { url: url.href };
  }
  const matches = (await accounts(uid)).filter((a) => a.toolkit.slug === k);
  if (op === "disconnect") {
    for (const a of matches) {
      const deleted = await api(
        "connected_accounts/" + encodeURIComponent(a.id),
        undefined,
        "DELETE",
      );
      if (!deleted.success) throw Error("disconnect");
    }
    return { ok: true };
  }
  if (op !== "list" || !matches.length) throw Error("missing");
  return {
    items: itemsFor(
      k,
      await (metrics && k === "instagram"
        ? execute(owner, k, matches[0].id, [
            reads[k][0],
            {
              ig_user_id: "me",
              fields:
                "id,caption,permalink,timestamp,like_count,comments_count",
            },
          ]).catch(() => execute(owner, k, matches[0].id, reads[k]))
        : execute(owner, k, matches[0].id, reads[k])),
      metrics,
    ),
  };
}
export async function managedProject(uid, k, input) {
  if (!managed(k)) throw Error("configuration");
  const matches = (await accounts(uid)).filter((a) => a.toolkit.slug === k);
  if (!matches.length) throw Error("missing");
  return unwrap(
    await execute(identity(uid), k, matches[0].id, operation(k, input)),
  );
}
async function execute(owner, k, account, [tool_slug, args]) {
  const id = await session(owner, [k], account, tool_slug);
  const result = await api(id + "/execute", {
    tool_slug,
    arguments: args,
    enable_auto_workbench_offload: false,
  });
  if (
    result.result_type !== "completed" ||
    result.error ||
    result.data?.successful === false
  )
    throw Error("execution");
  return result.data;
}
export function itemsFor(k, data, metrics = false) {
  let rows;
  for (let i = 0; i < 5 && data != null; i++) {
    if (typeof data === "string") {
      data = JSON.parse(data);
      continue;
    }
    if (Array.isArray(data)) {
      rows = data;
      break;
    }
    if (k === "figma" && data.handle) {
      rows = [data];
      break;
    }
    rows = [
      "items",
      "results",
      "channels",
      "repositories",
      "posts",
      "boards",
      "meetings",
      "entries",
      "tasks",
      "projects",
      "designs",
      "files",
      "response_data",
      "data",
    ]
      .map((x) => data[x])
      .find(Array.isArray);
    if (rows) break;
    data = data.data ?? data.response_data ?? data.response ?? data.result;
  }
  if (!rows) throw Error("format");
  return rows.slice(0, 12).map((r) => {
    const title =
      r.full_name ||
      r.path_with_namespace ||
      r.name ||
      r.topic ||
      r.handle ||
      r.content ||
      r.caption ||
      r.text ||
      (typeof r.title === "string" ? r.title : r.title?.[0]?.plain_text) ||
      Object.values(r.properties || {}).find((p) => p?.type === "title")
        ?.title?.[0]?.plain_text;
    const url =
      r.html_url ||
      r.web_url ||
      r.permalink ||
      r.viewLink ||
      r.urls?.view_url ||
      r.url;
    return [
      String(title || services[k][0] + " · " + (r.id || "Без названия")).slice(
        0,
        180,
      ),
      typeof url === "string" && /^https:\/\//.test(url) && url.length < 800
        ? url
        : services[k][3],
      ...(metrics
        ? [
            {
              likes: r.like_count,
              comments: r.comments_count,
              created: r.created_at,
              updated: r.updated_at || r.last_activity_at,
              date: r.timestamp || r.start_time || r.due?.date,
              stars: r.stargazers_count ?? r.star_count,
              forks: r.forks_count,
              issues: r.open_issues_count,
              private: r.private,
            },
          ]
        : []),
    ];
  });
}

const socialTools = {
  instagram: [
    "INSTAGRAM_GET_USER_INFO",
    "INSTAGRAM_POST_IG_USER_MEDIA",
    "INSTAGRAM_GET_POST_STATUS",
    "INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH",
  ],
};
export async function social(uid, key, metrics = false) {
  if (!Object.hasOwn(socialTools, key) || !managed(key)) throw Error("missing");
  const matches = (await accounts(uid)).filter((a) => a.toolkit.slug === key);
  if (!matches.length) throw Error("missing");
  const account = matches[0].id;
  const call = async (slug, args) => {
    if (!socialTools[key].includes(slug)) throw Error("operation");
    return unbox(await execute(identity(uid), key, account, [slug, args]));
  };
  const detailed =
    metrics &&
    (await call("INSTAGRAM_GET_USER_INFO", {
      ig_user_id: "me",
      fields: "id,username,name,followers_count,follows_count,media_count",
    }).catch(() => null));
  const p = detailed?.username
    ? detailed
    : await call("INSTAGRAM_GET_USER_INFO", {
        ig_user_id: "me",
        fields: "id,username,name",
      });
  if (!p.username || !p.id) throw Error("profile");
  return {
    call,
    profile: {
      id: String(p.id),
      ...(metrics
        ? {
            metrics: {
              followers: p.followers_count,
              following: p.follows_count,
              posts: p.media_count,
            },
          }
        : {}),
      label: "@" + p.username + (p.name ? " · " + p.name : ""),
    },
  };
}
