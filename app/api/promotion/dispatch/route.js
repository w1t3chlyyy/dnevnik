import { supabaseAdmin as db } from "@/lib/supabase";
import { deliver } from "@/lib/promotion.mjs";
import { backgroundChannel } from "@/lib/promotionChannel";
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
    const result = await deliver(
      job.owner_id,
      job.payload,
      job.profile_id,
      job.container,
      backgroundChannel,
    );
    patch = result.container
      ? {
          status: "pending",
          container: result.container,
          due_at: new Date(Date.now() + 15000).toISOString(),
        }
      : { status: "published", payload: null, result: result.message };
  } catch (e) {
    const known = e.message?.startsWith("user:");
    patch = {
      status: known ? "failed" : "unknown",
      payload: null,
      result: known
        ? e.message.slice(5)
        : "Нет подтверждения. Проверь профиль перед повтором.",
    };
  }
  const { error } = await queue()
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "running");
  return new Response(null, { status: error ? 500 : 204 });
}
