import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { game, lib } from "./rogue-noname-stub.mjs";
const stub = new URL("./rogue-noname-stub.mjs", import.meta.url).href;
const hook = registerHooks({resolve(id,context,next){return id.endsWith("/noname.js")?{url:stub,shortCircuit:true}:next(id,context);}});
const {skills}=await import('../../packages/ultraman/packs/eternal-torch/skills.js');
const {default:eggs}=await import('../../src/systems/easterEgg.js');hook.deregister();
const run=async (chains,enabled=true,found=false)=>{
 const messages=[],audio=[],saved=[];let discovered=found?["ultraman_seven_chase"]:[];
 game.getExtensionConfig=()=>discovered.slice();game.saveExtensionConfig=(name,key,list)=>{saved.push(list.slice());discovered=list.slice();};game.playAudio=x=>audio.push(x);game.playSkillBgm=game.log=()=>{};
 lib.config.extension_奥特之星_easterEgg_enabled=enabled;lib._wmEasterEggs=eggs;
 const target={chat(message){messages.push(message);},isIn:()=>true,countCards:()=>0,countDiscardableCards:()=>0};
 let suits=[];const player={logSkill(){},judge(){return {forResult:async()=>({suit:suits.shift()})};},setStorage(){},useCard(card,target){const next={name:"useCard",card,set(key,value){this[key]=value;return this;},then(resolve,reject){invoke(next).then(resolve,reject);}};return next;}};
 const invoke=async parent=>{if(!suits.length)return;const trigger={card:parent.card,target,directHit:{add(){}},getParent(name){return name==="useCard"?parent:null;}};await skills.swbingfu.content({},trigger,player);};
 for(const sequence of chains){suits=sequence.slice();await invoke({name:"useCard",card:{name:"sha"}});}
 return {messages,audio,saved};
};
for(const [suits,count] of [[['heart'],0],[['heart','heart'],1],[['heart','heart','heart'],2],[['heart','diamond'],0],[['diamond','heart'],0]]){
 test(`连续嵌套判定 ${suits.join('/')} 触发 ${count} 次`,async()=>{const r=await run([suits]);assert.equal(r.messages.length,count);assert.equal(r.audio.length,count);assert.equal(r.saved.length,count?1:0);if(count)assert.ok(r.audio.every(x=>x.endsWith('saiwen.mp3')));});
}
test('两次独立 ♥ 不是连续嵌套；已记图鉴仍播放每次彩蛋但不重记；关闭开关不触发',async()=>{
 let r=await run([['heart'],['heart']]);assert.equal(r.messages.length,0);
 r=await run([['heart','heart','heart']],true,true);assert.equal(r.messages.length,2);assert.equal(r.audio.length,2);assert.equal(r.saved.length,0);
 r=await run([['heart','heart']],false);assert.equal(r.messages.length,0);assert.equal(r.audio.length,0);assert.equal(r.saved.length,0);
});
