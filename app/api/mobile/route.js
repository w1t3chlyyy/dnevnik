import {cookies} from "next/headers";
import {supabaseAdmin as db} from "@/lib/supabase";
import {ticket,identify,redeem,lifetime,cookieName} from "@/lib/mobileAuth.mjs";
import {askQwen,askQwenRaw} from "@/lib/qwen";
import {targets,serviceAnswer} from "@/lib/serviceAgent.mjs";
import {reader} from "@/lib/serviceReads";
export const maxDuration=60;
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const who=()=>identify(cookies().get(cookieName)?.value);
async function userFor(id){
  const {data}=await db.from("users").select("*").eq("telegram_id",id).maybeSingle();
  return data;
}
export async function GET(){
  const tg=who();
  const user=tg && await userFor(tg.id);
  if(!user)return json({},401);
  const {data,error}=await db.from("ai_chat_history").select("role,content,created_at").eq("user_id",user.id).in("role",["user","assistant"]).order("created_at",{ascending:false}).limit(60);
  if(error)return json({},503);
  return json({name:user.first_name,items:data.reverse()});
}
export async function POST(req){
  if(req.headers.get("x-larpix")!=="mobile")return json({},403);
  const body=await req.json().catch(()=>null);
  if(body?.logout){cookies().set(cookieName,"",{secure:true,httpOnly:true,sameSite:"strict",path:"/",maxAge:0});return json({ok:true})}
  if(typeof body?.code==="string"){
    const id=await redeem(db,body.code.trim().toLowerCase());
    if(!id)return json({},401);
    cookies().set(cookieName,ticket(id),{httpOnly:true,secure:true,sameSite:"strict",path:"/",maxAge:lifetime});
    return json({ok:true});
  }
  const tg=who();
  const user=tg && await userFor(tg.id);
  if(!user)return json({},401);
  const text=typeof body?.text==="string"?body.text.trim():"";
  if(!text||text.length>4000)return json({},400);
  const ctx={chat:{type:"private",id:tg.id},from:tg,session:{}};
  const read=(keys,section)=>section?"Открой раздел в меню слева вверху.":serviceAnswer(ctx,user,text,keys,{ask:askQwenRaw,read:reader(user,tg.id)});
  try{
    const keys=targets(text);
    if(keys.length&&!/создай|напомни|добавь|запиши|удали|сохрани|отправь|опубликуй/i.test(text)){
      const answer=await read(keys);
      if(answer)return json({answer});
    }
    const buttons=new Map();
    const answer=await askQwen(user,text,buttons,()=>{},read);
    return json({answer,links:[...buttons].filter(([url])=>/^https:\/\//i.test(url))});
  }catch{return json({},502)}
}
