import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { resolveNonameSource } from "./noname-source.mjs";
const root = path.resolve(import.meta.dirname, "../..");
const host = resolveNonameSource(root);
const getSource = fs.readFileSync(path.join(host, "get/index.js"), "utf8");
const vcardSource = fs.readFileSync(path.join(host, "library/element/vcard.js"), "utf8").replace(/^import[^\n]*;/gm, "").replace("export class VCard", "class VCard");
const lib = { element: {}, suits: ["heart", "diamond", "spade", "club"], suit: ["heart", "diamond", "spade", "club"], color: { red: ["heart", "diamond"], black: ["spade", "club"] } };
const get = { itemtype: card => card?.physical ? "card" : undefined, info: () => ({}), nature: card => card.nature, owner: () => null, type: () => "basic", mode: () => "identity" };
const game = { checkMod: (_card, _player, value) => value };
for (const signature of ["autoViewAs(card, cards, owner)", "suit(card, player)", "color(card, player)", "number(card, player)"]) {
	const start = getSource.indexOf("\t" + signature + " {");
	const end = getSource.indexOf("\n\t}", start) + 3;
	assert.ok(start >= 0 && end > start);
	Object.assign(get, new Function("get", "lib", "game", "return ({" + getSource.slice(start, end) + "})")(get, lib, game));
}
lib.element.VCard = new Function("get", "lib", vcardSource + "\nreturn VCard;")(get, lib);
const skillSource = fs.readFileSync(path.join(root, "packages/ultraman/packs/boundless-cosmos/skills.js"), "utf8").replace(/^import[^\n]*;/gm, "").replace("export const skills", "const skills");
const skill = new Function("lib", "game", "get", skillSource + "\nreturn skills.atzwxingmian;")(lib, game, get);
const zhenteSource = fs.readFileSync(path.join(host, "../character/huicui/skill.js"), "utf8");
const zhente = new Function("get", "return ({" + zhenteSource.slice(zhenteSource.indexOf("\tzhente: {"), zhenteSource.indexOf("\n\tzhente2: {")) + "\n}).zhente")(get);
for (const [suit, number] of [["heart", 7], ["spade", 11], ["diamond", 13], ["club", 1]]) {
	test("星冕弃置 " + suit + " 后使用的火杀不继承实体牌", async () => {
		const costCard = { name: "shan", suit, number, physical: true };
		const steps = [];
		let used;
		const player = {
			addTempSkill: (...args) => assert.deepEqual(args, ["atzwxingmian_used", "roundStart"]),
			markAuto: (...args) => assert.deepEqual(args, ["atzwxingmian_used", ["sha"]]),
			discard: async card => { assert.equal(card, costCard); steps.push("discard"); },
			chooseUseTarget: async (card, forced, addCount) => {
				assert.equal(forced, true);
				assert.equal(addCount, false);
				steps.push("use");
				used = get.autoViewAs(card);
			}
		};
		await skill.content({ cost_data: { costCard, cardName: "sha", cardNature: "fire" } }, {}, player);
		assert.deepEqual(steps, ["discard", "use"]);
		assert.equal(used.name, "sha");
		assert.equal(used.nature, "fire");
		assert.deepEqual(used.cards, []);
		assert.equal(get.suit(used), "none");
		assert.equal(get.color(used), "none");
		assert.equal(get.number(used), null);
		assert.equal(zhente.filter({ card: used, player: { isDead: () => false } }, {}), false);
	});
}
