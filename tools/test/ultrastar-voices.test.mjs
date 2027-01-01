import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import { lib, get } from "./rogue-noname-stub.mjs";
import assets from "../../data/assets.js";
import bgm from "../../data/bgmList.js";
import { resolveNonameSource } from "./noname-source.mjs";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../..", import.meta.url));
const host = resolveNonameSource(root);
const stub = new URL("./rogue-noname-stub.mjs", import.meta.url).href;
const hook = registerHooks({
	resolve(id, context, next) {
		return id.endsWith("/noname.js") ? { url: stub, shortCircuit: true } : next(id, context);
	},
});
const { buildPackage } = await import("../../src/core/registry.js");
hook.deregister();
const pkg = buildPackage();
const prefix = "#ext:奥特之星/assets/audio/";
const voices = Object.fromEntries(Object.entries(pkg.character.translate).filter(([name]) => name.startsWith(prefix)));
Object.assign(lib.translate, voices);
test("音频清单中除背景音乐与彩蛋之外的台词均已登记", () => {
	const excluded = new Set([...Object.values(bgm).flat(), "rogue/start.mp3"]);
	const files = assets.filter(f => f.startsWith("assets/audio/") && f.endsWith(".mp3"))
		.map(f => f.slice("assets/audio/".length)).filter(f => !excluded.has(f) && !f.startsWith("easteregg/"));
	const expected = files.map(f => prefix + f.slice(0, -4) + (f.startsWith("dieaudio/") ? ":die" : ""));
	expected.push(prefix + "guanglun:die");
	assert.deepEqual(Object.keys(voices).sort(), expected.sort());
	assert.ok(Object.values(voices).every(text => typeof text === "string" && text.trim()));
	assert.equal(voices[prefix + "bingfu"], "叮！");
});
test("ChatGPT娘阵亡音频及巴尔坦星人共用光轮音效正确登记", () => {
	assert.deepEqual(pkg.character.character.ChatGPT娘.dieAudios, ["ext:奥特之星/assets/audio/dieaudio/ChatGPT娘.mp3"]);
	assert.equal(voices[prefix + "guanglun:die"], voices[prefix + "guanglun"]);
	assert.deepEqual(pkg.character.character.巴尔坦星人.dieAudios, ["ext:奥特之星/assets/audio/guanglun.mp3"]);
});
test("本体 Audio 解析实际自定义台词路径", { skip: !host }, async () => {
	const source = fs.readFileSync(path.join(host, "get/audio.ts"), "utf8").replace('import { lib, get } from "noname";', "");
	const code = stripTypeScriptTypes(source).replace("export class Audio", "class Audio");
	const Audio = new Function("lib", "get", code + "\nreturn Audio;")(lib, get);
	for (const [key, text] of Object.entries(voices)) {
		const die = key.endsWith(":die");
		const file = key.slice(1, die ? -4 : undefined) + ".mp3";
		const audio = die ? Audio.die({ player: { name: "台词测试" }, info: [file] }) : Audio.skill({ skill: "台词测试", info: [file] });
		assert.deepEqual(audio.textList, [text], key);
		assert.deepEqual(audio.fileList, [file], key);
	}
});

