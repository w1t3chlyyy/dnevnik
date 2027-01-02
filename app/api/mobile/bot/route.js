export const dynamic="force-dynamic";
export async function GET(){
 try{
  const r=await fetch("https://api.telegram.org/bot"+process.env.TELEGRAM_BOT_TOKEN+"/getMe",{cache:"no-store",signal:AbortSignal.timeout(5000)});
  const username=(await r.json()).result?.username;
  if(username&&/^\w+$/.test(username))return Response.redirect("https://t.me/"+username+"?start=mobile",302);
 }catch{}
 return new Response("Открой личный чат Larpix в Telegram и отправь /app",{status:503,headers:{"content-type":"text/plain; charset=utf-8"}});
}
