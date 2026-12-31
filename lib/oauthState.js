import crypto from "node:crypto";
function sign(payload) {
  return crypto
    .createHmac("sha256", process.env.TELEGRAM_BOT_TOKEN)
    .update("google:" + payload)
    .digest("base64url");
}
export function signState(telegramId) {
  const payload = [
    telegramId,
    Date.now(),
    crypto.randomBytes(16).toString("hex"),
  ].join(".");
  return payload + "." + sign(payload);
}
export function verifyState(state) {
  if (
    typeof state !== "string" ||
    !/^\d{1,16}\.\d{13}\.[a-f0-9]{32}\.[\w-]{43}$/.test(state)
  )
    return null;
  const [id, time, nonce, sig] = state.split(".");
  const age = Date.now() - Number(time);
  if (age < 0 || age > 600000) return null;
  return crypto.timingSafeEqual(
    Buffer.from(sig),
    Buffer.from(sign([id, time, nonce].join("."))),
  )
    ? id
    : null;
}
