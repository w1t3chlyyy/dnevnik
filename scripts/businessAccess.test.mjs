import {test} from "node:test";
import assert from "node:assert/strict";
import {liveConnection,ownerMessage,sendGpt} from "../lib/businessAccess.mjs";
const conn={id:"a",owner_tg_id:"123",is_enabled:true,rights:{}};
test("live rights are tied to both connection and Telegram user",()=>{
  const live={id:"a",user:{id:123},rights:{can_reply:true},is_enabled:true};
  assert.deepEqual(liveConnection(conn,live,123).rights,live.rights);
  assert.equal(liveConnection(conn,live,456),null);
  assert.equal(liveConnection(conn,{...live,id:"b"},123),null);
  assert.ok(ownerMessage({from:{id:123}},conn));
  assert.ok(!ownerMessage({from:{id:456}},conn));
  assert.ok(!ownerMessage({from:{id:123},sender_business_bot:{}},conn));
});
test("gpt fallback goes only to the owner on missing permission or expired reply window",async()=>{
  const sent=[];
  const api={sendMessage:async id=>sent.push(id),raw:{sendMessage:async()=>{throw {error_code:403}}}};
  await sendGpt(api,conn,456,"reply");
  const active={...conn,rights:{can_reply:true}};
  await sendGpt(api,active,456,"reply");
  api.raw.sendMessage=async p=>sent.push([p.business_connection_id,p.chat_id]);
  await sendGpt(api,active,456,"reply");
  assert.deepEqual(sent,["123","123",["a",456]]);
});
