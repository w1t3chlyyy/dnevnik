"use client";
import Section from "@/components/Section";
import { useEffect, useState } from "react";
import { apiGet, apiPost } from "@/lib/apiClient";
import GlassPanel from "@/components/GlassPanel";
import Link from "next/link";
export default function SettingsPage() {
  const [user, setUser] = useState(null),
    [notice, setNotice] = useState("");
  useEffect(() => {
    apiGet("/api/user")
      .then(setUser)
      .catch(() => {});
  }, []);
  return (
    <div className="space-y-5">
      <Section
        image="settings"
        title="Настройки"
        hint={user?.first_name || "Профиль и аккаунты"}
        links={[
          ["telegram", "Telegram"],
          ["services", "Сервисы"],
        ]}
      />
      <GlassPanel strong className="p-5 space-y-3">
        <h2 className="font-display">Google</h2>
        <p className="text-sm">
          {user?.driveConnected
            ? "Аккаунт подключён. Проверь разрешения для отдельных приложений в каталоге."
            : "Выбери приложения, которыми хочешь пользоваться в дневнике."}
        </p>
        <Link
          className="block text-center bg-white text-black p-3 rounded-2xl"
          href="/miniapp/services#google"
        >
          Управлять приложениями
        </Link>
      </GlassPanel>
      <GlassPanel className="p-5 text-sm space-y-2">
        <h2 className="font-display">Голосовые</h2>
        <p>
          Запиши сообщение до пяти минут. Речь распознаёт Qwen. При сбое запись
          может обрабатываться через OpenRouter.
        </p>
      </GlassPanel>
      <details className="glass p-5 text-sm">
        <summary>Уведомления через Apps Script</summary>
        <p className="py-3">
          Если ранее настраивали уведомления Gmail вручную, их можно отключить
          здесь.
        </p>
        <button
          className="chip p-3"
          onClick={async () => {
            const a = await apiPost("/api/mail", { disable: true });
            setNotice(a.message || "Откройте дневник заново из Telegram.");
          }}
        >
          Отключить уведомления
        </button>
        <p>{notice}</p>
      </details>
    </div>
  );
}
