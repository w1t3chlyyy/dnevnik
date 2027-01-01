import { backgroundChannel } from "./promotionChannel";
import { supabaseAdmin as db } from "./supabase";
import { getOAuthClient } from "./googleDrive";
import { vkVideo } from "./connections";
import { check, youtubeStatus } from "./promotion.mjs";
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
            status: youtubeStatus(d),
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
export async function channel(uid, k, target) {
  if (k === "youtube") return youtube(uid);
  if (k === "vk") return vkVideo(uid);
  return backgroundChannel(uid, k, target);
}
