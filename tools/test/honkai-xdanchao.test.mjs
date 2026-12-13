// 遐蝶【暗潮】双将回归。模拟本体接口，不连接服务器。
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import { game, get, _status, resetState } from "./rogue-noname-stub.mjs";

const stub = new URL("./rogue-noname-stub.mjs", import.meta.url).href;
const hook = registerHooks({
	resolve(id, context, next) {
		return id.endsWith("/noname.js") ? { url: stub, shortCircuit: true } : next(id, context);
	},
});
const { skills } = await import("../../packages/honkai-star-rail/skills.js");
hook.deregister();
const { gamestart, dieCheck } = skills.xdanchao.subSkill;

function makePlayer(name, name2) {
	return {
		name, name1: name, name2, identity: "fan", side: false,
		node: { identity: { firstChild: {}, dataset: {} } },
		isAlive: () => true, isDead: () => false,
	};
}

beforeEach(() => {
	resetState();
	game.phaseNumber = 0;
	game.broadcastAll = (fn, ...args) => fn(...args);
	game.log = game.addGlobalSkill = () => {};
});

for (const connectMode of [false, true]) {
	for (const [slot, name, name2] of [["单将", "遐蝶"], ["主将", "遐蝶", "郭嘉"], ["副将", "郭嘉", "遐蝶"]]) {
		test(`${connectMode ? "联机" : "单机"}分支，遐蝶为${slot}时仅召唤一条休整中的死龙`, async () => {
			_status.connectMode = connectMode;
			const owner = makePlayer(name, name2);
			game.players.push(owner);
			let calls = 0;
			game.addPlayerOL = async (target, character) => {
				calls++;
				assert.equal(target, owner);
				assert.equal(character, "死龙");
				const dragon = { ...makePlayer(character), parentNode: {}, classList: new Set() };
				game.players.push(dragon);
				return dragon;
			};
			const trigger = { name: "phase" };
			for (let i = 0; i < 2; i++) {
				if (gamestart.filter(trigger, owner)) await gamestart.content({}, trigger, owner);
				assert.equal(calls, 1, "开局应恰好调用一次 addPlayerOL");
			}
			const dragon = game.players.find(p => p.name === "死龙");
			assert.equal(dragon._trueMe, owner);
			assert.equal(dragon.storage.sl_resting, true);
			assert.ok(dragon.classList.has("out"));
			assert.equal(dragon.hp, 34);
			assert.equal(dragon.maxHp, 34);
			assert.ok(skills.xdanchao.filter({ name: "changeHp", player: owner, num: -1 }, owner));
		});
	}
}

test("无遐蝶时不召唤，开局后不补召", () => {
	assert.ok(!gamestart.filter({}, makePlayer("郭嘉", "赵云")));
	game.phaseNumber = 1;
	assert.ok(!gamestart.filter({}, makePlayer("郭嘉", "遐蝶")));
});

test("副将遐蝶和死龙存活时也能触发非身份模式的死亡后检查", async () => {
	const owner = makePlayer("郭嘉", "遐蝶");
	game.players.push(owner, { ...makePlayer("死龙"), _trueMe: owner });
	get.mode = () => "identity";
	assert.ok(!dieCheck.filter({}, owner));
	get.mode = () => "aozhan_rogue";
	let checks = 0;
	game.checkResult = () => checks++;
	if (dieCheck.filter({}, owner)) await dieCheck.content({}, {}, owner);
	assert.equal(checks, 1, "副将遐蝶应触发一次胜负检查");
	assert.ok(!dieCheck.filter({}, makePlayer("郭嘉", "赵云")));
	owner.isAlive = () => false;
	assert.ok(!dieCheck.filter({}, owner));
});


test("两名遐蝶各自召唤、积累新蕊、解除休整，死亡判定不串主人", async () => {
	const first = makePlayer("遐蝶"), second = makePlayer("郭嘉", "遐蝶");
	game.players.push(first, second);
	game.addPlayerOL = async (owner, name) => {
		const classList = new Set();
		classList.remove = classList.delete.bind(classList);
		const dragon = { ...makePlayer(name), parentNode: {}, classList, getHp() { return this.hp; }, async recover(num) { this.hp += num; }, async addSkills() {} };
		game.players.push(dragon);
		return dragon;
	};
	for (const owner of [first, second, first, second]) await gamestart.content({}, {}, owner);
	const dragons = game.players.filter(p => p.name === "死龙");
	assert.equal(dragons.length, 2);
	assert.equal(dragons[0]._trueMe, first);
	assert.equal(dragons[1]._trueMe, second);
	for (const owner of [first, second]) {
		let marks = 0;
		owner.countMark = () => marks;
		owner.addMark = (id, num) => { marks += num; };
		owner.removeMark = (id, num) => { marks -= num; };
		owner.$skill = () => {};
	}
	game.playSkillBgm = () => {};
	dragons[0].storage.sl_resting = false;
	await skills.xdanchao.content({}, { name: "changeHp", player: first, num: -2 }, second);
	assert.equal(second.countMark(), 2);
	assert.equal(first.countMark(), 0);
	second.addMark("xdanchao_xinrui", 32);
	await skills.xdanchao.subSkill.phaseEnd.content({}, {}, second);
	assert.equal(dragons[1].storage.sl_resting, false);
	assert.equal(second.countMark(), 0);
	const death = skills.slhuiyi.subSkill.xiadieDie;
	assert.ok(death.filter({ player: first }, dragons[0]));
	assert.ok(!death.filter({ player: first }, dragons[1]));
	get.mode = () => "aozhan_rogue";
	game.players.splice(game.players.indexOf(dragons[0]), 1);
	assert.ok(!dieCheck.filter({}, first));
	assert.ok(dieCheck.filter({}, second));
});

test("只有风堇主将或副将能召唤小伊卡，各自去重且与死龙共存", async () => {
	const summon = skills.fjqiqing.subSkill.summon;
	const first = makePlayer("风堇"), second = makePlayer("郭嘉", "风堇"), other = makePlayer("赵云"), xiadie = makePlayer("遐蝶");
	game.players.push(first, second, other, xiadie);
	game.addPlayerOL = async (owner, name) => {
		const p = { ...makePlayer(name), parentNode: {}, storage: {}, classList: new Set(), update() {}, addSkill() {} };
		game.players.push(p);
		return p;
	};
	await gamestart.content({}, {}, xiadie);
	const trigger = { name: "phase" };
	assert.ok(!summon.filter(trigger, other));
	await summon.content({}, trigger, other);
	for (const owner of [first, second, first, second]) {
		if (summon.filter(trigger, owner)) await summon.content({}, trigger, owner);
	}
	const summons = game.players.filter(p => p.name === "小伊卡");
	assert.equal(summons.length, 2);
	assert.equal(summons[0]._trueMe, first);
	assert.equal(summons[1]._trueMe, second);
	assert.equal(game.players.filter(p => p.name === "死龙").length, 1);
});
