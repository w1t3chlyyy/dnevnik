import { supabaseAdmin as db } from "@/lib/supabase";
import { names } from "@/lib/promotion.mjs";
import { sendJob } from "@/lib/videoDelivery";
import { Api } from "grammy";
export const maxDuration = 60;
export async function POST(req) {
  const { id, ticket } = (await req.json().catch(() => ({}))) || {};
  if (
    ![id, ticket].every(
      (v) => typeof v === "string" && /^[a-f0-9-]{36}$/.test(v),
    )
  )
    return new Response(null, { status: 403 });
  const queue = () => db.from("promotion_queue");
  const { data: job } = await queue()
    .update({
      status: "running",
      ticket: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("ticket", ticket)
    .eq("status", "pending")
    .lte("scheduled_at", new Date().toISOString())
    .select("*")
    .maybeSingle();
  if (!job) return new Response(null, { status: 403 });
  let patch;
  try {
    const result = await sendJob(job);
    patch = result.container
      ? {
          status: "pending",
          container: result.container,
          due_at: new Date(Date.now() + 15000).toISOString(),
        }
      : { status: "published", payload: null, result: result.message };
  } catch (e) {
    if (
      job.platform === "threads" &&
      e.retryZernio &&
      Date.now() - Date.parse(job.scheduled_at) < 5 * 60000
    ) {
      patch = {
        status: "pending",
        due_at: new Date(Date.now() + 45000).toISOString(),
      };
    } else {
      const known = e.message?.startsWith("user:");
      patch = {
        status: known ? "failed" : "unknown",
        payload: null,
        result: known
          ? e.message.slice(5)
          : "Нет подтверждения. Проверь профиль перед повтором.",
      };
    }
  }
  const { error } = await queue()
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "running");
  if (!error && job.chat_source && patch.status !== "pending") {
    await new Api(process.env.TELEGRAM_BOT_TOKEN)
      .sendMessage(
        Number(job.owner_id),
        names[job.platform] + " · " + job.destination + "\n" + patch.result,
        {
          reply_parameters: {
            message_id: Number(job.chat_source),
            allow_sending_without_reply: true,
          },
        },
      )
      .catch(() => {});
  }
  return new Response(null, { status: error ? 500 : 204 });
}
