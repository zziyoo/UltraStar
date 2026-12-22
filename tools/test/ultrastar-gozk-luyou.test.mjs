// 盖欧扎克·陆游专项测试：node --test tools/test/ultrastar-gozk-luyou.test.mjs
// skills.js 直接 import 浏览器包 noname.js，这里剥掉 import/export 后用最小桩件求值，
// 覆盖记牌名 / 摸牌 / 取牌造伤 / 不可响应的有效期 / AI 权重
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const pack = path.join(here, "..", "..", "packages", "ultraman", "packs", "iron-beast");

function load(file, names, ...injected) {
	const source = fs
		.readFileSync(path.join(pack, file), "utf8")
		.replace(/^import[^\n]*;/gm, "")
		.replace(/^export\s+(const|let|var)\s+/gm, "$1 ");
	return new Function("lib", "game", "ui", "get", "ai", "_status", `${source}\nreturn {${names.join(",")}};`);
}

const card = (name, type = "basic") => ({ name, type });

function setup({ top = [], bottom = [], pile = [], players = 4 } = {}) {
	const log = { draws: 0, bgm: [], damages: [], gains: [], gainTags: [], views: 0, shown: 0 };
	const lib = { skill: {}, filter: { notMe: () => true } };
	const get = {
		bottomCards: () => bottom,
		cards: () => top,
		translation: x => String(x),
		type: name => (typeof name === "string" ? { zhuge: "equip" }[name] ?? "basic" : name.type),
		damageEffect: () => 1,
		player: () => me,
		prompt: () => "",
	};
	const others = Array.from({ length: players - 1 }, (_, i) => ({
		id: `o${i}`,
		damage: async (n, src) => log.damages.push([`o${i}`, n, src === me]),
	}));
	const game = {
		phaseNumber: 5,
		players: [],
		log() {},
		countPlayer: () => players,
		hasPlayer: fn => others.some(fn),
		playSkillBgm: key => log.bgm.push(key),
	};
	const ui = { cardPile: { childNodes: pile } };
	const me = {
		storage: {},
		getStorage(name) {
			return Array.isArray(this.storage[name]) ? this.storage[name] : [];
		},
		markAuto(name, list) {
			this.storage[name] = [...new Set([...this.getStorage(name), ...list])];
		},
		unmarkAuto(name, list) {
			this.storage[name] = this.getStorage(name).filter(x => !list.includes(x));
		},
		draw: async () => log.draws++,
		showCards: async () => log.shown++,
		viewCards: async () => log.views++,
		isIn: () => true,
		hand: [],
		getCards(position, filter) {
			return this.hand.filter(filter);
		},
		line() {},
		addSkill() {},
		removeSkill(name) {
			log.removed = name;
		},
		removeGaintag() {},
		gain(cards) {
			log.gains.push(...cards);
			const next = Promise.resolve();
			next.set = (key, value) => {
				if (key === "gaintag") log.gainTags.push(...value);
				return next;
			};
			return next;
		},
		chooseButton: opts => {
			log.choice = opts;
			return { set: () => ({ forResult: async () => ({ links: [opts[1][1] ?? opts[1][0]] }) }), forResult: async () => ({}) };
		},
		chooseTarget() {
			const chain = { set: () => chain, forResult: async () => ({ bool: true, targets: [others[0]] }) };
			return chain;
		},
	};
	game.players = [me, ...others];
	game.me = me;
	game.filterPlayer = fn => game.players.filter(fn);
	const { skills } = load("skills.js", ["skills"])(lib, game, ui, get, {}, {});
	lib.skill.gozkluyou = skills.gozkluyou;
	return { skills, me, log, game, get, lib };
}

test("准备阶段：两张牌牌名均已记录则摸一张牌，不再记录", async () => {
	const { skills, me, log } = setup({ bottom: [card("sha"), card("shan")] });
	me.markAuto("gozkluyou", ["sha", "shan"]);
	await skills.gozkluyou.subSkill.record.content({}, {}, me);
	assert.equal(log.draws, 1);
	assert.deepEqual(me.getStorage("gozkluyou"), ["sha", "shan"]);
});

