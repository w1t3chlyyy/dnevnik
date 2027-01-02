export function liveConnection(row, live, owner) {
  if (!live || live.id !== row.id || String(live.user?.id) !== String(owner) ||
      typeof live.is_enabled !== "boolean") return null;
  return {is_enabled:live.is_enabled, rights:live.rights ?? {can_reply:live.can_reply === true}};
}

export function ownerMessage(m, conn) {
  return Boolean(conn.is_enabled && m.from?.id && !m.sender_business_bot &&
    String(m.from.id) === String(conn.owner_tg_id));
}

export async function sendGpt(api, conn, chatId, text) {
  if (conn.rights?.can_reply) {
    try {
      await api.raw.sendMessage({chat_id:chatId,business_connection_id:conn.id,text});
      return true;
    } catch (e) {
      if (![400,403].includes(e.error_code)) throw e;
    }
  }
  await api.sendMessage(conn.owner_tg_id,
    "Telegram не разрешил ответить в чате. Проверь право на ответы и входящие за последние 24 часа. Ответ только для тебя.\n\n"+text);
  return false;
}
