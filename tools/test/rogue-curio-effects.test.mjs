// 战斗奇物与技能熔炉。运行 node --test tools/test/rogue-curio-effects.test.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import { lib, game, get, resetState } from "./rogue-noname-stub.mjs";

const stub = new URL("./rogue-noname-stub.mjs", import.meta.url).href;
const hook = registerHooks({
	resolve(id, context, next) {
		return id.endsWith("/noname.js") ? { url: stub, shortCircuit: true } : next(id, context);
	},
});
const { helpers } = await import("../../src/rogue/data/skills.js");
const { curios } = await import("../../src/rogue/data/curios.js");
const { getSkillLossRewardExp, getSkillLossRewardGold } = await import("../../src/rogue/curioManager.js");
const { createEventFlow } = await import("../../src/rogue/flow/event.js");
const { context } = await import("../../src/rogue/runtime.js");
const { createRun } = await import("../../src/rogue/state.js");
const { closeScreen, currentScreenNode } = await import("../../src/rogue/ui/common.js");
hook.deregister();

const info = helpers.rogue_curio;
beforeEach(() => {
	closeScreen();
	resetState();
	get.itemtype = card => card?.kind;
	get.position = (card, ordering) => ordering ? card.zone : "d";
});

async function fire(player, name, trigger) {
	if (info.filter(trigger, player, name)) {
		await info.content({ triggername: name }, trigger, player);
	}
}

test("回响之铃只回收普通用牌的实体，去重并在濒死时复查位置", async () => {
	const gained = [];
	const player = {
		storage: { rogue_curio: curios.echo_bell.qualityEffects.epic },
		hp: 2, gain(cards) { gained.push(...cards); },
	};
	const real = { name: "sha", kind: "card", zone: "o" };
	const hand = { ...real }, cost = { ...real, zone: "d" }, ordering = { ...real };
	const use = (cards, isCard) => fire(player, "useCard", { card: { name: "sha", kind: "vcard", cards, isCard }, cards });
	for (const card of [real, real, hand, ordering]) await use([card], true);
	await use([cost], false);
	await use([], false);
	real.zone = "d";
	hand.zone = "h";
	player.hp = 0;
	await fire(player, "dying", {});
	assert.equal(gained.length, 1);
	assert.equal(gained[0], real);
});

for (const [quality, hp, active] of [["common", 2, false], ["common", 1, true], ["rare", 1, true], ["epic", 4, true]]) {
	test(`血怒核心 ${quality} 体力 ${hp}/4，保留原有直击并按体力条件处理杀、决斗和无懈可击`, async () => {
		const core = curios.blood_rage_core;
		const storage = core.qualityEffects[quality] ?? core.effect;
		const player = { hp, maxHp: 4, storage: { rogue_curio: storage } };
		const ally = {}, target = {}, bystander = {}, previous = {};
		game.players.push(player, ally, target, bystander);
		for (const name of ["sha", "juedou"]) {
			const directHit = [previous, ally];
			const trigger = { card: { name }, targets: [target], directHit };
			await fire(player, "useCard", trigger);
			assert.equal(trigger.directHit.includes(target), active);
			assert.equal(trigger.directHit.includes(bystander), active);
			assert.ok(trigger.directHit.includes(previous));
			assert.equal(trigger.directHit.filter(p => p === ally).length, 1);
		}
		assert.equal(info.ai.skillTagFilter(player, "playernowuxie"), active);
		assert.equal(info.ai.skillTagFilter(player, "norespond"), active);
		assert.equal(player.rogueCurioUsedCards, undefined);
	});
}

function forge(mode, ids) {
	lib.character["测试角色"] = ["male", "wei", 4, ids];
	for (const id of ids) {
		lib.skill[id] = { forced: true, trigger: { player: "phaseBegin" } };
		lib.translate[id] = id;
		lib.translate[id + "_info"] = "测试技能";
	}
	context.index = 0;
	context.run = {
		...createRun(mode, "迪迦", 1), level: 4,
		skills: ["old"], skillInventory: ["old"], currency: { gold: 0, exp: 0 },
		curios: ["oblivion_stone", "gluttonous_box"],
		pendingEvent: {
			id: "skill_forge", createdAt: 1,
			choices: [{ text: "换技能", reward: {}, action: { kind: "skillForge", grant: "skill" } }, { text: "离开", reward: {} }],
		},
	};
	context.slots = [context.run];
	createEventFlow().openEventPage(() => {});
	click("换技能");
}

