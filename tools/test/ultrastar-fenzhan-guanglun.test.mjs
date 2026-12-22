// NONAME_ROOT 指向无名杀检出目录。运行真实本体回调；只模拟座位、UI 和事件输入。
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { resolveNonameSource } from "./noname-source.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const host = resolveNonameSource(root);
assert.ok(host, "请用 NONAME_ROOT 指向无名杀仓库");
const read = file => fs.readFileSync(file, "utf8");
const source = file => read(path.join(host, file));
const lib = { card: {}, skill: { global: [] }, filter: {}, element: {} }, game = {}, get = {}, ui = { selected: {} }, _status = {};
class CacheContext {
	static requireCacheContext() { return { get, delegate: value => value }; }
	static setCacheContext() {} static setInCacheEnvironment() {} static removeCacheContext() {}
}
const evaluate = code => new Function("lib", "game", "get", "ui", "_status", "CacheContext", code)(lib, game, get, ui, _status, CacheContext);
function methods(file, depth, names) {
	const lines = source(file).split("\n"), tabs = "\t".repeat(depth);
	return Object.fromEntries(names.map(name => {
		const start = lines.findIndex(line => line.startsWith(tabs + name + "("));
		assert.notEqual(start, -1, file + ":" + name);
		const end = lines.findIndex((line, i) => i > start && [tabs + "}", tabs + "},"].includes(line));
		const fn = evaluate("return ({" + lines.slice(start, end + 1).join("\n") + "})." + name);
		return [name, fn];
	}));
}
for (const pack of ["standard", "extra"]) {
	const obj = evaluate(source("../card/" + pack + ".js").replace(/^import .*;$/gm, "").replace(/^export const type .*;$/gm, "").replace("export default", "return"));
	Object.assign(lib.card, obj.card); Object.assign(lib.skill, obj.skill);
}
const pack = "packages/ultraman/packs/eternal-torch/";
const skills = evaluate(read(path.join(root, pack, "skills.js")).replace(/^import .*;$/gm, "").replace("export const skills =", "return"));
Object.assign(lib.skill, skills);
const fire = skills.atmguanglun.subSkill.viewas;
lib.skill.atmguanglun_viewas = fire;
lib.skill.fireproof = {ai:{effect:{target(c){if(get.tag(c,"fireDamage"))return "zerotarget";}}}};
Object.assign(get, methods("get/index.js", 1, ["priority", "result", "effect", "effect_use", "damageEffect", "autoViewAs"]));
Object.assign(game, methods("game/index.js", 1, ["checkMod"]));
Object.assign(lib.filter, methods("library/index.js", 2, ["cardUsable","cardDiscardable"]));
const pl = methods("library/element/player.js", 1, ["getModableSkills", "getUseValue", "canUse"]);
const backup = methods("library/element/gameEvent.ts", 1, ["backup"]).backup;
const basic = methods("ai/basic.js", 1, ["chooseButton", "chooseTarget"]);
lib.element.VCard = evaluate(source("library/element/vcard.js").replace(/^import .*;$/gm, "").replace("export class", "return class"));
Object.assign(get, {
	player: () => _status.event.player, event: () => _status.event, card: () => lib.skill[_status.event.skill]?.viewAs,
	info: c => typeof c === "string" ? lib.skill[c] : lib.card[c?.name],
	attitude: (a, b) => b.relation, tag: (c, t) => lib.card[c.name]?.ai?.tag?.[t],
	type: c => lib.card[c.name].type, name: c => c.name, suit: c => c.suit, value: c => c.value, translation: () => "",
	is: { versus: () => false, changban: () => false }, itemtype: () => undefined,
	filter: f => f, copy: obj => obj && typeof obj === "object" ? {...obj} : obj,
	select: () => [1, 1], selectableButtons: () => _status.event.buttons, selectableTargets: () => game.players.filter(t => _status.event.filterTarget(null, _status.event.player, t)),
});
Object.assign(game, { expandSkills() {}, check() {}, filterPlayer: f => game.players.filter(f), filterPlayer2: () => game.players,
	hasPlayer2: f => game.players.some(f), playSkillBgm() {}, log() {}, addVideo() {}, broadcastAll() {} });
