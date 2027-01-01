import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
test("each Mini App page has its own artwork",()=>{
  const seen = new Set();
  for (const entry of readdirSync("app/miniapp",{recursive:true})) {
    if (!entry.endsWith("/page.js")) continue;
    const code=readFileSync("app/miniapp/"+entry,"utf8");
    if (code.includes('redirect("/miniapp/dashboard")')) continue;
    const names=[...code.matchAll(/(?:image="|src="\/studio\/)(\w+)(?:\.svg)?"/g)];
    assert.ok(names.length,entry);
    for(const [,name] of names){
      const svg=readFileSync("public/studio/"+name+".svg","utf8");
      assert.ok(!seen.has(svg),entry);
      seen.add(svg);
    }
  }
  assert.ok(seen.size>=13);
});
