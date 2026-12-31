import test from "node:test";
import assert from "node:assert/strict";
import {inboxRequest,readInbox} from "../lib/inbox.mjs";
test("Russian Gmail requests",()=>{
  assert.equal(inboxRequest("Что в последнем письме?").limit,1);
  assert.equal(inboxRequest("Прочитай последнее письмо").limit,1);
  assert.equal(inboxRequest("Покажи 9 непрочитанных писем").limit,5);
  assert.equal(inboxRequest("Есть доступ к почте?").status,true);
  assert.equal(inboxRequest("Сколько непрочитанных писем").count,true);
  assert.equal(inboxRequest("Напиши письмо"),null);
});
test("read only inbox with limited response and no changes",async()=>{
  const users={messages:{
    list:async q=>{assert.deepEqual(q.labelIds,["INBOX"]);return {data:{messages:[{id:"a"}]}}},
    get:async q=>{assert.equal(q.id,"a");assert.equal(q.fields,"snippet,payload(headers)");return {data:{snippet:"Встреча завтра",payload:{headers:[{name:"Subject",value:"Планы"}]}}}}
  }};
  assert.match(await readInbox(users,{limit:1}),/Планы\nВстреча завтра/);
  users.messages.get=async()=>({data:{snippet:"Verification code 123456"}});
  assert.doesNotMatch(await readInbox(users,{limit:1}),/123456/);
  users.messages.list=async()=>({data:{}});
  assert.match(await readInbox(users,{limit:1}),/пусто/);
});
