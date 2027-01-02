import test from "node:test";
import assert from "node:assert/strict";
import {
  draft,
  unbox,
  publishSocial,
  finishInstagram,
  telegramTarget,
  promotionIntent,
} from "../lib/promotion.mjs";
import { catalogRequest } from "../lib/catalogChat.mjs";
import { scopesFor } from "../lib/googleApps.mjs";
test("Instagram account question bypasses media feed", () => {
  assert.deepEqual(
    catalogRequest("какой инстаграм аккаунт к тебе подключен?"),
    { key: "instagram", profile: true },
  );
  assert.deepEqual(catalogRequest("покажи мои посты Instagram"), {
    key: "instagram",
  });
  assert.equal(
    unbox({ data: JSON.stringify({ username: "demo", id: "11" }) }).username,
    "demo",
  );
  assert.throws(() => unbox({ data: [{ caption: "abc" }] }));
});
test("Instagram waits for processing and publishes to selected profile", async () => {
  const profile = { id: "42" },
    calls = [];
  const call = async (op, args) => {
    calls.push([op, args]);
    return { id: "987", status_code: "FINISHED" };
  };
  for (const [mode, type] of [
    ["story", "STORIES"],
    ["storyVideo", "STORIES"],
    ["photo", undefined],
    ["reel", "REELS"],
  ]) {
    const input = draft({
      key: "instagram",
      mode,
      media: "https://example.com/file",
    });
    await publishSocial(input, profile, call);
    assert.equal(calls.at(-1)[1].media_type, type);
  }
  assert.deepEqual(
    await finishInstagram("987", profile, async () => ({
      status_code: "IN_PROGRESS",
    })),
    { container: "987" },
  );
  await finishInstagram("987", profile, call);
  assert.equal(calls.at(-1)[0], "INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH");
  assert.equal(calls.at(-1)[1].ig_user_id, "42");
  assert.throws(() =>
    draft({
      key: "instagram",
      mode: "story",
      text: "ignored",
      media: "https://example.org/file",
    }),
  );
});
test("Threads replies are chained with no cross posting", async () => {
  const calls = [];
  await publishSocial(
    draft({
      key: "threads",
      mode: "photo",
      media: "https://cdn.example/image",
      text: "Один\n---\nДва\n---\nТри",
    }),
    {},
    async (op, args) => {
      calls.push([op, args]);
      return { id: String(calls.length) };
    },
  );
  assert.deepEqual(
    calls.map(([k, v]) => [k, v.reply_to_id, v.media_type]),
    [
      ["THREADS_CREATE_POST", undefined, "IMAGE"],
      ["THREADS_CREATE_REPLY", "1", "TEXT"],
      ["THREADS_CREATE_REPLY", "2", "TEXT"],
    ],
  );
});
test("Telegram checks both administrators, no arbitrary direct messages", async () => {
  const api = {
    getMe: async () => ({ id: 9 }),
    getChat: async () => ({ id: -12345, title: "demo", type: "channel" }),
    getChatMember: async (_, id) => ({
      status: "administrator",
      can_post_messages: id === 9,
    }),
  };
  await assert.rejects(telegramTarget(api, 1, "@channel"));
  api.getChatMember = async () => ({
    status: "administrator",
    can_post_messages: true,
  });
  assert.equal((await telegramTarget(api, 1, "@channel")).id, "-12345");
  assert.throws(() =>
    draft({ key: "telegram", mode: "message", target: "123", text: "hi" }),
  );
  assert.deepEqual(promotionIntent("отправь в чат @channel: тест"), {
    service: "telegram",
    target: "@channel",
    content: "тест",
  });
});
test("YouTube upload requires opt-in; video defaults private", () => {
  assert.equal(scopesFor(["youtube"])[0].endsWith("readonly"), true);
  assert.equal(
    scopesFor(["youtubeUpload"])[0].endsWith("youtube.upload"),
    true,
  );
  const d = draft({
    key: "youtube",
    mode: "short",
    title: "Видео",
    text: "Описание",
    tags: "музыка, #shorts",
  });
  assert.equal(d.text, "Описание\n\n#музыка #shorts");
  assert.equal(d.privacy, "private");
  assert.throws(() => draft({ key: "rutube", mode: "short" }));
});

import { scheduledTime, youtubeStatus, deliver } from "../lib/promotion.mjs";
test("scheduled delivery rejects past times, unsupported providers and changing recipients", async () => {
  const now = Date.now(),
    publishAt = new Date(now + 3600000).toISOString();
  assert.equal(scheduledTime({ key: "threads", publishAt }, now), publishAt);
  assert.throws(() =>
    scheduledTime({ key: "telegram", publishAt }, now + 3600000),
  );
  assert.throws(() => scheduledTime({ key: "vk", publishAt }, now));
  assert.deepEqual(youtubeStatus({ privacy: "public", publishAt }), {
    publishAt,
    privacyStatus: "private",
  });
  let sent = 0;
  const channel = async () => ({
    profile: { id: "-12345", label: "Test" },
    api: { sendMessage: async () => ({ message_id: ++sent }) },
  });
  const d = draft({
    key: "telegram",
    mode: "post",
    target: "-12345",
    text: "example",
  });
  await assert.rejects(deliver(1, d, "-67890", null, channel));
  assert.equal(sent, 0);
  await deliver(1, d, "-12345", null, channel);
  assert.equal(sent, 1);
});

test("nickname and multi-platform capability questions from chat", async () => {
  const { publicationQuestion } = await import("../lib/promotion.mjs");
  assert.deepEqual(catalogRequest("какой ник у меня в инсте?"), { key:"instagram",profile:true });
  assert.deepEqual(publicationQuestion("выложить видео в инстаграм вк рутуб ютуб сможешь?").sort(),
    ["instagram","rutube","vk","youtube"]);
  assert.deepEqual(publicationQuestion("выложи в инстаграм «можешь?»"), []);
});
test("Threads counts Russian characters per part",()=>{
  const part="я".repeat(500);
  assert.deepEqual(draft({key:"threads",mode:"thread",text:part+"\n---\n"+part}).parts,[part,part]);
  assert.throws(()=>draft({key:"threads",mode:"thread",text:part+"я"}));
});
