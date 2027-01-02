import test from "node:test";
import assert from "node:assert/strict";
import {ticket,identify,issueCode,redeem} from "../lib/mobileAuth.mjs";
test("mobile pairing consumes one hashed code and expires",async t=>{
 t.mock.method(Date,"now",()=>1800000000000);
 process.env.TELEGRAM_BOT_TOKEN="mock";
 const rows=new Map();
 const db={from(){return {insert({key,data}){rows.set(key,data);return {}},delete(){return this},eq(_,k){this.k=k;return this},select(){return this},maybeSingle(){const data=rows.get(this.k);rows.delete(this.k);return {data:{data}}}}}};
 const code=await issueCode(db,123);
 assert.equal(await redeem(db,code),123);
 assert.equal(await redeem(db,code),null);
 const token=ticket(123);
 assert.equal(identify(token).id,123);
 assert.equal(identify(token.replace(/^123/,"456")),null);
 const other=await issueCode(db,456);
 Date.now.mock.mockImplementation(()=>1801000000000);
 assert.equal(await redeem(db,other),null);
 assert.equal(identify(token),null);
});
