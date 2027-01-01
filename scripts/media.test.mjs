import test from "node:test";
import assert from "node:assert/strict";
import { mediaIntent, downloadMedia } from "../lib/media.mjs";
import { catalogRequest } from "../lib/catalogChat.mjs";
import { serviceCheck } from "../lib/serviceCheck.mjs";
test("media requests, bare links and provider isolation", () => {
  for (const [site, url] of Object.entries({
    youtube: "youtu.be/abc",
    instagram: "www.instagram.com/reel/id",
    tiktok: "vm.tiktok.com/abc",
    threads: "www.threads.com/@me/post/1",
    soundcloud: "soundcloud.com/u/name",
    pinterest: "pin.it/id",
    vk: "vk.com/audio-1_1",
    yandex: "music.yandex.ru/album/12/track/35",
  })) {
    assert.equal(mediaIntent("https://" + url)?.site, site);
    assert.equal(mediaIntent("скачай музыку https://" + url).kind, "audio");
  }
  for (const text of [
    "https://youtube.com.example.org/a",
    "https://www.youtube.com@evil.org/a",
    "напомни скачать https://youtu.be/1",
    "опубликуй https://www.threads.com/test",
    "расскажи о https://youtu.be/id",
  ])
    assert.equal(mediaIntent(text), null);
  assert.equal(mediaIntent("скачай фото https://pin.it/id").kind, "image");
});
test("no delivery in a group", async () =>
  assert.match(
    await downloadMedia({ chat: { type: "group" }, reply: (x) => x }, {}, {}),
    /личном/,
  ));
test("all connected services checked with independent failures", async () => {
  assert.equal(catalogRequest("Проверь все подключения").key, "check");
  const text = await serviceCheck({
    connections: () => ({ connected: ["github", "instagram"] }),
    googleKeys: () => ["gmail"],
    googleRead: () => ({ items: [] }),
    read: (k) => {
      if (k === "github") throw Error("quota");
      return { items: [["private data"]] };
    },
  });
  assert.match(text, /✓ Gmail/);
  assert.match(text, /× GitHub/);
  assert.match(text, /✓ Instagram/);
  assert.doesNotMatch(text, /private data/);
});
test("chat routes connected providers in Russian and English", () => {
  for (const [key, name] of Object.entries({
    github: "GitHub",
    gitlab: "GitLab",
    instagram: "Instagram",
    threads: "Threads",
    slack: "Слэк",
    trello: "Трелло",
    dropbox: "Дропбокс",
    canva: "Канва",
    miro: "Miro",
    todoist: "Todoist",
    figma: "Фигма",
    zoom: "Zoom",
    notion: "Notion",
    youtube: "YouTube",
    calendar: "Google Calendar",
    tasks: "Google Tasks",
    contacts: "Google Contacts",
    sheets: "Google Sheets",
    slides: "Google Slides",
    forms: "Google Forms",
    drive: "Google Drive",
    docs: "Google Docs",
    vk: "ВКонтакте",
  })) {
    assert.equal(catalogRequest("покажи мои данные " + name)?.key, key, name);
  }
});
test("upload permission is distinct from verified YouTube reads", async () => {
  const text = await serviceCheck({
    connections: () => ({ connected: [], enabled: ["github"] }),
    googleKeys: () => ["youtubeUpload"],
    googleRead: () => { throw Error("unexpected"); },
  });
  assert.match(text, /разрешение на загрузку выдано/);
  assert.match(text, /GitHub/);
  assert.doesNotMatch(text, /✓|youtubeUpload/);
});
test("audio extraction and cover requests", () => {
  assert.equal(mediaIntent("вытащи звук https://pin.it/test").kind, "audio");
  assert.equal(mediaIntent("скачай обложку https://youtu.be/test").kind, "image");
});
test("diagnostics distinguish empty views from missing permissions", async () => {
  const report = await serviceCheck({
    connections: () => ({connected: []}),
    googleKeys: () => ["drive", "gmail", "youtube", "tasks"],
    googleRead: (key) => ({items: [], channel: key === "youtube" ? "Студия" : null}),
  });
  assert.match(report, /4 из 4/);
  assert.match(report, /Студия · своих плейлистов 0/);
  assert.match(report, /счётчик непрочитанных/);
  assert.match(report, /нет доступных приложению файлов/);
  assert.match(report, /в основном списке/);
});
test("download in reply to a shared URL and respect explicit format", () => {
  const reply = {caption: "Смотри https://pin.it/test"};
  assert.equal(mediaIntent("скачай mp3",reply).mp3,true);
  assert.equal(mediaIntent("видео",reply).kind,"video");
  assert.equal(mediaIntent("как тебе?",reply),null);
  assert.equal(mediaIntent("скачай https://youtu.be/a",reply).site,"youtube");
});
