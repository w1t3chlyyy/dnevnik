import { channel } from "@/lib/publishChannel";
import { createHash, randomUUID } from "node:crypto";
import { verifyInitData } from "@/lib/verifyTelegram";
import { supabaseAdmin as db } from "@/lib/supabase";



import {
  draft,
  scheduledTime,

  deliver,
  check,
} from "@/lib/promotion.mjs";
export const maxDuration = 60;
const hash = (d) =>
  createHash("sha256").update(JSON.stringify(d)).digest("hex");
const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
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
    const queue = () => db.from("promotion_queue");
    if (op === "queue") {
      const { data, error } = await queue()
        .select("id,platform,scheduled_at,destination,status,result")
        .eq("owner_id", uid)
        .order("scheduled_at", { ascending: false })
        .limit(100);
      check(!error, "Не удалось загрузить очередь.");
      return json({ jobs: data });
    }
    if (op === "cancel") {
      const { data } = await queue()
        .update({
          status: "cancelled",
          payload: null,
          ticket: null,
          updated_at: new Date().toISOString(),
        })
        .eq("owner_id", uid)
        .eq("id", input.id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();
      check(data, "Отмена недоступна. Обнови очередь.");
      return json({ message: "Отменено" });
    }
    const d = { ...draft(input), publishAt: scheduledTime(input) };
    const path = "promotion:" + uid;
    async function store(profile, container) {
      const nonce = randomUUID();
      const { error } = await db.from("bot_sessions").upsert({
        key: path,
        data: {
          nonce,
          hash: hash(d),
          profile: profile.id,
          destination: profile.label,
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
    if (d.publishAt && d.key !== "youtube") {
      const { error } = await queue().insert({
        owner_id: uid,
        platform: d.key,
        destination: saved.destination,
        profile_id: saved.profile,
        payload: d,
        scheduled_at: d.publishAt,
        due_at: d.publishAt,
      });
      check(!error, "Очередь недоступна. Проверь список перед повтором.");
      return json({ message: "Добавлено в очередь" });
    }
    const result = await deliver(
      uid,
      d,
      saved.profile,
      saved.container,
      channel,
      nonce,
    );
    if (result.container)
      return store(
        { id: saved.profile, label: saved.destination },
        result.container,
      );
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
