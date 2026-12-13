// 扩展放在本体的 extension/ 下时自动定位。独立检出时可用 NONAME_ROOT 指向本体仓库或应用目录。
import fs from "node:fs";
import path from "node:path";

export function resolveNonameSource(extensionRoot) {
	const root = process.env.NONAME_ROOT ? path.resolve(process.env.NONAME_ROOT) : path.resolve(extensionRoot, "../..");
	const candidates = ["noname", "src/noname", "apps/core/noname"].map(dir => path.join(root, dir));
	// 未找到时仅让依赖本体的检查报告失败，独立用例仍可运行。
	return candidates.find(dir => fs.existsSync(path.join(dir, "library", "element", "player.js")));
}
