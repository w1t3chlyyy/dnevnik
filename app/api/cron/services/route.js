import { dailyJobs, claim } from "@/lib/serviceDigest";
import { action } from "@/lib/connections";
import { services } from "@/lib/catalog.mjs";
import { reads } from "@/lib/composio.mjs";
import { Api } from "grammy";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function GET(req) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return Response.json({ error: "unauthorized" }, { status: 401 });
  const api = new Api(process.env.TELEGRAM_BOT_TOKEN);
  const start = Date.now();
  const jobs = await dailyJobs(new Date().toISOString().slice(0, 10));
  let sent = 0,
    failed = 0;
  for (let i = 0; i < jobs.length && Date.now() - start < 24000; i += 4) {
    await Promise.all(
      jobs.slice(i, i + 4).map(async (job) => {
        const [, uid, key] = job.key.split(":");
        if (!/^[1-9]\d*$/.test(uid) || !Object.hasOwn(reads, key)) return;
        try {
          const { items } = await action(uid, key, "list");
          if (!(await claim(job))) return;
          const text =
            items
              .slice(0, 5)
              .map(([title]) => "• " + String(title).slice(0, 240))
              .join("\n") || "Список пуст.";
          await api.sendMessage(
            Number(uid),
            services[key][0] + " · утренняя сводка\n\n" + text,
            {
              protect_content: true,
              link_preview_options: { is_disabled: true },
            },
          );
          sent++;
        } catch {
          failed++;
        }
      }),
    );
  }
  return Response.json({ sent, failed, selected: jobs.length });
}
