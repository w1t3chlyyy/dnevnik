import { createHmac } from "node:crypto";
import { zernioThreads } from "./zernio.mjs";

// Dedicated, cardless workspace. Never fall back to the team's default profile.
export function threadsWorkspace(uid, env = process.env, fetcher = fetch) {
  const key = env.ZERNIO_FREE_API_KEY?.trim();
  if (!key || !env.TELEGRAM_BOT_TOKEN || !/^\d+$/.test(String(uid)))
    return null;
  const externalId =
    "dh_" +
    createHmac("sha256", env.TELEGRAM_BOT_TOKEN)
      .update("threads:" + uid)
      .digest("hex")
      .slice(0, 32);
  async function api(path, body, method = body ? "POST" : "GET") {
    const response = await fetcher("https://api.zernio.com/v2/" + path, {
      method,
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: body && JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 402) throw Error("free_limit");
    if (!response.ok) throw Error("workspace");
    return method === "DELETE" ? {} : response.json();
  }
  async function profile(create) {
    const page = await api("profiles?externalId=" + externalId);
    if (
      !Array.isArray(page.data) ||
      page.pagination?.hasMore ||
      page.data.length > 1
    )
      throw Error("workspace");
    let p = page.data[0];
    if (!p && create)
      p = await api("profiles", {
        name: "Larpix " + externalId.slice(-8),
        externalId,
      });
    if (!p) return null;
    if (!p.id || p.externalId !== externalId) throw Error("workspace");
    return p.id;
  }
  async function current(id) {
    if (!id) return null;
    const page = await api(
      "accounts?platform=threads&profileId=" + encodeURIComponent(id),
    );
    if (page.pagination?.hasMore || page.data.length > 1)
      throw Error("workspace");
    const a = page.data[0];
    if (!a) return null;
    if (!a.id || a.profileId !== id || a.platform !== "threads")
      throw Error("workspace");
    return a;
  }
  async function free() {
    const methods = await api("billing/payment-methods");
    if (!Array.isArray(methods.data) || methods.data.length !== 0)
      throw Error("free_limit");
  }
  return {
    async get() {
      const profileId = await profile(false);
      if (!profileId) return null;
      return zernioThreads(key, fetcher, profileId);
    },
    async disconnect() {
      const account = await current(await profile(false));
      if (account)
        await api(
          "accounts/" + encodeURIComponent(account.id),
          undefined,
          "DELETE",
        );
      return { ok: true };
    },
    async connect() {
      await free();
      const all = await api("accounts");
      if (
        !Array.isArray(all.data) ||
        all.pagination?.hasMore ||
        all.data.length >= 2
      )
        throw Error("free_limit");
      const profileId = await profile(true);
      if (await current(profileId)) throw Error("already_linked");
      const login = await api("connections", {
        platform: "threads",
        profileId,
        hostedSelection: true,
        redirectUrl: "https://larpixbot.vercel.app/threads.html",
      });
      if (
        login.profileId !== profileId ||
        login.platform !== "threads" ||
        !login.authUrl
      )
        throw Error("workspace");
      const url = new URL(login.authUrl);
      if (
        !/^https:\/\/(www\.)?threads\.(net|com)$/.test(url.origin) ||
        url.username ||
        url.password
      )
        throw Error("threads_setup");
      return { url: url.href };
    },
    async publishChannel() {
      await free();
      const c = await this.get();
      if (!c) throw Error("missing");
      return c;
    },
  };
}