test("准备阶段：只有一个未记录牌名时直接记录它，无需选择", async () => {
	const { skills, me, log } = setup({ bottom: [card("sha"), card("tao")] });
	me.markAuto("gozkluyou", ["sha"]);
	await skills.gozkluyou.subSkill.record.content({}, {}, me);
	assert.equal(log.choice, undefined, "只剩一个候选时不应弹选择");
	assert.deepEqual(me.getStorage("gozkluyou"), ["sha", "tao"]);
	assert.equal(log.draws, 0);
});

test("准备阶段：两张同名牌只算一个候选，直接记录", async () => {
	const { skills, me, log } = setup({ bottom: [card("sha"), card("sha")] });
	await skills.gozkluyou.subSkill.record.content({}, {}, me);
	assert.equal(log.choice, undefined);
	assert.deepEqual(me.getStorage("gozkluyou"), ["sha"]);
});

test("准备阶段：两个都没记录时让玩家选一个，只记录被选的", async () => {
	const { skills, me, log } = setup({ bottom: [card("sha"), card("tao")] });
	await skills.gozkluyou.subSkill.record.content({}, {}, me);
	assert.ok(log.choice, "应让玩家选择");
	assert.equal(me.getStorage("gozkluyou").length, 1);
});

test("结束阶段：同名牌被获得、移除记录、造成与获得张数相同的伤害，并触发 BGM", async () => {
	const { skills, me, log } = setup({ top: [card("sha"), card("tao"), card("shan")] });
	me.markAuto("gozkluyou", ["sha", "shan", "jiu"]);
	await skills.gozkluyou.subSkill.gain.content({}, {}, me);
	assert.deepEqual(log.gains.map(c => c.name), ["sha", "shan"]);
	assert.deepEqual(me.getStorage("gozkluyou"), ["jiu"], "只移除命中的记录");
	assert.equal(log.damages.length, 2, "获得两张就造成两次伤害");
	assert.deepEqual(log.bgm, ["guaishou"]);
	assert.equal(me.storage.gozkluyou_buff.length, 2);
	assert.equal(me.storage.gozkluyou_got, undefined, "不再记录历史获得次数");
	assert.deepEqual(log.gainTags, ["gozkluyou"]);
});

test("结束阶段：没有命中时不获得牌也不造成伤害", async () => {
	const { skills, me, log } = setup({ top: [card("tao")] });
	me.markAuto("gozkluyou", ["sha"]);
	await skills.gozkluyou.subSkill.gain.content({}, {}, me);
	assert.equal(log.gains.length, 0);
	assert.equal(log.damages.length, 0);
	assert.deepEqual(me.getStorage("gozkluyou"), ["sha"]);
});

test("结束阶段：filter 只在存在记录时才能发动", () => {
	const { skills, me } = setup();
	assert.equal(skills.gozkluyou.subSkill.gain.filter({}, me), false);
	me.markAuto("gozkluyou", ["sha"]);
	assert.equal(skills.gozkluyou.subSkill.gain.filter({}, me), true);
});

