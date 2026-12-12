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
	game.players.push(owner, makePlayer("死龙"));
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
