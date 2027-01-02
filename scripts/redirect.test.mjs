import test from "node:test";
import assert from "node:assert/strict";
import { googleRedirect } from "../lib/oauthRedirect.mjs";

test("Google uses the Mini App origin even with an obsolete redirect", () => {
  assert.equal(googleRedirect({
    MINIAPP_URL: " https://dhustle.vercel.app/miniapp/dashboard?x=1 ",
    GOOGLE_REDIRECT_URI: "https://old.example/callback"
  }), "https://dhustle.vercel.app/api/drive/oauth-callback");
});
test("local callback without MINIAPP_URL", () => {
  assert.equal(googleRedirect({ GOOGLE_REDIRECT_URI: " http://localhost:3000/cb\n" }), "http://localhost:3000/cb");
  assert.equal(googleRedirect({}), undefined);
});

test("production OAuth links use the registered callback across Mini App domains", async () => {
  const { googleLoginUrl } = await import("../lib/googleOAuth.mjs");
  const env = { GOOGLE_CLIENT_ID: "525102280394-test.apps.googleusercontent.com\n", MINIAPP_URL: "https://other.example/miniapp" };
  for (const key of ["gmail", "drive", "calendar", "tasks", "contacts", "youtube"]) {
    const params = new URL(googleLoginUrl("test", [key], env)).searchParams;
    assert.deepEqual(params.getAll("redirect_uri"), ["https://dhustle.vercel.app/api/drive/oauth-callback"]);
    assert.equal(params.get("client_id"), env.GOOGLE_CLIENT_ID.trim());
    assert.equal(params.get("state"), "test");
  }
});

test("registered connector stays valid and legacy navigation opens Larpix", async () => {
  const { zernio } = await import("../lib/zernio.mjs");
  assert.equal(zernio.redirect,"https://dhustle.vercel.app/api/integrations/callback");
  const config = (await import("../next.config.js")).default;
  const paths = await config.redirects();
  assert.deepEqual(paths.pop(),{source:"/",destination:"/miniapp/dashboard",permanent:false});
  assert.deepEqual(paths.map(r=>r.source),["/","/miniapp/:path*"]);
  for (const r of paths) {
    assert.equal(new URL(r.destination).hostname,"larpixbot.vercel.app");
    assert.match("dnevnik-nine.vercel.app",new RegExp(r.has[0].value));
    assert.match("dhustle.vercel.app",new RegExp(r.has[0].value));
    assert.doesNotMatch("larpixbot.vercel.app",new RegExp(r.has[0].value));
  }
});
