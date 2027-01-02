// Read-only release check. Never print Telegram URLs, IDs or credentials.
if (process.env.VERCEL_ENV === "production" && process.env.TELEGRAM_BOT_TOKEN) {
  async function read(method) {
    const result = await fetch("https://api.telegram.org/bot" + process.env.TELEGRAM_BOT_TOKEN + "/" + method, {
      signal: AbortSignal.timeout(5000)
    });
    if (!result.ok) throw Error("Telegram unavailable");
    return (await result.json()).result;
  }
  try {
    const [info,me] = await Promise.all([read("getWebhookInfo"),read("getMe")]);
    const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    const app = new URL(process.env.MINIAPP_URL || "https://larpixbot.vercel.app/miniapp/dashboard");
    const enabled = (name) => !info.allowed_updates?.length || info.allowed_updates.includes(name);
    console.log("Telegram readiness",JSON.stringify({
      webhookMatchesApp:info.url===new URL("/api/telegram",app).href,
      projectMatchesApp:domain ? app.host===domain : null,
      businessMode:!!me.can_connect_to_business,
      connections:enabled("business_connection") && enabled("business_message"),
      messages:enabled("message")
    }));
  } catch {
    console.warn("Telegram readiness unavailable");
  }
}

if (process.env.VERCEL_ENV === "production" && process.env.GOOGLE_CLIENT_ID) {
  const { googleLoginUrl } = await import("../lib/googleOAuth.mjs");
  const { googleRedirect } = await import("../lib/oauthRedirect.mjs");
  const params = new URL(googleLoginUrl("build-check", ["drive"])).searchParams;
  const uri = params.get("redirect_uri");
  const id = params.get("client_id");
  const expected = "https://dhustle.vercel.app/api/drive/oauth-callback";
  const checks = {
    registeredClient: id.startsWith("525102280394-hbmivp"),
    callbackMatches: uri === expected,
    previousCallbackMatches: googleRedirect({...process.env, GOOGLE_CLIENT_ID: ""}) === expected,
    secretConfigured: Boolean(process.env.GOOGLE_CLIENT_SECRET?.trim()),
  };
  console.log("Google OAuth readiness", JSON.stringify(checks));
  if (process.env.VERCEL_PROJECT_ID === "prj_VbbrSxMJTau7LsjbRvhLwCHPlTw9" &&
    (!checks.registeredClient || !checks.callbackMatches || !checks.secretConfigured))
    throw Error("Google OAuth configuration does not match Larpix Production");
}

if (process.env.VERCEL_ENV==="production" && process.env.COMPOSIO_API_KEY) {
  const {probe}=await import("../lib/composio.mjs");
  try { console.log("Composio readiness",JSON.stringify(await probe())); }
  catch { console.warn("Composio readiness unavailable"); }
}

// Bind incoming personal-data requests to the registered production webhook.
if (process.env.VERCEL_ENV==="production" && process.env.VERCEL_PROJECT_ID==="prj_VbbrSxMJTau7LsjbRvhLwCHPlTw9" && process.env.TELEGRAM_WEBHOOK_SECRET) {
  const bot="https://api.telegram.org/bot"+process.env.TELEGRAM_BOT_TOKEN+"/";
  const expected="https://larpixbot.vercel.app/api/telegram";
  const legacy="https://dnevnik-nine.vercel.app/api/telegram";
  const secret=process.env.TELEGRAM_WEBHOOK_SECRET.trim();
  if(!/^[a-zA-Z0-9_-]{1,256}$/.test(secret))throw Error("Invalid Telegram webhook secret format");
  const {result}=await fetch(bot+"getWebhookInfo",{signal:AbortSignal.timeout(6500)}).then(r=>r.json());
  if(![expected,legacy,"https://dhustle.vercel.app/api/telegram"].includes(result?.url))throw Error("Unexpected webhook destination");
  const response=await fetch(bot+"setWebhook",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({url:expected,secret_token:secret,allowed_updates:result.allowed_updates?.length ? [...new Set([...result.allowed_updates,"business_message","business_connection","edited_business_message","deleted_business_messages"])] : [],max_connections:result.max_connections}),
    signal:AbortSignal.timeout(6500)});
  if(!response.ok||!(await response.json()).ok)throw Error("Webhook verification setup failed");
  const current=await fetch(bot+"getMe",{signal:AbortSignal.timeout(6500)}).then(r=>r.json());
  if(current.result?.first_name!=="Larpix"){
    const rename=await fetch(bot+"setMyName",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({name:"Larpix"}),signal:AbortSignal.timeout(6500)});
    if(!rename.ok)console.warn("Telegram name update failed");
  }
  const menu = {type:"web_app",text:"Larpix",web_app:{url:"https://larpixbot.vercel.app/miniapp/dashboard"}};
  const setMenu=await fetch(bot+"setChatMenuButton",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({menu_button:menu}), signal:AbortSignal.timeout(6500)});
  if(!setMenu.ok)throw Error("Telegram menu update failed");
  for(let attempt=0;attempt<6;attempt++){
    await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));
    const [hook,button]=await Promise.all(["getWebhookInfo","getChatMenuButton"].map(method=>
    fetch(bot+method,{signal:AbortSignal.timeout(6500)}).then(r=>r.json()).then(data=>data.result)));
    if(hook?.url===expected && (!hook.allowed_updates?.length || ["business_message","business_connection","deleted_business_messages"].every(k=>hook.allowed_updates.includes(k))) && button?.web_app?.url===menu.web_app.url && button.text===menu.text)break;
    console.log("Telegram propagation", {hook:hook?.url===expected,menu:button?.web_app?.url===menu.web_app.url,label:button?.text===menu.text});
    if(attempt===5)throw Error("Telegram domain verification failed");
  }
  console.log("Telegram sender verification configured, Larpix webhook, business deletions and menu verified");
}
