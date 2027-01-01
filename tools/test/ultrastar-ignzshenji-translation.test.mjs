import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

test("神计 precontent 事件的弃牌提示使用主技能译名", () => {
    const source = readFileSync(new URL("../../packages/kof/translate.js", import.meta.url), "utf8");
    const translate = new Function(source.replace(/^import[^\n]*;/gm, "").replace("export const", "const") + "\nreturn translate;")();
    assert.equal(translate.pre_ignzshenji, translate.ignzshenji);
    assert.equal(translate.pre_ignzshenji, "神计");
});
