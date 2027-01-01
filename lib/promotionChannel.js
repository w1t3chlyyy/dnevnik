import { Api } from "grammy";
import { telegramTarget } from "./promotion.mjs";
import { social } from "./connections";
export async function backgroundChannel(uid, k, target) {
  if (k === "telegram") {
    const api = new Api(process.env.TELEGRAM_BOT_TOKEN);
    return { api, profile: await telegramTarget(api, uid, target) };
  }
  return social(uid, k);
}
