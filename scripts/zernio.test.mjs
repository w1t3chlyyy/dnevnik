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

import { threadsWorkspace } from "../lib/threadsWorkspace.mjs";
const testEnv = {
  TELEGRAM_BOT_TOKEN: "dummy",
  ZERNIO_FREE_API_KEY: "workspace",
};
function fakeAPI({
  cards = [],
  accounts = [],
  other = false,
  login = "https://www.threads.com/oauth/authorize",
  attached = false,
} = {}) {
  return async (url, options) => {
    const u = new URL(url);
    const externalId = u.searchParams.get("externalId");
    assert.equal(options.headers.Authorization, "Bearer workspace");
    const result = {
      "/v2/billing/payment-methods": { data: cards },
      "/v2/profiles": {
        data: [{ id: "p", externalId: other ? "wrong" : externalId }],
      },
      "/v2/accounts": {
        data: attached
          ? [
              {
                id: "only",
                username: "mine",
                profileId: other ? "wrong" : "p",
                isEnabled: true,
                status: "connected",
                platformStatus: "active",
                platform: "threads",
              },
            ]
          : accounts,
      },
      "/v2/connections": {
        profileId: "p",
        platform: "threads",
        authUrl: login,
      },
    };
    return Response.json(result[u.pathname]);
  };
}
test("new connection goes directly to Threads and not a workspace signup", async () => {
  const w = threadsWorkspace(5, testEnv, fakeAPI());
  assert.equal(
    (await w.connect()).url,
    "https://www.threads.com/oauth/authorize",
  );
  await assert.rejects(
    threadsWorkspace(
      5,
      testEnv,
      fakeAPI({ login: "https://zernio.com/register" }),
    ).connect(),
    /threads_setup/,
  );
});
test("no account onboarding with saved cards, two connections or other profile", async () => {
  for (const opts of [
    { cards: [{}] },
    { accounts: [{}, {}] },
    { other: true },
  ]) {
    await assert.rejects(
      threadsWorkspace(5, testEnv, fakeAPI(opts)).connect(),
      /free_limit|workspace/,
    );
  }
});
test("only the linked personal profile is visible", async () => {
  assert.equal(
    (await threadsWorkspace(5, testEnv, fakeAPI({ attached: true })).get())
      .profile.label,
    "@mine",
  );
  await assert.rejects(
    threadsWorkspace(
      5,
      testEnv,
      fakeAPI({ attached: true, other: true }),
    ).get(),
  );
});
test("reject disabled or restricted personal Threads profiles", async () => {
  for (const fields of [
    { isEnabled: false },
    { platformStatus: "restricted" },
    { needsReconnection: true },
  ]) {
    await assert.rejects(
      zernioThreads("test", async () =>
        Response.json({ data: [{ ...account, ...fields }] }),
      ),
    );
  }
});

import { mergeConnections } from "../lib/connectionSummary.mjs";
test("existing Threads login survives enabled Composio integrations and outages", () => {
  for (const active of [null, [], [{ toolkit: { slug: "github" } }]]) {
    const result = mergeConnections(
      { existingThreadsLogin: true, enabled: [], connected: [] },
      ["github"],
      active,
    );
    assert.equal(result.existingThreadsLogin, true);
    assert.ok(!result.connected.includes("threads"));
    assert.equal(result.connected.includes("github"), Boolean(active?.length));
  }
});

test("Zernio retries keep one key per job and only poll by post ID", async () => {
  const calls = [];
  const fetcher = async (url, opt) => {
    if (url.includes("/accounts?")) return Response.json({ data: [account] });
    calls.push(opt);
    if (calls.length === 1) throw new DOMException("timeout", "TimeoutError");
    if (opt.method === "POST")
      return Response.json(
        { id: "posted", status: "pending" },
        { status: 202 },
      );
    return Response.json({
      id: "posted",
      platforms: [
        {
          platform: "threads",
          accountId: "a",
          status: "published",
          platformPostUrl: "https://www.threads.com/@example/post/1",
        },
      ],
    });
  };
  const channel = () => zernioThreads("test", fetcher);
  const key = crypto.randomUUID();
  const send = (id) => deliver(1, d, "a", id, channel, key);
  await assert.rejects(send(), { retryZernio: true });
  const created = await send();
  assert.equal(created.container, "posted");
  assert.match((await send(created.container)).message, /threads.com/);
  assert.deepEqual(
    calls.map((c) => c.headers["Idempotency-Key"]),
    [key, key, undefined],
  );
  assert.equal(calls[0].body, calls[1].body);
  assert.equal(calls[2].method, "GET");
});
test("rejected Zernio payload reports the reason without exposing raw input", async () => {
  const service = await zernioThreads("test", async (url, opt) =>
    opt.method === "POST"
      ? Response.json(
          { error: { code: "invalid_field_value", message: "private" } },
          { status: 400 },
        )
      : Response.json({ data: [account] }),
  );
  await assert.rejects(
    service.publish(d),
    (e) =>
      e.message.includes("400") &&
      e.message.includes("медиа") &&
      !e.message.includes("private"),
  );
});
