/**
 * 独立版本公告，不使用 arena 对话框（十周年 UI 会把无选项对话框定位为出牌提示）。
 * 以游戏窗口为定位基准，在触屏及桌面布局均居中。
 */
export function showUpdateNotice(windowNode, lines) {
	const mask = document.createElement("div");
	Object.assign(mask.style, {
		position: "absolute",
		inset: "0",
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		zIndex: 9998,
		background: "rgba(0,0,0,0.5)",
	});
	const panel = document.createElement("div");
	panel.setAttribute("role", "dialog");
	panel.setAttribute("aria-modal", "true");
	Object.assign(panel.style, {
		position: "relative",
		boxSizing: "border-box",
		width: "min(86%, 760px)",
		maxHeight: "80%",
		overflowY: "auto",
		padding: "18px 24px",
		borderRadius: "8px",
		background: "rgba(0,0,0,0.28)",
		textAlign: "left",
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
	});
	const caption = document.createElement("div");
	caption.className = "caption";
	Object.assign(caption.style, {
		position: "relative",
		display: "block",
		width: "100%",
		margin: "0",
		padding: "0",
	});
	if (windowNode.querySelector?.("#arena.decadeUI")) {
		Object.assign(caption.style, {
			fontFamily: "shousha",
			color: "rgb(250, 250, 200)",
			textShadow: "rgb(51, 51, 51) 1px 0 0, rgb(51, 51, 51) 0 1px 0, rgb(51, 51, 51) -1px 0 0, rgb(51, 51, 51) 0 -1px 0",
		});
	}
	const text = document.createElement("div");
	Object.assign(text.style, {
		position: "relative",
		display: "block",
		width: "100%",
		textAlign: "left",
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
	});
	text.textContent = lines.join("\n").replace(/<br\s*\/?>/gi, "\n");
	caption.appendChild(text);
	panel.appendChild(caption);
	mask.appendChild(panel);
	windowNode.appendChild(mask);
	mask.addEventListener("click", () => mask.remove());
	return mask;
}
