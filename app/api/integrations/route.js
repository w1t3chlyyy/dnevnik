import { digestKeys, setDigest } from "@/lib/serviceDigest";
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
    if (req.method === "GET") {
      const [info, daily] = await Promise.all([
        summary(user.id),
        digestKeys(user.id),
      ]);
      return Response.json(
        { ...info, daily },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const { key, op } = await req.json();
    if (op === "daily-on" || op === "daily-off") {
      if (
        op === "daily-on" &&
        !(await summary(user.id)).connected.includes(key)
      )
        throw Error("missing");
      await setDigest(user.id, key, op === "daily-on");
      return Response.json({ ok: true });
    }
    if (op === "disconnect") await setDigest(user.id, key, false);
    return Response.json(await action(user.id, key, op));
  } catch (e) {
    return Response.json(
      {
        error:
          e.message === "free_limit"
            ? "Бесплатный лимит недоступен. Подключение остановлено."
            : e.message === "already_linked"
              ? "Профиль уже привязан. Нажми «Проверить»."
              : e.message === "threads_setup"
                ? "Для подключения Threads требуется активация приложения Meta владельцем."
                : e.message === "quota"
                  ? "Лимит Composio исчерпан. Повтори позже."
                  : e.message === "format"
                    ? "Ответ сервиса не удалось разобрать."
                    : e.message === "execution"
                      ? "Сервис отклонил чтение. Проверь разрешения аккаунта."
                      : "Нет доступа. Проверьте разрешения или подключите аккаунт заново.",
      },
      { status: 502 },
    );
  }
}
export const GET = handle;
export const POST = handle;
