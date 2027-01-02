import { test } from "node:test";
import assert from "node:assert/strict";
import { rank, tickets } from "../lib/tickets.mjs";
import { apps, scopesFor } from "../lib/googleApps.mjs";
import { signState, verifyState } from "../lib/oauthState.js";

test("Google requests only selected scopes, sharing one drive.file grant", () => {
  assert.equal(Object.keys(apps).length, 10);
  assert.deepEqual(scopesFor(["docs", "drive", "forms", "unknown"]), [
    "https://www.googleapis.com/auth/drive.file",
  ]);
  assert.deepEqual(scopesFor(["gmail"]), [
    "https://www.googleapis.com/auth/gmail.readonly",
  ]);
});
test("Google authorization state expires", (t) => {
  t.mock.method(Date, "now", () => 1800000000000);
  const env = process.env;
  process.env = { ...env, TELEGRAM_BOT_TOKEN: "test" };
  t.after(() => {
    process.env = env;
  });
  const state = signState(123);
  assert.equal(verifyState(state), "123");
  Date.now.mock.mockImplementation(() => 1800000601000);
  assert.equal(verifyState(state), null);
});
test("prefer cheaper comparable trips with higher ratings, reject unrelated urls and dates for pricing", () => {
  const make = (n, price, rating, date = "2030-06-23") => ({
    url: "https://www.tutu.ru/" + n,
    title: "Поезд " + n,
    content: date + " от " + price + " ₽ рейтинг " + rating + " из 5",
  });
  const result = rank(
    [
      make(1, 8900, 4.8),
      make(2, 3000, 3.1),
      make(3, 3040, 4.9),
      make(4, 400, 4.9, "2030-06-24"),
      make(3, 3040, 4.9),
      { ...make(5, 15, 5), url: "https://tutu.ru.example.org/q" },
    ],
    "2030-06-23",
  );
  assert.equal(result.length, 4);
  assert.equal(result[0].price, 3040);
  assert.equal(result.at(-1).price, undefined);
});
test("tickets fallback labels searches and never invents fares", async (t) => {
  const env = process.env;
  process.env = { ...env, OPENROUTER_API_KEY: "" };
  t.after(() => {
    process.env = env;
  });
  for (const kind of [
    "train",
    "plane",
    "all",
    "bus",
    "ride",
    "water",
    "event",
  ]) {
    const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const result = await tickets({ kind, from: "Москва", to: "Сочи", date });
    assert.ok(result.links.length >= 3 && result.links.length <= 5);
    assert.match(result.message, /самостоятельного поиска/);
  }
});
test("web search shows seller links in ranked order rather than generating URLs", async (t) => {
  const original = process.env;
  process.env = { ...original, OPENROUTER_API_KEY: "test" };
  t.after(() => {
    process.env = original;
  });
  const date = "2035-05-23";
  const annotations = [1200, 1600, 1000, 2500, 8900, 5000].map((n) => ({
    url_citation: {
      url: "https://www.tutu.ru/" + n,
      title: "Рейс " + n,
      content: date + " от " + n + " ₽",
    },
  }));
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ message: { annotations } }] }),
  );
  const result = await tickets({
    kind: "bus",
    from: "Москва",
    to: "Казань",
    date,
  });
  assert.equal(result.links.length, 5);
  assert.equal(result.links[0][1], "https://www.tutu.ru/1000");
});

import { services, groups, externalAction } from "../lib/catalog.mjs";
import { providers } from "../lib/providers.js";
import { existsSync } from "node:fs";
test("all groups have real catalogue entries and icons", () => {
  assert.equal(groups.length, 6);
  const all = groups.at(-1)[2];
  assert.deepEqual([...all].sort(), Object.keys(services).sort());
  for (const [, , keys] of groups)
    for (const key of keys) {
      const icon = services[key][1];
      assert.ok(
        ["contact", "ya", "canva", "slack"].includes(icon) ||
          existsSync("public/brands/" + icon + ".svg"),
        icon,
      );
    }
  for (const k of Object.keys(providers)) {
    assert.ok(services[k]);
    for (const url of [
      providers[k].authorize,
      providers[k].token,
      providers[k].api,
    ])
      assert.equal(new URL(url).protocol, "https:");
  }
});
test("mail links only open a draft, Zoom IDs are validated", () => {
  for (const key of ["mailru", "yandex", "gmail"]) {
    const u = new URL(
      externalAction(key, {
        to: "a@example.com",
        subject: "a&b",
        body: "письмо",
      }),
    );
    assert.equal(u.searchParams.get("to"), "a@example.com");
    assert.equal(u.searchParams.get("body"), "письмо");
    assert.equal(
      u.searchParams.get("subject") || u.searchParams.get("su"),
      "a&b",
    );
  }
  assert.equal(
    externalAction("zoom", { id: "123 456 789" }),
    "https://zoom.us/j/123456789",
  );
  assert.throws(() => externalAction("zoom", { id: "not an id" }));
});

test("partial YouTube consent and tampered selection cannot silently replace grants", async t => {
  const { missingGrants } = await import("../lib/oauthState.js");
  const original = process.env;
  process.env = {...original, TELEGRAM_BOT_TOKEN:"sample"};
  t.after(()=>{process.env=original});
  const state = signState(123, ["youtube","youtubeUpload","youtube","other"]);
  const client = {
    setCredentials: c => assert.deepEqual(c,{refresh_token:"sample"}),
    getAccessToken: async () => ({token:"new"}),
    getTokenInfo: async () => ({scopes:scopesFor(["youtube"])})
  };
  assert.deepEqual(await missingGrants(state,client,"sample"),["Загрузка видео на YouTube"]);
  await assert.rejects(missingGrants(state.replace(".youtubeUpload",""),client,"sample"));
  client.getTokenInfo = async () => ({scopes:scopesFor(["youtube","youtubeUpload"])});
  assert.deepEqual(await missingGrants(state,client,"sample"),[]);
});