lib.filter.targetEnabled = lib.filter.targetEnabledx = (c, p, t) => !t.blocked && lib.card[c.name].filterTarget(c, p, t);
lib.filter.cardEnabled = c => !c.disabled; lib.filter.targetInRange = () => true;
function cards(suits, value = 2) { return suits.map(suit => ({name: "shan", suit, value})); }
function seat(relation, hand = [], names = []) {
	return Object.assign(Object.create(pl), { relation, hand, hp: 4, maxHp: 4, names, storage: {}, equips: [],
		classList: { add() {} }, getSkills() { return this.names; }, hasSkill(s) { return this.names.includes(s); }, hasSkillTag(s) { return this.names.includes(s); },
		getDamagedHp() { return this.maxHp - this.hp; }, isDamaged() { return this.hp < this.maxHp; }, isAlive: () => true, isLinked() { return !!this.linked; },
		isAllCardsKnown() { return !!this.known; }, getCards(pos, f) { const arr = pos === "e" ? this.equips : this.hand; return f ? arr.filter(f) : arr; },
		countCards(pos, f) { return this.getCards(pos, f).length; }, hasCards(pos,f) { return this.countCards(pos,f) > 0; }, countUsed() { return this.used || 0; },
		getStorage(k, fallback) { return this.storage[k] ?? fallback; }, setStorage(k, v) { this.storage[k] = v; },
	});
}
function selection(arr = []) { arr.add = x => arr.push(x); return arr; }
function aiTurn(player, targets) {
	game.players = [player, ...targets];
	const ev = { name: "chooseToUse", player, getParent: () => ({name: "phaseUse", player}),
		filterCard: () => true, filterTarget: (c,p,t) => p.canUse({name:"huogong"}, t),
		selectTarget: 1, ai2: t => get.effect_use(t), custom: {replace: {},add: {}}, backup };
	const button = {link: ["trick", "", "huogong"], classList: {add() {}}};
	_status.event = {name: "chooseButton", type:"chooseToUse_button", getParent:()=>ev, player, buttons: [button], selectButton: 1};
	ui.selected = { buttons: selection(), targets: selection(), cards: selection() };
	const chose = basic.chooseButton(fire.chooseButton.check);
	_status.event = ev;
	lib.skill.atmguanglun_viewas_backup = fire.chooseButton.backup([button.link], player);
	ev.backup("atmguanglun_viewas_backup");
	const used = basic.chooseTarget(ev.ai2);
	return { chose, target: used && ui.selected.targets[0] };
}
test("奋战叠加实际杀上限：普通、连弩和有限连弩，换下或选作素材后恢复；其他牌和布尔禁止不变", () => {
	const p = seat(5, [], ["leofenzhan"]), z = {name:"zhuge"};
	game.players = [p]; ui.selected.cards = [];
	_status.event = {player:p, getParent: () => ({name:"phaseUse",player:p})};
	const use = (n, name = "sha") => {p.used=n; return lib.filter.cardUsable({name},p,_status.event);};
	assert.equal(use(1),false); p.hp=2; assert.equal(use(2),true); assert.equal(use(3),false);
	p.names.push("zhuge_skill"); p.equips=[z]; p.hasSkill=()=>false;
	assert.deepEqual(p.getModableSkills().slice(0,2), ["zhuge_skill","leofenzhan"]);
	assert.equal(use(100),true);
	get.is.versus=()=>true; try { assert.equal(use(5),true); assert.equal(use(6),false); } finally {get.is.versus=()=>false;}
	ui.selected.cards=[z]; assert.equal(use(3),false); ui.selected.cards=[]; p.names=["leofenzhan"]; p.equips=[];
	assert.equal(use(3),false); assert.equal(use(1,"jiu"),false);
	lib.skill.blockSha={priority:-1,mod:{cardUsable:()=>false}}; p.names.push("blockSha"); assert.equal(use(0),false);
});
test("光轮：己方无手牌、敌方有手牌也能先选免费火攻再选中该目标；绝不选空手或非法目标", () => {
	const p=seat(5,[],["atmguanglun"]), enemy=seat(-5,cards(["heart"])), empty=seat(-5), blocked=seat(-5,cards(["club"]));
	blocked.blocked=true;
	const {chose,target}=aiTurn(p,[empty,blocked,enemy]); assert.equal(chose,true); assert.equal(target, enemy);
	assert.deepEqual(aiTurn(p,[empty,blocked]),{chose:false,target:false});
});
test("光轮：一张可匹配手牌、普通火攻负估值的低手牌阶段，AI 确实选敌方而非自己或队友", () => {
	const p=seat(5,cards(["heart"]),["atmguanglun"]), ally=seat(4,cards(["heart"])), enemy=seat(-5,cards(["heart"]));
	enemy.known=true; const {chose,target}=aiTurn(p,[ally,enemy]); assert.ok(chose); assert.equal(target,enemy);
	assert.ok(get.effect(enemy, {name:"huogong"}, p,p) < 0, "普通手牌火攻沿用本体低手牌惩罚");
});
test("光轮：零火伤、有奖励；已领过仍允许对手中性亮牌，但拒绝负面目标", () => {
	const p=seat(5,[],["atmguanglun"]), immune=seat(-4,cards(["club"]),["fireproof"]), friend=seat(5,cards(["club"]));
	assert.equal(aiTurn(p,[friend,immune]).target,immune);
	p.storage.atmguanglun_triggered_names=["huogong"]; assert.equal(aiTurn(p,[immune]).target,immune);
	assert.deepEqual(aiTurn(p,[friend]),{chose:false,target:false});
});
test("光轮：火攻牌本身有负收益时不因免费或摸牌而硬用，连环误伤也不选", () => {
	lib.skill.badTrick={ai:{effect:{target(c){if(c.name==="huogong")return [0,3];}}}};
	const p=seat(5,[],["atmguanglun"]), enemy=seat(-5,cards(["club"]),["badTrick"]);
	assert.deepEqual(aiTurn(p,[enemy]),{chose:false,target:false});
	p.linked=true; enemy.linked=true; enemy.names=[]; enemy.relation=-1;
	assert.deepEqual(aiTurn(p,[enemy]),{chose:false,target:false});
});
test("一手牌能支付时，优先于另一名免火或已知不匹配的敌人；不偷看未知牌", () => {
	const p=seat(5,cards(["heart"]),["atmguanglun"]), mismatch=seat(-5,cards(["club"])), match=seat(-5,cards(["heart"]));
	mismatch.known=match.known=true;
	const immune=seat(-5,cards(["heart"]),["fireproof"]);
	p.storage.atmguanglun_triggered_names=["huogong"];
	assert.equal(aiTurn(p,[immune,mismatch,match]).target,match);
	match.known=false;
	const old=match.getCards; match.getCards=function(pos,f){assert.ok(!f,"不能按花色查询未知手牌");return old.call(this,pos);};
	assert.equal(aiTurn(p,[mismatch,match]).target,match);
});
test("实际火攻亮牌后：匹配且代价合理才弃，高价值牌、缺花色及免火均可放弃；摸二/回血照常且同名只奖一次", async () => {
	for (const [suit,value,immune,wounded,expected] of [
		["heart",2,false,false,true], ["heart",20,false,true,false], ["club",2,false,false,false], ["heart",2,true,true,false]
	]) {
		const p=seat(5,cards([suit],value),["atmguanglun"]), t=seat(-4,cards(["heart"]),immune?["fireproof"]:[]);
		if(wounded)p.hp=2;
		game.players=[p,t]; const event={target:t,player:p,cards:[]}; let lost=0, drawn=0, healed=0;
		t.showCards = () => ({set(){return this;}});
		t.damage = n => {assert.equal(n,"fire");lost++;}; t.addTempSkill = n => assert.equal(n,"huogong2");
		p.chooseToDiscard = (position, filter) => {assert.equal(position,"h");return {set(k,v){this[k]=v;return this;},forResult(){
			_status.event={player:p,getParent:()=>event};const idx=p.hand.findIndex(c=>c.suit===filter.suit && this.ai(c)>0);
			if(idx>=0)p.hand.splice(idx,1);return {bool:idx>=0};}};};
		await lib.card.huogong.content(event,null,p);
		assert.equal(lost,Number(expected));assert.equal(p.hand.length,expected?0:1);
		const use={card:{name:"huogong"},targets:[t],effectedCount:1,effectCount:1};
		p.logSkill=()=>{}; p.draw=n=>{drawn+=n;}; p.recover=n=>{healed+=n;};
		p.chooseControl=()=>({set(k,v){this[k]=v;return this;},forResult(){_status.event={player:p};return {control:this.ai()};}});
		assert.equal(skills.atmguanglun.filter(use,p),true);
		await skills.atmguanglun.content({},use,p); assert.equal(use.effectCount,2);assert.deepEqual([drawn,healed],wounded?[0,1]:[2,0]);
		use.effectedCount=2; assert.equal(skills.atmguanglun.filter(use,p),false);
		await fire.chooseButton.backup([["trick","","huogong"]],p).onuse({},p); assert.equal(fire.hiddenCard(p,"huogong"),false);assert.equal(fire.hiddenCard(p,"juedou"),true);
	}
});
