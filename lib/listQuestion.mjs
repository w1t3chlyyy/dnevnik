// Parse the question alone. Provider data stays in the local filter.
export async function listAnswer(question, items, total, parse) {
  if (
    !question ||
    !/сколько|како[йея]|котор|найди|есть ли|содерж|начина|заканчива|отсортируй|выбери|самы|длинн|коротк|сравни|что из/i.test(
      question,
    )
  )
    return null;
  const raw = await parse(
    "Разбери вопрос о списке. Верни JSON {filter:string,mode:string}. filter — точная подстрока названия из запроса без кавычек или пустая строка. mode — count (количество), search (поиск по названию), alphabet (по алфавиту), longest или shortest (по длине названия), unsupported (если нужны другие данные или действия). Не придумывай фильтры.",
    question,
    { jsonMode: true },
  );
  const { filter, mode } = JSON.parse(raw);
  if (
    typeof filter !== "string" ||
    !question.toLowerCase().includes(filter.toLowerCase())
  )
    return null;
  const rows = items.filter(([name]) =>
    name.toLowerCase().includes(filter.toLowerCase()),
  );
  const scope = "Среди полученных записей (" + items.length + ")";
  if (mode === "count")
    return {
      text:
        !filter && Number.isInteger(total)
          ? "Всего записей — " + total
          : scope + " найдено " + rows.length + ".",
    };
  if (
    !["search", "alphabet", "longest", "shortest"].includes(mode) ||
    (mode === "search" && !filter)
  )
    return {
      text: "Для точного ответа данных недостаточно. Доступны названия и ссылки из текущей выборки.",
      items,
    };
  if (!rows.length) return { text: scope + " совпадений нет." };
  if (mode === "alphabet") rows.sort(([a], [b]) => a.localeCompare(b, "ru"));
  if (["longest", "shortest"].includes(mode)) {
    const size = (mode === "longest" ? Math.max : Math.min)(
      ...rows.map(([s]) => s.length),
    );
    return { text: scope, items: rows.filter(([s]) => s.length === size) };
  }
  return { text: scope, items: rows };
}
