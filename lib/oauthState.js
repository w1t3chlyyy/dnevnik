import { apps, scopesFor } from "./googleApps.mjs";
import crypto from "node:crypto";
function sign(payload) {
  return crypto
    .createHmac("sha256", process.env.TELEGRAM_BOT_TOKEN)
    .update("google:" + payload)
    .digest("base64url");
}
export function signState(telegramId, keys = []) {
  const payload = [
    telegramId,
    Date.now(),
    crypto.randomBytes(16).toString("hex"),
    ...[...new Set(keys)].filter(k => scopesFor([k]).length),
  ].join(".");
  return payload + "." + sign(payload);
}
export function verifyState(state) {
  if (
    typeof state !== "string" ||
    !/^\d{1,16}\.\d{13}\.[a-f0-9]{32}(?:\.[a-zA-Z]{1,20}){0,11}\.[\w-]{43}$/.test(state)
  )
    return null;
  const [id, time] = state.split(".");
  const sig = state.slice(-43);
  const age = Date.now() - Number(time);
  if (age < 0 || age > 600000) return null;
  return crypto.timingSafeEqual(
    Buffer.from(sig),
    Buffer.from(sign(state.slice(0,-44))),
  )
    ? id
    : null;
}

// Verify the actual long-lived grant before replacing an existing account.
export async function missingGrants(state, client, refreshToken) {
  if (!verifyState(state)) throw Error("Invalid OAuth state");
  const keys = state.split(".").slice(3,-1);
  client.setCredentials({ refresh_token: refreshToken });
  const { token } = await client.getAccessToken();
  const { scopes } = await client.getTokenInfo(token);
  return keys.filter(k => !scopes.includes(scopesFor([k])[0]))
    .map(k => k === "youtubeUpload" ? "Загрузка видео на YouTube" : apps[k][0]);
}
