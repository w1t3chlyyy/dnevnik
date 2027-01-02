import { test } from "node:test";
import assert from "node:assert/strict";
import { accounts, managedAction, itemsFor, reads } from "../lib/composio.mjs";

function mock(t, handler) {
  const prev = process.env;
  process.env = {
    ...prev,
    COMPOSIO_API_KEY: "test",
    TELEGRAM_BOT_TOKEN: "example",
  };
  t.after(() => {
    process.env = prev;
  });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(new URL(url).origin, "https://backend.composio.dev");
    assert.equal(init.headers["x-api-key"], "test");
    return Response.json(
      handler(new URL(url), init.body && JSON.parse(init.body), init.method),
    );
  });
}
test("Composio isolates Telegram accounts and pins the approved tool and account", async (t) => {
  let owner;
  mock(t, (url, body) => {
    if (url.pathname.endsWith("/connected_accounts")) {
      owner = url.searchParams.get("user_ids");
      const item = {
        id: "ca_good",
        toolkit: { slug: "github" },
        user_id: owner,
        status: "ACTIVE",
      };
      return {
        items: [
          { ...item, id: "ca_bad", user_id: "another" },
          { ...item, account_type: "SHARED" },
          { ...item, status: "EXPIRED" },
          item,
        ],
      };
    }
    if (url.pathname.endsWith("/session")) {
      assert.equal(body.user_id, owner);
      assert.equal(body.instant, false);
      assert.equal(body.workbench.enable, false);
      assert.deepEqual(body.connected_accounts, { github: ["ca_good"] });
      assert.deepEqual(body.tools.github.enable, [reads.github[0]]);
      return { session_id: "test" };
    }
    assert.equal(body.tool_slug, reads.github[0]);
    return {
      result_type: "completed",
      data: {
        repositories: [
          { full_name: "u/repo", html_url: "https://github.com/u/repo" },
        ],
      },
    };
  });
  assert.equal((await accounts(15)).length, 1);
  const first = owner;
  assert.deepEqual((await managedAction(16, "github", "list")).items, [
    ["u/repo", "https://github.com/u/repo"],
  ]);
  assert.notEqual(first, owner);
  await assert.rejects(managedAction(16, "github", "write"));
  await assert.rejects(managedAction(16, "__proto__", "connect"));
});
test("connection flow accepts only Composio HTTPS pages", async (t) => {
  let dest = "https://connect.composio.dev/link/test";
  mock(t, (url, body) =>
    url.pathname.endsWith("/session")
      ? { session_id: "s" }
      : { redirect_url: dest },
  );
  assert.equal((await managedAction(12, "notion", "connect")).url, dest);
  dest = "https://composio.dev.example.org";
  await assert.rejects(managedAction(12, "notion", "connect"));
});
test("map all supported read-only results and refuse unknown structures", () => {
  const examples = {
    github: [{ full_name: "demo" }],
    notion: {
      results: [
        {
          properties: {
            Name: { type: "title", title: [{ plain_text: "demo" }] },
          },
        },
      ],
    },
    slack: { channels: [{ name: "demo" }] },
    trello: [{ name: "demo" }],
    todoist: { results: [{ content: "demo" }] },
    zoom: { meetings: [{ topic: "demo" }] },
    gitlab: [{ name: "demo" }],
    figma: { handle: "demo" },
    miro: { data: [{ name: "demo" }] },
    canva: { items: [{ title: "demo" }] },
    dropbox: { entries: [{ name: "demo" }] },
    instagram: { data: [{ caption: "demo" }] },
  };
  for (const k of Object.keys(reads))
    assert.equal(itemsFor(k, examples[k])[0][0], "demo", k);
  assert.throws(() => itemsFor("github", { error: "oops" }));
});

test("project actions pin each managed session to one read operation", async (t) => {
  const { managedProject } = await import("../lib/composio.mjs");
  let allowed;
  mock(t, (url, body) => {
    if (url.pathname.endsWith("/connected_accounts"))
      return {
        items: ["github", "gitlab", "figma"].map((slug) => ({
          id: "ca_" + slug,
          user_id: url.searchParams.get("user_ids"),
          status: "ACTIVE",
          toolkit: { slug },
        })),
      };
    if (url.pathname.endsWith("/session")) {
      const [key] = body.toolkits.enable;
      assert.deepEqual(body.connected_accounts[key], ["ca_" + key]);
      allowed = body.tools[key].enable;
      return { session_id: "test" };
    }
    assert.deepEqual(allowed, [body.tool_slug]);
    return {
      result_type: "completed",
      data: {
        response_data: body.tool_slug.startsWith("FIGMA")
          ? { images: { "3:4": "url" } }
          : [{ id: "abc1234" }],
      },
    };
  });
  for (const k of ["github", "gitlab"])
    assert.equal(
      (await managedProject(8, k, { path: "org/repo" }))[0].id,
      "abc1234",
    );
  assert.equal(
    (await managedProject(8, "figma", { file: "abcde", node: "3:4" })).images[
      "3:4"
    ],
    "url",
  );
});
test("two users only see their own Instagram when the provider returns mixed results",async t=>{
  const owners=new Set();
  mock(t,url=>{
    owners.add(url.searchParams.get("user_ids"));
    return {items:[...owners].map((user_id,i)=>({user_id,id:"ca_"+i,toolkit:{slug:"instagram"},status:"ACTIVE",account_type:"PRIVATE"}))};
  });
  for(const [uid,id] of [[1,"ca_0"],[2,"ca_1"],[1,"ca_0"]])
    assert.deepEqual((await accounts(uid)).map(x=>x.id),[id]);
});
