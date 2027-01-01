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
