import { randomBytes, createHmac } from "node:crypto";
import { verifyInitData } from "@/lib/verifyTelegram";
import { supabaseAdmin as db } from "@/lib/supabase";

function digest(id, key) {
  return createHmac("sha256", process.env.TELEGRAM_BOT_TOKEN)
    .update("gmail:" + id + ":" + key)
    .digest("hex");
}
function script(url, id, key) {
  return `const endpoint = ${JSON.stringify(url)};
function install(){
  pollInbox(true);
  for (const trigger of ScriptApp.getProjectTriggers()){
    if(trigger.getHandlerFunction()==="pollInbox") ScriptApp.deleteTrigger(trigger);
  }
  ScriptApp.newTrigger("pollInbox").timeBased().everyMinutes(5).create();
}
function pollInbox(initial){
  const state=PropertiesService.getUserProperties();
  const previous=JSON.parse(state.getProperty("seen")||"[]");
  const messages=Gmail.Users.Messages.list("me",{labelIds:["INBOX","UNREAD"],maxResults:100,fields:"messages/id"}).messages||[];
  const ids=messages.map(m=>m.id);
  const count=ids.filter(id=>!previous.includes(id)).length;
  if(initial!==true && count){
    UrlFetchApp.fetch(endpoint,{method:"post",contentType:"application/json",
      payload:JSON.stringify({id:"${id}",key:"${key}",count})});
  }
  state.setProperty("seen",JSON.stringify([...new Set([...ids,...previous])].slice(0,500)));
}`;
}
export async function POST(req) {
  const body = await req.json().catch(() => null);
  const denied = () =>
    Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!body) return denied();
  if (body.key) {
    const { id, key, count } = body;
    if (
      !/^\d{1,16}$/.test(id) ||
      !/^[a-f0-9]{64}$/.test(key) ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > 100
    )
      return denied();
    const now = new Date();
    const { data, error } = await db
      .from("bot_sessions")
      .update({ updated_at: now.toISOString() })
      .eq("key", "gmail:" + id)
      .eq("data->>digest", digest(id, key))
      .lt("updated_at", new Date(+now - 60000).toISOString())
      .select("key")
      .maybeSingle();
    if (error || !data) return denied();
    const result = await fetch(
      "https://api.telegram.org/bot" +
        process.env.TELEGRAM_BOT_TOKEN +
        "/sendMessage",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: id,
          text: "Gmail · Новых непрочитанных писем: " + count,
          reply_markup: {
            inline_keyboard: [
              [{ text: "Открыть Gmail", url: "https://mail.google.com/" }],
            ],
          },
        }),
      },
    );
    return Response.json({ ok: result.ok }, { status: result.ok ? 200 : 502 });
  }
  const init = req.headers.get("x-telegram-init-data");
  const user = init && verifyInitData(init);
  const age =
    Date.now() / 1000 - Number(new URLSearchParams(init).get("auth_date"));
  if (!user?.id || !(age >= 0 && age < 3600)) return denied();
  const key = randomBytes(32).toString("hex");
  const { error } = await db.from("bot_sessions").upsert({
    key: "gmail:" + user.id,
    data: body.disable ? {} : { digest: digest(user.id, key) },
    updated_at: new Date().toISOString(),
  });
  if (error)
    return Response.json(
      { message: "Не удалось сохранить настройку." },
      { status: 500 },
    );
  if (body.disable)
    return Response.json({
      message: "Уведомления отключены. Удалите триггер в Apps Script.",
    });
  return Response.json(
    {
      script: script(
        new URL("/api/mail", process.env.MINIAPP_URL || req.url).href,
        user.id,
        key,
      ),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