test("不可响应：只作用于获得的牌；用完/离手的牌移出清单；到下个回合结束才失效", async () => {
	const { skills, me, game, log } = setup();
	const got = card("sha"), other = card("sha");
	me.storage.gozkluyou_buff = [got];
	me.storage.gozkluyou_since = 5;
	const buff = skills.gozkluyou.subSkill.buff;
	// 本体给 Array 原型扩展了 addArray，这里按同样语义补一个
	const directHit = [];
	directHit.addArray = list => list.forEach(item => !directHit.includes(item) && directHit.push(item));
	assert.equal(buff.filter({ cards: [got] }, me, "useCard1"), true);
	assert.equal(buff.filter({ cards: [other] }, me, "useCard1"), false, "非获得的牌不受影响");
	await buff.content({ triggername: "useCard1" }, { cards: [got], card: got, directHit }, me);
	assert.equal(directHit.length, game.players.length, "所有角色都无法响应");
	assert.deepEqual(me.storage.gozkluyou_buff, [], "用掉的牌移出清单");
	// 非使用方式离手
	me.storage.gozkluyou_buff = [got];
	assert.equal(buff.filter({ cards: [got], type: "discard" }, me, "loseAfter"), true);
	assert.equal(buff.filter({ cards: [got], type: "use" }, me, "loseAfter"), false, "使用造成的离手由 useCard1 处理");
	// 有效期：同一回合的 phaseEnd 不失效，之后自己的回合结束才失效
	assert.equal(buff.filter({}, me, "phaseEnd"), false, "获得当回合的回合结束不算「下个回合结束」");
	game.phaseNumber = 9;
	assert.equal(buff.filter({}, me, "phaseEnd"), true);
	await buff.content({ triggername: "phaseEnd" }, {}, me);
	assert.equal(me.storage.gozkluyou_buff, undefined);
	assert.equal(log.removed, "gozkluyou_buff");
});

test("AI：装备牌优先级最低，牌堆里更多的牌名更优先，手里已有的陆游牌同名时略微降权", () => {
	const names = [...Array(8).fill("sha"), ...Array(4).fill("tao"), "zhuge", "zhuge", "zhuge", "zhuge", "zhuge"];
	const pile = [...names, "x", "y"].map(name => card(name));
	const { skills, me } = setup({ pile });
	const weight = name => skills.gozkluyou.getRecordWeight(name, me);
	assert.ok(weight("sha") > weight("tao"), "牌堆里多的牌名更高");
	assert.ok(weight("tao") > weight("zhuge"), "装备牌排在非装备牌之后");
	const before = weight("sha");
	me.hand = [{ name: "sha", hasGaintag: tag => tag === "gozkluyou" }, { name: "sha", hasGaintag: () => false }];
	const after = weight("sha");
	assert.ok(after < before && after > before * 0.7, "手里已有该牌名的陆游牌时略微降权，而不是大幅降低（只数带陆游标记的）");
});

test("AI 出牌：陆游牌比同名普通牌优先级高，非陆游牌与无效优先级不受影响", () => {
	const { skills, me } = setup();
	const luyou = card("sha"), plain = card("sha");
	me.storage.gozkluyou_buff = [luyou];
	const aiOrder = skills.gozkluyou.subSkill.buff.mod.aiOrder;
	assert.equal(aiOrder(me, luyou, 4), 5.5, "陆游牌 +1.5");
	assert.equal(aiOrder(me, { name: "sha", cards: [luyou] }, 4), 5.5, "以陆游牌转化/包装的牌同样加成");
	assert.equal(aiOrder(me, plain, 4), undefined, "同名普通牌不加成");
	assert.equal(aiOrder(me, luyou, 0), undefined, "本来就不想出的牌不加成");
});

test("角色定义：势力机、无性别、体力 4，技能与译名齐全", () => {
	const { characters } = load("characters.js", ["characters"])({}, {}, {}, {}, {}, {});
	const info = characters.盖欧扎克;
	assert.equal(info.sex, "none");
	assert.equal(info.group, "ji");
	assert.equal(info.hp, 4);
	assert.deepEqual(info.skills, ["gozkluyou"]);
	const { skillTranslate } = load("translate.js", ["skillTranslate"])({}, {}, {}, {}, {}, {});
	for (const key of ["gozkluyou", "gozkluyou_info", "gozkluyou_record", "gozkluyou_gain", "gozkluyou_buff"]) {
		assert.ok(skillTranslate[key], `缺少译名 ${key}`);
	}
	const meta = load("characters-meta.js", ["characterTitle"])({}, {}, {}, {}, {}, {});
	assert.equal(meta.characterTitle.盖欧扎克, "地中鲨");
});
