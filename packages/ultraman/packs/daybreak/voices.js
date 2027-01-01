// 分包台词（组织方式参考无名杀本体 character/<包>/voices.js）
// 自定义技能音频以 "#ext:奥特之星/assets/audio/<文件名>" 为台词键（不含扩展名）。
// 自定义阵亡音频的台词键在文件名之后追加 ":die"。
// 新增台词统一写进此对象，随包自动注册进 lib.translate
const voices = {
	"#ext:奥特之星/assets/audio/chiyuan": "エースよ、切り抜けるんだ！立ち直って超獣を倒すのだ！",
	"#ext:奥特之星/assets/audio/dieaudio/奥特之父:die": "加油啊加油啊，奥特之父！",
	"#ext:奥特之星/assets/audio/dieaudio/那位大人:die": "消灭奥特曼的计划，是佐菲定的。",
};

export { voices };
