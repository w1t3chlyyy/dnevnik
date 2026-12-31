"use client";
import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import { markets, flight } from "@/lib/services.mjs";
import { apiGet, apiPost } from "@/lib/apiClient";
import "./studio.css";

const cards = [
  ["Покупки", "Три площадки", "orbit"],
  ["Билеты", "Авиарейсы", "stack"],
  ["Погода", "На три дня", "sky"],
  ["Почта", "Gmail", "rings"],
];
const pages = [
  ["Цели", "goals"],
  ["На сегодня", "daily"],
  ["Питание", "nutrition"],
  ["Графики", "charts"],
  ["Итоги", "summary"],
  ["Настройки", "settings"],
];
export default function Studio() {
  const dialog = useRef(null);
  const [mode, setMode] = useState(0),
    [date, setDate] = useState(""),
    [count, setCount] = useState(null);
  const [links, setLinks] = useState([]),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    setDate(
      new Date().toLocaleDateString("ru", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    );
    if (window.Telegram?.WebApp?.initData)
      apiGet("/api/goals")
        .then((r) => {
          if (r.goals)
            setCount(
              r.goals.filter((g) => g.status === "active" && !g.is_daily)
                .length,
            );
        })
        .catch(() => {});
  }, []);
  function open(i) {
    seq.current++;
    setMode(i);
    setLinks([]);
    setNote("");
    setBusy(false);
    dialog.current.showModal();
  }
  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      q = f.get("query")?.trim();
    const id = ++seq.current;
    setLinks([]);
    setNote("");
    setBusy(true);
    try {
      if (mode === 0 && q) setLinks(markets(q));
      else if (mode === 1)
        setLinks(flight(f.get("from"), f.get("to"), f.get("day")));
      else if (mode === 2 && q) {
        const res = await fetch("/api/weather?city=" + encodeURIComponent(q));
        const data = await res.json();
        if (id === seq.current) setNote(data.text);
      } else if (mode === 3) {
        if (!window.Telegram?.WebApp?.initData) {
          setNote("Откройте дневник в Telegram.");
          return;
        }
        const result = await apiPost("/api/mail", {
          disable: e.nativeEvent.submitter.value === "off",
        });
        if (id === seq.current)
          setNote(
            result.script ||
              result.message ||
              "Откройте приложение заново в Telegram.",
          );
      } else setNote("Введите запрос.");
    } catch (error) {
      if (id === seq.current)
        setNote(
          mode === 1 ? error.message : "Ошибка подключения. Повторите попытку.",
        );
    } finally {
      if (id === seq.current) setBusy(false);
    }
  }
  return (
    <section className="studio">
      <header>
        <div>
          <small>{date}</small>
          <h1>
            Мой день<span>.</span>
          </h1>
        </div>
        <Link aria-label="Настройки" href="/miniapp/settings">
          <svg
            width="23"
            height="23"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <path d="M3 7h5m4 0h9M3 17h10m4 0h4" />
            <circle cx="10" cy="7" r="2.5" />
            <circle cx="15" cy="17" r="2.5" />
          </svg>
        </Link>
      </header>
      <Link className="hero" href="/miniapp/overview">
        <img src="/studio/knot.webp" alt="" />
        <strong>
          Мой
          <br />
          прогресс
        </strong>
        <p>{count === null ? "Цели и питание" : "Активных целей · " + count}</p>
        <b>Обзор <Arrow /></b>
      </Link>
      <h2>Сервисы</h2>
      <div className="tiles">
        {cards.map(([title, desc, img], i) => (
          <button key={img} onClick={() => open(i)}>
            <strong>{title}</strong>
            <p>{desc}</p>
            <i aria-hidden><Arrow /></i>
            <img src={"/studio/" + img + ".webp"} alt="" />
          </button>
        ))}
      </div>
      <h2>Дневник</h2>
      <div className="journal">
        {pages.map(([name, path]) => (
          <Link key={path} href={"/miniapp/" + path}>
            {name}
            <span><Arrow /></span>
          </Link>
        ))}
      </div>
      <dialog
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div>
          <button
            className="dismiss"
            aria-label="Закрыть"
            onClick={() => dialog.current.close()}
          >
            ×
          </button>
          <h2>{cards[mode][0]}</h2>
          <form
            key={mode}
            onSubmit={submit}
            onChange={() => {
              seq.current++;
              setBusy(false);
              setLinks([]);
              setNote("");
            }}
          >
            {mode === 1 ? (
              <>
                <p>В одну сторону · 1 пассажир</p>
                <input
                  name="from"
                  required
                  placeholder="Откуда · Москва или MOW"
                />
                <input name="to" required placeholder="Куда · Сочи или AER" />
                <label>
                  Дата вылета
                  <input type="date" name="day" required />
                </label>
              </>
            ) : mode === 3 ? (
              <>
                <p>
                  Уведомления о новых непрочитанных письмах. В чат поступает
                  только количество.
                </p>
                <p>
                  Создайте проект в{" "}
                  <a
                    href="https://script.google.com/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Google Apps Script
                  </a>
                  , добавьте сервис Gmail API. Вставьте полученный скрипт и
                  запустите install. Храните скрипт в тайне. Новый скрипт
                  отключит предыдущий.
                </p>
                <button value="off" disabled={busy}>
                  Отключить уведомления
                </button>
              </>
            ) : (
              <input
                required
                maxLength={80}
                name="query"
                placeholder={mode === 0 ? "Что найти?" : "Введите город"}
              />
            )}
            <button className="action" disabled={busy}>
              {busy
                ? "Загрузка…"
                : [
                    "Найти товар",
                    "Подобрать рейс",
                    "Показать прогноз",
                    "Создать скрипт",
                  ][mode]}
            </button>
          </form>
          <div aria-live="polite">
            {note &&
              (mode === 3 && note.startsWith("const ") ? (
                <textarea
                  readOnly
                  onFocus={(e) => e.target.select()}
                  value={note}
                />
              ) : (
                <p>{note}</p>
              ))}
          </div>
          {links.map(([name, url]) => (
            <a
              className="result"
              key={url}
              target="_blank"
              rel="noreferrer"
              href={url}
            >
              {name} <Arrow />
            </a>
          ))}
          {mode === 2 && (
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>
          )}
        </div>
      </dialog>
    </section>
  );
}

function Arrow() {
  return (
    <svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 20 20"
      style={{display:"inline-block",verticalAlign:"-0.15em"}} fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 15 15 5 M5 5h10v10"/>
    </svg>
  );
}
