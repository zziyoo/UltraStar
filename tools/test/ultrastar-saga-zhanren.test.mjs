import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";

const source = fs.readFileSync(new URL("../../packages/ultraman/packs/boundless-cosmos/skills.js", import.meta.url), "utf8");
const get = {
	suit: card => card.suit,
	value: card => card.value,
	name: card => card.name,
	attitude: (player, target) => target.attitude,
};
const lib = { skill: {} };
const game = {};
const ui = {};
const skills = new Function("lib", "game", "ui", "get", "ai", "_status", source.replace(/^import[^\n]*;/gm, "").replace(/^export\s+const\s+/gm, "const ") + "\nreturn skills;")(lib, game, ui, get, {}, {});
lib.skill = skills;
const skill = skills.sjzhanren;
const suits = ["heart", "diamond", "club", "spade"];
function card(suit, value, name = "sha") { return { suit, value, name }; }
function owner(hand, attitude = 3) {
	return { attitude, hp: 4, countCards: () => hand.length, getCards: () => hand };
}
function expected(all, num, friendly) {
	if (num <= 1) return "choice";
	const counts = new Map();
	for (const c of all) counts.set(c.suit, (counts.get(c.suit) || 0) + 1);
	if (friendly) {
		if ([...counts.values()].some(n => n >= num)) return "draw";
		if ([...counts.values()].some(n => n >= 2)) return "none";
		return "discard";
	}
	if (counts.size >= num) return "discard";
	return counts.size > 1 ? "none" : "draw";
}
function verify(pile, hand, relation) {
	const target = owner(hand, relation === "enemy" ? -3 : 3);
	const player = relation === "self" ? target : {};
	const all = [...pile, ...hand];
	const moved = skill.planExchange(player, target, [["pile", pile], ["hand", hand]]);
	assert.equal(moved[0].length, pile.length);
	assert.equal(moved[1].length, hand.length);
	assert.equal(new Set(moved.flat()).size, all.length);
	assert.ok(all.every(c => moved.flat().includes(c)));
	const outcome = skill.getSuitOutcome(moved[1], target);
	assert.equal(outcome, expected(all, hand.length, relation !== "enemy"), JSON.stringify({ all, relation, outcome }));
	return outcome;
}

test("四种普通花色、1至4手牌穷举，自身/队友/敌方均优先正确结算", () => {
	const unavoidable = { self: 0, ally: 0, enemy: 0 };
	let cases = 0;
	for (let num = 1; num <= 4; num++) {
		for (let mask = 0; mask < 4 ** (num * 2); mask++) {
			let bits = mask;
			const all = Array.from({ length: num * 2 }, (_, i) => {
				const c = card(suits[bits % 4], i + 1);
				bits = Math.floor(bits / 4);
				return c;
			});
			for (const relation of ["self", "ally", "enemy"]) {
				const outcome = verify(all.slice(0, num), all.slice(num), relation);
				if (outcome === (relation === "enemy" ? "draw" : "discard")) unavoidable[relation]++;
				cases++;
			}
		}
	}
	assert.equal(cases, 209712);
	assert.deepEqual(unavoidable, { self: 24, ally: 24, enemy: 12 });
});

test("四牌异常评分、高质量牌、无花色及二至十二牌组合", () => {
	const pile = [card("heart", 10), card("club", 9), card("diamond", 8), card("diamond", -Infinity)];
	const hand = [card("spade", 7), card("spade", -Infinity), card("spade", -Infinity), card("club", -Infinity)];
	for (const relation of ["self", "ally", "enemy"]) verify(pile, hand, relation);
	const outsidePair = [card("diamond", 1), card("diamond", 2), card("none", 3)];
	const bestHand = [card("heart", 10), card("spade", 9), card("club", 8)];
	assert.equal(verify(outsidePair, bestHand, "self"), "none");
	assert.equal(verify(outsidePair, bestHand, "ally"), "none");
	let seed = 123456;
	const rand = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
	const values = [NaN, Infinity, -Infinity, undefined, 1e308, -1e308, 200, 10, 0, -10];
	for (let num = 2; num <= 12; num++) {
		for (let i = 0; i < 300; i++) {
			const all = Array.from({ length: num * 2 }, () => card([...suits, "none"][rand(5)], values[rand(values.length)]));
			for (const relation of ["self", "ally", "enemy"]) verify(all.slice(0, num), all.slice(num), relation);
		}
	}
});

test("保留一张手牌的斩刃和域知、友方同花色收益及低手牌敌方优先", () => {
	const player = owner([card("heart", 1)], -3);
	assert.ok(skill.getTargetValue(player, player) > 0);
	assert.equal(skill.isFriendly(player, player), true);
	assert.ok(skills.sjyuzhi.getAiScore(player, player) > 0);
	const ally = owner([card("heart", 1)]);
	assert.ok(skill.getTargetValue(player, ally) > 0);
	assert.ok(skills.sjyuzhi.getAiScore(player, ally) > 0);
	const enemy = owner([card("heart", 1)], -3);
	assert.ok(skill.getTargetValue(player, enemy) < 0);
	assert.ok(skills.sjyuzhi.getAiScore(player, enemy) > 0);
	assert.equal(skill.getTargetValue(player, owner([card("heart"), card("club")])), 0);
	assert.ok(skill.getTargetValue(player, owner([card("heart"), card("heart"), card("heart"), card("club")])) > 0);
	assert.equal(skill.isFriendly(player, enemy), false);
});

test("单张手牌交换时保留友方高价值牌、敌方低价值牌", () => {
	const low = card("club", 1), high = card("heart", 10, "tao");
	const target = owner([low]);
	assert.equal(skill.planExchange(target, target, [["pile", [high]], ["hand", [low]]])[1][0], high);
	target.attitude = -3;
	assert.equal(skill.planExchange({}, target, [["pile", [high]], ["hand", [low]]])[1][0], low);
});
