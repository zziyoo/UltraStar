import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
test("版本公告与缺失素材公告使用独立居中遮罩，不进入游戏提示框布局",()=>{
 const bootstrap=fs.readFileSync(new URL("../../src/core/bootstrap.js",import.meta.url),"utf8");
 assert.equal((bootstrap.match(/showUpdateNotice\(ui\.window, /g)||[]).length,2);
 assert.doesNotMatch(bootstrap,/ui\.create\.dialog\("hidden"\)/);
});
const make=()=>({style:{},children:[],attributes:{},events:{},appendChild(child){this.children.push(child);child.parent=this;},setAttribute(k,v){this.attributes[k]=v},addEventListener(k,v){this.events[k]=v},remove(){this.parent.children=this.parent.children.filter(c=>c!==this)}});
test("独立公告可滚动，关闭后不改变游戏对话框",async()=>{
 const {showUpdateNotice}=await import("../../src/core/update-notice.js");
 const root=make(),existing=make();root.appendChild(existing);
 globalThis.document={createElement:make};
 const mask=showUpdateNotice(root,["版本更新","较长内容"]);
 assert.equal(root.children.length,2);
 assert.equal(mask.style.alignItems,"center");assert.equal(mask.style.justifyContent,"center");
 assert.equal(mask.style.inset,"0");
 const panel=mask.children[0];
 assert.equal(panel.style.overflowY,"auto");assert.equal(panel.attributes.role,"dialog");
 assert.equal(panel.children[0].className,"caption");
 assert.equal(panel.children[0].children[0].textContent,"版本更新\n较长内容");
 mask.events.click();
 assert.deepEqual(root.children,[existing]);
});
test("十周年桌面与移动布局恢复原提示字体和描边，标准本体保留原生 caption 样式",async()=>{
 const {showUpdateNotice}=await import("../../src/core/update-notice.js");
 globalThis.document={createElement:make};
 for (const decade of [true,false]) {
  const root=make();root.querySelector=selector=>selector==="#arena.decadeUI"&&decade?{}:null;
  const mask=showUpdateNotice(root,["版本","测试<br>换行"]);
  const panel=mask.children[0],caption=panel.children[0];
  assert.equal(caption.children[0].textContent,"版本\n测试\n换行");
  assert.equal(caption.style.fontFamily,decade?"shousha":undefined);
  assert.equal(caption.style.color,decade?"rgb(250, 250, 200)":undefined);
  assert.equal(Boolean(caption.style.textShadow),decade);
  assert.equal(panel.style.fontSize,undefined);
  assert.equal(panel.style.maxHeight,"80%");
 }
});
