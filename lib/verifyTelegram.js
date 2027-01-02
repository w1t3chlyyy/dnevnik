import {cookies} from "next/headers";
import {identify,cookieName} from "./mobileAuth.mjs";
import crypto from "crypto";

// Проверяет, что initData реально пришла из Telegram (защита MiniApp)
export function verifyInitData(initData) {
  const params = new URLSearchParams(initData);
  if(params.get("mobile")==="1") return identify(cookies().get(cookieName)?.value);
  const hash = params.get("hash");
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(process.env.TELEGRAM_BOT_TOKEN)
    .digest();

  const computedHash = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  if (computedHash !== hash) return null;
  return JSON.parse(params.get("user"));
}
