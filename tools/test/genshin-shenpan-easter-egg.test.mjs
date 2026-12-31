import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { game, lib, resetState } from "./rogue-noname-stub.mjs";
const stub = new URL("./rogue-noname-stub.mjs", import.meta.url).href;
const hook = registerHooks({
	resolve(id, context, next) {
		return id.endsWith("/noname.js") ? { url: stub, shortCircuit: true } : next(id, context);
	},
});
const { skills } = await import("../../packages/genshin/skills.js");
const { default: eggs } = await import("../../src/systems/easterEgg.js");
hook.deregister();
const eggId = "genshin_focalors_neuvillette";
const fail = skills.ffshenpan.subSkill.fail;
let saves;
function actor(name, name2, inside = true) {
	const messages = [], operations = [];
	return {
		name, name1: name, name2, messages, operations,
		isIn: () => inside,
		chat: text => messages.push(text),
		awakenSkill: skill => operations.push(["awaken", skill]),
		changeSkin: (...args) => operations.push(["skin", ...args]),
		removeSkills: async skill => operations.push(["remove", skill]),
		addSkills: async skill => operations.push(["add", skill]),
	};
}
function setup(enabled) {
	resetState();
	lib.config.extension_奥特之星_easterEgg_enabled = enabled;
	lib._wmEasterEggs = eggs;
	game.filterPlayer = fn => game.players.filter(fn);
	game.log = () => {};
	let discovered = [];
	saves = 0;
	game.getExtensionConfig = () => discovered.slice();
	game.saveExtensionConfig = (name, key, value) => {
		assert.equal(name, "奥特之星");
		assert.equal(key, "wm_easterEgg_discovered");
		discovered = value.slice();
		saves++;
	};
}
test("死刑时芙宁娜与在场那维莱特对话，重复触发不重复记图鉴", async () => {
	setup(true);
	const furina = actor("芙宁娜芙卡洛斯"), neuvillette = actor("那维莱特");
	game.players = [furina, neuvillette];
	for (let i = 0; i < 2; i++) await fail.content({}, {}, furina);
	assert.deepEqual(furina.messages, ["水龙，水龙，别哭啦。", "水龙，水龙，别哭啦。"]);
	assert.deepEqual(neuvillette.messages, ["(ㄒoㄒ)", "(ㄒoㄒ)"]);
	assert.deepEqual(eggs.getDiscovered(), [eggId]);
	assert.equal(saves, 1);
	assert.deepEqual(furina.operations.slice(0, 4), [["awaken", "ffshenpan"], ["skin", "ffshenpan", "芙宁娜-失败"], ["remove", "ffshenqu"], ["add", "ffguqi"]]);
	assert.equal(eggs.catalog["原神"].filter(egg => egg.id === eggId).length, 1);
});
test("双方为副将时仍可触发", async () => {
	setup(true);
	const furina = actor("郭嘉", "芙宁娜芙卡洛斯"), neuvillette = actor("诸葛亮", "那维莱特");
	game.players = [furina, neuvillette];
	await fail.content({}, {}, furina);
	assert.deepEqual(neuvillette.messages, ["(ㄒoㄒ)"]);
});
for (const scenario of ["关闭彩蛋", "没有那维莱特", "那维莱特离场", "其他角色获得审判", "同一角色双将"]) {
	test(scenario + "不触发对话或发现记录", async () => {
		setup(scenario !== "关闭彩蛋");
		const furina = actor(scenario === "其他角色获得审判" ? "郭嘉" : "芙宁娜芙卡洛斯", scenario === "同一角色双将" ? "那维莱特" : undefined);
		const neuvillette = actor("那维莱特", undefined, scenario !== "那维莱特离场");
		game.players = [furina, ...(["没有那维莱特", "同一角色双将"].includes(scenario) ? [] : [neuvillette])];
		await fail.content({}, {}, furina);
		assert.deepEqual(furina.messages, []);
		assert.deepEqual(neuvillette.messages, []);
		assert.deepEqual(eggs.getDiscovered(), []);
		assert.equal(furina.operations.at(-1)[1], "ffguqi");
	});
}

test("未亮出的那维莱特不会被彩蛋泄露", async () => {
	setup(true);
	const furina = actor("芙宁娜芙卡洛斯"), neuvillette = actor("郭嘉", "那维莱特");
	neuvillette.isUnseen = index => index === 1;
	game.players = [furina, neuvillette];
	await fail.content({}, {}, furina);
	assert.deepEqual(furina.messages, []);
	assert.equal(saves, 0);
});
