import test from "node:test";
import assert from "node:assert/strict";
import { intent, projectReply, commitText } from "../lib/projectChat.mjs";
import { operation, unwrap } from "../lib/projectReads.mjs";
import { listAnswer } from "../lib/listQuestion.mjs";
import { sendExport } from "../lib/projectFile.mjs";
const context = () => ({
  chat: { type: "private", id: 8 },
  from: { id: 8 },
  session: {},
  reply: (x) => x,
});
const run = (ctx, text, ops) =>
  projectReply(
    ctx,
    { telegram_id: 8 },
    intent(text, ctx.session.pendingProject),
    ops,
  );
test("commits by short name, branch and GitLab subgroup", async () => {
  const ops = {
    summary: async () => ({ connected: ["github"] }),
    action: async () => ({ items: [["user/dnevnik"]] }),
    read: async (id, k, q) => {
      assert.equal(id, 8);
      assert.equal(k, "github");
      assert.deepEqual(operation(k, q)[1], {
        owner: "user",
        repo: "dnevnik",
        sha: "fix/login",
        per_page: 1,
      });
      return unwrap({
        data: {
          commits: [
            {
              sha: "abcdef1",
              commit: { author: { name: "Тимур" }, message: "fix login" },
            },
          ],
        },
      });
    },
  };
  assert.match(
    await run(
      context(),
      "Скажи какой последний коммит в дневнике dnevnik в ветке fix/login",
      ops,
    ),
    /Тимур.*\nhttps:\/\/github.com\/user\/dnevnik\/commit\/abcdef1/,
  );
  const q = intent(
    "Покажи 3 последних коммита https://gitlab.com/org/team/project",
  );
  assert.equal(operation(q.key, q)[1].project_id, "org%2Fteam%2Fproject");
  assert.equal(q.count, 3);
  assert.match(
    commitText(q.key, q.path, [{ title: "update", id: "aabc123" }], 3),
    /project\/-\/commit/,
  );
  assert.throws(() => operation("github", { path: "../secret" }));
  assert.equal(intent("Напомни проверить коммиты"), null);
});
test("ambiguous repositories require selection, private chat enforced", async () => {
  const ctx = context(),
    ops = {
      summary: async () => ({ connected: ["github"] }),
      action: async () => ({ items: [["a/app"], ["b/app"]] }),
    };
  assert.match(await run(ctx, "последний коммит app", ops), /Уточни/);
  ctx.chat.type = "group";
  assert.match(await run(ctx, "https://github.com/b/app", ops), /личный/);
});
test("Frame 35 follow-up, recursive exact search, duplicate and node URL", async () => {
  const ctx = context(),
    node = { type: "FRAME", name: "Frame 35", id: "2:4" };
  const children = [node];
  const ops = {
    read: async (id, k, q) =>
      q.node
        ? { images: { [q.node]: "link" } }
        : { document: { children: [{ children }] } },
    send: async (ctx, url, fmt) => url + fmt,
  };
  assert.match(
    await run(ctx, "у меня макет в фигме Frame 35 - экспортируй в PDF", ops),
    /ссылку/,
  );
  assert.equal(
    await run(ctx, "https://www.figma.com/design/abcdefgh/file", ops),
    "linkpdf",
  );
  children.push({ ...node, id: "3:5" });
  assert.match(
    await run(ctx, "Экспортируй Frame 35 https://figma.com/design/abcdef", ops),
    /несколько/,
  );
  assert.equal(
    await run(ctx, "https://figma.com/design/abcdef?node-id=3-5", ops),
    "linkpng",
  );
  assert.equal(
    operation("figma", { file: "abcdef", node: "3:5" })[1].ids,
    "3:5",
  );
  await assert.rejects(sendExport(ctx, "https://example.com/test", "png"));
});
test("local filtering never sends list to model", async () => {
  const rows = [
    ["private", "link"],
    ["second", "link"],
  ];
  const answer = await listAnswer("найди sec", rows, null, async (...args) => {
    assert.ok(!JSON.stringify(args).includes("private"));
    return '{"mode":"search","filter":"sec"}';
  });
  assert.deepEqual(answer.items, [rows[1]]);
});
test("export uploaded as a Telegram document without disclosing the temporary URL", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(new Uint8Array([1, 2, 3])),
  );
  const ctx = {
    replyWithDocument: async (file, options) => [
      file.filename,
      options.protect_content,
    ],
  };
  assert.deepEqual(
    await sendExport(
      ctx,
      "https://figma-alpha-api.s3.us-west-2.amazonaws.com/images/file",
      "pdf",
    ),
    ["Frame.pdf", false],
  );
});
