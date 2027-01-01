export function mergeConnections(direct,extra,active){
  const linked =
    active?.map((a) => a.toolkit.slug).filter((k) => extra.includes(k)) || [];
  return {
    ...direct,
    enabled: [...direct.enabled, ...extra],
    connected: [...new Set([...direct.connected, ...linked])],
    managed: extra,
    offline: !active,
  };
}
