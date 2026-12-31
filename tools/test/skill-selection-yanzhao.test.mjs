import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { resolveNonameSource } from "./noname-source.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..");
const host=resolveNonameSource(root);
assert.ok(host,"请用 NONAME_ROOT 指向无名杀仓库");
const read=p=>fs.readFileSync(p,"utf8");
const lib={skill:{},filter:{}},game={},get={},ui={},ai={},_status={};
const CacheContext={requireCacheContext:()=>({get:{effect:(...args)=>get.effect(...args)}})};
const evaluate=code=>new Function("lib","game","get","ui","ai","_status","CacheContext",code)(lib,game,get,ui,ai,_status,CacheContext);
const skills=pack=>evaluate(read(path.join(root,pack,"skills.js")).replace(/^\uFEFF?import .*;$/gm,"").replace("export const skills =","return"));
const genshin=skills("packages/genshin"),star=skills("packages/honkai-star-rail"),eternal=skills("packages/ultraman/packs/eternal-torch"),daybreak=skills("packages/ultraman/packs/daybreak");
const content=read(path.join(host,"library/element/content.ts"));
const anchor=content.indexOf("const next = game.createEvent(event.skill);",content.indexOf("\tuseSkill: ["));
assert.ok(anchor>=0);
const delayBlock=content.slice(anchor).match(/\n\t\t\tif \(num == 0\) \{[\s\S]*?\n\t\t\t\}/)?.[0];
assert.ok(delayBlock,"本体 useSkill 的技能执行等待分支");
const runDelay=new Function("info","game","event","_status","num",`return (async()=>{${delayBlock}})()`);
const delayed={决裁:genshin.nwltjuecai,灼焉:star.lszhuoyan,氛氲:star.lsfenyun.subSkill.active,燃烬:star.lyranjin,协奏:star.zgnxiezou,迪迦切换:eternal.djsj.subSkill.switch,戴拿切换:eternal.dnshuijing.subSkill.switch,锻淬:genshin.xnnduancui,八七:eternal.zfbaqi,冲击:daybreak.wxmbyschongji};
for(const [name,skill] of Object.entries(delayed))test(`${name}：本体实际 useSkill 分支没有预设等待`,async()=>{
 const calls=[];await runDelay(skill,{delay:n=>calls.push(n),delayx:(n=1)=>calls.push(n),pause:()=>calls.push("pause")},{},{},0);
 assert.deepEqual(calls,[0]);
});
function choice(result,callback){return {set(key,value){if(callback)callback(key,value);return this;},async forResult(){return result;}};}
test("决裁、灼焉取消不消耗标记、蓄力或次数",async()=>{
 for(const [id,skill] of [["nwltjuecai",genshin.nwltjuecai],["lszhuoyan",star.lszhuoyan]]){
  const stat={[id]:1};const p={countMark:()=>3,countCharge:()=>3,chooseControl:()=>choice({control:"cancel2"}),getStat:()=>stat};
  await skill.content({},null,p);assert.equal(stat[id],undefined);
 }
});
test("氛氲取消不弃置或增加蓄力",async()=>{
 get.tag=(c,t)=>!!c[t];const p={getCards:()=>[{damage:true}],chooseToDiscard:()=>choice({bool:false})};
 await star.lsfenyun.subSkill.active.content({},null,p);
});
test("决裁确认两枚标记时仍追加正确的结算次数",async()=>{
 const marks={nwltjuecai_chang:3,nwltjuecai_extra:1};let logged=0,used=false;
 game.log=()=>{};
 const p={countMark:k=>marks[k]??0,chooseControl:()=>choice({control:"2个"}),removeMark:(k,n)=>{marks[k]-=n;},addMark:(k,n)=>{marks[k]+=n;},logSkill:()=>logged++,$skill(){},markSkill(){},addTempSkill:()=>{used=true;}};
 await genshin.nwltjuecai.content({},null,p);assert.deepEqual(marks,{nwltjuecai_chang:1,nwltjuecai_extra:3});assert.equal(logged,1);assert.equal(used,true);
});
test("灼焉确认一点蓄力只支付一点并结算一级效果",async()=>{
 let charge=3,damage=0,logged=0;
 const victim={damage:async(n,nature)=>{assert.equal(nature,"fire");damage+=n;}};
 const p={countCharge:()=>charge,chooseControl:()=>choice({control:"1点"}),removeCharge:n=>{charge-=n;},chooseTarget:()=>choice({bool:true,targets:[victim]}),logSkill:()=>logged++};
 await star.lszhuoyan.content({},null,p);assert.equal(charge,2);assert.equal(damage,1);assert.equal(logged,1);
});
test("氛氲确认伤害牌后才增加蓄力，非伤害牌不可选",async()=>{
 const damage={damage:true},other={};let added=0,logged=0;
 const p={getCards:()=>[damage,other],chooseToDiscard:()=>choice({bool:true,cards:[damage]},(key,value)=>{if(key==="filterCard"){assert.equal(value(damage),true);assert.equal(value(other),false);}}),logSkill:()=>logged++,addCharge:n=>{added+=n;}};
 await star.lsfenyun.subSkill.active.content({},null,p);assert.equal(added,1);assert.equal(logged,1);
});
test("协奏用本体发动前选目标，取消不会进入写入 round 的 useSkill",()=>{
 const skill=star.zgnxiezou;const p={},other={};
 assert.deepEqual(skill.selectTarget,[1,Infinity]);assert.equal(skill.multitarget,true);
 assert.equal(skill.filterTarget(null,p,p),false);assert.equal(skill.filterTarget(null,p,other),true);
 assert.doesNotMatch(skill.content.toString(),/chooseTarget/);
});
const playerSource=read(path.join(host,"library/element/player.js"));
function method(source,indent,name){const lines=source.split("\n"),tabs="\t".repeat(indent),start=lines.findIndex(l=>l.startsWith(tabs+name+"("));assert.ok(start>=0,name);const end=lines.findIndex((l,i)=>i>start&&[tabs+"}",tabs+"},"].includes(l));return evaluate("return ({"+lines.slice(start,end+1).join("\n")+"})."+name);}
const playerMethods={canUse:method(playerSource,1,"canUse"),hasUseTarget:method(playerSource,1,"hasUseTarget"),getUseValue:method(playerSource,1,"getUseValue")};
const armorSource=read(path.join(host,"../card/extra.js")).split("\n\t\ttengjia1: {")[1].split("\n\t\ttengjia2: {")[0];
const armorEffect=method(armorSource,5,"target");
const card=(name,opts={})=>({name,cardid:name+JSON.stringify(opts),damage:true,value:5,...opts});
function setup(cards,opts={}){
 const actor={...playerMethods,side:"ally",isDamaged:()=>!!opts.damaged,hasSkillTag(tag){return tag==="unequip"&&!!opts.ignoreArmor;},getEquip:()=>null};
 const ally={name:"ally",side:"ally",range:true,hand:true,hasSkillTag:()=>false};
 const enemy={name:"enemy",side:"enemy",range:!opts.outOfRange,armor:!!opts.armor,hand:true,hasSkillTag:()=>false};
 const other={name:"other",side:"ally",range:true,hand:true,hasSkillTag:()=>false};
 const players=[actor,ally,enemy,...(opts.moreAllies?[other]:[])];
 game.players=players;game.filterPlayer=predicate=>players.filter(predicate);game.hasPlayer=predicate=>players.some(predicate);game.filterPlayer2=predicate=>players.filter(predicate||(()=>true));game.hasPlayer2=predicate=>players.some(predicate);
 game.checkMod=()=>{};game.hasNature=(c,n)=>n?c.nature===n:!!c.nature;
 const aoe=c=>["nanman","wanjian"].includes(c.name);
 get.info=c=>({selectTarget:aoe(c)?-1:1,filterTarget:true});get.copy=v=>v;get.itemtype=v=>Array.isArray(v)?"select":v?.event?"event":undefined;
 get.attitude=(a,b)=>a.side===b.side?5:-5;get.value=c=>c.value;get.tag=(c,t)=>t==="damage"?c.damage:t==="fireDamage"?c.name==="huogong"||c.nature==="fire":t==="thunderDamage"?c.nature==="thunder":false;
 get.effect=(t,c,p)=>{
  if(t.armor&&armorEffect(c,p,t,1)==="zeroplayertarget")return 0;
  const value=c.effect??(c.nature==="fire"&&t.armor?7:4);return t.side===p.side?-value:value;
 };
 lib.filter.cardEnabled=()=>true;lib.filter.cardUsable=c=>!c.unusable;lib.filter.targetInRange=(c,p,t)=>c.name!=="sha"||t.range;
 lib.filter.targetEnabled=lib.filter.targetEnabledx=lib.filter.targetEnabled2=(c,p,t)=>p!==t&&(c.name!=="huogong"||t.hand);
 _status.event={player:actor,getParent:()=>({event:true})};get.player=()=>_status.event.player;get.prompt=()=>"焰炤";
 let selection=null,choices=[],scores=[],activated=0;
 actor.setStorage=()=>{};actor.addTempSkill=()=>{};actor.chooseUseTarget=async c=>{selection=c;};
 actor.chooseCardButton=(prompt,buttons,forced)=>{
  choices=buttons.slice();let score=()=>0;
  return {set(key,value){if(key==="ai")score=value;return this;},async forResult(){scores=choices.map(c=>[c,score({link:c})]);scores.sort((a,b)=>b[1]-a[1]);return {bool:!!scores.length,links:scores.length?[scores[0][0]]:[]};}};
 };
 ui.cardPile={childNodes:opts.discard?[]:cards};ui.discardPile={childNodes:opts.discard?cards:[]};
 const owner={side:"ally",chooseControl:()=>choice({control:opts.discard?"弃牌堆":"牌堆"}),logSkill:()=>{activated++;}};
 return {run:async()=>{await star.wgryanzhao.content({}, {player:actor},owner);return {selection,choices,scores,activated};}};
}
test("焰炤：杀够不到敌人，决斗优先于只能打队友的杀",async()=>{
 const sha=card("sha",{value:10}),duel=card("juedou");const {selection}=await setup([sha,duel],{outOfRange:true}).run();assert.equal(selection,duel);
});
for(const name of ["juedou","nanman","wanjian","huogong"])test(`焰炤：近处队友可杀、远处敌人可${name}，不被杀的牌价值误导`,async()=>{
 const sha=card("sha",{value:10}),good=card(name);const {selection}=await setup([sha,good],{outOfRange:true}).run();assert.equal(selection,good);
});
test("焰炤：藤甲的真实 AI 零收益规则拒绝普通杀而选择火杀",async()=>{
 const sha=card("sha",{value:30}),fire=card("sha",{nature:"fire"});const {selection}=await setup([sha,fire],{armor:true,damaged:true,discard:true}).run();assert.equal(selection,fire);
});
test("焰炤：无视防具时普通杀仍可被选择",async()=>{
 const sha=card("sha",{value:10,effect:8}),duel=card("juedou");const {selection}=await setup([sha,duel],{armor:true,ignoreArmor:true}).run();assert.equal(selection,sha);
});
test("焰炤：群体牌对多名队友负收益时选决斗",async()=>{
 const aoe=card("nanman",{value:40}),duel=card("juedou");const {selection}=await setup([aoe,duel],{moreAllies:true}).run();assert.equal(selection,duel);
});
test("焰炤：次数或其他可用限制禁止的伤害牌不进入强制选择",async()=>{
 const sha=card("sha",{unusable:true,value:40}),duel=card("juedou");const result=await setup([sha,duel]).run();assert.deepEqual(result.choices,[duel]);assert.equal(result.selection,duel);
});
test("焰炤：全部不可使用时不弹强制选牌窗口",async()=>{
 const result=await setup([card("sha",{unusable:true})]).run();assert.equal(result.selection,null);assert.deepEqual(result.choices,[]);
});
