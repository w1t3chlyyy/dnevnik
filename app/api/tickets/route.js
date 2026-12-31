import { tickets } from "@/lib/tickets.mjs";
import { panelUser, unauthorized } from "@/lib/panelAuth";
export const maxDuration = 25;
export async function POST(req) {
  if (!(await panelUser(req))) return unauthorized();
  const input = await req.json().catch(() => null);
  if (!input)
    return Response.json({ error: "Неверный запрос" }, { status: 400 });
  return Response.json(await tickets(input));
}
