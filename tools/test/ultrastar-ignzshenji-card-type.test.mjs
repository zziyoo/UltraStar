import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../../packages/kof/skills.js", import.meta.url), "utf8");
const card = (name, type, suit) => ({ name, type, suit });
const trick = card("wuzhong", "trick", "heart");
const delay = card("lebu", "delay", "spade");
const basic = card("sha", "basic", "club");
const equip = card("guding", "equip", "diamond");

function setup() {
    const lib = { skill: {} };
    const played = [];
    const game = { log() {}, playSkillBgm(name) { played.push(name); } };
    const get = {
        type: c => c.type,
        type2: c => c.type === "delay" ? "trick" : c.type,
        suit: c => c.suit,
        info: ({ name }) => [trick, delay, basic, equip].find(c => c.name === name),
        skillCount: () => 0,
        event: () => ({ dialog: { buttons: [trick, delay, basic].map(link => ({ link })) }, selected: [trick] }),
    };
    const skills = new Function("lib", "game", "ui", "get", "ai", "_status",
        source.replace(/^import[^\n]*;/gm, "").replace("export const", "const") + "\nreturn skills;"
    )(lib, game, {}, get, {}, {});
    lib.skill = skills;
    return { skill: skills.ignzshenji, played };
}

async function runPrecontent(cards, selected, mine) {
    const { skill, played } = setup();
    const stats = {};
    const turns = { discarded: [], shown: [], cancelled: false, goto: null, aiScore: null };
    const controlChoices = [String(selected.length), "手动选牌"];
    const choice = result => ({
        set(key, value) {
            if (key === "ai" && result.links) turns.aiScore = value({ link: delay });
            return this;
        },
        async forResult() { return result; },
    });
    const player = {
        logSkill() {}, getStat: () => stats, getStorage: () => selected.length,
        setStorage() {}, async draw() {}, getCards: () => cards,
        chooseControl: () => choice({ control: controlChoices.shift() }),
        chooseButton: () => choice({ links: selected }),
        async showCards(cards) { turns.shown = cards; },
        async chooseToDiscard(zone, num) { turns.discarded.push([zone, num]); },
    };
    const event = {
        result: { card: { name: "sha" }, bool: true },
        isMine: () => mine,
        cancel() { turns.cancelled = true; },
        getParent: () => ({ goto(n) { turns.goto = n; } }),
    };
    await skill.chooseButton.backup([["basic", "", "sha"]], player).precontent(event, {}, player);
    return { ...turns, played, stats };
}

test("神计自动排序把普通与延时锦囊归为同一类别", () => {
    const { skill } = setup();
    assert.deepEqual(skill.autoSort([trick, delay, basic], 2), [trick, basic]);
    assert.deepEqual(skill.autoSort([delay, equip, trick], 3), [delay, equip, trick]);
});

test("神计手选相邻不同花色的两种锦囊仍判定失败并弃牌", async () => {
    const r = await runPrecontent([trick, delay], [trick, delay], true);
    assert.deepEqual(r.shown, [trick, delay]);
    assert.equal(r.aiScore, -1);
    assert.deepEqual(r.discarded, [["he", 2]]);
    assert.equal(r.stats.ignzshenji, 1);
    assert.equal(r.cancelled, true);
    assert.equal(r.goto, 0);
    assert.deepEqual(r.played, []);
});

test("神计允许相同大类隔开，自动选择也使用正确的类别", async () => {
    const manual = await runPrecontent([trick, basic, delay], [trick, basic, delay], true);
    assert.deepEqual(manual.played, ["igniz"]);
    assert.deepEqual(manual.discarded, []);
    const automatic = await runPrecontent([trick, delay, basic], [trick, basic], false);
    assert.deepEqual(automatic.shown, [trick, basic]);
    assert.deepEqual(automatic.played, ["igniz"]);
});

test("神计原有延时锦囊与装备牌视为使用限制不变", () => {
    const { skill } = setup();
    assert.equal(skill.hiddenCard({}, delay.name), false);
    assert.equal(skill.hiddenCard({}, equip.name), false);
    assert.equal(skill.hiddenCard({}, trick.name), true);
});
