export function markets(query) {
  const q = encodeURIComponent(query.trim());
  return [
    ["Ozon", "https://www.ozon.ru/search/?text=" + q],
    [
      "Wildberries",
      "https://www.wildberries.ru/catalog/0/search.aspx?search=" + q,
    ],
    ["Яндекс Маркет", "https://market.yandex.ru/search?text=" + q],
  ];
}
const cities = {
  москва: "MOW",
  "санкт-петербург": "LED",
  спб: "LED",
  сочи: "AER",
  казань: "KZN",
  екатеринбург: "SVX",
  новосибирск: "OVB",
  дубай: "DXB",
  стамбул: "IST",
  ереван: "EVN",
  тбилиси: "TBS",
  уфа: "UFA",
  самара: "KUF",
  минск: "MSQ",
  калининград: "KGD",
};
function iata(city) {
  const value = city.trim().toLowerCase();
  return Object.hasOwn(cities, value)
    ? cities[value]
    : /^[a-z]{3}$/.test(value)
      ? value.toUpperCase()
      : null;
}
export function flight(from, to, date) {
  const a = iata(from),
    b = iata(to);
  if (!a || !b || a === b)
    throw Error(
      "Укажите разные города или коды аэропортов, например MOW и LED.",
    );
  const d = new Date(date + "T00:00:00Z");
  const today = new Date(Date.now() + 10800000).toISOString().slice(0, 10);
  if (
    !Number.isFinite(+d) ||
    d.toISOString().slice(0, 10) !== date ||
    date < today ||
    +d - Date.parse(today) > 364 * 86400000
  )
    throw Error("Выберите дату в ближайшие 365 дней.");
  return [
    [
      "Авиасейлс · " + a + " → " + b,
      "https://www.aviasales.ru/search/" +
        a +
        date.slice(8) +
        date.slice(5, 7) +
        b +
        "1",
    ],
  ];
}
async function get(url) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(4500),
    next: { revalidate: 900 },
  });
  if (!r.ok) throw Error();
  return r.json();
}
export async function weather(city) {
  if (city.length < 2 || city.length > 80) return "Укажите название города.";
  try {
    const place = (
      await get(
        "https://geocoding-api.open-meteo.com/v1/search?language=ru&count=1&name=" +
          encodeURIComponent(city),
      )
    ).results?.[0];
    if (!place) return "Город не найден. Уточните название.";
    const { current, daily } = await get(
      "https://api.open-meteo.com/v1/forecast?latitude=" +
        place.latitude +
        "&longitude=" +
        place.longitude +
        "&current=temperature_2m,apparent_temperature&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3",
    );
    const temp = (n) => (Number.isFinite(n) ? Math.round(n) + "°" : "—");
    return [
      place.name + ", " + place.country + " · " + temp(current.temperature_2m),
      "Ощущается как " + temp(current.apparent_temperature),
      ...["Сегодня", "Завтра", "Послезавтра"].map(
        (day, i) =>
          day +
          "  " +
          temp(daily.temperature_2m_min[i]) +
          " … " +
          temp(daily.temperature_2m_max[i]) +
          "  ·  осадки " +
          (daily.precipitation_probability_max[i] ?? "—") +
          "%",
      ),
    ].join("\n");
  } catch {
    return "Не удалось загрузить прогноз. Попробуйте позже.";
  }
}

export const serviceTools = [
  ["get_weather", "Прогноз на 3 дня. Город в именительном падеже.", ["city"]],
  [
    "search_products",
    "Поиск товара на Ozon, Wildberries и Яндекс Маркете. Только название и характеристики.",
    ["query"],
  ],
  [
    "search_flights",
    "Поиск билета в одну сторону на одного. from и to — коды IATA, date — YYYY-MM-DD.",
    ["from", "to", "date"],
  ],
].map(([name, description, required]) => ({
  type: "function",
  function: {
    name,
    description,
    parameters: {
      type: "object",
      required,
      properties: Object.fromEntries(
        required.map((key) => [key, { type: "string" }]),
      ),
    },
  },
}));

export async function handleService(name, args) {
  const tool = serviceTools.find((t) => t.function.name === name);
  if (!tool) return null;
  if (
    tool.function.parameters.required.some(
      (k) =>
        typeof args?.[k] !== "string" ||
        !args[k].trim() ||
        args[k].length > 140,
    )
  )
    return { message: "Уточни недостающие параметры у пользователя." };
  if (name === "get_weather")
    return { message: await weather(args.city.trim()) };
  try {
    const links =
      name === "search_products"
        ? markets(args.query)
        : flight(args.from, args.to, args.date);
    return {
      links,
      message:
        "Подготовлены кнопки поиска: " +
        links.map(([title]) => title).join(", ") +
        ". Цены и наличие доступны после перехода.",
    };
  } catch (e) {
    return { message: e.message };
  }
}
