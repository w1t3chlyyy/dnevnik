// Daily reminders may run late after a retry, never before the requested minute.
export function dailyDue(time, last, now) {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time || "");
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return false;
  const local = new Date(now + 10800000);
  const elapsed =
    local.getUTCHours() * 60 +
    local.getUTCMinutes() -
    Number(match[1]) * 60 -
    Number(match[2]);
  return (
    elapsed >= 0 && elapsed < 15 && last !== local.toISOString().slice(0, 10)
  );
}

export async function dispatchReminders(db, api, now = Date.now()) {
  const iso = new Date(now).toISOString(),
    today = new Date(now + 10800000).toISOString().slice(0, 10);
  const results = { onceSent: 0, dailySent: 0, errors: [] };
  const { data, error } = await db
    .from("reminders")
    .select("id,type,cron_time,last_sent_date,message,users!inner(telegram_id)")
    .eq("active", true)
    .or(
      "type.is.null,type.eq.daily,and(type.eq.once,is_sent.eq.false,remind_at.lte." +
        iso +
        ")",
    );
  if (error) throw Error("reminder read failed");
  for (const row of data) {
    const once = row.type === "once";
    if (!once && !dailyDue(row.cron_time, row.last_sent_date, now)) continue;
    const patch = once
      ? { is_sent: true, sent_at: iso }
      : { last_sent_date: today };
    let claim = db
      .from("reminders")
      .update(patch)
      .eq("id", row.id)
      .eq("active", true);
    claim = once
      ? claim.eq("is_sent", false)
      : claim.or("last_sent_date.is.null,last_sent_date.neq." + today);
    const { data: claimed, error: claimError } = await claim
      .select("id")
      .maybeSingle();
    if (claimError) {
      results.errors.push("claim");
      continue;
    }
    if (!claimed) continue;
    try {
      await api.sendMessage(
        row.users.telegram_id,
        (once ? "⏰ " : "") + row.message,
      );
      results[once ? "onceSent" : "dailySent"]++;
    } catch (e) {
      results.errors.push("delivery");
      // Retry explicit transient rejections only. A lost response may mean delivery succeeded.
      if (e.error_code === 429 || e.error_code >= 500) {
        const undo = db
          .from("reminders")
          .update(
            once
              ? { is_sent: false, sent_at: null }
              : { last_sent_date: row.last_sent_date },
          )
          .eq("id", row.id);
        await (once
          ? undo.eq("sent_at", iso)
          : undo.eq("last_sent_date", today));
      }
    }
  }
  return results;
}
