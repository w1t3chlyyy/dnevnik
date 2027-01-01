export const sections = {
  dashboard: "Главная",
  goals: "Цели",
  daily: "Сегодня",
  links: "Связи целей",
  charts: "Динамика",
  summary: "Итоги",
  nutrition: "Питание",
  contacts: "Контакты",
  services: "Каталог",
  "services/promotion": "Продвижение",
  settings: "Настройки",
  telegram: "Telegram",
};
const views = {
  nutrition_history: [
    "food_logs",
    "logged_at,meal_type,description,calories,protein,fat,carbs",
    "logged_at",
  ],
  progress: [
    "goals",
    "title,metric_unit,current_value,target_value,status,completed_at,goal_date,is_daily,hidden,created_at",
    "created_at",
  ],
  activities: [
    "activity_sessions",
    "activity,started_at,ended_at,duration_min",
    "started_at",
  ],
  queue: ["promotion_queue", "platform,scheduled_at,status", "scheduled_at"],
  telegram_settings: [
    "bot_settings",
    "auto_reply,chat_filter,reply_delay_sec,pause_on_owner_reply,owner_pause_hours",
  ],
  telegram_chats: [
    "business_chats",
    "name,username,status,ai_off,mute,last_message_at",
    "last_message_at",
  ],
};
export const diaryTools = [
  {
    type: "function",
    function: {
      name: "open_section",
      description:
        "Открыть нужный экран мини-приложения кнопкой. Для подключения, отключения, управления автоответами, отмены или подтверждения публикации предложи экран. Само открытие ничего не изменяет. " +
        JSON.stringify(sections),
      parameters: {
        type: "object",
        properties: {
          section: { type: "string", enum: Object.keys(sections) },
        },
        required: ["section"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_diary",
      description:
        "Чтение дневника. nutrition_history — питание и БЖУ за период, progress — динамика и архив целей, activities — отчёт по времени, queue — статусы и расписание публикаций, telegram_settings — настройки автоответов, telegram_chats — список чатов Telegram Business.",
      parameters: {
        type: "object",
        properties: {
          view: { type: "string", enum: Object.keys(views) },
          days: { type: "integer", minimum: 1, maximum: 90 },
        },
        required: ["view"],
      },
    },
  },
];
export function moscowStart(days, now = Date.now()) {
  const day = 86400000,
    offset = 10800000;
  return new Date(
    (Math.floor((now + offset) / day) - days + 1) * day - offset,
  ).toISOString();
}
export async function diaryRead(db, user, { view, days = 14 }) {
  if (
    !Object.hasOwn(views, view) ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 90 ||
    !user.id
  )
    return { error: "Уточни раздел и период от 1 до 90 дней." };
  const [table, fields, date] = views[view];
  const queue = view === "queue";
  if (queue && !user.telegram_id) return { error: "Нужен личный чат." };
  let q = db
    .from(table)
    .select(fields)
    .eq(queue ? "owner_id" : "user_id", queue ? user.telegram_id : user.id);
  if (["nutrition_history", "activities"].includes(view))
    q = q.gte(date, moscowStart(days));
  if (date) q = q.order(date, { ascending: false });
  const { data, error } = await q.limit(101);
  if (error || !Array.isArray(data))
    return { error: "Не удалось прочитать раздел. Попробуй позже." };
  const rows = data.slice(0, 100);
  const result = { view, rows, limited: data.length > 100 };
  if (view === "nutrition_history" || view === "activities") result.days = days;
  if (view === "nutrition_history") {
    const totals = {};
    for (const row of rows) {
      const d = new Date(Date.parse(row.logged_at) + 10800000)
        .toISOString()
        .slice(0, 10);
      const day = (totals[d] ??= {});
      for (const k of ["calories", "protein", "fat", "carbs"])
        day[k] = Math.round(((day[k] || 0) + Number(row[k] || 0)) * 100) / 100;
    }
    result.byDay = totals;
  }
  return result;
}
export function openSection(text) {
  const s = text.toLowerCase().trim();
  if (!/^(?:открой|перейди в|покажи раздел|дай ссылку на)\s/.test(s)) return;
  const name = s
    .replace(
      /^(?:открой|перейди в|покажи раздел|дай ссылку на)\s+(?:мне |раздел )?/,
      "",
    )
    .replace(/[.!?]+$/, "");
  return (
    Object.keys(sections).find((k) => sections[k].toLowerCase() === name) ||
    new Map([
      ["главную", "dashboard"],
      ["главную страницу", "dashboard"],
      ["сервисы", "services"],
      ["цели дня", "daily"],
      ["мои цели", "goals"],
      ["графики", "charts"],
      ["динамику", "charts"],
      ["очередь публикаций", "services/promotion"],
      ["автопубликации", "services/promotion"],
      ["телеграм", "telegram"],
    ]).get(name)
  );
}
