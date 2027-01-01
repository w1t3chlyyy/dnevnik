import { supabaseAdmin as db } from "./supabase";
import { reads } from "./composio.mjs";

const prefix = "svc-daily:";
export async function digestKeys(uid) {
  const { data, error } = await db
    .from("bot_sessions")
    .select("key")
    .like("key", prefix + uid + ":%");
  if (error) throw Error("storage");
  return data.map((r) => r.key.split(":")[2]);
}
export async function setDigest(uid, k, on) {
  if (!Object.hasOwn(reads, k)) throw Error("service");
  const key = prefix + uid + ":" + k;
  const table = db.from("bot_sessions");
  const { error } = await (on
    ? table.upsert(
        { key, data: {}, updated_at: new Date().toISOString() },
        { ignoreDuplicates: true },
      )
    : table.delete().eq("key", key));
  if (error) throw Error("storage");
}
export async function dailyJobs(day) {
  const { data, error } = await db
    .from("bot_sessions")
    .select("key,updated_at")
    .like("key", prefix + "%")
    .lt("updated_at", day + "T06:00:00Z")
    .order("updated_at")
    .limit(20);
  if (error) throw Error("storage");
  return data;
}
export async function claim(job) {
  const { data, error } = await db
    .from("bot_sessions")
    .update({ updated_at: new Date().toISOString() })
    .eq("key", job.key)
    .eq("updated_at", job.updated_at)
    .select("key");
  return !error && data.length === 1;
}
