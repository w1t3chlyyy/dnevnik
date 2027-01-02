"use client";
import {useState,useEffect,useRef} from "react";
import {Menu,ArrowUp,X,ChevronRight,LogOut,Check,Target,Utensils,CalendarDays,ChartSpline,Users,Settings,Send,LayoutGrid,Link2,House,Megaphone,Notebook,LoaderCircle} from "lucide-react";
import "./style.css";
const routes=[["dashboard","Главная",House],["goals","Цели",Target],["daily","Мой день",CalendarDays],["nutrition","Питание",Utensils],["charts","Динамика",ChartSpline],["summary","Сводка",Notebook],["contacts","Контакты",Users],["links","Связи",Link2],["services","Сервисы",LayoutGrid],["services/promotion","Продвижение",Megaphone],["telegram","Telegram",Send],["settings","Настройки",Settings]];
const post=data=>fetch("/api/mobile",{method:"POST",headers:{"Content-Type":"application/json","X-Larpix":"mobile"},body:JSON.stringify(data)});
const clock=date=>new Date(date).toLocaleTimeString("ru",{hour:"2-digit",minute:"2-digit"});
export default function Chat(){
 const [stage,set]=useState("loading"),[items,list]=useState([]),[input,type]=useState(""),[menu,toggle]=useState(false),[busy,wait]=useState(false),[error,note]=useState(""),[name,who]=useState("");
 const stream=useRef(),field=useRef();
 function reset(){sessionStorage.removeItem("larpix-app");list([]);type("");set("login");toggle(false)}
 async function load(){
   try{
    const r=await fetch("/api/mobile",{cache:"no-store"});
    if(r.status===401)return reset();
    if(!r.ok)throw Error();
    const data=await r.json();
    sessionStorage.setItem("larpix-app","1");who(data.name);list(data.items);set("chat");
   }catch{set("offline")}
 }
 useEffect(()=>{load()},[]);
 useEffect(()=>{const s=stream.current;if(s)s.scrollTop=s.scrollHeight},[items,busy,stage]);
 async function send(e,quick){
  e?.preventDefault(); const text=quick||input.trim();if(!text||busy)return;
  wait(true);note("");
  try{
   if(stage==="login"){
    const r=await post({code:text});
    if(!r.ok)return note("Код недействителен. Запроси новый в боте.");
    type("");await load();return;
   }
   type("");list(x=>[...x,{role:"user",content:text,created_at:Date.now()}]);
   const r=await post({text});if(r.status===401)return reset();
   if(!r.ok)throw Error();
   const {answer,links}=await r.json();if(!answer)throw Error();
   list(x=>[...x,{role:"assistant",content:answer,links,created_at:Date.now()}]);
  }catch{note("Нет ответа. Проверь соединение и результат перед повтором.")}
  finally{wait(false)}
 }
 if(stage!=="chat")return <div className="larp login"><img src="/larpix.svg" alt=""/><h1>Larpix</h1>
 {stage==="login"?<><p>Открой бота в Telegram, нажми «Старт» и скопируй код. Он действует 5 минут.</p>
 <a className="primary" href="/api/mobile/bot">Получить код в Telegram <Send size={17}/></a>
 <form onSubmit={send}><input autoCapitalize="none" autoCorrect="off" placeholder="Вставь код из бота" value={input} onChange={e=>type(e.target.value)}/><button disabled={busy||!input.trim()} aria-label="Войти"><ArrowUp/></button></form>
 <small>Также можно отправить боту /app</small></>:stage==="offline"?<button onClick={load}>Повторить подключение</button>:<LoaderCircle className="animate-spin"/>}<p>{error}</p></div>;
 return <div className="larp">
 <header><button aria-label="Меню" onClick={()=>toggle(true)}><Menu/></button><div><b>Larpix</b><small>{busy?"печатает…":"личный помощник"}</small></div><img src="/larpix.svg" alt=""/></header>
 <section ref={stream}>
 {!items.length&&<div className="welcome"><img src="/larpix.svg" alt=""/><h2>Привет{name?", "+name:""}!</h2><p>Что сделаем сегодня?</p>{["Покажи мои цели","Что у меня в календаре?","Сколько калорий за сегодня?"].map(q=><button key={q} onClick={()=>send(null,q)}>{q} <ChevronRight size={16}/></button>)}</div>}
 {items.map(({role,content,links,created_at:t},i)=><div className="line" key={i}>
 {(!i||new Date(t).toDateString()!==new Date(items[i-1].created_at).toDateString())&&<small className="day">{new Date(t).toLocaleDateString("ru",{day:"numeric",month:"long"})}</small>}
 <article className={role}>{content}<time>{clock(t)}{role==="user"&&<Check size={14}/>}</time>{links?.map(([url,title])=><a key={url} href={url}>{title} ↗</a>)}</article></div>)}
 {busy&&<article className="assistant dots">Думаю…</article>}{error&&<article className="assistant">{error}</article>}
 </section>
 <form onSubmit={send}><textarea ref={field} placeholder="Сообщение" value={input} maxLength={4000} rows={1} onChange={e=>{type(e.target.value);e.target.style.height="auto";e.target.style.height=Math.min(116,e.target.scrollHeight)+"px"}} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing)send(e)}}/><button aria-label="Отправить" disabled={busy||!input.trim()}><ArrowUp/></button></form>
 {menu&&<div className="shade" onClick={()=>toggle(false)}><aside onClick={e=>e.stopPropagation()}><div><b>Разделы</b><button aria-label="Закрыть" onClick={()=>toggle(false)}><X/></button></div>
 {routes.map(([slug,label,Icon])=><a key={slug} href={"/miniapp/"+slug}><Icon size={20}/>{label}<ChevronRight size={16}/></a>)}
 <button onClick={async()=>{if((await post({logout:true})).ok)reset()}}><LogOut size={19}/>Выйти</button></aside></div>}
 </div>
}
