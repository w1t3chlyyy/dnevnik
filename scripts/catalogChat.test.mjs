import test from "node:test";
import assert from "node:assert/strict";
import {
  catalogRequest,
  privateRequest,
  itemPages,
  catalogTool,
} from "../lib/catalogChat.mjs";
import { services } from "../lib/catalog.mjs";
import { googleData, grantedApps, googleFailure } from "../lib/googleData.mjs";

test("catalog routes and normal diary requests", () => {
  for (const [key, phrases] of Object.entries({
    status: ["Что подключено?", "Какие сервисы подключены?"],
    youtube: [
      "какие у меня плейлисты на ютубе?",
      "выведи список моих плейлистов YouTube",
      "что у меня в плейлистах",
      "Покажи плей листы",
    ],
    calendar: ["Покажи ближайшие события в календаре"],
    drive: ["Покажи мои файлы"],
    docs: ["Мои документы Google"],
    sheets: ["мои таблицы"],
    forms: ["покажи Google Forms"],
    slides: ["мои презентации"],
    tasks: ["Открой Google Tasks"],
    contacts: ["Покажи контакты Google"],
    notion: ["мои страницы Notion"],
    github: ["покажи репозитории GitHub"],
  }))
    for (const text of phrases)
      assert.equal(catalogRequest(text)?.key, key, text);
  for (const text of [
    "мои цели",
    "мои контакты",
    "напомни посмотреть плейлисты",
    "напиши текст документа",
  ])
    assert.equal(catalogRequest(text), null);
  assert.deepEqual(
    catalogTool.function.parameters.properties.service.enum,
    Object.keys(services),
  );
  assert.equal(
    catalogRequest("создай таблицу Google «Расходы»").title,
    "Расходы",
  );
});
test("private chat bound to actual account", () => {
  const ctx = { chat: { type: "private", id: 42 }, from: { id: 42 } };
  assert.ok(privateRequest(ctx, { telegram_id: "42" }));
  assert.ok(!privateRequest(ctx, { telegram_id: 3 }));
  assert.ok(
    !privateRequest({ ...ctx, businessConnectionId: "b" }, { telegram_id: 42 }),
  );
  assert.ok(
    !privateRequest(
      { ...ctx, chat: { type: "group", id: 42 } },
      { telegram_id: 42 },
    ),
  );
});
test("YouTube: own playlists, counts, pagination, empty account", async () => {
  const api = {
    drive: () => ({}),
    youtube: () => ({
      playlists: {
        list: async (q) => {
          assert.equal(q.mine, true);
          if (q.pageToken) return { data: {} };
          return {
            data: {
              items: [
                {
                  id: "a+b",
                  snippet: { title: "Музыка" },
                  contentDetails: { itemCount: 7 },
                },
              ],
              nextPageToken: "page2",
              pageInfo: { totalResults: 55 },
            },
          };
        },
      },
    }),
  };
  const r = await googleData({}, "youtube", false, {}, api);
  assert.deepEqual(r.items, [
    ["Музыка · 7 видео", "https://www.youtube.com/playlist?list=a%2Bb"],
  ]);
  assert.equal(r.total, 55);
  assert.deepEqual(
    (await googleData({}, "youtube", false, { pageToken: r.next }, api)).items,
    [],
  );
  assert.equal(itemPages("YouTube", Array(50).fill(r.items[0])).length, 7);
});
test("Google permissions and distinct API errors", async () => {
  assert.deepEqual(
    await grantedApps({
      getAccessToken: async () => ({ token: "test" }),
      getTokenInfo: async () => ({
        scopes: ["https://www.googleapis.com/auth/youtube.readonly"],
      }),
    }),
    ["youtube"],
  );
  assert.match(
    googleFailure({ errors: [{ reason: "youtubeSignupRequired" }] }),
    /канала/,
  );
  assert.match(googleFailure({ code: 403 }), /разрешение/);
  assert.match(googleFailure({ code: 429 }), /ограничил/);
});
test("Google catalogue apps use their corresponding API", async () => {
  const data = { data: { items: [], files: [], connections: [] } };
  const list = async () => data;
  const api = {
    drive: () => ({
      files: {
        list,
        create: async (q) => ({ data: { name: q.requestBody.name } }),
      },
    }),
    tasks: () => ({ tasks: { list } }),
    calendar: () => ({ events: { list } }),
    people: () => ({ people: { connections: { list } } }),
    gmail: () => ({
      users: { labels: { get: async () => ({ data: { messagesUnread: 9 } }) } },
    }),
  };
  for (const key of [
    "drive",
    "docs",
    "sheets",
    "slides",
    "forms",
    "calendar",
    "contacts",
    "tasks",
  ])
    assert.deepEqual((await googleData({}, key, false, {}, api)).items, []);
  for (const key of ["docs", "sheets", "slides", "forms"])
    assert.equal(
      (await googleData({}, key, true, { title: "Test" }, api)).items[0][0],
      "Test",
    );
  assert.match(
    (await googleData({}, "gmail", false, {}, api)).items[0][0],
    /9/,
  );
});

test("unnamed repositories bypass model and query only linked providers", async () => {
  const { repositoryLists } = await import("../lib/catalogChat.mjs");
  for (const phrase of [
    "Покажи мои репозитории",
    "Какие у меня есть репозитории?",
    "Скинь список моих репозиториев",
    "Мои репы",
    "list my repos",
    "Репозитории GitHub/GitLab",
  ])
    assert.equal(catalogRequest(phrase)?.key, "repositories", phrase);
  assert.equal(
    catalogRequest("покажи мои репозитории на гит лабе").key,
    "gitlab",
  );
  assert.equal(
    catalogRequest("Покажи мои репозитории на GitHub").key,
    "github",
  );
  for (const phrase of [
    "Напомни проверить репозитории",
    "Что такое репозиторий?",
    "Создай репозиторий",
  ])
    assert.equal(catalogRequest(phrase), null);
  for (const connected of [[], ["github"], ["gitlab"], ["github", "gitlab"]]) {
    const calls = [];
    const { results } = await repositoryLists(
      17,
      async (id) => ({ connected: [...connected, "notion"] }),
      async (...args) => {
        calls.push(args);
        if (args[1] === "gitlab") throw Error("quota");
        return {
          items: [["owner/project", "https://github.com/owner/project"]],
        };
      },
    );
    assert.deepEqual(
      calls,
      connected.map((k) => [17, k, "list"]),
    );
    assert.equal(results.length, connected.length);
    if (connected.includes("github"))
      assert.equal(results[0].items[0][0], "owner/project");
    if (connected.includes("gitlab"))
      assert.match(results.at(-1).error, /Лимит/);
  }
});
