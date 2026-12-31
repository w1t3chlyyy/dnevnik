import test from "node:test";
import assert from "node:assert/strict";
import { googleRedirect } from "../lib/oauthRedirect.mjs";

test("Google uses the Mini App origin even with an obsolete redirect", () => {
  assert.equal(googleRedirect({
    MINIAPP_URL: " https://dnevnik-nine.vercel.app/miniapp/dashboard?x=1 ",
    GOOGLE_REDIRECT_URI: "https://old.example/callback"
  }), "https://dnevnik-nine.vercel.app/api/drive/oauth-callback");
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
    assert.deepEqual(params.getAll("redirect_uri"), ["https://dnevnik-nine.vercel.app/api/drive/oauth-callback"]);
    assert.equal(params.get("client_id"), env.GOOGLE_CLIENT_ID.trim());
    assert.equal(params.get("state"), "test");
  }
});
