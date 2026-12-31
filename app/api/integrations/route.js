import { verifyInitData } from "@/lib/verifyTelegram";
import { summary, action } from "@/lib/connections";
async function handle(req) {
  const init = req.headers.get("x-telegram-init-data");
  const user = init && verifyInitData(init);
  const age =
    Date.now() / 1000 - Number(new URLSearchParams(init).get("auth_date"));
  if (!user?.id || !(age >= 0 && age < 3600))
    return Response.json(
      { error: "Откройте дневник заново из Telegram." },
      { status: 401 },
    );
  try {
    if (req.method === "GET") return Response.json(await summary(user.id));
    const { key, op } = await req.json();
    return Response.json(await action(user.id, key, op));
  } catch {
    return Response.json(
      {
        error:
          "Нет доступа. Проверьте разрешения или подключите аккаунт заново.",
      },
      { status: 502 },
    );
  }
}
export const GET = handle;
export const POST = handle;
