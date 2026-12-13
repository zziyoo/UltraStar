// 复用扩展的本体桩，直接调用装备技能，避免加载界面。
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import vm from "node:vm";
import { lib, get, _status } from "./rogue-noname-stub.mjs";

const stub = new URL("./rogue-noname-stub.mjs", import.meta.url).href;
const hook = registerHooks({
	resolve(id, context, next) {
		return id.endsWith("/noname.js") ? { url: stub, shortCircuit: true } : next(id, context);
	},
});
for (const path of ["../../packages/ultraman/equipment/skills.js", "../../packages/genshin/equipment-skills.js"]) {
	(await import(path)).registerEquipmentSkills();
}
hook.deregister();

const { atyl_skill: dumbbell, atpf_skill: cloak, xjcy_skill: feather, xjcy_skill_effect: bonus } = lib.skill;
beforeEach(() => {
	_status.currentPhase = null;
	get.suit = card => card.suit;
	get.type = card => card.type;
	get.attitude = (player, target) => player === target ? 1 : -1;
	lib.filter.cardRespondable = () => true;
	lib.element.VCard = class VCard {
		constructor(card) { Object.assign(this, card); }
	};
});

test("奥特哑铃只检查直接父事件，判定者自己发动的八卦阵不会阻塞", () => {
	const owner = {}, player = {};
	const outer = { name: "skill", player: owner };
	const check = (parent, card) => {
		const event = { player, card, result: {}, getParent: () => parent };
		// 同步死循环不能靠异步测试的 timeout 选项中断。
		return vm.runInNewContext("dumbbell.check(event, owner)", { dumbbell, event, owner }, { timeout: 250 });
	};
	assert.equal(check({ name: "bagua_skill", player, parent: outer }), false);
	assert.equal(check({ name: "useCard", player: owner }), false);
	assert.equal(check(undefined), false);
	assert.equal(check(outer), true);
	assert.equal(dumbbell.check({ player: owner, card: { type: "delay" }, getParent: () => undefined }, owner), true);
});

function wearingCloak(suit = "club") {
	return {
		getEquip: id => id === "atpf6" && { suit: "heart" },
		judge(score) {
			const judge = score({ suit });
			const result = { judge, bool: judge > 0 };
			return { result, forResult: async () => result };
		},
		chooseUseTarget() {
			assert.fail("不应在原响应之外另开用牌事件");
		},
	};
}

function response(name, card) {
	return {
		name, filterCard: c => c.name === card,
		untrigger(mode = true) { this.interrupted = mode; },
		set(key, value) { this[key] = value; return this; },
	};
}

for (const [name, card] of [["chooseToUse", "shan"], ["chooseToRespond", "sha"], ["chooseToRespond", "shan"]]) {
	test(`奥特披风在原 ${name} 事件完成 ${card} 响应，每次只判定一次`, async () => {
		const player = wearingCloak();
		// 连续两次响应各自结算，前一次的判定标记不影响下一次。
		for (let i = 0; i < 2; i++) {
			const trigger = response(name, card);
			assert.ok(cloak.filter(trigger, player));
			await cloak.content({}, trigger, player);
			assert.equal(trigger.interrupted, true);
			assert.equal(typeof trigger.untrigger, "function");
			assert.equal(trigger.responded, true);
			assert.deepEqual(trigger.result, { bool: true, card: { name: card, isCard: true } });
			assert.ok(!cloak.filter(trigger, player));
		}
	});
}

test("奥特披风使用杀时仍由原事件选择合法目标", async () => {
	const player = wearingCloak(), target = {};
	const trigger = response("chooseToUse", "sha");
	trigger.filterTarget = (card, from, to) => to === target;
	trigger.selectTarget = [1, 1];
	trigger.backup = function (id) {
		const skill = lib.skill[id];
		// 本体 backup 只覆盖 viewAs 技能指定的选项。
		this.skill = id;
		this.filterTarget = skill.filterTarget ?? this.filterTarget;
		this.selectTarget = skill.selectTarget ?? this.selectTarget;
	};
	await cloak.content({}, trigger, player);
	assert.equal(trigger.interrupted, "currentOnly");
	assert.ok(!trigger.responded);
	assert.equal(trigger._backupevent, trigger.skill);
	const skill = lib.skill[trigger.skill];
	assert.equal(skill.viewAs.name, "sha");
	assert.equal(skill.selectCard, -1);
	assert.ok(!skill.filterCard({ name: "tao" }));
	assert.deepEqual(trigger.selectTarget, [1, 1]);
	assert.ok(trigger.filterTarget(skill.viewAs, player, target));
	assert.ok(!trigger.filterTarget(skill.viewAs, player, {}));
});

test("奥特披风判定失败后仍可正常响应，同一事件不能重判", async () => {
	const player = wearingCloak("heart"), trigger = response("chooseToUse", "shan");
	await cloak.content({}, trigger, player);
	assert.ok(!trigger.interrupted && !trigger.responded && !trigger.result);
	assert.ok(!cloak.filter(trigger, player));
});

test("奥特披风遵守禁打出限制且只在回合外生效", () => {
	const player = wearingCloak();
	lib.filter.cardRespondable = () => false;
	assert.ok(!cloak.filter(response("chooseToRespond", "sha"), player));
	_status.currentPhase = player;
	assert.ok(!cloak.filter(response("chooseToUse", "shan"), player));
});

test("星鹫赤羽按出牌阶段计数，额外杀额度可以叠加并在移除时清零", async () => {
	const previous = [], history = [];
	let draws = 0, marks = 0;
	const player = {
		getHistory(key, filter, last) { return history.slice(0, history.indexOf(last) + 1).filter(filter); },
		getAllHistory: () => previous.concat(history),
		draw(n) { draws += n; },
		addTempSkill(id, expiry) {
			assert.equal(id, "xjcy_skill_effect");
			// 本体省略到期时机时采用 phaseAfter / phaseBeforeStart。
			assert.equal(expiry ?? "phaseAfter", "phaseAfter");
		},
		addMark(key, n) { marks += n; },
		countMark: () => marks,
		removeMark(key, n) { marks -= n; },
	};
	_status.currentPhase = player;
	const phase = () => ({ name: "phaseUse", player });
	async function use(parent, n) {
		for (let i = 0; i < n; i++) {
			const event = { card: { name: "sha" }, getParent: () => parent };
			history.push(event);
			if (feather.filter(event, player)) await feather.content({}, event, player);
		}
	}
	await use(phase(), 2);
	previous.push(...history.splice(0));
	await use(phase(), 1);
	await use(undefined, 3);
	assert.equal(draws, 0);
	const next = phase();
	await use(next, 2);
	assert.equal(draws, 0);
	await use(next, 1);
	assert.equal(draws, 1);
	await use(phase(), 6);
	assert.equal(draws, 3);
	assert.equal(bonus.mod.cardUsable({ name: "sha" }, player, 1), 4);
	bonus.onremove(player);
	assert.equal(marks, 0);
});