function find(node, label) {
	if ((node?.__html || node?.__text || "").includes(label)) return node;
	for (const child of node?.children ?? []) {
		const found = find(child, label);
		if (found) return found;
	}
}

function click(label) {
	let button = find(currentScreenNode(), label);
	while (button && !button.__listeners?.length) button = button.parentNode;
	assert.ok(button, label);
	button.__listeners[0]();
}

for (const mode of ["challenge", "endless"]) {
	test(`技能熔炉 ${mode} 从原有技能以外的候选抽取，失去奖励只发一次`, t => {
		t.mock.method(Math, "random", () => 0);
		forge(mode, ["old", "new"]);
		assert.deepEqual(context.run.currency, { gold: 0, exp: 0 });
		click("熔炼此技能");
		const saved = lib.storage.rogueSlots[0];
		assert.deepEqual(saved.skills, mode === "challenge" ? ["new"] : []);
		assert.deepEqual(saved.skillInventory, ["new"]);
		assert.equal(saved.pendingEvent, null);
		assert.deepEqual(saved.currency, { gold: getSkillLossRewardGold(saved), exp: getSkillLossRewardExp(saved) });
	});
}

test("技能熔炉无新候选时可改选，不吞技能也不发失去奖励", () => {
	forge("endless", ["old"]);
	assert.ok(find(currentScreenNode(), "没有可换取的新技能"));
	click("确定");
	assert.ok(find(currentScreenNode(), "离开"));
	assert.deepEqual(context.run.skillInventory, ["old"]);
	assert.deepEqual(context.run.currency, { gold: 0, exp: 0 });
	assert.ok(context.run.pendingEvent);
	click("离开");
	assert.equal(context.run.pendingEvent, null);
});

function cyclePlayer(enabled = true) {
	const history = [{ skill: "cycle_active" }, { skill: "cycle_trigger" }, { skill: "cycle_limited" }];
	const original = ["cycle_active", "cycle_trigger", "cycle_round", "cycle_limited", "cycle_awake", "cycle_mission", "cycle_lost", "cycle_group"];
	const owned = original.filter(id => id !== "cycle_lost").concat("cycle_acquired", "cycle_equip", "cycle_group_sub", "cycle_orphan");
	Object.assign(lib.skill, {
		cycle_active: { usable: 1 },
		cycle_trigger: { usable: 2 },
		cycle_round: { round: 2 },
		cycle_limited: { limited: true },
		cycle_awake: { juexingji: true },
		cycle_mission: { dutySkill: true },
		cycle_lost: { usable: 1, group: "cycle_orphan" },
		cycle_orphan: { usable: 1 },
		cycle_group: { group: "cycle_group_sub" },
		cycle_group_sub: { usable: 1 },
		cycle_acquired: { usable: 1 },
		cycle_equip: { usable: 1 },
	});
	const stats = {
		skill: { cycle_active: 1, cycle_group_sub: 1, cycle_lost: 1, cycle_orphan: 1, cycle_acquired: 1, cycle_equip: 1 },
		triggerSkill: { cycle_trigger: 2 },
		card: { sha: 3 },
	};
	const restored = [], unmarked = [];
	get.suit = card => card.suit;
	get.type2 = card => card.type;
	get.info = skill => lib.skill[skill];
	const player = {
		storage: {
			rogue_curio: enabled ? { suitCycleRefresh: 1 } : {},
			cycle_active: { value: 7 }, cycle_round_roundcount: 3, temp_ban_cycle_active: true,
			cycle_limited: true, cycle_awake: [1, 2], cycle_mission: true,
		},
		awakenedSkills: ["cycle_limited", "cycle_awake", "cycle_mission"],
		getStockSkills: () => original.slice(),
		getSkills: () => owned.slice(),
		getStat: key => stats[key],
		getHistory: () => history,
		unmarkSkill: name => unmarked.push(name),
		restoreSkill(name) {
			restored.push(name);
			this.awakenedSkills = this.awakenedSkills.filter(id => id !== name);
			if (this.storage[name] === true) this.storage[name] = false;
		},
		addTip() {},
	};
	return { player, stats, history, restored, unmarked };
}

