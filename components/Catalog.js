"use client";
import { useState, useEffect, useRef } from "react";
import {
  ChevronRight,
  ChevronLeft,
  ArrowUpRight,
  CheckCircle2,
} from "lucide-react";
import Link from "next/link";
import { services, groups, externalAction } from "@/lib/catalog.mjs";
import { apps } from "@/lib/googleApps.mjs";
import { apiGet, apiPost } from "@/lib/apiClient";
import GooglePanel from "./GooglePanel";
const custom = { slack: "✣", canva: "C", ya: "Я", contact: "G" };
function Badge({ k }) {
  const [name, icon] = services[k];
  return (
    <i className={"brand " + icon} aria-hidden>
      {custom[icon] || <img src={"/brands/" + icon + ".svg"} alt="" />}
    </i>
  );
}
const texts = {
  github: "Название репозитория",
  gitlab: "Название проекта",
  instagram: "Имя профиля",
  zoom: "Номер встречи",
  vk: "Ссылка для публикации",
};
export default function Catalog() {
  const modal = useRef(),
    seq = useRef(0);
  const [group, setGroup] = useState(0),
    [key, select] = useState(""),
    [q, search] = useState("");
  const [accounts, setAccounts] = useState({ enabled: [], connected: [] }),
    [result, setResult] = useState({}),
    [busy, wait] = useState(false);
  const [title, , keys] = groups[group];
  const [name, , hint, website] = services[key] || [];
  const linked = accounts.connected.includes(key),
    enabled = accounts.enabled.includes(key);
  const mail = ["mailru", "yandex", "gmail"].includes(key);
  async function refresh() {
    if (!window.Telegram?.WebApp?.initData) return;
    try {
      const data = await apiGet("/api/integrations");
      if (data.enabled) setAccounts(data);
    } catch {}
  }
  useEffect(() => {
    const visible = () => {
      if (!document.hidden) refresh();
    };
    refresh();
    document.addEventListener("visibilitychange", visible);
    window.Telegram?.WebApp?.onEvent?.("activated", visible);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.Telegram?.WebApp?.offEvent?.("activated", visible);
    };
  }, []);
  function reset(k = "") {
    seq.current++;
    wait(false);
    setResult({});
    select(k);
  }
  async function load(k, op, query) {
    if (!window.Telegram?.WebApp?.initData) {
      setResult({ error: "Откройте дневник из Telegram." });
      return;
    }
    const id = ++seq.current;
    wait(true);
    setResult({});
    try {
      const data = query
        ? await apiGet(
            "/api/integrations/search?q=" + encodeURIComponent(query),
          )
        : await apiPost("/api/integrations", { key: k, op });
      if (id !== seq.current) return;
      if (data.url) {
        window.Telegram.WebApp.openLink(data.url);
        setResult({ pending: true });
        return;
      }
      if (data.ok) {
        await refresh();
        reset();
        return;
      }
      setResult(data);
    } catch {
      setResult({ error: "Ошибка соединения. Повторите попытку." });
    } finally {
      if (id === seq.current) wait(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    try {
      if (key === "github") {
        load(key, "search", values.id);
        return;
      }
      const url = externalAction(key, values);
      if (window.Telegram?.WebApp?.initData)
        window.Telegram.WebApp.openLink(url);
      else window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setResult({ error: e.message });
    }
  }
  return (
    <GooglePanel>
      {({ open, granted }) => (
        <>
          <div className="catalog grouped">
            {groups.map(([label, desc, list], i) => (
              <button
                key={label}
                onClick={() => {
                  setGroup(i);
                  reset();
                  search("");
                  modal.current.showModal();
                  refresh();
                }}
              >
                <div className="pile">
                  {list.slice(0, 3).map((k) => (
                    <Badge k={k} key={k} />
                  ))}
                </div>
                <span>
                  {label}
                  <small>{desc}</small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
          </div>
          <dialog
            className="picker"
            ref={modal}
            onClick={(e) => {
              if (e.target === modal.current) modal.current.close();
            }}
          >
            <div>
              <button
                aria-label="Закрыть каталог"
                className="dismiss"
                onClick={() => modal.current.close()}
              >
                ×
              </button>
              {key && (
                <button className="gback" onClick={() => reset()}>
                  <ChevronLeft size={16} /> {title}
                </button>
              )}
              <h2>{key ? name : title}</h2>
              {!key ? (
                <>
                  {group === 5 && (
                    <input
                      placeholder="Найти приложение"
                      value={q}
                      onChange={(e) => search(e.target.value)}
                    />
                  )}
                  <div className="catalog">
                    {keys
                      .filter((k) =>
                        (services[k][0] + " " + k)
                          .toLowerCase()
                          .includes(q.toLowerCase().trim()),
                      )
                      .map((k) => {
                        const [label, , info] = services[k];
                        const active =
                          granted.includes(k) || accounts.connected.includes(k);
                        const subtitle = apps[k] ? apps[k][1] : info;
                        return (
                          <button
                            key={k}
                            onClick={() => {
                              if (apps[k] && k !== "gmail") {
                                open(k);
                                return;
                              }
                              reset(k);
                              if (accounts.connected.includes(k))
                                load(k, "list");
                              else if (
                                accounts.enabled.includes(k) &&
                                !accounts.offline
                              )
                                load(k, "connect");
                            }}
                          >
                            <Badge k={k} />
                            <span>
                              {label}
                              <small>
                                {!active &&
                                ((apps[k] && k !== "gmail") ||
                                  accounts.enabled.includes(k))
                                  ? "Подключить · " + subtitle
                                  : subtitle}
                              </small>
                            </span>
                            {active ? (
                              <CheckCircle2 color="#548dff" size={19} />
                            ) : apps[k] ||
                              accounts.enabled.includes(k) ||
                              k === "telegram" ? (
                              <ChevronRight size={18} />
                            ) : (
                              <ArrowUpRight size={17} />
                            )}
                          </button>
                        );
                      })}
                  </div>
                </>
              ) : (
                <>
                  {key === "telegram" ? (
                    <Link
                      className="action"
                      onClick={() => modal.current.close()}
                      href="/miniapp/telegram"
                    >
                      Управлять подключением
                    </Link>
                  ) : (
                    <>
                      {key === "gmail" && (
                        <button
                          className="action"
                          onClick={() => open("gmail")}
                        >
                          {granted.includes("gmail")
                            ? "Чтение подключено · Входящие"
                            : "Подключить Gmail"}
                        </button>
                      )}
                      {accounts.managed?.includes(key) && (
                        <p>
                          {accounts.offline
                            ? "Нет связи с Composio. Обнови статус."
                            : linked
                              ? "Подключено через Composio"
                              : "Вход через Composio. После подтверждения вернись в Telegram."}
                        </p>
                      )}
                      {(result.pending || accounts.offline) && (
                        <button className="action" onClick={refresh}>
                          Проверить подключение
                        </button>
                      )}
                      {enabled && !linked && !accounts.offline && (
                        <button
                          className="action"
                          disabled={busy}
                          onClick={() => load(key, "connect")}
                        >
                          Подключить {name}
                        </button>
                      )}
                      {linked && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() => load(key, "list")}
                          >
                            Обновить
                          </button>
                          <button
                            className="action"
                            disabled={busy}
                            onClick={() =>
                              load(
                                key,
                                accounts.daily?.includes(key)
                                  ? "daily-off"
                                  : "daily-on",
                              )
                            }
                          >
                            {accounts.daily?.includes(key)
                              ? "Отключить сводку"
                              : "Включить сводку в Telegram"}
                          </button>
                          <p>
                            Ежедневно с 09:00 до 10:00 МСК · до 5 записей в
                            личный чат
                          </p>
                          <button
                            className="ml-5"
                            onClick={() => {
                              if (
                                confirm(
                                  "Удалить подключение из дневника? Полностью отозвать разрешение можно в настройках сервиса.",
                                )
                              )
                                load(key, "disconnect");
                            }}
                          >
                            Отключить
                          </button>
                        </>
                      )}
                      {!enabled && !apps[key] && (
                        <p>
                          {key === "github"
                            ? "Доступен поиск открытых репозиториев."
                            : "Откроется приложение " +
                              name +
                              ". Прямое подключение аккаунта пока недоступно."}
                        </p>
                      )}
                      {(mail || texts[key]) && (
                        <form onSubmit={submit} className="mt-4">
                          {mail ? (
                            <>
                              <input
                                name="to"
                                required
                                type="email"
                                placeholder="Кому"
                              />
                              <input name="subject" placeholder="Тема" />
                              <textarea
                                name="body"
                                placeholder="Текст письма"
                                maxLength={1000}
                              />
                            </>
                          ) : (
                            <input
                              name={key === "vk" ? "url" : "id"}
                              required
                              maxLength={100}
                              placeholder={texts[key]}
                            />
                          )}
                          <button disabled={busy} className="action">
                            {mail
                              ? "Открыть черновик"
                              : key === "zoom"
                                ? "Перейти ко встрече"
                                : key === "vk"
                                  ? "Подготовить публикацию"
                                  : key === "instagram"
                                    ? "Открыть профиль"
                                    : "Найти"}
                          </button>
                        </form>
                      )}
                      {busy && <p>Загрузка…</p>}
                      {result.error && <p>{result.error}</p>}
                      {result.items?.length === 0 && <p>Ничего не найдено.</p>}
                      {result.items?.map(([label, url], i) => (
                        <a
                          className="result"
                          key={i}
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {label}
                        </a>
                      ))}
                      {website && (
                        <a
                          className="result"
                          target="_blank"
                          rel="noreferrer"
                          href={website}
                        >
                          Открыть {name} ↗
                        </a>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </dialog>
        </>
      )}
    </GooglePanel>
  );
}
