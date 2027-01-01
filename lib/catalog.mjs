export const services = {
  gmail: ["Gmail", "gmail"],
  yandex: [
    "Яндекс Почта",
    "ya",
    "Написать письмо",
    "https://mail.yandex.ru/compose",
  ],
  mailru: [
    "Почта Mail",
    "maildotru",
    "Написать письмо",
    "https://e.mail.ru/compose/",
  ],
  docs: ["Google Документы", "googledocs"],
  sheets: ["Google Таблицы", "googlesheets"],
  drive: ["Google Диск", "googledrive"],
  slides: ["Google Презентации", "googleslides"],
  forms: ["Google Формы", "googleforms"],
  dropbox: ["Dropbox", "dropbox", "Файлы", "https://www.dropbox.com/home"],
  calendar: ["Google Календарь", "googlecalendar"],
  notion: ["Notion", "notion", "Страницы и базы", "https://www.notion.so/"],
  zoom: ["Zoom", "zoom", "Встречи", "https://zoom.us/join"],
  tasks: ["Google Задачи", "googletasks"],
  keep: ["Google Keep", "googlekeep", "Заметки", "https://keep.google.com/"],
  meet: [
    "Google Meet",
    "googlemeet",
    "Новая встреча",
    "https://meet.google.com/new",
  ],
  todoist: [
    "Todoist",
    "todoist",
    "Задачи",
    "https://app.todoist.com/app/today",
  ],
  threads:["Threads","threads","Мои публикации","https://www.threads.com/"],
  instagram: [
    "Instagram",
    "instagram",
    "Публикации бизнес-аккаунта",
    "https://www.instagram.com/",
  ],
  telegram: ["Telegram", "telegram", "Чаты и автоответы", "/miniapp/telegram"],
  vk: ["ВКонтакте", "vk", "Поделиться ссылкой", "https://vk.com/"],
  youtube: ["YouTube", "youtube"],
  figma: ["Figma", "figma", "Профиль и экспорт фреймов", "https://www.figma.com/files/"],
  canva: ["Canva", "canva", "Дизайны", "https://www.canva.com/"],
  miro: ["Miro", "miro", "Доски", "https://miro.com/app/dashboard/"],
  slack: ["Slack", "slack", "Каналы", "https://app.slack.com/"],
  trello: ["Trello", "trello", "Доски", "https://trello.com/"],
  github: ["GitHub", "github", "Мои репозитории и поиск", "https://github.com/"],
  gitlab: [
    "GitLab",
    "gitlab",
    "Проекты",
    "https://gitlab.com/dashboard/projects",
  ],
  contacts: ["Google Контакты", "contact"],
};
export const groups = [
  ["Почта", "Письма и входящие", ["gmail", "yandex", "mailru"]],
  [
    "Документы",
    "Тексты, таблицы и файлы",
    ["docs", "sheets", "drive", "slides", "forms", "dropbox"],
  ],
  [
    "Календарь и заметки",
    "События, задачи и встречи",
    ["calendar", "notion", "zoom", "tasks", "keep", "meet", "todoist"],
  ],
  [
    "Соцсети",
    "Профили, чаты и публикации",
    ["instagram", "telegram", "vk", "youtube"],
  ],
  ["Дизайн", "Макеты, доски и графика", ["figma", "canva", "miro"]],
  [
    "Все сервисы",
    "Slack, Trello, GitHub и ещё " + (Object.keys(services).length - 3),
    [
      "slack",
      "trello",
      "github",
      ...Object.keys(services).filter(
        (k) => !["slack", "trello", "github"].includes(k),
      ),
    ],
  ],
];
export function externalAction(key, values) {
  const { url, id, to, subject, body } = values;
  const esc = encodeURIComponent;
  if (key === "zoom" && id) {
    const n = id.replace(/[ -]/g, "");
    if (!/^\d{9,11}$/.test(n)) throw Error("Нужны 9–11 цифр номера встречи.");
    return "https://zoom.us/j/" + n;
  }
  if (key === "vk" && url) {
    if (!/^https?:\/\//i.test(url)) throw Error("Укажите полную ссылку");
    return "https://vk.com/share.php?url=" + esc(url);
  }
  if (["mailru", "yandex", "gmail"].includes(key) && to) {
    const base =
      key === "gmail"
        ? "https://mail.google.com/mail/?view=cm&fs=1&"
        : services[key][3] + "?";
    return (
      base +
      new URLSearchParams(
        key === "gmail" ? { to, su: subject, body } : { to, subject, body },
      )
    );
  }
  if (key === "github" && id)
    return "https://github.com/search?type=repositories&q=" + esc(id);
  if (key === "gitlab" && id)
    return "https://gitlab.com/explore/projects?name=" + esc(id);
  if (key === "instagram" && id) {
    if (!/^@?[\w.]{1,30}$/.test(id)) throw Error("Проверьте имя профиля.");
    return "https://www.instagram.com/" + id.replace(/^@/, "") + "/";
  }
  return services[key][3];
}
