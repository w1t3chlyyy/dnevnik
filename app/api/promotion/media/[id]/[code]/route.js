import { supabaseAdmin as db } from "@/lib/supabase";
import { videoFile } from "@/lib/videoDelivery";
export const maxDuration = 60;
// Meta fetches a short-lived, per-job stream. Never redirect to a bot file URL.
export async function GET(req, { params }) {
  const { id, code } = await params;
  const denied = () => new Response(null, { status: 404 });
  if (![id, code].every((v) => /^[a-f0-9-]{36}$/.test(v))) return denied();
  const { data } = await db
    .from("promotion_queue")
    .select("payload")
    .eq("id", id)
    .in("platform", ["instagram", "threads"])
    .in("status", ["pending", "running"])
    .gte("scheduled_at", new Date(Date.now() - 1800000).toISOString())
    .maybeSingle();
  if (
    !data?.payload?.fileId ||
    !["larpixbot.vercel.app", "dhustle.vercel.app"].some(host =>
      data.payload.media === "https://" + host + "/api/promotion/media/" + id + "/" + code)
  )
    return denied();
  try {
    const range = req.headers.get("range");
    const file = await videoFile(
      data.payload.fileId,
      range && /^bytes=\d+-\d*$/.test(range) ? range : null,
    );
    const headers = new Headers({
      "content-type": "video/mp4",
      "cache-control": "private, no-store",
    });
    for (const key of ["content-length", "content-range", "accept-ranges"])
      if (file.headers.has(key)) headers.set(key, file.headers.get(key));
    return new Response(file.body, { status: file.status, headers });
  } catch {
    return denied();
  }
}
