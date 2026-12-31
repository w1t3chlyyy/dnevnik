import { weather } from "@/lib/services.mjs";
export async function GET(req) {
  return Response.json({
    text: await weather(
      (new URL(req.url).searchParams.get("city") || "").trim(),
    ),
  });
}
