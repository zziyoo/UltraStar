// 分包台词（组织方式参考无名杀本体 character/<包>/voices.js）
// 自定义技能音频以 "#ext:奥特之星/assets/audio/<文件名>" 为台词键（不含扩展名）。
// 自定义阵亡音频的台词键在文件名之后追加 ":die"。
// 新增台词统一写进此对象，随包自动注册进 lib.translate
const voices = {
	"#ext:奥特之星/assets/audio/dieaudio/安培拉星人:die": "余が、余が…… 光になってゆく……",
	"#ext:奥特之星/assets/audio/xiongye1": "余は……暗黒の支配者……",
	"#ext:奥特之星/assets/audio/xiongye2": "余が降臨した以上、この星に……未来は無い！！",
};

export { voices };
