import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { game, lib } from "./rogue-noname-stub.mjs";
import { resolveNonameSource } from "./noname-source.mjs";
const stub = new URL("./rogue-noname-stub.mjs", import.meta.url).href;
const hook = registerHooks({resolve(id, context, next) { return id.endsWith("/noname.js") ? {url:stub,shortCircuit:true} : next(id,context); }});
const battle = await import("../../src/rogue/battle.js");
hook.deregister();

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const host = resolveNonameSource(root);
assert.ok(host, "需要 NONAME_ROOT 指向无名杀本体");
const lines = fs.readFileSync(path.join(host,"library/element/player.js"), "utf8").split("\n");
const native = name => {
	const start = lines.findIndex(line=>line.startsWith("\t"+name+"("));
	assert.notEqual(start,-1);
	const end = lines.findIndex((line,i)=>i>start && line==="\t}");
	return new Function("lib","game","return ({"+lines.slice(start,end+1).join("\n")+"})."+name)(lib,game);
};
Object.defineProperty(Array.prototype,"addArray",{configurable:true,value:function(array){for(const item of array)if(!this.includes(item))this.push(item);return this;}});
const original=native("getOriginalSkills"), stock=native("getStockSkills"), hasStock=native("hasStockSkill");
Object.assign(lib.skill,{
	native_a:{},native_b:{},equipped:{group:"equipped_sub"},equipped_sub:{},unique:{unique:true},backpack:{},temp_grant:{temp:true},rogue_mark:{charlotte:true},
});
lib.character.stock_test_a=["male","wei",4,["native_a"]];
lib.character.stock_test_b=["male","wei",4,["native_b"]];
const prototype={getOriginalSkills:original,getStockSkills:stock,hasStockSkill:hasStock};
function makePlayer() {
	const player=Object.assign(Object.create(prototype),{
		name:"stock_test_a",name1:"stock_test_a",name2:"stock_test_b",skills:["native_a","native_b"],hidden:false,
		isUnseen(index){return index===0&&this.hidden;},
		hasSkill(id){return game.expandSkills(this.skills.slice()).includes(id);},
		addSkill(id){if(!this.skills.includes(id))this.skills.push(id);},
	});
	return player;
}
test("装备技能进入原生查询，双将、group、唯一技与单人隔离均保持本体语义",()=>{
	const p=makePlayer(),other=makePlayer(),saved=JSON.stringify(lib.character.stock_test_a);
	try {
		battle.installBattleStockSkills(p,["equipped","unique","equipped","native_a","missing"]);
		battle.grantSkills(p,["equipped","unique"],"测试");
		p.addSkill("temp_grant");p.addSkill("rogue_mark");
		assert.deepEqual(p.getOriginalSkills(),["native_a","native_b","equipped","unique"]);
		assert.deepEqual(p.getStockSkills(),["native_a","native_b","equipped"]);
		assert.deepEqual(p.getStockSkills(true,true),["native_a","native_b","equipped","unique"]);
		assert.equal(p.hasStockSkill("equipped_sub"),true);
		assert.equal(p.getOriginalSkills().includes("equipped_sub"),false);
		assert.equal(p.getOriginalSkills().includes("backpack"),false);
		assert.equal(p.getOriginalSkills().includes("temp_grant"),false);
		assert.equal(p.getOriginalSkills().includes("rogue_mark"),false);
		assert.deepEqual(other.getOriginalSkills(),["native_a","native_b"]);
		assert.equal(JSON.stringify(lib.character.stock_test_a),saved);
		p.skills=p.skills.filter(id=>id!=="equipped");
		assert.equal(p.getStockSkills().includes("equipped"),false);
		assert.equal(p.getStockSkills(true,true).includes("equipped"),true,"与原生武将牌一样，查询未拥有固有技仍可见");
		p.hidden=true;
		assert.deepEqual(p.getOriginalSkills(),["native_b"]);
		assert.deepEqual(p.getStockSkills(true,true,true),["native_a","native_b","equipped","unique"]);
	}finally{battle.clearBattleState();}
	assert.equal(p.getOriginalSkills,original);
	assert.equal(p.getStockSkills,stock);
});
test("换装后本场新名单覆盖旧名单，清场恢复原始方法，不修改全局武将",()=>{
	const p=makePlayer();
	try{
		battle.installBattleStockSkills(p,["equipped"]);p.addSkill("equipped");
		battle.installBattleStockSkills(p,["unique"]);p.addSkill("unique");
		assert.equal(p.getOriginalSkills().includes("equipped"),false);
		assert.equal(p.getOriginalSkills().includes("unique"),true);
	}finally{battle.clearBattleState();}
	assert.deepEqual(p.getOriginalSkills(),["native_a","native_b"]);
	assert.equal(p.getStockSkills,stock);
});
