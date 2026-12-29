// 使用本体真实 useResult、出牌次数写入、countUsed、cardUsable 回调；只模拟UI选择和牌事件。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.ULTRASTAR_ROOT || path.resolve(here, "../..");
const hostRoot = process.env.NONAME_ROOT || path.resolve(root, "../..");
const host = ["noname", "src/noname", "apps/core/noname"].map(p => path.join(hostRoot,p)).find(p => fs.existsSync(path.join(p,"library/element/player.js")));
assert.ok(host, "请用 NONAME_ROOT 指向无名杀仓库");
const lib = {skill:{},filter:{}}, game = {}, get = {}, ui = {}, ai = {}, _status = {};
const evaluate = code => new Function("lib","game","get","ui","ai","_status",code)(lib,game,get,ui,ai,_status);
const read = p => fs.readFileSync(p,"utf8");
const source = p => read(path.join(host,p));
function method(file,depth,name) {
  const lines=source(file).split("\n"), tabs="\t".repeat(depth);
  const start=lines.findIndex(line=>line.startsWith(tabs+name+"("));
  assert.notEqual(start,-1,name);
  const end=lines.findIndex((line,i)=>i>start&&[tabs+"}",tabs+"},"].includes(line));
  return evaluate("return ({"+lines.slice(start,end+1).join("\n")+"})."+name);
}
const skills=evaluate(read(process.env.RANJIN_SKILLS_FILE||path.join(root,"packages/honkai-star-rail/skills.js")).replace(/^import .*;$/gm,"").replace("export const skills =","return"));
const skill=skills.lyranjin;
const useResult=method("library/element/player.js",1,"useResult");
const countUsed=method("library/element/player.js",1,"countUsed");
const usable=method("library/index.js",2,"cardUsable");
const content=source("library/element/content.ts");
const countPattern=/if \(event\.addCount !== false\) \{\s*if \(player\.stat\[player\.stat\.length - 1\]\.card\[event\.card\.name\] == undefined\) \{[\s\S]*?\n\t\t\t\}/;
const countBlock=content.match(countPattern);
assert.ok(countBlock,"本体牌次数结算模块必须存在");
const countCard=new Function("event","player",countBlock[0]);
const standard=evaluate(source("../card/standard.js").replace(/^import .*;$/gm,"").replace(/^export const type .*;$/gm,"").replace("export default","return"));
const sha=standard.card.sha;
assert.equal(sha.usable,1);assert.equal(sha.updateUsable,"phaseUse");
get.info=card=>typeof card==="string"?lib.skill[card]||{}:sha;
get.autoViewAs=card=>card;
game.hasPlayer2=()=>false;
game.checkMod=(card,player,value,name)=>name==="cardUsable"?(skill.mod.cardUsable(card,player)??value):value;
lib.skill.lyranjin_backup=skill.subSkill.backup;
function fixture(initial=0,cancel=false) {
  const stat={card:initial?{sha:initial}:{},skill:{lyranjin:1}}, history=[];
  let callbackCount=0, last;
  const p={maxHp:4,storage:{lyranjin:true},stat:[stat],countUsed,useResult,
    getStorage(k,d){return this.storage[k]??d;},setStorage(k,v){this.storage[k]=v;},
    getStat(k){return stat[k];},getHistory(){return history;},addTempSkill(){},
    changeZhuanhuanji(k){this.storage[k]=!this.storage[k];},
    useCard(card,cards,targets,from){return {card,cards,targets,skill:from};},
    chooseToUse(){const event={set(k,v){this[k]=v;return this;},backup(name){this.skill=name;return this;},async forResult(){
      if(cancel)return {bool:false};
      const card=skill.subSkill.backup.viewAs;
      assert.equal(skill.mod.cardUsable(card,p),Infinity,"印火杀仍无次数限制");
      const result={bool:true,card,cards:[{},{}],targets:[{}],skill:"lyranjin_backup"};
      last=p.useResult(result,event);history.push(last);countCard(last,p);callbackCount++;
      return {bool:true};
    }};return event;}
  };
  const phase={name:"phaseUse",player:p}, ev={type:"phase",player:p,getParent:()=>phase};
  return {p,stat,history,ev,used:()=>callbackCount,last:()=>last};
}
test("阴燃烬先出印火杀，仍可再出普通手牌杀",async()=>{
  const {p,stat,ev,history,last}=fixture();
  await skill.content({},null,p);
  assert.equal(p.getStorage("lyranjin_yin_using"),false);
  assert.equal(last().addCount,false,"印火杀应明确不计入次数");
  assert.equal(p.countUsed({name:"sha"}),0);
  assert.equal(history.length,1,"仍记录用牌历史");
  assert.equal(usable({name:"sha"},p,ev),true,"手牌杀应仍可出");
  const ordinary=p.useResult({card:{name:"sha"},cards:[{}],targets:[{}]},{});countCard(ordinary,p);
  assert.equal(stat.card.sha,1,"普通杀正常消耗次数");
  assert.equal(usable({name:"sha"},p,ev),false);
});
test("普通杀已用过时，阴燃烬仍能印火杀且不额外计数",async()=>{
  const {p,stat,ev,used}=fixture(1);
  assert.equal(usable({name:"sha"},p,ev),false);
  await skill.content({},null,p);
  assert.equal(used(),1);
  assert.equal(stat.card.sha,1);
  assert.equal(usable({name:"sha"},p,ev),false);
});
test("取消印火杀不计次数且清理暂时标记",async()=>{
  const {p,stat,used}=fixture(0,true);
  await skill.content({},null,p);
  assert.equal(used(),0);assert.equal(p.countUsed({name:"sha"}),0);
  assert.equal(p.getStorage("lyranjin_yin_using"),false);
  assert.equal(stat.skill.lyranjin,undefined);
});
