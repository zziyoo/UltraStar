// node --test tools/test/ultrastar-juedi-eggs.test.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { game, lib, _status, resetState } from "./rogue-noname-stub.mjs";

const stub = new URL("./rogue-noname-stub.mjs", import.meta.url).href;
const hook = registerHooks({
	resolve(id, context, next) {
		return id.endsWith("/noname.js") ? { url: stub, shortCircuit: true } : next(id, context);
	},
});
const { skills } = await import("../../packages/ultraman/packs/eternal-torch/skills.js");
const { default: eggs } = await import("../../src/systems/easterEgg.js");
hook.deregister();

resetState();
const jack = skills.jkjuedi;
// 模拟本体 baiban 的注册和注销，子技能自定义的钩子会覆盖继承的钩子。
const baiban = {
	init(player, id) { (player.storage.skill_blocker ??= []).push(id); },
	onremove(player, id) { player.storage.skill_blocker = player.storage.skill_blocker.filter(key => key !== id); },
	skillBlocker(skill) { return !skill.charlotte && !skill.persevereSkill; },
};
const disabled = { ...baiban, ...jack.subSkill.disabled };
function fighter() {
	return {
		storage: {},
		setStorage(id, value) { this.storage[id] = value; },
		getStorage(id, fallback) { return this.storage[id] || fallback; },
		addSkill(id) {
			assert.equal(id, "jkjuedi_disabled");
			if (!this.storage.skill_blocker?.includes(id)) disabled.init(this, id);
		},
		removeSkill(id) { disabled.onremove(this, id); },
		canUse(skill) {
			return !this.storage.skill_blocker?.some(id => id === "jkjuedi_disabled" && disabled.skillBlocker(skill));
		},
	};
}
game.filterPlayer = fn => game.players.filter(fn);
game.log = game.playSkillBgm = () => {};

for (const end of ["第三个回合结束", "杰克阵亡", "失去主技能"]) {
	test(`绝地在${end}时恢复其他角色的普通技能，包括已经离场的目标`, async () => {
		const owner = fighter(), target = fighter(), other = fighter();
		game.players = [owner, target, other];
		await jack.content({}, null, owner);
		let pauses = 0;
		game.jkjuedi_audio = { ended: false, currentTime: 12, pause() { pauses++; } };
		assert.equal(target.canUse({}), false);
		assert.equal(target.canUse({ charlotte: true }), true);
		game.players.pop();
		if (end === "第三个回合结束") {
			for (let i = 0; i < 3; i++) {
				assert.equal(target.canUse({}), false);
				await jack.subSkill.phaseEnd.content({}, null, owner);
			}
		} else if (end === "杰克阵亡") {
			game.players.shift();
			assert.equal(jack.subSkill.die.forceDie, true);
			assert.equal(jack.subSkill.die.trigger.player, "die");
			await jack.subSkill.die.content({}, null, owner);
		} else {
			jack.onremove(owner, "jkjuedi");
		}
		assert.equal(owner.getStorage("jkjuedi_active", 0), 0);
		assert.ok(target.canUse({}));
		assert.ok(other.canUse({}));
		const time = game.jkjuedi_audio.currentTime;
		delete game.jkjuedi_audio;
		assert.equal(pauses, 0, "绝地结束不应停止音乐");
		assert.equal(time, 12, "绝地结束不应重置音乐播放进度");
	});
}

test("两个绝地效果重叠时，最后一个结束才解封共同目标", async () => {
	const first = fighter(), second = fighter(), target = fighter();
	game.players = [first, second, target];
	await jack.content({}, null, first);
	await jack.content({}, null, second);
	jack.onremove(first, "jkjuedi");
	assert.ok(!target.canUse({}));
	jack.onremove(second, "jkjuedi");
	assert.ok(target.canUse({}));
});

