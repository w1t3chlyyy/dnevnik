"use client";
import { useEffect, useState, useRef } from "react";
import { SlidersHorizontal } from "lucide-react";
import { apiGet, apiPost } from "@/lib/apiClient";
import { apps } from "@/lib/googleApps.mjs";
export default function GooglePanel({ children }) {
  const modal = useRef(),
    seq = useRef(0);
  const [account, setAccount] = useState({}),
    [pick, setPick] = useState(["drive"]),
    [key, select] = useState(""),
    [busy, setBusy] = useState(false),
    [items, list] = useState([]),
    [nextPage, setNextPage] = useState(""),
    [note, say] = useState("");
  async function refresh() {
    if (!window.Telegram?.WebApp?.initData) return;
    try {
      const a = await apiGet("/api/google");
      setAccount(a);
      if (a.granted?.length)
        setPick([...new Set(a.granted.map((k) => (apps[k][3] ? "drive" : k)))]);
    } catch {
      setAccount({ error: "Нет связи с Google." });
    }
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
  function open(k) {
    seq.current++;
    say("");
    list([]);
    setNextPage("");
    setBusy(false);
    const allowed = account.granted?.includes(k);
    select(allowed ? k : "");
    modal.current.showModal();
    if (k && !allowed) {
      // Google merges existing grants for the same account. Never copy them to a new account.
      const selected = [apps[k][3] ? "drive" : k];
      setPick(selected);
      return run(() =>
        apiGet("/api/drive/connect-url?apps=" + selected.join(",")),
      );
    }
    if (allowed) run(() => apiGet("/api/google?app=" + k));
  }
  async function run(fn, append = false) {
    if (!window.Telegram?.WebApp?.initData) {
      say("Откройте приложение из чата с ботом.");
      return;
    }
    const id = ++seq.current;
    setBusy(true);
    say("");
    try {
      const result = await fn();
      if (seq.current !== id) return;
      if (result.error) {
        say(
          result.error === "unauthorized"
            ? "Сначала откройте чат с ботом."
            : result.error,
        );
        return;
      }
      if (result.url) {
        modal.current.close();
        window.Telegram.WebApp.openLink(result.url);
        return;
      }
      if (result.ok) {
        modal.current.close();
        setAccount({});
        setPick(["drive"]);
        return;
      }
      setNextPage(result.next || "");
      list((prev) => [...(append ? prev : []), ...(result.items || [])]);
      if (!result.items?.length) say("Здесь пока пусто.");
    } catch {
      say("Не удалось загрузить данные. Повторите попытку.");
    } finally {
      if (seq.current === id) setBusy(false);
    }
  }
  return (
    <section className="gapps" id="google">
      {children({ open, granted: account.granted || [] })}
      <button className="blue-action w-full" onClick={() => open("")}>
        {account.connected ? "Управлять доступом" : "Подключить Google"}
        <SlidersHorizontal size={18} />
      </button>
      {account.error && <p>{account.error}</p>}
      <button onClick={refresh} className="py-3 text-sm">
        Обновить подключения
      </button>
      <dialog
        ref={modal}
        onClick={(e) => {
          if (e.target === modal.current) modal.current.close();
        }}
      >
        <div>
          <button
            className="dismiss"
            aria-label="Закрыть"
            onClick={() => modal.current.close()}
          >
            ×
          </button>
          <h2>{key ? apps[key][0] : "Доступ Google"}</h2>
          {!key ? (
            <>
              <p>
                Выберите приложения и подтвердите доступ в Google. Диск включает
                создание документов, таблиц, презентаций и форм.
              </p>
              {Object.entries(apps)
                .filter(([, v]) => !v[3])
                .map(([k, [label, hint]]) => (
                  <label className="pick" key={k}>
                    <input
                      type="checkbox"
                      checked={pick.includes(k)}
                      onChange={(e) =>
                        setPick(
                          e.target.checked
                            ? [...pick, k]
                            : pick.filter((i) => i !== k),
                        )
                      }
                    />
                    <span>
                      {label}
                      <small>{hint}</small>
                    </span>
                  </label>
                ))}
              <p>
                Gmail даст доступ к чтению почты. По запросу в личном чате бот
                покажет отправителя, тему и фрагмент письма. Отправлять и
                удалять письма он не сможет.
              </p>
                <p>Google может показать предупреждение о непроверенном приложении. Если доверяете Larpix, раскройте «Дополнительные настройки» и проверьте адрес и разрешения. Ссылка «Перейти» доступна только когда Google разрешает продолжить.</p>
              {account.connected && (
                <p>При выборе другого аккаунта он заменит текущий. Google может сохранить ранее выданные этому приложению права. Отозвать их можно в настройках Google.</p>
              )}
              <button
                className="action"
                disabled={!pick.length || busy}
                onClick={() =>
                  run(() =>
                    apiGet("/api/drive/connect-url?apps=" + pick.join(",")),
                  )
                }
              >
                Выбрать аккаунт
              </button>
              {account.connected && (
                <button
                  className="pt-4"
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Отключить все сервисы Google?"))
                      run(() => apiPost("/api/drive/disconnect"));
                  }}
                >
                  Отключить Google
                </button>
              )}
            </>
          ) : (
            <>
              {apps[key][3] && (
                <form
                  key={key}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const title = new FormData(e.currentTarget).get("title");
                    run(() => apiPost("/api/google", { app: key, title }));
                  }}
                >
                  <input
                    required
                    maxLength={120}
                    name="title"
                    placeholder="Название файла"
                  />
                  <button disabled={busy} className="action">
                    Создать
                  </button>
                </form>
              )}
              {key === "youtube" && (
                <p>
                  Собственные плейлисты выбранного канала. Чужие сохранённые
                  подборки сюда не входят.
                </p>
              )}
              {items.map(([name, url], i) => (
                <a
                  key={i}
                  className="result"
                  target="_blank"
                  rel="noreferrer"
                  href={url?.startsWith("https://") ? url : undefined}
                >
                  {name}
                </a>
              ))}
              {key === "youtube" && nextPage && (
                <button
                  className="action"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () =>
                        apiGet(
                          "/api/google?app=youtube&pageToken=" +
                            encodeURIComponent(nextPage),
                        ),
                      true,
                    )
                  }
                >
                  Показать ещё
                </button>
              )}
            </>
          )}
          <p role="status">{busy ? "Загружаю…" : note}</p>
        </div>
      </dialog>
    </section>
  );
}
