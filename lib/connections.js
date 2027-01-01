import { operation } from "./projectReads.mjs";
import { managedProject } from "./composio.mjs";
import { managed, managedAction, accounts, reads } from "./composio.mjs";
import crypto from "node:crypto";
import { supabaseAdmin as db } from "./supabase";
import { providers } from "./providers";
const redirect = () =>
  new URL(
    "/api/integrations/callback",
    process.env.MINIAPP_URL || "https://dnevnik-nine.vercel.app",
  ).href;
function config(k) {
  if (!Object.hasOwn(providers, k)) return null;
  const prefix = k.toUpperCase() + "_OAUTH_";
  const id = process.env[prefix + "ID"],
    secret = process.env[prefix + "SECRET"];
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
  return {
    enabled,
    connected: enabled.filter((k) =>
      data?.some((r) => r.key === label(user, k)),
    ),
  };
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
export async function connect(user, k) {
  const c = config(k);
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
    redirect_uri: redirect(),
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
  if (c.basic)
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
  const t = await response.json();
  if (!response.ok || !t.access_token) throw Error("grant");
  return {
    access: t.access_token,
    refresh: t.refresh_token || fields.refresh_token,
    until: t.expires_in ? Date.now() + Number(t.expires_in) * 1000 : 0,
  };
}
export async function finish(state, code) {
  if (!code || !state || state.length > 256) throw Error("invalid");
  const [user, k, time, nonce, sig] = state.split(".");
  const c = config(k);
  if (
    !c ||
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
    redirect_uri: redirect(),
  };
  if (c.pkce) fields.code_verifier = mac("pkce:" + state);
  await save(user, k, await exchange(c, fields));
}
export async function action(user, k, op) {
  if (!config(k) && managed(k)) return managedAction(user, k, op);
  const c = config(k);
  if (!c) throw Error("configuration");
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

async function accessToken(user, k, c) {
  let t = await load(user, k);
  if (!t) throw Error("missing");
  if (t.until && t.until < Date.now() + 30000 && t.refresh) {
    t = await exchange(c, {
      grant_type: "refresh_token",
      refresh_token: t.refresh,
    });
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
