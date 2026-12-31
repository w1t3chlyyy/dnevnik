export const apps = {
  drive: ["Диск", "Файлы, созданные через дневник", "drive.file"],
  docs: ["Документы", "Создать и открыть документ", "drive.file", "document"],
  sheets: ["Таблицы", "Создать и открыть таблицу", "drive.file", "spreadsheet"],
  slides: [
    "Презентации",
    "Создать и открыть презентацию",
    "drive.file",
    "presentation",
  ],
  forms: ["Формы", "Создать форму", "drive.file", "form"],
  gmail: ["Gmail", "Счётчик непрочитанных во входящих", "gmail.labels"],
  calendar: ["Календарь", "Ближайшие события", "calendar.events.readonly"],
  tasks: ["Задачи", "Незавершённые в основном списке", "tasks.readonly"],
  contacts: ["Контакты", "Имена из адресной книги", "contacts.readonly"],
  youtube: ["YouTube", "Мои плейлисты", "youtube.readonly"],
};
export const scopesFor = (keys) => [
  ...new Set(
    keys
      .filter((k) => Object.hasOwn(apps, k))
      .map((k) => "https://www.googleapis.com/auth/" + apps[k][2]),
  ),
];
