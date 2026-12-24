import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
test("版本公告与缺失素材公告使用独立居中遮罩，不进入游戏提示框布局",()=>{
 const bootstrap=fs.readFileSync(new URL("../../src/core/bootstrap.js",import.meta.url),"utf8");
 assert.equal((bootstrap.match(/showUpdateNotice\(ui\.window, /g)||[]).length,2);
 assert.doesNotMatch(bootstrap,/ui\.create\.dialog\("hidden"\)/);
});
test("独立公告可滚动，关闭后不改变游戏对话框",async()=>{
 const {showUpdateNotice}=await import("../../src/core/update-notice.js");
 const make=()=>({style:{},children:[],attributes:{},events:{},appendChild(child){this.children.push(child);child.parent=this;},setAttribute(k,v){this.attributes[k]=v},addEventListener(k,v){this.events[k]=v},remove(){this.parent.children=this.parent.children.filter(c=>c!==this)}});
 const root=make(),existing=make();root.appendChild(existing);
 globalThis.document={createElement:make};
 const mask=showUpdateNotice(root,["版本更新","较长内容"]);
 assert.equal(root.children.length,2);
 assert.equal(mask.style.alignItems,"center");assert.equal(mask.style.justifyContent,"center");
 assert.equal(mask.style.inset,"0");assert.equal(mask.children[0].style.overflowY,"auto");
 assert.equal(mask.children[0].attributes.role,"dialog");
 assert.equal(mask.children[0].textContent,"版本更新\n较长内容");
 mask.events.click();
 assert.deepEqual(root.children,[existing]);
});