const visibleAudio = {
	qsksuohun: ["suohun1", "suohun2"],
	mcpxingshang: ["xingshang1", "xingshang2"],
	tbznengchi: ["nengchi"],
	ffshenpan: ["shenpan", "shenpan-success", "shenpan-fail"],
	alqnzhanshou: ["zhanshou1", "zhanshou2"],
	skkjimie: ["jiejishan1", "jiejishan2", "jiejishan3", "jiejishan4", "jiejishan5", "jiejimie1", "jiejimie2", "jiejimie3"],
	ylshanshuo: ["shanshuo1", "shanshuo2", "kanpo2", "kanpo3"],
	djsj: ["djsj0"],
	ffshalong: ["shalong1", "shalong2", "shalong3", "shalong4", "shalong5", "shalong6"],
	mwkfantian: ["fantian1", "fantian2", "fantian3"],
	dnshuijing: ["dnsj"],
	hqchigui: ["chigui1", "chigui2", "chigui3"],
};
const audioPath = name => "ext:奥特之星/assets/audio/" + name;
function loadSkillAudio() {
	const source = fs.readFileSync(path.join(host, "get/audio.ts"), "utf8").replace('import { lib, get } from "noname";', "");
	const code = stripTypeScriptTypes(source).replace("export class Audio", "class Audio");
	const skill = pkg.skill.skill;
	const info = { ...skill };
	for (const [id, value] of Object.entries(skill)) {
		for (const [sub, definition] of Object.entries(value.subSkill ?? {})) info[id + "_" + sub] = definition;
	}
	return new Function("lib", "get", code + "\nreturn Audio;")(lib, { ...get, info: name => info[name] });
}
test("主技能信息页显示已登记但原先只在子技能或动态流程播放的台词", { skip: !host }, () => {
	const Audio = loadSkillAudio();
	for (const [id, names] of Object.entries(visibleAudio)) {
		const audio = Audio.skill({ skill: id });
		assert.deepEqual(audio.fileList, names.map(name => audioPath(name) + ".mp3"), id);
		assert.deepEqual(audio.textList, names.map(name => voices["#" + audioPath(name)]), id);
	}
});
test("补充信息页台词不改变原本静音的主技能触发或分阶段播放", { skip: !host }, () => {
	const Audio = loadSkillAudio();
	for (const id of ["tbznengchi", "alqnzhanshou", "skkjimie", "djsj", "ffshalong", "mwkfantian", "dnshuijing", "hqchigui"]) {
		assert.deepEqual(Audio.skill({ skill: id, args: [{}, {}] }).fileList, [], id);
	}
	const branches = {
		tbznengchi_draw: ["nengchi"],
		ffshenpan_round: ["shenpan"],
		ffshenpan_achieve: ["shenpan-success"],
		ffshenpan_fail: ["shenpan-fail"],
		alqnzhanshou_damage: ["zhanshou1", "zhanshou2"],
		skkjimie_jieshan: visibleAudio.skkjimie.slice(0, 5),
		djsj_switch: ["djsj0"],
		mwkfantian_use: visibleAudio.mwkfantian,
		dnshuijing_switch: ["dnsj"],
		hqchigui_init: ["chigui1"],
		hqchigui_phaseUse: ["chigui2", "chigui3"],
		mcpxingshang_gain: visibleAudio.mcpxingshang,
	};
	for (const [id, names] of Object.entries(branches)) {
		assert.deepEqual(Audio.skill({ skill: id, args: [{}, {}] }).fileList, names.map(name => audioPath(name) + ".mp3"), id);
	}
	const normal = Audio.skill({ skill: "ylshanshuo", args: [{}, { getStorage: () => false }] });
	assert.deepEqual(normal.fileList, visibleAudio.ylshanshuo.slice(0, 2).map(name => audioPath(name) + ".mp3"));
	const kanpo = Audio.skill({ skill: "ylshanshuo", args: [{}, { getStorage: () => true }] });
	assert.equal(kanpo.fileList.length, 1);
	assert.ok(["kanpo2", "kanpo3"].map(name => audioPath(name) + ".mp3").includes(kanpo.fileList[0]));
});
test("索魂与行殇实际选择的临时技能引用主技能台词", { skip: !host }, () => {
	const Audio = loadSkillAudio();
	const skill = pkg.skill.skill;
	for (const [id, links] of [["qsksuohun", [["基本", "", "sha", "fire"]]], ["mcpxingshang", [skill.mcpxingshang.getList[0]]]]) {
		const backup = skill[id].chooseButton.backup(links, {});
		assert.equal(backup.audio, id);
		assert.deepEqual(Audio.skill({ skill: id + "_backup", info: backup, args: [{}, {}] }).fileList, Audio.skill({ skill: id }).fileList);
	}
	const sha = skill.qsksuohun.chooseButton.backup([["基本", "", "sha", "fire"]], {});
	assert.deepEqual(sha.viewAs, { name: "sha", nature: "fire", isCard: true, storage: { qsksuohun: true } });
	assert.equal(sha.selectCard, -1);
});
