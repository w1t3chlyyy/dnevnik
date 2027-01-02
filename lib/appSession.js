export function appData(){
  if(typeof window==="undefined")return "";
  return window.Telegram?.WebApp?.initData || (sessionStorage.getItem("larpix-app")==="1"?"mobile=1&auth_date="+Math.floor(Date.now()/1000):"");
}
