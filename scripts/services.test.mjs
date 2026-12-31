import test from "node:test";
import assert from "node:assert/strict";
import { handleService } from "../lib/services.mjs";

test("shopping encodes the query without changing the destination", async () => {
  const query = "часы & ремешок #1";
  const { links } = await handleService("search_products", { query });
  assert.equal(links.length, 3);
  for (const [, url] of links)
    assert.deepEqual([...new URL(url).searchParams.values()], [query]);
});
test("flight requires route and valid date", async () => {
  const date = new Date(Date.now() + 86400000 * 5).toISOString().slice(0, 10);
  const args = { from: "MOW", to: "AER", date };
  const { links } = await handleService("search_flights", args);
  assert.equal(
    links[0][1],
    "https://www.aviasales.ru/search/MOW" +
      date.slice(8) +
      date.slice(5, 7) +
      "AER1",
  );
  for (const patch of [
    { from: "" },
    { to: "MOW" },
    { date: "2023-02-30" },
    { date: "yesterday" },
  ])
    assert.equal(
      (await handleService("search_flights", { ...args, ...patch })).links,
      undefined,
    );
});
test("existing tools fall through", async () =>
  assert.equal(await handleService("create_goal", {}), null));
test("weather uses city coordinates and preserves zero", async (t) => {
  const results = [
    { name: "Казань", country: "Россия", latitude: 55, longitude: 49 },
  ];
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("geocoding")) return Response.json({ results });
    assert.match(url, /latitude=55&longitude=49/);
    return Response.json({
      current: { temperature_2m: 0, apparent_temperature: -2 },
      daily: {
        temperature_2m_min: [0, 1, 2],
        temperature_2m_max: [3, 4, 5],
        precipitation_probability_max: [0, 10, 20],
      },
    });
  });
  const { message } = await handleService("get_weather", { city: "Казань" });
  assert.match(message, /Казань, Россия · 0°/);
  assert.match(message, /Послезавтра.*20%/);
});

import { richReply, goalLabel } from "../lib/richReply.mjs";
test("rich status and action use the same message", async (t) => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    sent.push([url.split("/").at(-1), JSON.parse(options.body)]);
    return Response.json({ ok: true, result: { message_id: 48 } });
  });
  let time = 5000;
  t.mock.method(Date, "now", () => time);
  await richReply({ chat: { id: 5 } }, async (links, update) => {
    time += 2000;
    update("Ищу…");
    links.set("https://www.ozon.ru/", "Ozon");
    return "Результат";
  });
  assert.deepEqual(
    sent.map((s) => s[0]),
    ["sendRichMessage", "editMessageText", "editMessageText"],
  );
  assert.equal(sent[1][1].rich_message.blocks[0].text.button.text, "Ищу…");
  assert.equal(sent[2][1].message_id, 48);
  assert.equal(
    sent[2][1].rich_message.blocks[1].text.button.url,
    "https://www.ozon.ru/",
  );
});
test("plain reply fallback does not repeat actions", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ ok: false }));
  const out = [];
  await richReply(
    { chat: { id: 5 }, reply: (txt) => out.push(txt) },
    async () => "Готово",
  );
  assert.deepEqual(out, ["Готово"]);
});
test("goal percentage does not round up unfinished goals", () => {
  assert.equal(
    goalLabel({ title: "Проект", current_value: 999, target_value: 1000 }),
    "99% · Проект",
  );
});
