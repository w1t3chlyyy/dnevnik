import { test } from "node:test";
import assert from "node:assert/strict";
import { selection, choices, makeJobs, prompt } from "../lib/videoChat.mjs";
import { deliver } from "../lib/promotion.mjs";
const profiles = await choices(123, async (uid, key) => {
  if (key === "threads") throw Error("offline");
  return { profile: { id: key, label: "@" + key } };
});
const state = {
  profiles,
  source: 53,
  fileId: "telegramFile",
  caption: "Заголовок\n\nОписание #спорт #день",
};
test("connected profiles and free-form destinations", () => {
  assert.ok(prompt(state).includes("@instagram"));
  assert.ok(!prompt(state).includes("@threads"));
  assert.deepEqual(selection("Выложи в инсту и на ютуб", profiles), [
    "instagram",
    "youtube",
  ]);
  assert.deepEqual(selection("ВК Видео, Instagram, вк", profiles), [
    "vk",
    "instagram",
  ]);
  assert.equal(selection("ВК и Threads", profiles), null);
  assert.equal(selection("а в инсту можешь?", profiles), null);
  assert.equal(selection("не публикуй в вк", profiles), null);
});
test("one job per destination preserves caption and binds account", async () => {
  const jobs = makeJobs(123, state, ["instagram", "youtube", "vk"]);
  for (const job of jobs) {
    assert.equal(job.payload.text, state.caption);
    assert.equal(job.chat_source, 53);
    assert.equal(job.profile_id, job.platform);
    assert.equal(job.payload.title, "Заголовок");
    assert.equal(job.payload.privacy, "public");
    await assert.rejects(
      deliver(123, job.payload, job.profile_id, null, async () => ({
        profile: { id: "other" },
      })),
      /Аккаунт изменился/,
    );
  }
  assert.equal(jobs[0].payload.mode, "reel");
  assert.ok(!jobs[0].payload.media.includes(state.fileId));
});
test("Telegram reuses the original video", async () => {
  const [j] = makeJobs(
    123,
    {
      ...state,
      target: "@channel",
      profiles: { telegram: { label: "Test", id: "-12345" } },
    },
    ["telegram"],
  );
  let sent;
  await deliver(123, j.payload, j.profile_id, null, async () => ({
    profile: { id: "-12345" },
    api: {
      async sendVideo(...args) {
        sent = args;
        return { message_id: 9 };
      },
    },
  }));
  assert.deepEqual(sent, [-12345, state.fileId, { caption: state.caption }]);
});
test("Stories require explicit selection, use the Instagram account and omit video captions", async () => {
  const keys = selection("Выложи в сторис",profiles);
  assert.deepEqual(keys,["storyVideo"]);
  assert.equal(selection("не публикуй в сторис",profiles),null);
  assert.equal(selection("сторис",{}),null);
  assert.ok(!selection("везде",profiles).includes("storyVideo"));
  const [job] = makeJobs(123,state,keys);
  assert.equal(job.platform,"instagram");
  assert.equal(job.payload.fileId,state.fileId);
  await deliver(123,job.payload,job.profile_id,null,async()=>({
    profile:profiles.instagram,
    call: async (action,args)=>{
      assert.equal(args.media_type,"STORIES");
      assert.equal(args.video_url,job.payload.media);
      assert.ok(!("caption" in args));
      return {id:"container"};
    }
  }));
});