class Player {
	constructor(name, identity, name2) {
		Object.assign(this, { name, name1: name, name2, identity, identityShown: true, actions: [] });
	}
	isIn() { return true; }
	hasSkill() { return false; }
	hasSex() { return false; }
	damage(source) { return { source }; }
	chat(text) { this.actions.push(text); }
	gain(card) { this.actions.push(card.name); }
	equip(card) { this.actions.push(card.name); }
	changeCharacter([name1, name2]) { Object.assign(this, { name: name1, name1, name2 }); }
	reinitCharacter(from, to) {
		this.changeCharacter([this.name1, this.name2].map(name => name === from ? to : name));
	}
}
lib.element.Player = Player;
lib.config.mode = "identity";
lib.config.extension_奥特之星_easterEgg_enabled = true;
game.createCard = name => ({ name });
eggs.init();

for (const [primary, deputy] of [["盖亚"], ["盖亚", "郭嘉"], ["郭嘉", "盖亚"]]) {
	test(`盖亚变身只替换对应武将（${primary} / ${deputy ?? "无副将"}）`, async t => {
		t.mock.method(globalThis, "setTimeout", fn => fn());
		const owner = new Player(primary, "zhu", deputy);
		const ally = new Player("阿古茹", "zhong");
		game.players = [owner, ally];
		const skill = lib.skill._wmEasterEggPhase;
		const event = { player: owner };
		assert.ok(skill.filter(event, owner));
		await skill.content({}, event, owner);
		assert.deepEqual([owner.name1, owner.name2], [primary, deputy].map(n => n === "盖亚" ? "至高盖亚" : n));
		assert.ok(!skill.filter(event, owner));
	});
}

test("阿古茹可作副将，身份未公开仍可变身，暗置副将不触发", () => {
	const owner = new Player("盖亚", "zhu");
	const ally = new Player("张飞", "zhong", "阿古茹");
	game.players = [owner, ally];
	const check = () => lib.skill._wmEasterEggPhase.filter({ player: owner }, owner);
	ally.identityShown = false;
	assert.ok(check());
	ally.identityShown = true;
	ally.isUnseen = slot => slot === 1;
	assert.ok(!check());
	ally.isUnseen = () => false;
	assert.ok(check());
});

for (const [name, weapon] of [["玛薇卡", "fyqy"], ["恰斯卡", "xjcy"]]) {
	test(`${name}修装备保持原阵营判断，不受身份公开状态限制`, async t => {
		t.mock.method(globalThis, "setTimeout", fn => fn());
		async function run(id, shown, ownerShown = true) {
			const owner = new Player(name, "zhu"), smith = new Player("希诺宁", id);
			owner.identityShown = ownerShown;
			smith.identityShown = shown;
			game.players = [owner, smith];
			game.phaseNumber = 0;
			_status.wmEasterEggGameStartChecked = false;
			await lib.skill._wmEasterEggGameStart.content();
			return owner.actions.concat(smith.actions);
		}
		const hidden = await run("zhong", false);
		assert.ok(hidden.includes(weapon));
		assert.deepEqual(await run("zhong", true), hidden);
		assert.deepEqual(await run("zhong", true, false), hidden);
		const refused = await run("fan", false);
		assert.ok(refused.includes("不修！！！"));
		assert.ok(!refused.includes(weapon));
		assert.deepEqual(await run("nei", false), refused);
		assert.deepEqual(await run("fan", true), refused);
	});
}

test("艾斯的队友伤害彩蛋不受身份公开状态限制", t => {
	t.mock.method(Math, "random", () => 0);
	const source = new Player("艾斯", "zhu"), target = new Player("郭嘉", "zhong");
	target.identityShown = false;
	target.damage(source);
	assert.deepEqual(target.actions, ["北斗，你是否清醒"]);
	target.identityShown = true;
	target.damage(source);
	assert.deepEqual(target.actions, ["北斗，你是否清醒", "北斗，你是否清醒"]);
});
