export function inboxRequest(text) {
  const s = text.toLowerCase().replace(/ё/g, "е");
  if (!/письм|писем|входящ|почт|gmail|гмейл|имейл|e-?mail/.test(s)) return null;
  if (/напиши|составь|отправь|напомни|создай|черновик|ответь|удали|код входа/.test(s)) return null;
  if (/доступ|подключен/.test(s)) return {status:true};
  if (/сколько|количество|счетчик/.test(s)) return {count:true};
  if (!/последн|свеж|новы|новое|новых|непрочитан|пришл|приходил|проверь|покажи|прочти|прочитай|входящ|что (там |у меня )?(на|в|с) |доступ|открой/.test(s)) return null;
  const n = s.match(/(?:^|\s)(\d{1,2})(?=\s|$)/);
  return {limit:n ? Math.min(5,Math.max(1,Number(n[1]))) : /письма|писем|входящ/.test(s) && !/последнего письма/.test(s) ? 3 : 1,
    unread:/непрочитан/.test(s)};
}
export async function readInbox(users, request) {
  const opts = {timeout:8000};
  if (request.status) {
    await users.messages.list({userId:"me",labelIds:["INBOX"],maxResults:1,fields:"resultSizeEstimate"},opts);
    return "Чтение Gmail подключено. Можешь спросить «Что в последнем письме?»";
  }
  if (request.count) {
    const {data} = await users.labels.get({userId:"me",id:"INBOX",fields:"messagesUnread"},opts);
    return "Непрочитанных во входящих Gmail — " + (data.messagesUnread ?? 0);
  }
  const {data} = await users.messages.list({userId:"me", labelIds:request.unread ? ["INBOX","UNREAD"] : ["INBOX"],
    maxResults:request.limit,fields:"messages(id)"},opts);
  if (!data.messages?.length) return request.unread ? "Непрочитанных писем нет." : "Во входящих Gmail пусто.";
  const results = await Promise.all(data.messages.map(async ({id})=>{
    const {data:m} = await users.messages.get({userId:"me",id,format:"full",fields:"snippet,payload(headers)"},opts);
    const header = name => m.payload?.headers?.find(h=>h.name.toLowerCase()===name)?.value || "";
    const subject = header("subject"), preview = m.snippet || "";
    if (/verification|security code|passcode|password|sign.in|one.time|reset link|otp|подтвержд|парол|входа|код\b|код(?:\s|$)|\b\d{4,8}\b/i.test(header("from")+" "+subject+" "+preview))
      return "Возможно, это письмо для входа. Открой его в Gmail.";
    const clean = s=>s.replace(/https?:\/\/\S+/gi,"[ссылка]").replace(/[\r\n]+/g," ").trim().slice(0,220);
    return [clean(header("from")).slice(0,90),clean(subject).slice(0,120)||"Без темы",clean(preview)].filter(Boolean).join("\n");
  }));
  return "Gmail · фрагменты входящих\n\n"+results.join("\n\n");
}
