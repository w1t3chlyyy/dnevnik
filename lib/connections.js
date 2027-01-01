import {threadsWorkspace} from "./threadsWorkspace.mjs";
import { zernio, zernioThreads } from "./zernio.mjs";
import { social as managedSocial } from "./composio.mjs";
import { operation } from "./projectReads.mjs";
import { managedProject } from "./composio.mjs";
import { managed, managedAction, accounts, reads } from "./composio.mjs";
import crypto from "node:crypto";
import { supabaseAdmin as db } from "./supabase";
import { providers } from "./providers";
const redirect = () =>
  new URL(
    "/api/integrations/callback",
    process.env.MINIAPP_URL || "https://dhustle.vercel.app",
  ).href;
function config(k) {
  if (!Object.hasOwn(providers, k)) return null;
  const prefix = k.toUpperCase() + "_OAUTH_";
  const id = process.env[prefix + "ID"],
    secret = process.env[prefix + "SECRET"];
  if (k === "threads" && !(id && secret) && process.env.TELEGRAM_BOT_TOKEN)
    return { ...zernio, secret: mac("zernio-storage") };
  return id && secret ? { ...providers[k], id, secret } : null;
}
const label = (user, k) => "connections:" + user + ":" + k;
function storageKey(user, k) {
  return crypto.hkdfSync(
    "sha256",
    Buffer.from(config(k).secret),
    Buffer.from("dnevnik-oauth-v1"),
    Buffer.from(label(user, k)),
    32,
  );
}
async function save(user, k, token) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", storageKey(user, k), iv);
  const blob = Buffer.concat([
    iv,
    cipher.update(JSON.stringify(token)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
  const { error } = await db.from("bot_sessions").upsert({
    key: label(user, k),
    data: { blob },
    updated_at: new Date().toISOString(),
  });
  if (error) throw Error("storage");
}
async function load(user, k) {
  const { data } = await db
    .from("bot_sessions")
    .select("data")
    .eq("key", label(user, k))
    .maybeSingle();
  if (!data?.data?.blob) return null;
  const b = Buffer.from(data.data.blob, "base64");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    storageKey(user, k),
    b.subarray(0, 12),
  );
  decipher.setAuthTag(b.subarray(-16));
  return JSON.parse(
    Buffer.concat([
      decipher.update(b.subarray(12, -16)),
      decipher.final(),
    ]).toString(),
  );
}
async function directSummary(user) {
  const enabled = Object.keys(providers).filter((k) => config(k));
  if (!enabled.length) return { enabled, connected: [] };
  const { data } = await db
    .from("bot_sessions")
    .select("key")
    .in(
      "key",
      enabled.map((k) => label(user, k)),
    );
  const connected=enabled.filter(k=>data?.some(r=>r.key===label(user,k)));
  const workspace=config("threads")?.zernio && !connected.includes("threads") && threadsWorkspace(user);
  if(workspace && await workspace.get().catch(()=>null))connected.push("threads");
  return {existingThreadsLogin:Boolean(config("threads")?.zernio && !process.env.ZERNIO_FREE_API_KEY),enabled:enabled.filter(k=>!config(k).zernio || connected.includes(k) || workspace),connected};
}
export async function summary(user) {
  const direct = await directSummary(user);
  const extra = Object.keys(reads).filter((k) => managed(k) && !config(k));
  if (!extra.length) return direct;
  const active = await accounts(user).catch(() => null);
  const linked =
    active?.map((a) => a.toolkit.slug).filter((k) => extra.includes(k)) || [];
  return {
    enabled: [...direct.enabled, ...extra],
    connected: [...new Set([...direct.connected, ...linked])],
    managed: extra,
    offline: !active,
  };
}
function mac(value) {
  return crypto
    .createHmac("sha256", process.env.TELEGRAM_BOT_TOKEN)
    .update("apps:" + value)
    .digest("base64url");
}
export async function connect(user, k, existingWorkspace=false) {
  const c = config(k);
  if (c?.zernio && !existingWorkspace) throw Error("threads_setup");
  if (!c) throw Error("missing");
  const payload = [
    user,
    k,
    Date.now(),
    crypto.randomBytes(18).toString("hex"),
  ].join(".");
  const state = payload + "." + mac(payload);
  const params = new URLSearchParams({
    response_type: "code",
    client_id: c.id,
    redirect_uri: c.redirect || redirect(),
    state,
    ...c.extra,
  });
  if (c.scope) params.set("scope", c.scope);
  if (c.pkce) {
    params.set(
      "code_challenge",
      crypto
        .createHash("sha256")
        .update(mac("pkce:" + state))
        .digest("base64url"),
    );
    params.set("code_challenge_method", "S256");
  }
  const { error } = await db.from("bot_sessions").upsert({
    key: "pending:" + label(user, k),
    data: { nonce: mac("pending:" + state) },
    updated_at: new Date().toISOString(),
  });
  if (error) throw Error("storage");
  return c.authorize + "?" + params;
}
async function exchange(c, fields) {
  const headers = {
    Accept: "application/json",
    "Content-Type": c.json
      ? "application/json"
      : "application/x-www-form-urlencoded",
  };
  if (c.vkid || c.zernio) Object.assign(fields, { client_id: c.id });
  else if (c.basic)
    headers.Authorization =
      "Basic " + Buffer.from(c.id + ":" + c.secret).toString("base64");
  else Object.assign(fields, { client_id: c.id, client_secret: c.secret });
  const response = await fetch(c.token, {
    method: "POST",
    headers,
    body: c.json ? JSON.stringify(fields) : new URLSearchParams(fields),
    signal: AbortSignal.timeout(8500),
    redirect: "error",
  });
  let t = await response.json();
  if (c.threads && t.access_token) {
    const params = new URLSearchParams({
      grant_type: "th_exchange_token",
      client_secret: c.secret,
      access_token: t.access_token,
    });
    t = await fetch("https://graph.threads.net/access_token?" + params, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    }).then((r) => r.json());
  }
  if (!response.ok || !t.access_token) throw Error("grant");
  return {
    access: t.access_token,
    ...(c.vkid ? { device: fields.device_id } : {}),
    refresh: t.refresh_token || fields.refresh_token,
    until: t.expires_in ? Date.now() + Number(t.expires_in) * 1000 : 0,
  };
}
export async function finish(state, code, device, issuer) {
  if (!code || !state || state.length > 256) throw Error("invalid");
  const [user, k, time, nonce, sig] = state.split(".");
  const c = config(k);
  if (
    !c ||
    (c.zernio && issuer !== "https://zernio.com") ||
    !/^\d+$/.test(user) ||
    !/^\d{13}$/.test(time) ||
    Date.now() - Number(time) > 600000 ||
    Number(time) > Date.now() ||
    mac([user, k, time, nonce].join(".")) !== sig
  )
    throw Error("invalid");
  const { data } = await db
    .from("bot_sessions")
    .delete()
    .eq("key", "pending:" + label(user, k))
    .eq("data->>nonce", mac("pending:" + state))
    .select("key")
    .maybeSingle();
  if (!data) throw Error("expired");
  const fields = {
    code,
    grant_type: "authorization_code",
    redirect_uri: c.redirect || redirect(),
  };
  if (c.vkid) Object.assign(fields, { device_id: device, state });
  if (c.pkce) fields.code_verifier = mac("pkce:" + state);
  const token=await exchange(c,fields);
  if(c.zernio) {
    const linked=await zernioThreads(token.access);
    await save(user,k,{...token,accountId:linked.profile.id});
    return linked.profile.label;
  }
  await save(user, k, token);
}
export async function action(user, k, op, metrics=false) {
  if (!config(k) && managed(k)) return managedAction(user, k, op, metrics);
  const c = config(k);
  if (!c) throw Error("configuration");
  if(op==="link-existing-threads"){
    if(k!=="threads" || !c.zernio || process.env.ZERNIO_FREE_API_KEY)throw Error("configuration");
    return {url:await connect(user,k,true)};
  }
  if(c.zernio && process.env.ZERNIO_FREE_API_KEY && !await load(user,k)){
    const workspace=threadsWorkspace(user);
    if(op==="connect")return workspace.connect();
    if(op==="disconnect")return workspace.disconnect();
    if(op==="list"){
      const account=await workspace.get();
      if(!account)throw Error("missing");
      return account.list();
    }
  }
  if (op === "connect") return { url: await connect(user, k) };
  if (op === "disconnect") {
    const { error } = await db
      .from("bot_sessions")
      .delete()
      .in("key", [label(user, k), "pending:" + label(user, k)]);
    if (error) throw Error("storage");
    return { ok: true };
  }
  if (op !== "list") throw Error("operation");
  const t = await accessToken(user, k, c);
  if (c.zernio) return (await personalThreads(t)).list();
  const res = await fetch(c.api, {
    method: c.post ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + t.access,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...c.headers,
    },
    body: c.post ? JSON.stringify(c.post) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(7500),
  });
  if (!res.ok) throw Error("request");
  const items = c
    .map(await res.json())
    .filter(
      ([name, url]) =>
        typeof name === "string" &&
        typeof url === "string" &&
        url.startsWith("https://"),
    );
  return { items };
}

