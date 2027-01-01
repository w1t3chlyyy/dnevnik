import test from "node:test";
import assert from "node:assert/strict";
import { zernioThreads, threadBody, zernio } from "../lib/zernio.mjs";
import { draft, deliver } from "../lib/promotion.mjs";
const account = {
  id: "a",
  username: "example",
  platform: "threads",
  isActive: true,
  status: "connected",
};
const d = draft({
  key: "threads",
  mode: "photo",
  text: "Раз\n---\nДва",
  media: "https://example.org/image.jpg",
});
test("Zernio OAuth and Threads sequence with photo on first post only", () => {
  assert.equal(zernio.pkce, true);
  assert.equal(zernio.scope, "posts:read posts:write accounts:read");
  const body = threadBody("a", d);
  assert.deepEqual(body.platforms[0].platformOptions.threadItems, [
    { content: "Раз", mediaItems: [{ type: "image", url: d.media }] },
    { content: "Два" },
  ]);
  assert.equal(body.platforms.length, 1);
});
test("separate status polls never submit a second post", async () => {
  let posted = 0;
  const fetcher = async (url, opt) => {
    assert.equal(opt.headers.Authorization, "Bearer test");
    if (url.includes("/accounts?")) return Response.json({ data: [account] });
    if (opt.method === "POST") {
      posted++;
      return Response.json({ id: "p", status: "pending" }, { status: 202 });
    }
    assert.ok(url.endsWith("/posts/p"));
    return Response.json({
      id: "p",
      platforms: [{ platform: "threads", accountId: "a", status: "published" }],
    });
  };
  const channel = () => zernioThreads("test", fetcher);
  const first = await deliver(1, d, "a", null, channel);
  assert.deepEqual(first, { container: "p" });
  assert.match(
    (await deliver(1, d, "a", first.container, channel)).message,
    /опубликовано/,
  );
  await assert.rejects(deliver(1, d, "b", null, channel));
  assert.equal(posted, 1);
});
test("reject ambiguous, disconnected or paid workspace", async () => {
  for (const data of [
    [],
    [account, { ...account, id: "b" }],
    [{ ...account, isActive: false }],
  ])
    await assert.rejects(
      zernioThreads("token", async () => Response.json({ data })),
    );
  await assert.rejects(
    zernioThreads("token", async () => new Response(null, { status: 402 })),
    /Бесплатный/,
  );
});