const cycleSuits = ["heart", "diamond", "spade", "club"];
async function playCycle(player, types, suits = cycleSuits) {
	for (let i = 0; i < types.length; i++) {
		await fire(player, "useCard", { card: { suit: suits[i], type: types[i] } });
	}
}

for (const types of [["basic", "basic", "trick", "equip"], ["basic", "trick", "trick", "equip"], ["basic", "trick", "equip", "equip"]]) {
	test(`四象轮转：${types.join(" ")} 与正确花色共同触发，原有历史与其他技能数据保留`, async () => {
		const { player, stats, history, restored, unmarked } = cyclePlayer();
		await playCycle(player, types.slice(0, 3), cycleSuits.slice(0, 3));
		assert.equal(stats.skill.cycle_active, 1);
		await fire(player, "phaseBegin", {});
		await playCycle(player, [types[3]], ["club"]);
		assert.equal(stats.skill.cycle_active ?? 0, 0);
		assert.equal(stats.skill.cycle_group_sub ?? 0, 0);
		assert.equal(stats.triggerSkill.cycle_trigger ?? 0, 0);
		assert.equal(player.storage.cycle_round_roundcount, undefined);
		assert.deepEqual(unmarked, ["cycle_round_roundcount"]);
		assert.deepEqual(restored.sort(), ["cycle_awake", "cycle_limited"]);
		assert.deepEqual(player.awakenedSkills, ["cycle_mission"]);
		assert.deepEqual(player.storage.cycle_active, { value: 7 });
		assert.deepEqual(player.storage.cycle_awake, [1, 2]);
		assert.equal(player.storage.temp_ban_cycle_active, true);
		assert.equal(stats.skill.cycle_lost, 1);
		assert.equal(stats.skill.cycle_orphan, 1);
		assert.equal(stats.skill.cycle_acquired, 1);
		assert.equal(stats.skill.cycle_equip, 1);
		assert.deepEqual(stats.card, { sha: 3 });
		assert.equal(player.getHistory("useSkill"), history);
		assert.equal(history.length, 3);
	});
}

test("四象轮转：错误花色、错误类型、无花色都不得触发；滑动后正确序列可重复触发", async () => {
	const { player, stats } = cyclePlayer();
	await playCycle(player, ["basic", "equip", "trick", "equip"]);
	assert.equal(stats.skill.cycle_active, 1);
	await playCycle(player, ["basic", "trick", "equip", "equip"], ["heart", "diamond", "club", "spade"]);
	assert.equal(stats.skill.cycle_active, 1);
	await playCycle(player, ["basic", "trick", "equip", "equip"], ["heart", "none", "spade", "club"]);
	assert.equal(stats.skill.cycle_active, 1);
	await playCycle(player, ["basic", "trick", "equip", "equip"]);
	assert.equal(stats.skill.cycle_active ?? 0, 0);
	stats.skill.cycle_active = 1;
	await playCycle(player, ["basic", "trick", "equip", "equip"]);
	assert.equal(stats.skill.cycle_active ?? 0, 0);
});

test("四象轮转：未持有不生效，史诗登记与文案正确", async () => {
	const { player, stats } = cyclePlayer(false);
	await playCycle(player, ["basic", "basic", "trick", "equip"]);
	assert.equal(stats.skill.cycle_active, 1);
	assert.equal(curios.suit_cycle?.rarity, "epic");
	assert.equal(curios.suit_cycle.effect.suitCycleRefresh, 1);
});
