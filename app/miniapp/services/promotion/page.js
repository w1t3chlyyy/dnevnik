"use client";
import { useEffect, useState, useRef } from "react";
import Section from "@/components/Section";
import { apiPost, apiGet } from "@/lib/apiClient";
import { formats, names, draft } from "@/lib/promotion.mjs";
import { ArrowUpRight, Eye, Send, RefreshCw } from "lucide-react";
import "../studio.css";
import "./promotion.css";

function open(url) {
  const tg = window.Telegram?.WebApp;
  if (tg?.openLink) tg.openLink(url);
  else window.open(url, "_blank", "noopener");
}
async function transfer(key, url, file, setProgress) {
  return new Promise((resolve, reject) => {
    const req = new XMLHttpRequest();
    req.open(key === "vk" ? "POST" : "PUT", url);
    const fail = () =>
      reject(
        Error(
          "Загрузка не подтверждена. Проверь видео в студии перед повторной попыткой.",
        ),
      );
    req.onerror = req.onabort = fail;
    req.upload.onprogress = (e) => {
      if (e.lengthComputable)
        setProgress(Math.floor((e.loaded / e.total) * 100));
    };
    req.onload = () => {
      let data;
      try {
        data = JSON.parse(req.responseText);
      } catch {
        return fail();
      }
      if (
        req.status < 200 ||
        req.status >= 300 ||
        data.error ||
        !(data.id || data.video_id)
      )
        return fail();
      resolve(
        key === "youtube"
          ? data.status?.publishAt
            ? "Запланировано в YouTube Studio · " +
              new Date(data.status.publishAt).toLocaleString("ru-RU")
            : "Видео загружено. Видимость — " +
              (data.status?.privacyStatus === "public"
                ? "публичное"
                : "проверь в YouTube Studio")
          : "Видео загружено в VK",
      );
    };
    if (key === "vk") {
      const body = new FormData();
      body.append("video_file", file);
      req.send(body);
    } else {
      req.setRequestHeader("Content-Type", "video/mp4");
      req.send(file);
    }
  });
}
export default function Promotion() {
  const [revision, revise] = useState(0);
  const [key, select] = useState("telegram");
  useEffect(() => {
    const k = new URLSearchParams(location.search).get("service");
    if (Object.hasOwn(names, k)) select(k);
  }, []);
  return (
    <section className="studio promo">
      <Section
        image="promotion"
        title="Продвижение"
        hint="Выбери площадку для публикации"
        back="services"
      />
      <div className="destinations">
        {Object.entries(names).map(([k, name]) => (
          <button key={k} aria-pressed={key === k} onClick={() => select(k)}>
            {k === "rutube" ? (
              <b>
                R<span>•</span>
              </b>
            ) : (
              <img alt="" src={"/brands/" + k + ".svg"} />
            )}{" "}
            {name}
          </button>
        ))}
      </div>
      <Composer
        key={key}
        service={key}
        onSchedule={() => revise((x) => x + 1)}
      />
      <Queue revision={revision} />
    </section>
  );
}
function Composer({ service: key, onSchedule }) {
  const [profile, account] = useState(null),
    [busy, wait] = useState(false),
    [msg, note] = useState(""),
    [preview, setPreview] = useState(null),
    [file, setFile] = useState(null),
    [progress, setProgress] = useState(null);
  const [input, set] = useState({
    key,
    mode: Object.keys(formats[key])[0],
    privacy: "private",
  });
  const { mode } = input,
    manual = key === "rutube",
    upload = ["vk", "youtube"].includes(key),
    story = mode.startsWith("story"),
    media = !manual && !upload && !["message", "post", "thread"].includes(mode);
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    if (query.get("service") === key)
      set((d) => ({
        ...d,
        target: query.get("target") || "",
        text: new URLSearchParams(location.hash.slice(1)).get("draft") || "",
      }));
  }, []);
  const update = (field, val) => {
    set({ ...input, [field]: val });
    note("");
    setPreview(null);
  };
  const api = async (op, nonce) => {
    const data = await apiPost("/api/promotion", {
      op,
      input: {
        ...input,
        publishAt: input.publishAt
          ? new Date(input.publishAt).toISOString()
          : null,
      },
      nonce,
    });
    if (data.error) throw Error(data.error);
    return data;
  };
  async function run(fn) {
    wait(true);
    note("");
    try {
      await fn();
    } catch (e) {
      note(e.message.replace(/^user:/, ""));
    } finally {
      wait(false);
      setProgress(null);
    }
  }
  const awaitingLogin=useRef(false);
  const [existingLogin, setExistingLogin] = useState(false);
  const [configured, configure] = useState(key !== "threads");
  const refresh = () =>
    run(async () => {
      account(null);
      if (["threads", "vk"].includes(key)) {
        const info = await apiGet("/api/integrations");
        const existing = key === "threads" && info.existingThreadsLogin;
        setExistingLogin(Boolean(existing));
        if(existing && !info.connected?.includes(key)){
          configure(false);
          return;
        }
        configure(Boolean(info.enabled?.includes(key)));
        if (info.enabled && !info.enabled.includes(key)) {
          configure(false);
          throw Error(
            "Для прямой публикации владелец приложения должен настроить " +
              (key === "vk" ? "VK ID" : "Threads OAuth в Meta") +
              ". Пока можно скопировать текст.",
          );
        }
      }
      account((await api("profile")).profile);
    });
  useEffect(() => {
    if (manual || key === "telegram") return;
    refresh();
    const tg=window.Telegram?.WebApp;
    const resume=()=>{
      if(!awaitingLogin.current || document.hidden)return;
      awaitingLogin.current=false;
      refresh();
    };
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("focus",resume);
    tg?.onEvent?.("activated",resume);
    return ()=>{
      document.removeEventListener("visibilitychange",resume);
      window.removeEventListener("focus",resume);
      tg?.offEvent?.("activated",resume);
    };
  }, []);
  const connect = () =>
    run(async () => {
      const data =
        key === "youtube"
          ? await apiGet("/api/drive/connect-url?apps=youtube,youtubeUpload")
          : await apiPost("/api/integrations", { key, op: existingLogin ? "link-existing-threads" : "connect" });
      if (!data.url) throw Error(data.error || "Подключение недоступно.");
      awaitingLogin.current=true;
      open(data.url);
      note("Вернись сюда после входа, чтобы проверить подключение.");
    });
  async function submit() {
    if (!preview) {
      if (upload && !file) throw Error("Выбери видео MP4.");
      const d = draft(input);
      const result = await api("preview");
      setPreview({ ...result, d });
      return;
    }
    let res = await api("publish", preview.nonce);
    let attempts = 0;
    while (res.processing && attempts++ < 8) {
      setPreview({ ...preview, ...res });
      note("Площадка обрабатывает публикацию…");
      await new Promise((resolve) => setTimeout(resolve, 5000));
      res = await api("publish", res.nonce);
    }
    if (res.processing) {
      setPreview({ ...preview, ...res });
      note("Публикация ещё обрабатывается. Продолжи проверку через минуту.");
      return;
    }
    if (input.publishAt && !upload) onSchedule();
    setPreview(null);
    note(
      res.upload
        ? await transfer(key, res.upload, file, setProgress)
        : res.message,
    );
  }
  const field = (k, label, placeholder = "") => (
    <label>
      {label}
      <input
        value={input[k] || ""}
        onChange={(e) => update(k, e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
  const studio =
    key === "vk"
      ? "https://vkvideo.ru/"
      : key === "youtube"
        ? "https://studio.youtube.com/"
        : "https://studio.rutube.ru/";
  return (
    <div className="compose">
      {key === "telegram" ? (
        <p>
          Публикация от имени бота. Добавь его администратором в свой канал или
          группу с правом отправки сообщений.
        </p>
      ) : manual ? (
        <p>
          Ручная загрузка в Студии RUTUBE. Подготовь подпись здесь, затем выбери
          ролик в Студии.
        </p>
      ) : (
        <div className="account">
          <strong>{profile?.label || names[key]}</strong>
          <div>
            {!profile && (configured || existingLogin) && (
              <button disabled={busy} onClick={connect}>
                {existingLogin ? "Связать мой Zernio" : key === "threads" ? "Подключить Threads" : "Подключить"}{" "}
                <ArrowUpRight size={15} />
              </button>
            )}
            <button disabled={busy} onClick={refresh}>
              <RefreshCw size={14} /> Проверить
            </button>
          </div>
        </div>
      )}
      <fieldset disabled={busy || !!preview} hidden={!!preview}>
        <div className="modes">
          {Object.entries(formats[key]).map(([id, label]) => (
            <button
              key={id}
              aria-pressed={mode === id}
              onClick={() => {
                set({
                  ...input,
                  mode: id,
                  media: "",
                  ...(id.startsWith("story") ? { text: "", tags: "" } : {}),
                });
                note("");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {key === "telegram" &&
          field("target", "Канал или группа", "@channel или −100…")}
        {(upload || manual) && field("title", "Заголовок", "Название ролика")}
        {upload && (
          <>
            <label>
              Видео MP4
              <input
                type="file"
                accept="video/mp4"
                onChange={(e) => setFile(e.target.files[0])}
              />
            </label>
            {!input.publishAt && (
              <label>
                Видимость
                <select
                  value={input.privacy}
                  onChange={(e) => update("privacy", e.target.value)}
                >
                  <option value="private">Только я</option>
                  <option value="public">Публично</option>
                </select>
              </label>
            )}
          </>
        )}
        {mode === "short" && (
          <p>
            Загрузи вертикальный ролик. Формат Shorts определяет площадка.
            {key === "youtube" ? " Для YouTube — до трёх минут." : ""}
          </p>
        )}
        {key === "vk" && (
          <p>Загрузка в раздел видео. Для клипов используй приложение VK.</p>
        )}
        {media &&
          field(
            "media",
            ["photo", "story"].includes(mode)
              ? "Прямая ссылка на фото JPEG"
              : "Прямая ссылка на видео MP4",
            "https://…",
          )}
        {key === "threads" && (
          <p>
            Для новой части напиши --- на отдельной строке. Медиа прикрепится к
            первой части.
          </p>
        )}
        {!story && (
          <>
            <label>
              {upload || manual ? "Описание" : "Текст"}
              <textarea
                rows={5}
                value={input.text || ""}
                onChange={(e) => update("text", e.target.value)}
                placeholder="Что хочешь рассказать?"
              />
            </label>
            {field("tags", "Хештеги", "#новости #видео")}
          </>
        )}
        {!manual && configured && key !== "vk" && (
          <>
            <label>
              Автопубликация · местное время
              <input
                type="datetime-local"
                value={input.publishAt || ""}
                onChange={(e) => update("publishAt", e.target.value)}
              />
            </label>
            {input.publishAt ? (
              <>
                <p>
                  {key === "youtube"
                    ? "Загрузи видео сейчас. YouTube откроет публичный доступ в заданное время. Менять дату и отменять публикацию можно в YouTube Studio."
                    : "Можно закрыть приложение после подтверждения. Очередь проверяется каждую минуту."}
                </p>
                <button onClick={() => update("publishAt", "")}>
                  Убрать дату
                </button>
              </>
            ) : (
              <p>Оставь пустым для отправки сразу.</p>
            )}
          </>
        )}
      </fieldset>
      {key === "threads" && !profile && (
        <p>
          {existingLogin ? "Для тех, у кого Threads уже подключён в Zernio. Выбери своё пространство с одним профилем Threads и разреши доступ к публикациям. Затем вернись в Telegram." : configured ? "После входа вернись в Telegram. Профиль обновится автоматически." : "Ожидается активация приложения Meta."}
        </p>
      )}
      {preview && (
        <div className="review">
          <small>
            {names[key]} · {formats[key][mode]}
          </small>
          <strong>{preview.profile.label}</strong>
          {input.publishAt && (
            <strong>
              {new Date(input.publishAt).toLocaleString("ru-RU")} ·{" "}
              {Intl.DateTimeFormat().resolvedOptions().timeZone}
            </strong>
          )}
          {upload && (
            <p>
              {file.name} ·{" "}
              {input.publishAt
                ? "Публично по расписанию"
                : input.privacy === "public"
                  ? "Публично"
                  : "Только я"}
            </p>
          )}
          <h3>{input.title}</h3>
          {preview.d.media && <p>{preview.d.media}</p>}
          {(key === "threads" ? preview.d.parts : [preview.d.text]).map(
            (t, i) => (
              <article key={i}>{t}</article>
            ),
          )}
        </div>
      )}
      <div role="status">
        {msg}
        {progress !== null && <progress value={progress} max="100" />}
      </div>
      {existingLogin && !profile ? null : manual || !configured ? (
        <button
          className="primary"
          onClick={() =>
            run(async () => {
              await navigator.clipboard.writeText(
                [
                  input.title,
                  input.text,
                  input.tags
                    ?.split(/[ ,]+/)
                    .filter(Boolean)
                    .map((x) => "#" + x.replace(/^#+/, ""))
                    .join(" "),
                ]
                  .filter(Boolean)
                  .join("\n\n"),
              );
              note("Скопировано");
            })
          }
        >
          Скопировать подпись
        </button>
      ) : (
        <button
          disabled={busy}
          className="primary"
          onClick={() =>
            run(async () => {
              try {
                await submit();
              } catch (e) {
                setPreview(null);
                throw e;
              }
            })
          }
        >
          {preview ? <Send size={17} /> : <Eye size={18} />}
          {busy
            ? progress !== null
              ? progress + "%"
              : "Обработка…"
            : preview
              ? preview.processing
                ? "Продолжить публикацию"
                : input.publishAt
                  ? upload
                    ? "Загрузить и запланировать"
                    : "Запланировать"
                  : key === "telegram"
                    ? "Отправить"
                    : upload
                      ? "Загрузить видео"
                      : "Опубликовать"
              : "Предпросмотр"}
        </button>
      )}
      {preview && (
        <button
          disabled={busy}
          onClick={() => {
            setPreview(null);
            note("");
          }}
        >
          Вернуться к черновику
        </button>
      )}
      {(manual || upload) && (
        <button onClick={() => open(studio)}>
          Открыть {names[key]} <ArrowUpRight size={16} />
        </button>
      )}
    </div>
  );
}

const statuses = {
  pending: "В очереди",
  running: "Отправляется",
  published: "Опубликовано",
  cancelled: "Отменено",
  failed: "Ошибка",
  unknown: "Нужна проверка",
};
function Queue({ revision }) {
  const [jobs, setJobs] = useState([]),
    [message, note] = useState("");
  async function refresh() {
    try {
      const data = await apiPost("/api/promotion", { op: "queue" });
      if (data.error) throw Error(data.error);
      setJobs(data.jobs);
      note("");
    } catch (e) {
      note(e.message);
    }
  }
  useEffect(() => {
    refresh();
  }, [revision]);
  useEffect(() => {
    if (!jobs.some((j) => ["pending", "running"].includes(j.status))) return;
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [jobs]);
  async function cancel(id) {
    try {
      const res = await apiPost("/api/promotion", {
        op: "cancel",
        input: { id },
      });
      await refresh();
      if (res.error) note(res.error);
    } catch {
      note("Проверь статус отправки.");
    }
  }
  return (
    <section className="scheduled">
      <div>
        <h2>Очередь</h2>
        <button onClick={refresh} aria-label="Обновить очередь">
          <RefreshCw size={18} />
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {!jobs.length && !message && (
        <small>
          Здесь появятся запланированные посты. Расписание YouTube хранится в
          YouTube Studio.
        </small>
      )}
      {jobs.map((j) => (
        <article key={j.id}>
          <small>
            {names[j.platform]} · {statuses[j.status]}
          </small>
          <strong>{j.destination}</strong>
          <time>{new Date(j.scheduled_at).toLocaleString("ru-RU")}</time>
          {j.result && <p>{j.result}</p>}
          {j.status === "pending" && (
            <button onClick={() => cancel(j.id)}>Отменить отправку</button>
          )}
        </article>
      ))}
    </section>
  );
}
