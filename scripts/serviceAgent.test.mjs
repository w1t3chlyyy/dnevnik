import { test } from "node:test";
import assert from "node:assert/strict";
import { targets, validatePlan, serviceAnswer } from "../lib/serviceAgent.mjs";
import { youtubeRead } from "../lib/youtubeRead.mjs";
const context = () => ({
  chat: { type: "private", id: 12 },
  from: { id: 12 },
  session: {},
});
const owner = { telegram_id: 12 };
test("cross-service analysis substitutes names locally and supports follow ups", async () => {
  const text = "Сравни реакции в инсте и youtube";
  const ctx = context();
  const keys = targets(text);
  assert.deepEqual(keys.sort(), ["instagram", "youtube"]);
  let calls = 0;
  const answer = await serviceAnswer(ctx, owner, text, keys, {
    ask: async (_, raw) => {
      calls++;
      if (calls === 1)
        return '{"queries":[{"key":"instagram","mode":"list"},{"key":"youtube","mode":"uploads"}]}';
      assert.doesNotMatch(raw, /PRIVATE|secret|example.com/);
      assert.equal(JSON.parse(raw).facts[1].entries[0].likes, 55);
      return "Больше лайков у [[2]]";
    },
    read: async (q) => ({
      items: [
        [
          "PRIVATE " + q.key,
          "https://example.com",
          { likes: q.key === "youtube" ? 55 : 17, token: "secret" },
        ],
      ],
    }),
  });
  assert.equal(answer, "Больше лайков у PRIVATE youtube");
  assert.deepEqual(
    targets("А у кого больше комментариев?", ctx.session.serviceContext),
    keys,
  );
  assert.deepEqual(
    targets("А где больше?", ctx.session.serviceContext, Date.now() + 400000),
    [],
  );
});
test("read plan rejects unrequested providers, invented filters and writes", () => {
  assert.deepEqual(
    validatePlan(
      {
        queries: [
          { key: "gmail", mode: "list" },
          { key: "github", mode: "delete" },
          { key: "github", mode: "list", filter: "secret" },
          { key: "github", mode: "uploads" },
        ],
      },
      ["github"],
      "репозитории",
    ),
    [],
  );
});
test("no private operations from another chat", async () => {
  const ctx = context();
  ctx.chat.id = 2;
  assert.match(
    await serviceAnswer(ctx, owner, "?", ["github"], {
      ask: assert.fail,
      read: assert.fail,
    }),
    /личном чате/,
  );
});
test("provider failures remain visible", async () => {
  const response = await serviceAnswer(
    context(),
    owner,
    "мой GitHub",
    ["github"],
    {
      ask: async () =>
        JSON.stringify({ queries: [{ key: "github", mode: "list" }] }),
      read: async () => {
        throw Error("missing");
      },
    },
  );
  assert.match(response, /подключи/);
});
test("YouTube resolves an owned playlist then reads statistics", async () => {
  const api = {
    playlists: {
      list: async (q) => {
        assert.equal(q.mine, true);
        return { data: { items: [{ id: "pl", snippet: { title: "Канал" } }] } };
      },
    },
    playlistItems: {
      list: async (q) => {
        assert.equal(q.playlistId, "pl");
        return { data: { items: [{ contentDetails: { videoId: "v" } }] } };
      },
    },
    videos: {
      list: async (q) => {
        assert.deepEqual(q.id, ["v"]);
        return {
          data: {
            items: [
              { snippet: { title: "Ролик" }, statistics: { viewCount: "202" } },
            ],
          },
        };
      },
    },
  };
  const r = await youtubeRead(api, "videos", "Канал");
  assert.equal(r.items[0][2].views, 202);
  await assert.rejects(youtubeRead(api, "videos", "чужой"), /playlist/);
});
