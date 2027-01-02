"use client";
import Link from "next/link";
import {useState,useEffect} from "react";
import { usePathname } from "next/navigation";
import {
  House,
  Goal,
  Utensils,
  ChartNoAxesCombined,
  LayoutGrid,
} from "lucide-react";
const tabs = [
  ["dashboard", "Главная", House],
  ["goals", "Цели", Goal, "links", "daily"],
  ["nutrition", "Питание", Utensils],
  ["charts", "Динамика", ChartNoAxesCombined, "summary"],
  ["services", "Сервисы", LayoutGrid, "telegram", "contacts", "settings"],
];
export default function BottomNav() {
  const path = usePathname().split("/").pop();
  const [mobile,setMobile]=useState(false);
  useEffect(()=>setMobile(sessionStorage.getItem("larpix-app")==="1" && !window.Telegram?.WebApp?.initData),[path]);
  if(path==="mobile")return null;
  if(mobile)return <Link className="appBack" href="/mobile">‹ Чат Larpix</Link>;
  return (
    <nav className="dock" aria-label="Разделы">
      {tabs.map(([route, name, Icon, ...children]) => (
        <Link
          key={route}
          href={"/miniapp/" + route}
          aria-current={
            route === path || children.includes(path) ? "page" : undefined
          }
        >
          <Icon size={21} strokeWidth={1.8} />
          {name}
        </Link>
      ))}
    </nav>
  );
}
