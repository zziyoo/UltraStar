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
