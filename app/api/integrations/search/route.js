import { panelUser, unauthorized } from "@/lib/panelAuth";
export async function GET(req) {
  if (!(await panelUser(req))) return unauthorized();
  const q = new URL(req.url).searchParams.get("q")?.trim();
  if (!q || q.length > 100)
    return Response.json(
      { error: "Введите название репозитория." },
      { status: 400 },
    );
  try {
    const url =
      "https://api.github.com/search/repositories?per_page=8&q=" +
      encodeURIComponent(q);
    const res = await fetch(url, {
      headers: { "User-Agent": "Dnevnik-Mini-App" },
      signal: AbortSignal.timeout(6500),
      next: { revalidate: 180 },
    });
    if (!res.ok) throw Error();
    const { items } = await res.json();
    return Response.json({
      items: items.map((r) => [
        r.full_name + " · ★ " + r.stargazers_count,
        r.html_url,
      ]),
    });
  } catch {
    return Response.json(
      { error: "GitHub временно недоступен. Откройте поиск на сайте." },
      { status: 502 },
    );
  }
}
