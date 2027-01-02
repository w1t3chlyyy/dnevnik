"use client";
import {appData} from "@/lib/appSession";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Settings2,
  ArrowUpRight,
  ChevronRight,
  CalendarDays,
} from "lucide-react";
import { apiGet } from "@/lib/apiClient";
const dayKey = (d) =>
  d.toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" });
function week(now, days) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now - (6 - i) * 86400000);
    return {
      day: d.toLocaleDateString("ru", {
        weekday: "short",
        timeZone: "Europe/Moscow",
      }),
      ...days.find((v) => v.date === dayKey(d)),
    };
  });
}
export default function Home() {
  const [state, set] = useState({}),
    [now, time] = useState(null);
  useEffect(() => {
    let alive = true;
    function refresh() {
      if (document.hidden) return;
      time(Date.now());
      if (!appData()) {
        set({ outside: true });
        return;
      }
      for (const [key, path] of Object.entries({
        goals: "goals",
        food: "nutrition/today",
        daily: "goals/daily",
      }))
        apiGet("/api/" + path)
          .catch(() => ({ error: true }))
          .then((data) => {
            if (alive) set((prev) => ({ ...prev, [key]: data }));
          });
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  const goals = state.goals?.goals?.filter(
    (g) => !g.is_daily && g.status === "active",
  );
  const avg = goals?.length
    ? Math.floor(
        goals.reduce(
          (sum, g) =>
            sum +
            Math.min(
              100,
              Math.max(0, (100 * g.current_value) / g.target_value || 0),
            ),
          0,
        ) / goals.length,
      )
    : 0;
  const days = week(now || 0, state.daily?.days || []),
    today = days[6];
  const total = state.food?.totals,
    limit = state.food?.profile?.target_calories;
  const logged = days.filter((d) => d.total);
  return (
    <div className="home">
      <header className="rail">
        <div>
          <p>
            {now &&
              new Date(now).toLocaleDateString("ru", {
                weekday: "long",
                day: "numeric",
                month: "long",
                timeZone: "Europe/Moscow",
              })}
          </p>
          <h1>
            Мой день<span>.</span>
          </h1>
        </div>
        <Link href="/miniapp/settings" aria-label="Настройки">
          <Settings2 />
        </Link>
      </header>
      {state.outside ? (
        <p className="notice">
          Откройте Larpix в Telegram, чтобы увидеть свои данные.
        </p>
      ) : (
        Object.values(state).some((d) => d?.error) && (
          <button className="notice" onClick={() => location.reload()}>
            Не все данные загрузились. Повторить
          </button>
        )
      )}
      <section className="focus">
        <Link href="/miniapp/goals">
          <h2>
            Мои цели <ArrowUpRight />
          </h2>
          <picture style={{display:"contents"}}><source media="(prefers-reduced-motion: reduce)" srcSet="/studio/target.svg" /><img src="/studio/home-target.svg" alt="" /></picture>
          <strong>{goals ? avg + "%" : "—"}</strong>
          <p>
            {goals?.length
              ? "В работе · " + goals.length
              : goals
                ? "Нет активных целей"
                : "Общий прогресс"}
          </p>
          <div className="meter">
            <i style={{ width: avg + "%" }} />
          </div>
        </Link>
        <Link className="today" href="/miniapp/daily">
          <CalendarDays size={18} />
          Сегодня{" "}
          <b>
            {today.total
              ? today.done + " из " + today.total
              : state.daily?.days
                ? "Нет задач"
                : "—"}
          </b>
          <ChevronRight size={17} />
        </Link>
      </section>
      <Link href="/miniapp/nutrition" className="meal">
        <h2>
          Питание <ArrowUpRight />
        </h2>
        <picture style={{display:"contents"}}><source media="(prefers-reduced-motion: reduce)" srcSet="/studio/apple.svg" /><img src="/studio/home-apple.svg" alt="" /></picture>
        <strong>
          {total ? Math.round(total.calories) : "—"}{" "}
          <small>{limit ? "из " + limit : ""} ккал</small>
        </strong>
        <div>
          {["Белки", "Жиры", "Углеводы"].map((label, i) => (
            <p key={label}>
              {label}
              <b>
                {total
                  ? Math.round(total[["protein", "fat", "carbs"][i]]) + " г"
                  : "—"}
              </b>
            </p>
          ))}
        </div>
      </Link>
      <Link href="/miniapp/charts#daily" className="trend">
        <h2>
          Динамика <ArrowUpRight />
        </h2>
        <p>Цели дня за неделю</p>
        <div className="week">
          {days.map((d, i) => (
            <div key={i}>
              <b>{d.total ? d.pct + "%" : "·"}</b>
              <div>
                <i style={{ height: (d.pct || 0) + "%" }} />
              </div>
              {now && d.day}
            </div>
          ))}
        </div>
        {!logged.length && state.daily?.days && (
          <p>Здесь появятся результаты ежедневных целей.</p>
        )}
      </Link>
      <Link className="report" href="/miniapp/summary">
        Итоги месяца и года <ChevronRight size={18} />
      </Link>
    </div>
  );
}
