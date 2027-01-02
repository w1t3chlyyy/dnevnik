import crypto from "node:crypto";
export const cookieName="__Host-larpix";
export const lifetime=7*86400;
export function codeKey(code){
  return "pair:"+crypto.createHash("sha256").update(code).digest("hex");
}
export async function issueCode(db,id){
  const code=crypto.randomBytes(10).toString("hex");
  const {error}=await db.from("bot_sessions").insert({key:codeKey(code),data:{id,expires:Date.now()+300000}});
  if(error)throw Error("Pairing unavailable");
  return code;
}
export async function redeem(db,code){
  if(!/^[a-f0-9]{20}$/.test(code))return null;
  const {data,error}=await db.from("bot_sessions").delete().eq("key",codeKey(code)).select("data").maybeSingle();
  if(error||!(data?.data?.expires>Date.now()))return null;
  return data.data.id;
}
function mac(payload){
  return crypto.createHmac("sha256",process.env.TELEGRAM_BOT_TOKEN).update("larpix-mobile:"+payload).digest("hex");
}
export function ticket(id){
  const body=id+"."+ (Date.now()+lifetime*1000)+"."+crypto.randomBytes(16).toString("hex");
  return body+"."+mac(body);
}
export function identify(value=""){
  if(!/^\d{1,16}\.\d{13}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(value))return null;
  const [id,expires]=value.split(".");
  if(Date.now()>=Number(expires)||!crypto.timingSafeEqual(Buffer.from(mac(value.slice(0,-65))),Buffer.from(value.slice(-64))))return null;
  return {id:Number(id)};
}
