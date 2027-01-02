"use client";
import {appData} from "@/lib/appSession";
import Section from "@/components/Section";
import Link from "next/link";
import { useState, useRef } from "react";
import Catalog from "@/components/Catalog";
import { ShoppingBag, Tickets, CloudSun, CalendarHeart } from "lucide-react";
import { markets } from "@/lib/services.mjs";
import { apiPost } from "@/lib/apiClient";
import "./studio.css";

const cards = [
  ["Покупки", "Три площадки", ShoppingBag],
  ["Билеты", "Весь транспорт", Tickets],
  ["Погода", "На три дня", CloudSun],
  ["Афиша", "События", CalendarHeart],
];
const pages = [
  ["Telegram", "telegram"],
  ["Контакты", "contacts"],
  ["Настройки", "settings"],
  ["Связи целей", "links"],
];
export default function Studio() {
  const [kind, setKind] = useState("all");
  const dialog = useRef(null);
  const [mode, setMode] = useState(0);
  const [links, setLinks] = useState([]),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false);
  const seq = useRef(0);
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
      else if (mode === 1 || mode === 3) {
        if (!appData()) {
          setNote("Откройте Larpix в Telegram.");
          return;
        }
        const data = await apiPost(
          "/api/tickets",
          Object.fromEntries(f.entries()),
        );
        if (id === seq.current) {
          setLinks(data.links || []);
          setNote(data.message || "Откройте приложение заново в Telegram.");
        }
      } else if (mode === 2 && q) {
        const res = await fetch("/api/weather?city=" + encodeURIComponent(q));
        const data = await res.json();
        if (id === seq.current) setNote(data.text);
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
      <Section image="services" title="Каталог" hint="Сервисы и приложения" />
      <Link href="/miniapp/services/promotion" className="promote"><div><strong>Продвижение</strong><small>Посты, ветки и короткие видео</small></div><b><Arrow /></b></Link>
      <Catalog />
      <h2>Помощники</h2>
      <div className="tiles">
        {cards.map(([title, desc, Icon], i) => (
          <button key={title} onClick={() => open(i)}>
            <strong>{title}</strong>
            <p>{desc}</p>
            <i aria-hidden>
              <Arrow />
            </i>
            <Icon className="art" strokeWidth={1.45} />
          </button>
        ))}
      </div>
      <h2>Управление</h2>
      <div className="journal">
        {pages.map(([name, path]) => (
          <Link key={path} href={"/miniapp/" + path}>
            {name}
            <span>
              <Arrow />
            </span>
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
            {mode === 1 || mode === 3 ? (
              <>
                {mode === 1 ? (
                  <>
                    <select
                      name="kind"
                      value={kind}
                      onChange={(e) => setKind(e.target.value)}
                      aria-label="Транспорт"
                    >
                      {Object.entries({
                        all: "Все виды транспорта",
                        train: "Поезд",
                        bus: "Автобус",
                        plane: "Самолёт",
                        water: "Паром",
                        ride: "Попутки",
                      }).map(([v, n]) => (
                        <option key={v} value={v}>
                          {n}
                        </option>
                      ))}
                    </select>
                    <input
                      name="from"
                      required
                      placeholder="Откуда"
                      maxLength={95}
                    />
                  </>
                ) : (
                  <>
                    <input type="hidden" name="kind" value="event" />
                    <input
                      name="topic"
                      placeholder="Концерт, театр, спорт…"
                      maxLength={95}
                    />
                  </>
                )}
                <input
                  name="to"
                  required
                  maxLength={95}
                  placeholder={mode === 1 ? "Куда" : "Город"}
                />
                <label>
                  Дата
                  <input required type="date" name="date" />
                </label>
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
                    "Найти билеты",
                    "Показать прогноз",
                    "Найти события",
                  ][mode]}
            </button>
          </form>
          <div aria-live="polite">{note && <p>{note}</p>}</div>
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
    <svg
      aria-hidden="true"
      width="1em"
      height="1em"
      viewBox="0 0 20 20"
      style={{ display: "inline-block", verticalAlign: "-0.15em" }}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 15 15 5 M5 5h10v10" />
    </svg>
  );
}
