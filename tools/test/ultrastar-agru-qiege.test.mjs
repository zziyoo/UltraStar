// Execute the actual host effect_use and chooseTarget callbacks, not a hand-written score.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { resolveNonameSource } from "./noname-source.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const host = resolveNonameSource(root);
assert.ok(host, "请用 NONAME_ROOT 指向无名杀仓库");
const lib = { skill: { global: [] }, filter: {} }, game = {}, get = {}, ui = {}, _status = {};
class CacheContext {
	static requireCacheContext() { return { get, delegate: value => value }; }
	static setCacheContext() {}
	static setInCacheEnvironment() {}
	static removeCacheContext() {}
}
const evaluate = code => new Function("lib", "game", "get", "ui", "_status", "CacheContext", code)(lib, game, get, ui, _status, CacheContext);
function method(file, name) {
	const lines = fs.readFileSync(path.join(host, file), "utf8").split("\n");
	const start = lines.findIndex(line => line.startsWith("\t" + name + "("));
	assert.notEqual(start, -1);
	const end = lines.findIndex((line, i) => i > start && ["\t}", "\t},"].includes(line));
	return evaluate("return ({" + lines.slice(start, end + 1).join("\n") + "})." + name);
}
const source = fs.readFileSync(path.join(root, "packages/ultraman/packs/eternal-torch/skills.js"), "utf8");
const skills = evaluate(source.replace(/^import .*;$/gm, "").replace("export const skills =", "return"));
const skill = lib.skill.agrqiege = skills.agrqiege;
Object.assign(get, {
	result: method("get/index.js", "result"),
	effect_use: method("get/index.js", "effect_use"),
	info: name => lib.skill[name],
	copy: value => ({ ...value }),
	attitude: (player, target) => target.attitude,
	tag: () => false,
	select: () => [1, 1],
	suit: card => card.suit,
	value: card => card.value,
	selectableTargets: () => game.players.filter(target => skill.filterTarget(null, _status.event.player, target)),
});
Object.assign(game, { expandSkills() {}, check() {}, hasPlayer: fn => game.players.some(fn) });
const chooseTarget = method("ai/basic.js", "chooseTarget");
function seat(attitude, hand = [{ suit: "heart", value: 2 }], inGame = true) {
	return {
		attitude, hand, hp: 4, classList: { add() {} }, getSkills: () => [],
		countCards: () => hand.length, isIn: () => inGame,
		getStorage: (key, fallback) => fallback, hasCard: fn => hand.some(fn),
	};
}
function decide(targets, player = seat(5)) {
	game.players = [player, ...targets];
	_status.event = { player, skill: "agrqiege", filterTarget: skill.filterTarget, selectTarget: 1 };
	const selected = [];
	selected.add = target => selected.push(target);
	ui.selected = { targets: selected };
	if (!skill.filter(_status.event, player)) return null;
	return chooseTarget(target => get.effect_use(target)) ? selected[0] : null;
}
test("切割：仅友方有牌时不会发动，手动仍可选友方", () => {
	const p = seat(5), ally = seat(3);
	assert.equal(skill.filterTarget(null, p, ally), true);
	assert.equal(decide([ally, seat(-3, [])], p), null);
});
test("切割：有牌敌方优先于队友和中立目标；空手、离场不可选", () => {
	const enemy = seat(-3);
	assert.equal(decide([seat(5), seat(0), seat(-10, []), seat(-9, undefined, false), enemy]), enemy);
});
test("切割：仅中立目标时不为无收益弃牌", () => {
	assert.equal(decide([seat(0)]), null);
});
test("切割：没有可用花色或目标无牌时不可发动", () => {
	assert.equal(decide([seat(-3)], seat(5, [{ suit: "none" }])), null);
	assert.equal(decide([seat(-3, [])]), null);
});
