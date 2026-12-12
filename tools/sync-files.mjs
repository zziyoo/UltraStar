// 从扩展入口和运行时代码目录生成 info.json.files。在仓库根目录运行，可加 --check 仅校验。
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
if (args.length > 1 || (args.length && args[0] !== "--check")) {
	throw new Error("用法: node tools/sync-files.mjs [--check]");
}

const file = "info.json";
const original = fs.readFileSync(file, "utf8");
const info = JSON.parse(original.replace(/^\uFEFF/, ""));
const files = ["extension.js"];
if (!fs.statSync(files[0]).isFile()) throw new Error("扩展入口缺失");
for (const root of ["data", "packages", "src"]) {
	for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
		if (entry.isFile() && entry.name.endsWith(".js")) {
			files.push(path.join(entry.parentPath, entry.name).split(path.sep).join("/"));
		}
	}
}
files.sort();

if (JSON.stringify(info.files) === JSON.stringify(files)) {
	console.log(`info.json 文件清单已同步，共 ${files.length} 项`);
} else if (args.includes("--check")) {
	console.error("info.json 文件清单与源码不一致，请执行 node tools/sync-files.mjs");
	process.exitCode = 1;
} else {
	info.files = files;
	const bom = original.startsWith("\uFEFF") ? "\uFEFF" : "";
	const eol = original.includes("\r\n") ? "\r\n" : "\n";
	fs.writeFileSync(file, bom + JSON.stringify(info, null, 2).replaceAll("\n", eol) + eol);
	console.log(`已更新 info.json 文件清单，共 ${files.length} 项`);
}
