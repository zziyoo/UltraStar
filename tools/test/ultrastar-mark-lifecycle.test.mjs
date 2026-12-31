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
const lib = { skill: {}, translate: {}, filter: { notMe: (card, player, target) => player !== target } };
const game = { log() {}, createEvent: () => ({ setContent() {} }), findPlayer: f => game.players.find(f), players: [] };
const get = { event() {}, info: name => lib.skill[name], translation: value => ({ basic: "基本", trick: "锦囊", equip: "装备" }[value] ?? value ?? ""), cnNumber: value => value, type2: card => card.type };
const evaluate = code => new Function("lib", "game", "get", "ui", "ai", "_status", code)(lib, game, get, {}, {}, {});
for (const pack of ["misc", "genshin", "honkai-star-rail", "ultraman/packs/eternal-torch"]) {
	const skills = evaluate(read(path.join(root, "packages", pack, "skills.js")).replace(/^\uFEFF?import .*;$/gm, "").replace("export const skills =", "return"));
	for (const [name, skill] of Object.entries(skills)) {
		lib.skill[name] = skill;
		for (const [sub, info] of Object.entries(skill.subSkill ?? {})) lib.skill[name + "_" + sub] = info;
	}
}
const methods = (file, names) => {
	const lines = read(path.join(host, file)).split("\n");
	return Object.fromEntries(names.map(name => {
		const start = lines.findIndex(line => line.startsWith("\t" + name + "("));
		assert.notEqual(start, -1, name);
		const end = lines.findIndex((line, i) => i > start && ["\t}", "\t},"].includes(line));
		return [name, evaluate("return ({" + lines.slice(start, end + 1).join("\n") + "})." + name)];
	}));
};
const native = methods("library/element/player.js", ["addMark", "removeMark", "markAuto"]);
const { storageintro } = methods("get/index.js", ["storageintro"]);
const content = read(path.join(host, "library/element/content.ts"));
const expansionAdd = content.match(/const postAnimate = \(\) => \{\s*player\.\$addToExpansion\(cards, null, event\.gaintag\);[\s\S]*?\n\t+\};/);
const expansionLose = content.match(/if \(unmarks\.length\) \{\s*for \(const i of unmarks\) \{\s*player\[.*?\]\(i\);\s*\}\s*\}/);
assert.ok(expansionAdd && expansionLose, "本体扩展牌标记更新路径");
const addExpansion = new Function("player", "cards", "event", expansionAdd[0] + "\npostAnimate();");
const loseExpansion = new Function("lib", "player", "unmarks", expansionLose[0]);
function seat() {
	const player = {
		storage: {}, marks: new Set(), skills: new Set(), tips: new Map(), blockers: new Set(), expansions: [], hand: [],
		...native,
		syncStorage() {},
		countMark(name) { return this.storage[name] ?? 0; },
		hasMark(name) { return this.countMark(name) > 0; },
		getStorage(name, fallback = []) { return this.storage[name] ?? fallback; },
		setStorage(name, value) { this.storage[name] = value; },
		markSkill(name) { this.marks.add(name); },
		unmarkSkill(name) { this.marks.delete(name); },
		addTip(name, value) { this.tips.set(name, value); },
		removeTip(name) { this.tips.delete(name); },
		addSkillBlocker(name) { this.blockers.add(name); },
		removeSkillBlocker(name) { this.blockers.delete(name); },
		addTempSkill(name) {
			if (this.skills.has(name)) return;
			this.skills.add(name);
			const def = lib.skill[name];
			def.init?.(this, name);
			if (def.mark) this.markSkill(name);
		},
		removeSkill(name) {
			lib.skill[name].onremove?.(this, name);
			this.skills.delete(name);
			this.unmarkSkill(name);
		},
		getCards(zone) { return zone === "h" ? this.hand : this.expansions; },
		getExpansions(tag) { return this.expansions.filter(card => card.hasGaintag(tag)); },
		hasCard(fn, zone) { return this.getCards(zone).some(fn); },
		$addToExpansion(cards, _, tags) { for (const card of cards) { tags.forEach(t => card.tags.add(t)); this.expansions.push(card); } },
	};
	return player;
}
Array.prototype.addArray ??= function (items) { for (const item of items) if (!this.includes(item)) this.push(item); return this; };
Array.prototype.containsSome ??= function (...items) { return items.some(item => this.includes(item)); };
for (const name of ["mcpxingshang", "wsgeshi", "xdanchao_xinrui", "hqchigui", "nwltjuecai_chang", "ffkuanghuan_qifen", "ffkuanghuan_effect", "nkssguangshi_shi"]) {
	test(name + "：归零隐藏、重新获得显示", () => {
		const player = seat();
		player.addMark(name, 2, false);
		assert.equal(player.marks.has(name), true);
		player.removeMark(name, 1, false);
		assert.equal(player.marks.has(name), true);
		player.removeMark(name, 1, false);
		assert.equal(player.marks.has(name), false);
		player.addMark(name, 1, false);
		assert.equal(player.marks.has(name), true);
	});
}
for (const name of ["zfbaqi_star", "ffshenpan_lvchang"]) {
	for (const destination of ["gain", "discard"]) {
		test(name + "：" + destination + " 最后一张扩展牌离开时隐藏", () => {
			const player = seat(), other = seat();
			const card = () => ({ tags: new Set(), hasGaintag(t) { return this.tags.has(t); } });
			const [a, b, c] = [card(), card(), card()];
			addExpansion(player, [a, b], { gaintag: [name] });
			addExpansion(player, [c], { gaintag: ["other"] });
			for (const item of [a, b]) {
				player.expansions = player.expansions.filter(x => x !== item);
				if (destination === "gain") other.hand.push(item);
				loseExpansion(lib, player, [name]);
				assert.equal(player.marks.has(name), player.getExpansions(name).length > 0);
				assert.equal(player.marks.has("other"), true);
			}
			addExpansion(player, [card()], { gaintag: [name] });
			assert.equal(player.marks.has(name), true);
			assert.equal(other.hand.length, destination === "gain" ? 2 : 0);
		});
	}
}
test("律偿的查看仍区分控制者和其他玩家", () => {
	const player = seat();
	player.expansions.push({ hasGaintag: t => t === "ffshenpan_lvchang" });
	const added = [], dialog = { addAuto: cards => added.push(cards), addText: text => added.push(text) };
	const intro = lib.skill.ffshenpan_lvchang.intro;
	player.isUnderControl = () => true;
	intro.mark(dialog, undefined, player);
	assert.deepEqual(added.pop(), player.expansions);
	player.isUnderControl = () => false;
	intro.mark(dialog, undefined, player);
	assert.equal(added.pop(), "共有1张“律偿”牌");
});
test("狂欢：首次体力变化显示欢，保留4/8/12门槛，轮初清除", async () => {
	const player = seat();
	player.hasSkill = name => name === "ffkuanghuan";
	game.players = [player];
	const skills = lib.skill.ffkuanghuan;
	const intro = lib.skill.ffkuanghuan_effect.intro;
	await skills.subSkill.changehp.content({}, { num: 1 }, player);
	assert.equal(player.countMark("ffkuanghuan_effect"), 1);
	assert.equal(player.marks.has("ffkuanghuan_effect"), true);
	assert.equal(intro.content(undefined, player), "暂无效果");
	for (const [num, expected] of [[3, "无距离限制"], [4, "次数上限+1"], [4, "伤害+1"]]) {
		await skills.subSkill.changehp.content({}, { num }, player);
		assert.ok(intro.content(undefined, player).includes(expected));
		assert.equal(player.countMark("ffkuanghuan_effect"), 1);
	}
	await skills.content({ triggername: "roundStart" }, {}, player);
	assert.equal(player.marks.has("ffkuanghuan_effect"), false);
	assert.equal(player.marks.has("ffkuanghuan_qifen"), false);
	await skills.subSkill.changehp.content({}, { num: 1 }, player);
	assert.equal(player.marks.has("ffkuanghuan_effect"), true);
});
const ban = lib.skill.mcpfangzhu_ban;
const kill = lib.skill.mcpfangzhu_kill;
const list = lib.skill.mcpfangzhu.getList;
const tooltip = (name, player) => storageintro(lib.skill[name].intro.content, player.storage[name], player, {}, name);
test("放逐限制牌类：空储存可查看，单类与多类提示均有效，到期清理", async () => {
	const player = seat();
	assert.equal(tooltip("mcpfangzhu_ban", player), "暂无手牌类别限制");
	assert.equal(ban.mod.cardEnabled({ type: "basic" }, player), undefined);
	await list[0].content({}, player);
	assert.equal(tooltip("mcpfangzhu_ban", player), "于手牌中只能使用基本牌");
	assert.equal(player.marks.has("mcpfangzhu_ban"), true);
	assert.equal(player.tips.get("mcpfangzhu_ban"), "放逐 限基");
	const basic = { type: "basic" }, trick = { type: "trick" };
	player.hand.push(basic, trick);
	assert.equal(ban.mod.cardEnabled(basic, player), undefined);
	assert.equal(ban.mod.cardEnabled(trick, player), false);
	await list[1].content({}, player);
	assert.equal(tooltip("mcpfangzhu_ban", player), "不能使用手牌");
	assert.equal(ban.mod.cardEnabled(basic, player), false);
	player.removeSkill("mcpfangzhu_ban");
	assert.equal(player.marks.has("mcpfangzhu_ban"), false);
	assert.equal(player.tips.has("mcpfangzhu_ban"), false);
	assert.equal(tooltip("mcpfangzhu_ban", player), "暂无手牌类别限制");
	assert.equal(ban.mod.cardEnabled(basic, player), undefined);
	await list[2].content({}, player);
	assert.equal(tooltip("mcpfangzhu_ban", player), "于手牌中只能使用装备牌");
});
test("放逐第四项是技能失效，不错误禁止手牌；禁止响应单独生效", async () => {
	const player = seat();
	await list[3].content({}, player);
	assert.equal(player.skills.has("mcpfangzhu_ban"), false);
	assert.equal(player.blockers.has("mcpfangzhu_baiban"), true);
	assert.equal(player.tips.get("mcpfangzhu_baiban"), "放逐 技能失效");
	await list[4].content({}, player);
	assert.equal(tooltip("mcpfangzhu_kill", player), "不能响应其他角色使用的牌");
	const trigger = { player: {}, directHit: new Set() };
	assert.equal(kill.filter(trigger, player), true);
	await kill.content({}, trigger, player);
	assert.equal(trigger.directHit.has(player), true);
	player.removeSkill("mcpfangzhu_baiban");
	assert.equal(player.blockers.has("mcpfangzhu_baiban"), false);
	assert.equal(player.tips.has("mcpfangzhu_baiban"), false);
	assert.equal(player.skills.has("mcpfangzhu_kill"), true);
	player.removeSkill("mcpfangzhu_kill");
	assert.equal(player.marks.has("mcpfangzhu_kill"), false);
});
