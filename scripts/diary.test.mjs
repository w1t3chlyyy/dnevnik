import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  sections,
  openSection,
  diaryRead,
  moscowStart,
  diaryTools,
} from "../lib/diaryTools.mjs";
import { dailyDue, dispatchReminders } from "../lib/reminderClock.mjs";
const now = Date.parse("2026-12-31T21:05:00Z");
test("all twelve chat buttons point to real pages", () => {
  assert.equal(Object.keys(sections).length, 12);
  for (const [key, label] of Object.entries(sections)) {
    assert.equal(openSection("Открой " + label), key);
    assert.ok(existsSync("app/miniapp/" + key + "/page.js"));
  }
  assert.equal(openSection("Открой очередь публикаций"), "services/promotion");
  assert.equal(openSection("Какие у меня цели?"), undefined);
});
const user = { id: "uuid", telegram_id: 42 };
for (const view of diaryTools[1].function.parameters.properties.view.enum)
  test("private rows: " + view, async () => {
    let filter;
    const db = {
      from() {
        return this;
      },
      select() {
        return this;
      },
      eq(...args) {
        filter = args;
        return this;
      },
      order() {
        return this;
      },
      gte() {
        return this;
      },
      limit() {
        return {
          data: Array(101).fill({
            logged_at: new Date(now).toISOString(),
            calories: 20,
          }),
        };
      },
    };
    const r = await diaryRead(db, user, { view });
    assert.deepEqual(
      filter,
      view === "queue" ? ["owner_id", 42] : ["user_id", "uuid"],
    );
    assert.equal(r.limited, true);
    if (view === "nutrition_history")
      assert.equal(r.byDay["2027-01-01"].calories, 2000);
    db.limit = () => ({ error: true });
    assert.ok((await diaryRead(db, user, { view })).error);
  });
test("Moscow rollover, duplicate and early reminders", () => {
  assert.equal(moscowStart(1, now), "2026-12-31T21:00:00.000Z");
  assert.ok(dailyDue("00:05:00", null, now));
  assert.ok(!dailyDue("00:06", null, now));
  assert.ok(!dailyDue("00:05", "2027-01-01", now));
  assert.ok(!dailyDue("00:05", null, now + 900000));
});
for (const type of ["daily", "once"])
  test("atomic claim and transient rejection: " + type, async () => {
    let claimed = false,
      sent = 0;
    const row = {
      type,
      id: 1,
      cron_time: "00:05",
      last_sent_date: null,
      users: { telegram_id: 42 },
    };
    const db = {
      from() {
        return {
          data: [row],
          select() {
            return this;
          },
          eq() {
            return this;
          },
          or() {
            return this;
          },
          update(p) {
            if (p.is_sent === false || p.last_sent_date === null)
              claimed = false;
            return this;
          },
          maybeSingle() {
            if (claimed) return { data: null };
            claimed = true;
            return { data: { id: 1 } };
          },
        };
      },
    };
    const api = {
      sendMessage() {
        sent++;
      },
    };
    const fail = await dispatchReminders(
      db,
      {
        sendMessage() {
          throw { error_code: 429 };
        },
      },
      now,
    );
    assert.deepEqual(fail.errors, ["delivery"]);
    await Promise.all([
      dispatchReminders(db, api, now),
      dispatchReminders(db, api, now),
    ]);
    assert.equal(sent, 1);
  });
