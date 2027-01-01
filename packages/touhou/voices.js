import { lib, game, ui, get, ai, _status } from "../../../../noname.js";

// 分包台词（组织方式参考无名杀本体 character/<包>/voices.js）
// 自定义技能音频以 "#ext:奥特之星/assets/audio/<文件名>" 为台词键（不含扩展名）。
// 自定义阵亡音频的台词键在文件名之后追加 ":die"。
// 新增台词统一写进此对象，随包自动注册进 lib.translate
const voices = {
	"#ext:奥特之星/assets/audio/bingfeng": "baka，baka",
	"#ext:奥特之星/assets/audio/dieaudio/琪露诺:die": "（优美baka话）",
	"#ext:奥特之星/assets/audio/jiujiu": "你是大baka，你是大baka，你是大baka，你是谁啊？",
};

export { voices };
