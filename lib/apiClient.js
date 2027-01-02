import {appData} from "@/lib/appSession";
export async function apiGet(path) {
  const initData = appData() || "";
  const res = await fetch(path, {
    headers: { "x-telegram-init-data": initData }
  });
  return res.json();
}

export async function apiPost(path, body) {
  const initData = appData() || "";
  const res = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-telegram-init-data": initData
    },
    body: body ? JSON.stringify(body) : undefined
  });
  return res.json();
}

export async function apiDelete(path) {
  const initData = appData() || "";
  const res = await fetch(path, {
    method: "DELETE",
    headers: { "x-telegram-init-data": initData }
  });
  return res.json();
}
