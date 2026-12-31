import { googleRedirect } from "@/lib/oauthRedirect.mjs";
import { scopesFor } from "@/lib/googleApps.mjs";
import { verifyInitData } from "@/lib/verifyTelegram";
import { getGoogleAuthUrl } from "@/lib/googleDrive";

export async function GET(req) {
  const initData = req.headers.get("x-telegram-init-data");
  const tgUser = verifyInitData(initData);
  if (!tgUser) return Response.json({ error: "unauthorized" }, { status: 401 });

  if (
    !process.env.GOOGLE_CLIENT_SECRET ||
    !process.env.GOOGLE_CLIENT_ID ||
    !googleRedirect()
  ) {
    return Response.json(
      {
        error:
          "Google OAuth не настроен на сервере (GOOGLE_CLIENT_ID / GOOGLE_REDIRECT_URI)",
      },
      { status: 500 },
    );
  }

  const keys = (new URL(req.url).searchParams.get("apps") ?? "drive").split(
    ",",
  );
  if (!scopesFor(keys).length)
    return Response.json(
      { error: "Выберите хотя бы один сервис." },
      { status: 400 },
    );
  const url = getGoogleAuthUrl(tgUser.id, keys);
  return Response.json({ url }, { headers: { "Cache-Control": "no-store" } });
}
