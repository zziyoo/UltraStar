// 遐蝶【暗潮】双将回归。模拟本体接口，不连接服务器。
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import { lib, game, get, _status, resetState } from "./rogue-noname-stub.mjs";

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
		name, name1: name, name2, identity: "fan", side: false, storage: {}, update() {},
		node: { identity: { firstChild: {}, dataset: {} } },
		isAlive: () => true, isDead: () => false,
	};
}

beforeEach(() => {
	resetState();
	lib.hooks = { checkDie: [] };
	get.mode = () => "doudizhu";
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

async function setupSummon(name, identity = "zhu") {
	const owner = { ...makePlayer("郭嘉", name), identity, isIn: () => true, countMark: () => 34, removeMark() {}, $skill() {} };
	const dragon = name === "遐蝶";
	game.players.push(owner);
	game.playSkillBgm = () => {};
	game.addPlayerOL = async (_, character) => {
		const classes = new Set();
		const summon = {
			...makePlayer(character), parentNode: {}, hp: 3, maxHp: 3,
			classList: { add: k => classes.add(k), remove: k => classes.delete(k), contains: k => classes.has(k) },
			isIn: () => !classes.has("out"), addSkill() {}, async addSkills() {},
			getHp(raw) { return raw ? this.hp : Math.max(0, this.hp); },
			async recover(args) {
				// 本体 ContentCompilerBase 会跳过未指定 includeOut 的离场角色事件。
				if (!this.isIn()) return;
				this.hp += Math.min(this.maxHp - this.hp, args.num ?? args);
			},
			async gainMaxHp(n) { this.maxHp += n; },
			update() { this.display = [this.hp, this.maxHp]; },
		};
		game.players.push(summon);
		return summon;
	};
	await (dragon ? gamestart : skills.fjqiqing.subSkill.summon).content({}, {}, owner);
	const summon = game.players.at(-1);
	const wake = () => (dragon ? skills.xdanchao.subSkill.phaseEnd : skills.fjqiqing.subSkill.return).content({}, {}, owner);
	return { owner, summon, wake, key: dragon ? "sl_resting" : "xyka_resting" };
}

for (const name of ["遐蝶", "风堇"]) {
	test(name + "的召唤物从负体力退出休整，按当时上限回满并刷新", async () => {
		const { summon, key, wake } = await setupSummon(name);
		assert.equal(summon.maxHp, name === "遐蝶" ? 34 : 3);
		summon.maxHp++;
		summon.hp = -3;
		await wake();
		assert.equal(summon.hp, name === "遐蝶" ? 35 : 4);
		assert.deepEqual(summon.display, [summon.hp, summon.maxHp]);
		assert.equal(summon.storage[key], false);
		assert.ok(summon.isIn());
	});

	for (const resting of [true, false]) {
		test(name + "地主，召唤物" + (resting ? "休整" : "在场") + "时，最后一名农民阵亡即结算", async () => {
			const { owner, summon, wake } = await setupSummon(name);
			if (!resting) await wake();
			game.zhu = owner;
			game.me = resting ? owner : summon;
			const farmer = makePlayer("曹操"), dead = { ...makePlayer("郭嘉"), isDead: () => true };
			const results = [];
			game.over = result => { results.push(result); _status.over = true; };
			// 本体先按 game.players.length 检查，再调 checkDie，之后才进入技能及农民死亡奖惩。
			function check(flags = {}) {
				if (game.players.length === 1) game.over(true);
				for (const hook of lib.hooks.checkDie) hook({ player: dead, ...flags }, dead);
			}
			game.players.push(farmer);
			check();
			assert.deepEqual(results, []);
			game.players.pop();
			check({ reserveOut: true });
			check({ noDieAfter: true });
			assert.deepEqual(results, []);
			check();
			assert.deepEqual(results, [true]);
			check();
			assert.deepEqual(results, [true]);
		});
	}
}

test("死龙的本体 restEnd 也按实际负体力计算回复量", async () => {
	const { summon } = await setupSummon("遐蝶");
	summon.hp = -7;
	await skills.slhuiyi.subSkill.return.content({}, {}, summon);
	assert.equal(summon.hp, 34);
});

test("两类召唤物共存只检查一次，控制小伊卡的农民视角不会判反", async () => {
	const { owner } = await setupSummon("遐蝶");
	const { owner: farmer, summon, wake } = await setupSummon("风堇", "fan");
	await wake();
	game.zhu = owner;
	game.me = summon;
	game.players.splice(game.players.indexOf(farmer), 1);
	farmer.isDead = () => true;
	const results = [];
	game.over = result => results.push(result);
	for (const hook of lib.hooks.checkDie) hook({ player: farmer }, farmer);
	assert.deepEqual(results, [false]);
});

test("地主死亡时控制死龙的农民获胜；非斗地主、无召唤物均不介入", async () => {
	const { summon, wake } = await setupSummon("遐蝶", "fan");
	await wake();
	game.me = summon;
	game.zhu = { ...makePlayer("地主"), isDead: () => true };
	const results = [];
	game.over = result => results.push(result);
	const check = () => lib.hooks.checkDie.forEach(fn => fn({ player: game.zhu }, game.zhu));
	get.mode = () => "identity";
	check();
	assert.deepEqual(results, []);
	get.mode = () => "doudizhu";
	check();
	assert.deepEqual(results, [true]);
	game.players.splice(game.players.indexOf(summon), 1);
	check();
	assert.deepEqual(results, [true]);
});

test("焰息 AI 的使用者收益不能让队友、友方召唤物也被多选", async () => {
	const { owner, summon: dragon, wake } = await setupSummon("遐蝶", "fan");
	const { owner: ally, summon: ika, wake: wakeIka } = await setupSummon("风堇", "fan");
	await wake();
	await wakeIka();
	const enemy = { ...makePlayer("董卓"), identity: "zhu", isIn: () => true };
	game.players.push(enemy);
	get.attitude = (from, to) => from.identity === to.identity ? 10 : -10;
	const { result } = skills.slyanxi.ai;
	const score = target => (result.player?.(dragon, target) ?? 0) * get.attitude(dragon, dragon)
		+ result.target(dragon, target) * get.attitude(dragon, target);
	assert.deepEqual([ally, ika, enemy].filter(target => score(target) > 0), [enemy]);
	get.player = () => dragon;
	get.damageEffect = () => 5;
	get.attitude = () => -10;
	assert.deepEqual([ally, ika, enemy].filter(target => skills.slyanxi.ai2(target) > 0), [enemy]);
	assert.ok(!skills.slyanxi.filterTarget(null, dragon, owner));
	assert.ok(skills.slyanxi.filterTarget(null, dragon, ally), "保留玩家手选能力");
});

test("破霭 AI 不因伤害收益误选同阵营角色", async () => {
	const { owner, summon: ika, wake } = await setupSummon("风堇", "fan");
	await wake();
	ika.storage.fjfuxiao_yuguotianqing = [{ owner: owner.playerid, turns: 2 }];
	ika.isUnderControl = () => false;
	ika.hasSkill = () => true;
	const ally = { ...makePlayer("队友"), isIn: () => true };
	const enemy = { ...makePlayer("地主"), identity: "zhu", isIn: () => true };
	get.player = () => ika;
	get.attitude = (from, to) => from.identity === to.identity ? 10 : -10;
	get.damageEffect = () => 5;
	game.countPlayer = () => 3;
	game.hasPlayer = () => true;
	const skill = skills.fjfuxiao.subSkill.yuguotianqing;
	lib.skill.fjfuxiao_yuguotianqing = skill;
	lib.skill.xykapoai = skills.xykapoai;
	let selected;
	ika.chooseTarget = ({ ai }) => {
		selected = [ally, enemy].filter(target => ai(target) > 0);
		return { forResult: async () => ({ bool: false }) };
	};
	await skill.content({ triggername: "useSkillAfter" }, { player: owner, skill: "test", sourceSkill: "test", type: "player" }, ika);
	assert.deepEqual(selected, [enemy]);
});

for (const name of ["遐蝶", "风堇"]) {
	test(name + "死亡后交还控制权、通过本体移除召唤物，另一名农民仍存活时不结束", async () => {
		const { owner, summon, wake } = await setupSummon(name, "fan");
		await wake();
		game.me = summon;
		game.zhu = { ...makePlayer("地主"), identity: "zhu" };
		game.players.push(game.zhu, makePlayer("另一名农民"));
		game.players.splice(game.players.indexOf(owner), 1);
		owner.isDead = () => true;
		owner.isAlive = () => false;
		const calls = [];
		game.swapPlayerAuto = target => { calls.push(target); game.me = target; };
		game.removePlayerOL = async target => {
			calls.push(target);
			game.players.splice(game.players.indexOf(target), 1);
		};
		game.over = () => assert.fail("场上还有一名农民");
		const skill = name === "遐蝶" ? skills.slhuiyi.subSkill.xiadieDie : skills.xykaqiyu.subSkill.owner;
		summon.removeSkills = async () => {};
		summon.remove = () => {};
		await skill.content({}, { player: owner }, summon);
		assert.deepEqual(calls, [owner, summon]);
	});
}

test("死龙因焰息透支进入休整后交还控制权，重新召唤不带残血", async () => {
	const { owner, summon, key, wake } = await setupSummon("遐蝶", "fan");
	await wake();
	game.me = summon;
	game.swapPlayerAuto = target => { game.me = target; };
	summon.logSkill = () => {};
	summon.getCards = () => [];
	summon.getStorage = (k, d) => summon.storage[k] ?? d;
	summon.setStorage = (k, v) => { summon.storage[k] = v; };
	let cancelled = false;
	summon.hp = -4;
	await skills.slhuiyi.content({ triggername: "dieBefore" }, { cancel() { cancelled = true; } }, summon);
	assert.ok(cancelled && summon.storage[key] && !summon.isIn());
	assert.equal(game.me, owner);
	assert.equal(skills.slyanxi.filter({}, summon), false);
	await wake();
	assert.equal(summon.hp, 34);
	assert.ok(skills.slyanxi.filter({}, summon));
});
