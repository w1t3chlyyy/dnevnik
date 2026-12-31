import { grantedApps, googleData, googleFailure } from "@/lib/googleData.mjs";
import { panelUser, unauthorized } from "@/lib/panelAuth";
import { getOAuthClient } from "@/lib/googleDrive";
import { apps } from "@/lib/googleApps.mjs";
const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function handle(req, create) {
  const user = await panelUser(req);
  if (!user) return unauthorized();
  if (!user.google_refresh_token) return reply({ connected: false });
  const auth = getOAuthClient(user);
  const body = create
    ? await req.json()
    : {
        pageToken: new URL(req.url).searchParams.get("pageToken") || undefined,
      };
  const key = create ? body.app : new URL(req.url).searchParams.get("app");
  try {
    if (!key && !create) {
      return reply({ connected: true, granted: await grantedApps(auth) });
    }
    if (!Object.hasOwn(apps, key))
      return reply({ error: "Неизвестное приложение" }, 400);
    const result = await googleData(auth, key, create, body);
    return reply(result, result.error ? 400 : 200);
  } catch (e) {
    return reply({ error: googleFailure(e) }, 502);
  }
}
export const GET = (req) => handle(req, false);
export const POST = (req) => handle(req, true);