async function personalThreads(token){
  const linked=await zernioThreads(token.access);
  if(token.accountId && linked.profile.id!==token.accountId)throw Error("user:Профиль Threads изменился. Подключи его заново.");
  return linked;
}
async function accessToken(user, k, c) {
  let t = await load(user, k);
  if (!t) throw Error("missing");
  if (c.threads && t.until && t.until < Date.now() + 86400000) {
    const params = new URLSearchParams({
      grant_type: "th_refresh_token",
      access_token: t.access,
    });
    const next = await fetch(
      "https://graph.threads.net/refresh_access_token?" + params,
      {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(9000),
      },
    ).then((r) => r.json());
    if (!next.access_token) throw Error("missing");
    t = {
      access: next.access_token,
      until: Date.now() + next.expires_in * 1000,
    };
    await save(user, k, t);
  }
  if (t.until && t.until < Date.now() + 30000 && t.refresh) {
    const accountId=t.accountId;
    t = await exchange(c, {
      grant_type: "refresh_token",
      refresh_token: t.refresh,
      ...(c.vkid ? { device_id: t.device, state: crypto.randomUUID() } : {}),
    });
    if(c.zernio && accountId)t.accountId=accountId;
    await save(user, k, t);
  }
  return t;
}
export async function projectRead(uid, k, input) {
  const c = config(k);
  if (!c) return managedProject(uid, k, input);
  const url = operation(k, input)[2];
  const t = await accessToken(uid, k, c);
  const res = await fetch(url, {
    headers: { Authorization: "Bearer " + t.access },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok)
    throw Error(
      res.status === 429
        ? "quota"
        : res.status === 403
          ? "permission"
          : "request",
    );
  return res.json();
}

export async function vkVideo(uid) {
  const c = config("vk");
  if (!c)
    throw Error(
      "user:Для VK ID нужны VK_OAUTH_ID и VK_OAUTH_SECRET на сервере.",
    );
  const token = await accessToken(uid, "vk", c);
  async function method(name, args = {}) {
    const res = await fetch("https://api.vk.com/method/" + name, {
      method: "POST",
      body: new URLSearchParams({
        ...args,
        v: "5.199",
        access_token: token.access,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json();
    if (!data.response)
      throw Error(
        "user:VK не подтвердил доступ. Проверь право video для приложения VK ID.",
      );
    return data.response;
  }
  const [user] = await method("users.get");
  return {
    profile: {
      id: String(user.id),
      label: user.first_name + " " + user.last_name + " · id" + user.id,
    },
    async upload(d) {
      const result = await method("video.save", {
        name: d.title,
        description: d.text,
        privacy_view: d.privacy === "public" ? "all" : "only_me",
      });
      const url = new URL(result.upload_url);
      if (
        url.protocol !== "https:" ||
        !/(^|\.)(vk\.com|vkvideo\.ru|userapi\.com|vkuserlive\.net|vkuseraudio\.net|vk-cdn\.net)$/.test(
          url.hostname,
        )
      )
        throw Error("upload");
      return { upload: url.href };
    },
  };
}

export async function social(uid, k, metrics=false) {
  if (k !== "threads") return managedSocial(uid, k, metrics);
  const c = config(k);
  if (!c)
    throw Error("user:Для Threads нужно настроить OAuth-приложение Meta.");
  if(c.zernio && process.env.ZERNIO_FREE_API_KEY && !await load(uid,k))
    return threadsWorkspace(uid).publishChannel();
  const token = await accessToken(uid, k, c);
  if (c.zernio) return personalThreads(token);
  async function graph(path, body) {
    const res = await fetch("https://graph.threads.net/v1.0/" + path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token.access },
      body: body ? new URLSearchParams(body) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw Error("threads");
    return res.json();
  }
  const p = await graph("me?fields=id,username");
  if (!p.username || !p.id) throw Error("profile");
  return {
    profile: { id: String(p.id), label: "@" + p.username },
    async call(slug, params) {
      const { reply_source, ...fields } = params;
      const container = await graph(p.id + "/threads", fields);
      if (!container.id) throw Error("container");
      for (let i = 0; i < 10; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const { status } = await graph(container.id + "?fields=status");
        if (status === "FINISHED")
          return graph(p.id + "/threads_publish", {
            creation_id: container.id,
          });
        if (status !== "IN_PROGRESS") break;
      }
      throw Error("processing");
    },
  };
}
