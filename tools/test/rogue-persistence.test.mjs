// 通过真实的模式入口和本体桩重启会话，存档只写到桩的 lib.storage。
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import { lib, game, ui, get, resetState } from "./rogue-noname-stub.mjs";

const stub = new URL("./rogue-noname-stub.mjs", import.meta.url).href;
const hook = registerHooks({
	resolve(id, context, next) {
		return id.endsWith("/noname.js") ? { url: stub, shortCircuit: true } : next(id, context);
	},
});
const { createModeConfig } = await import("../../src/rogue/mode.js");
const { createRun, normalizeRun } = await import("../../src/rogue/state.js");
const { RUN_VERSION, BOSS_PITY_BATTLES } = await import("../../src/rogue/config.js");
const { getEndlessEnemyPool } = await import("../../src/rogue/enemy.js");
const { closeScreen, currentScreenNode } = await import("../../src/rogue/ui/common.js");
hook.deregister();

beforeEach(() => {
	lib.storage = { rogueSlots: [], rogueActive: 0 };
	lib.config.forbidai = [];
});

async function boot() {
	closeScreen();
	resetState();
	lib.skill.rogue_extra = { forced: true, trigger: { player: "phaseDrawBegin2" } };
	lib.translate.rogue_extra = "额外";
	const mode = createModeConfig();
	Object.assign(game, mode.game);
	Object.assign(get, mode.get);
	Object.assign(lib.element.player ??= {}, mode.element.player);
	Object.assign(lib.skill, mode.skill);
	Object.assign(lib.translate, mode.translate);
	lib.onover.push(game.onover);
	delete game.onover;
	await mode.start();
}

function find(text, exact = false, node = currentScreenNode() ?? ui.lastDialog) {
	if (!node) return;
	const label = node.__html || node.__text || "";
	if (exact ? label === text : label.includes(text)) return node;
	for (const child of node.children ?? []) {
		const found = find(text, exact, child);
		if (found) return found;
	}
}

function click(text) {
	let node = find(text, true);
	while (node && !node.__listeners?.length) node = node.parentNode;
	assert.ok(node, `找不到可点的「${text}」`);
	node.__listeners[0]();
	return node;
}

for (const action of ["返回", "存档2", "删除"]) {
	test(`高版本槽只读，点击「${action}」保留原始数据`, async () => {
		const newer = { version: RUN_VERSION + 1, unknown: { list: [4, 5, 6] } };
		lib.storage.rogueSlots = [structuredClone(newer), createRun("challenge", "迪迦", 1)];
		await boot();
		click("确定");
		click(action);
		if (action === "删除") {
			click("确认删除");
			assert.equal(lib.storage.rogueSlots[1], null);
		}
		assert.deepEqual(lib.storage.rogueSlots[0], newer);
	});
}

for (const choice of ["防御 Lv.2", "额外"]) {
	test(`零货币战败重进后选择「${choice}」，只扣一次`, async () => {
		lib.storage.rogueSlots = [{
			...createRun("challenge", "迪迦", 1), level: 3, currency: { gold: 0, exp: 0 },
			skills: ["rogue_extra"], stats: { defense: 2 },
			currentBattle: { groupId: "group_zofer", status: "battle" },
		}];
		await boot();
		click("重新挑战这一关");
		await flush();
		game.me.__alive = false;
		game.me.hp = 0;
		lib.element.player.dieAfter.call(game.me);
		assert.ok(find("失败惩罚"));
		assert.equal(lib.storage.rogueSlots[0].currentBattle, null);
		await boot();
		assert.ok(find("失败惩罚"));
		const button = click(choice);
		button.__listeners[0](); // 旧按钮上的第二次点击
		await boot();
		assert.ok(find("当前成长"));
		const run = lib.storage.rogueSlots[0];
		assert.equal(run.pendingDefeatPenalty, false);
		assert.equal(run.stats.defense, choice === "额外" ? 2 : 1);
		assert.deepEqual(run.skills, choice === "额外" ? [] : ["rogue_extra"]);
	});
}

test("读档清洗掉最后一个可扣技能时仍能继续", async () => {
	lib.storage.rogueSlots = [{
		...createRun("challenge", "迪迦", 1), pendingDefeatPenalty: true, skills: ["rogue_xushui"],
	}];
	await boot();
	assert.ok(find("当前成长"));
	assert.equal(lib.storage.rogueSlots[0].pendingDefeatPenalty, false);
});

test("保底 Boss 被禁用后替换角色，深渊债与强化原样保留，重载不重抽", async () => {
	lib.storage.rogueSlots = [{
		...createRun("endless", "迪迦", 1), level: BOSS_PITY_BATTLES, abyssDebt: 2,
	}];
	await boot();
	click("开始下一关");
	await flush();
	const before = structuredClone(lib.storage.rogueSlots[0].currentBattle);
	assert.ok(before.isBossBattle && before.enemies[0].abyss.length >= 3);
	lib.config.forbidai = [before.enemies[0].characterId];
	await boot();
	click("重新挑战这一关");
	await flush();
	const run = lib.storage.rogueSlots[0];
	const after = run.currentBattle;
	assert.ok(after?.isBossBattle, "恢复后仍应是保底 Boss");
	assert.notEqual(after.enemies[0].characterId, before.enemies[0].characterId);
	assert.equal(game.players[1].name, after.enemies[0].characterId);
	assert.equal(run.bossPityLevel, BOSS_PITY_BATTLES);
	assert.equal(run.abyssDebt, 0);
	before.enemies[0].characterId = after.enemies[0].characterId;
	assert.deepEqual(normalizeRun({ ...run, currentBattle: before }).currentBattle, after);
	await boot();
	click("重新挑战这一关");
	await flush();
	assert.equal(game.players[1].name, after.enemies[0].characterId);
});

test("裂隙中部分敌人失效时保留其余阵容，池空则保留原战斗等待恢复", async () => {
	resetState();
	const [first, second] = getEndlessEnemyPool();
	const run = normalizeRun({
		...createRun("endless", "迪迦", 1), level: 10,
		currentBattle: {
			status: "battle", tempSkill: "rogue_extra",
			enemies: [first, second].map(characterId => ({ characterId, abyss: ["abyss_buqu"] })),
			rift: { level: 10, enemies: 2, affixes: 1, gold: 100, exp: 20 },
		},
	});
	lib.storage.rogueSlots = [structuredClone(run)];
	lib.config.forbidai = getEndlessEnemyPool();
	await boot();
	click("进入裂隙");
	assert.ok(find("已保留本场战斗"));
	assert.deepEqual(lib.storage.rogueSlots[0], run);
	click("确定");
	lib.config.forbidai = [second];
	click("进入裂隙");
	await flush();
	const restored = lib.storage.rogueSlots[0].currentBattle;
	assert.equal(game.players.length, 3);
	assert.ok(![first, second].includes(restored.enemies[1].characterId));
	run.currentBattle.enemies[1].characterId = restored.enemies[1].characterId;
	assert.deepEqual(restored, run.currentBattle);
});
