import { finish } from "@/lib/connections";
export async function GET(req) {
  const p = new URL(req.url).searchParams;
  let message =
    "Подключение не завершено. Вернитесь в Telegram и повторите попытку.";
  try {
    const profile = await finish(
      p.get("state"),
      p.get("code"),
      p.get("device_id"),
      p.get("iss"),
    );
    message = profile ? "Threads · "+profile+" подключён. Вернитесь в Telegram." : "Подключено. Вернитесь в Telegram и обновите каталог.";
  } catch {}
  return new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#08090c;color:white;padding:12vw 6vw;font:24px system-ui}</style>' +
      message.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;"),
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
