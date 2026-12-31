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
