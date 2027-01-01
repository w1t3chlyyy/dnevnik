import { Api } from "grammy";
import { createHash, randomUUID } from "node:crypto";
import { verifyInitData } from "@/lib/verifyTelegram";
import { supabaseAdmin as db } from "@/lib/supabase";
import { getOAuthClient } from "@/lib/googleDrive";
import { social } from "@/lib/connections";
import { vkVideo } from "@/lib/connections";
import {
  draft,
  telegramTarget,
  publishSocial,
  finishInstagram,
  check,
} from "@/lib/promotion.mjs";
export const maxDuration = 60;
const hash = (d) =>
  createHash("sha256").update(JSON.stringify(d)).digest("hex");
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function youtube(uid) {
  const { data } = await db
    .from("users")
    .select("google_refresh_token")
    .eq("telegram_id", uid)
    .single();
  if (!data?.google_refresh_token) throw Error("missing");
  const auth = getOAuthClient(data);
  const { token } = await auth.getAccessToken();
  const info = await auth.getTokenInfo(token);
  if (!info.scopes.includes("https://www.googleapis.com/auth/youtube.upload"))
    throw Error("missing");
  const headers = { Authorization: "Bearer " + token };
  const channels = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
    { headers, cache: "no-store" },
  ).then((r) => r.json());
  const channel = channels.items?.[0];
  check(
    channel,
    "Выбери Google-аккаунт с каналом YouTube и разреши чтение и загрузку.",
  );
  return {
    profile: {
      id: channel.id,
      label: channel.snippet.title + " · " + channel.id,
    },
    async upload(d) {
      const res = await fetch(
        "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
        {
          method: "POST",
          headers: {
            ...headers,
            "content-type": "application/json",
            "X-Upload-Content-Type": "video/mp4",
          },
          body: JSON.stringify({
            snippet: { title: d.title, description: d.text, categoryId: "22" },
            status: { privacyStatus: d.privacy },
          }),
          redirect: "error",
        },
      );
      const url = res.headers.get("location");
      check(
        res.ok && url && new URL(url).origin === "https://www.googleapis.com",
        "YouTube не открыл загрузку. Проверь квоту и разрешения.",
      );
      return { upload: url };
    },
  };
}
async function channel(uid, k, target) {
  if (k === "youtube") return youtube(uid);
  if (k === "vk") return vkVideo(uid);
  if (k === "telegram") {
    const api = new Api(process.env.TELEGRAM_BOT_TOKEN);
    return { api, profile: await telegramTarget(api, uid, target) };
  }
  return social(uid, k);
}
export async function POST(req) {
  try {
    const init = req.headers.get("x-telegram-init-data");
    const age =
      Date.now() / 1000 - Number(new URLSearchParams(init).get("auth_date"));
    const uid = init && verifyInitData(init)?.id;
    if (!uid || !(age >= 0 && age < 3600))
      return json({ error: "Открой мини-приложение заново в Telegram." }, 401);
    const { op, input, nonce } = await req.json();
    if (
      op === "profile" &&
      ["instagram", "threads", "vk", "youtube"].includes(input.key)
    ) {
      const { profile } = await channel(uid, input.key);
      return json({ profile });
    }
    const d = draft(input);
    const path = "promotion:" + uid;
    async function store(profile, container) {
      const nonce = randomUUID();
      const { error } = await db
        .from("bot_sessions")
        .upsert({
          key: path,
          data: {
            nonce,
            hash: hash(d),
            profile: profile.id,
            until: Date.now() + 600000,
            container,
          },
          updated_at: new Date().toISOString(),
        });
      if (error) throw Error("storage");
      return json({ nonce, profile, processing: !!container });
    }
    if (op === "preview")
      return store((await channel(uid, d.key, d.target)).profile);
    check(
      op === "publish" && typeof nonce === "string" && nonce.length === 36,
      "Нужен предпросмотр.",
    );
    const { data } = await db
      .from("bot_sessions")
      .delete()
      .eq("key", path)
      .eq("data->>nonce", nonce)
      .eq("data->>hash", hash(d))
      .select("data")
      .maybeSingle();
    const saved = data?.data;
    check(
      saved && saved.until > Date.now(),
      "Предпросмотр устарел. Проверь статус и создай новый.",
    );
    const { api, profile, call, upload } = await channel(uid, d.key, d.target);
    check(
      profile.id === saved.profile,
      "Аккаунт изменился. Проверь получателя.",
    );
    if (upload) return json(await upload(d));
    if (api) {
      const id = Number(profile.id);
      const result = d.media
        ? await api[d.image ? "sendPhoto" : "sendVideo"](id, d.media, {
            caption: d.text,
          })
        : await api.sendMessage(id, d.text);
      return json({
        message: "Отправлено в " + profile.label + " · №" + result.message_id,
      });
    }
    const result = saved.container
      ? await finishInstagram(saved.container, profile, call)
      : await publishSocial(d, profile, call);
    if (result.container) return store(profile, result.container);
    return json(result);
  } catch (e) {
    const msg = e.message || "";
    return json(
      {
        error: msg.startsWith("user:")
          ? msg.slice(5)
          : msg === "missing"
            ? "Сначала подключи аккаунт и дай доступ к публикации."
            : msg === "quota"
              ? "Лимит Composio исчерпан."
              : "Сервис не подтвердил действие. Проверь права и статус публикации перед повтором.",
      },
      400,
    );
  }
}
