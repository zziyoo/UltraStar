// 奥特之星·肉鸽 背景音乐：大厅（存档页/营地/商店）循环播 LOBBY_BGM；战斗从 BATTLE_BGM_LIST 随机起一首、一首放完随机接下一首连播。
// 音量走扩展自己的独立设置 rogue_bgm_volume（0~100，默认 100；扩展设置与模式设置页共用），
// 与本体「音乐音量」完全解耦：本体那把滑条调到多低、甚至调零，都只动 ui.backgroundMusic，不动本模式的音轨。

import { lib, game, ui } from "../../../../noname.js";
import { BATTLE_BGM_LIST, LOBBY_BGM } from "./config.js";

/** 整个会话只建一个 audio 元素：存档页↔营地↔商店之间来回切不会重起一份音轨 */
let bgm = null;
/** 当前是不是大厅在出声：进战斗立刻置 false，用来挡掉 play() 延迟兑现的 then */
let lobbyOn = false;
/** 战斗 BGM：进战斗随机起一首，一首放完随机接下一首连播（一次页面会话只打一场战斗，重载后整个音轨重建） */
let battleBgm = null;
/** 战斗 BGM 当前曲目路径：真机上 audio.src 会被解析成绝对 URL 不能反查，自己记着做「不与刚放完的重复」 */
let battleBgmPath = null;
let battleOn = false;
/** 本体自己的背景音乐被我们按成静音：只放回音量，不动它的播放状态 */
let engineMuted = false;

/** 大厅与战斗共用同一份「压下本体 BGM」：只要我们的任一音轨在出声，本体就不该出声 */
function ourBgmOn() {
	return lobbyOn || battleOn;
}

/**
 * 肉鸽 BGM 的独立音量（0~1）：只认扩展设置 rogue_bgm_volume（0~100，默认 100），
 * 与本体「音乐音量」完全解耦；旧配置缺这个键时按默认 100 读，越界值夹回 0~100。
 * 大厅与战斗的全部音轨都只经由这里取音量，不在别处各算各的。
 */
export function getRogueBgmVolume() {
	const raw = Number(lib.config?.extension_奥特之星_rogue_bgm_volume);
	const percent = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 100;
	return percent / 100;
}

/** 两个音量入口共用同一个扩展配置键，保存后立即更新当前音轨。 */
export function setRogueBgmVolume(value) {
	const raw = Number(value);
	if (!Number.isFinite(raw)) return Math.round(getRogueBgmVolume() * 100);
	const percent = Math.max(0, Math.min(100, Math.round(raw / 10) * 10));
	game.saveConfig("extension_奥特之星_rogue_bgm_volume", percent);
	refreshRogueBgmVolume();
	for (const input of volumeInputs) {
		if (!input.isConnected) {
			volumeInputs.delete(input);
			continue;
		}
		paintVolumeInput(input, percent);
	}
	return percent;
}

const VOLUME_LABEL = "肉鸽BGM音量";
const volumeInputs = new Set();
let volumeMenuObserver;

/** 本体的 range 配置尚无完整的事件绑定；两处菜单都使用同一项配置。 */
export function createRogueVolumeConfig() {
	return {
		name: VOLUME_LABEL,
		init: Math.round(getRogueBgmVolume() * 100),
		range: true,
		clear: true,
		nopointer: true,
		onclick() { return false; },
	};
}

function paintVolumeInput(input, percent = Math.round(getRogueBgmVolume() * 100)) {
	input.value = String(percent);
	input._rogueVolumeText.textContent = percent + "%";
}

/** 兼容本体旧 DOM 菜单与新菜单：只补本扩展这一项，不替换菜单或全局 createConfig。 */
export function installRogueVolumeMenus() {
	if (volumeMenuObserver || typeof MutationObserver !== "function" || typeof document === "undefined") return;
	if (!document.body) {
		document.addEventListener("DOMContentLoaded", installRogueVolumeMenus, { once: true });
		return;
	}
	function mount(row) {
		if (!row?.classList?.contains("config")) return;
		const name = row._link?.config?.name ?? row.querySelector("span")?.textContent;
		if (name !== VOLUME_LABEL) return;
		let input = row.querySelector('input[type="range"]');
		if (input?._rogueVolumeText) {
			if (!volumeInputs.has(input)) {
				volumeInputs.add(input);
				paintVolumeInput(input);
			}
			return;
		}
		// 旧菜单的 range 分支为空；新菜单已有原生 input，优先复用。
		// 菜单主题普遍给 div/span 设置绝对定位，音量行必须显式使用正常文档流。
		const label = Array.from(row.children).find(child => child.tagName === "SPAN" && child.textContent === VOLUME_LABEL);
		if (!label) return;
		let holder = input?.parentElement;
		if (!holder || holder === row) {
			holder = document.createElement("div");
			row.appendChild(holder);
		}
		if (!input) {
			input = document.createElement("input");
			input.type = "range";
		}
		if (input.parentElement !== holder) holder.appendChild(input);
		row.classList.add("wm-rogue-volume-config");
		// 不改变 config 自身的 display，保留本体「更多」折叠和低性能模式的隐藏规则。
		const applyStyles = (node, styles) => {
			for (const [name, value] of Object.entries(styles)) {
				node.style.setProperty(name, value, "important");
			}
		};
		applyStyles(row, { height: "auto", "white-space": "normal" });
		applyStyles(label, {
			position: "static", display: "inline-block", width: "auto", height: "auto",
			"white-space": "nowrap", "vertical-align": "middle", "margin-right": "12px",
		});
		applyStyles(holder, {
			position: "static", display: "inline-flex", "align-items": "center", gap: "8px",
			width: "250px", "max-width": "100%", height: "25px", "vertical-align": "middle",
			margin: "0", padding: "0", "box-sizing": "border-box", transform: "none",
		});
		applyStyles(input, {
			position: "static", display: "block", flex: "1 1 0", width: "0", "min-width": "0",
			height: "24px", margin: "0", "accent-color": "#c99b5c", "touch-action": "none",
		});
		input.min = "0";
		input.max = "100";
		input.step = "10";
		input.setAttribute("aria-label", VOLUME_LABEL);
		const value = document.createElement("span");
		applyStyles(value, {
			position: "static", display: "block", flex: "0 0 44px", width: "44px",
			"text-align": "right", "white-space": "nowrap", margin: "0",
		});
		holder.appendChild(value);
		input._rogueVolumeText = value;
		volumeInputs.add(input);
		paintVolumeInput(input);
		input.addEventListener("input", () => setRogueBgmVolume(input.value));
		input.addEventListener("focus", () => paintVolumeInput(input));
		for (const type of ["click", "pointerdown", "pointerup", "touchstart", "touchmove", "touchend"]) {
			input.addEventListener(type, event => event.stopPropagation());
		}
	}
	function scan(node) {
		if (node.nodeType !== 1) return;
		mount(node.closest(".config"));
		for (const row of node.querySelectorAll(".config")) mount(row);
	}
	volumeMenuObserver = new MutationObserver(records => {
		for (const input of volumeInputs) {
			if (!input.isConnected) volumeInputs.delete(input);
		}
		for (const record of records) {
			for (const node of record.addedNodes) scan(node);
		}
	});
	volumeMenuObserver.observe(document.body, { childList: true, subtree: true });
	scan(document.body);
}

/** 把独立音量应用到已建出的肉鸽音轨：选项界面改动后可即时生效，不用等下一首 */
export function refreshRogueBgmVolume() {
	const volume = getRogueBgmVolume();
	if (bgm) bgm.volume = volume;
	if (battleBgm) battleBgm.volume = volume;
}

/**
 * 大厅/战斗期间静音本体 BGM（ui.backgroundMusic），两首曲子叠在一起会糊成一团。
 * 用音量而不是 pause()：本体这份在页面加载时往往还没开始放（还在缓冲），
 * 那时候 pause() 会漏掉它稍后的自动播放；音量是元素属性，什么时候开始放都生效。
 */
function muteEngineBgm() {
	if (!ourBgmOn()) {
		return;
	}
	const engine = ui.backgroundMusic;
	if (!engine) {
		return;
	}
	engine.volume = 0;
	engineMuted = true;
}

/** 我们的音轨全停了：把本体 BGM 的音量放回本体刻度（曲子一直没停，自然接在原进度上） */
function unmuteEngineBgm() {
	if (!engineMuted) {
		return;
	}
	engineMuted = false;
	const engine = ui.backgroundMusic;
	if (engine) {
		engine.volume = lib.config.volumn_background / 8;
	}
}

/**
 * 循环播放大厅 BGM。
 * 还在放就一个字都不动（换页面、删档这类原地重绘都不该把曲子掐回开头）；
 * 只有停下来过的（进过战斗、页面刚加载还没播）才 play()——从头放起。
 */
export function playLobbyBgm() {
	lobbyOn = true;
	if (!bgm) {
		bgm = document.createElement("audio");
		bgm.src = LOBBY_BGM;
		bgm.loop = true;
		document.body.appendChild(bgm);
	}
	bgm.volume = getRogueBgmVolume();
	if (!bgm.paused) {
		// 已经在放：顺手再静音一次本体 BGM，防别的流程把音量改回来
		muteEngineBgm();
		return;
	}
	bgm.currentTime = 0;
	// 页面刚加载时可能还没有任何用户手势，浏览器会拦下第一次 play()；
	// 这里只吞掉那个 rejection，之后每次进页面都会再试。
	// 等我们真的出声了再静音本体 BGM：我们的被拦下时宁可听本体的，也不要整个大厅没声音
	bgm.play().then(muteEngineBgm, () => {});
}

/** 停止大厅 BGM：进战斗界面时调用，并把本体 BGM 的音量放回去 */
export function stopLobbyBgm() {
	lobbyOn = false;
	bgm?.pause();
	unmuteEngineBgm();
}

/** 随机抽一首战斗曲目并起播：排除刚放完的那首，避免连播同一首（列表只有一首时退回全表） */
function playNextBattleBgm() {
	if (!battleOn || !battleBgm) {
		return;
	}
	let pool = BATTLE_BGM_LIST.filter(path => path !== battleBgmPath);
	if (!pool.length) {
		pool = BATTLE_BGM_LIST;
	}
	battleBgmPath = pool[Math.floor(Math.random() * pool.length)];
	battleBgm.src = battleBgmPath;
	battleBgm.volume = getRogueBgmVolume();
	battleBgm.currentTime = 0;
	battleBgm.play().then(muteEngineBgm, () => {});
}

/**
 * 进战斗：随机起一首，一首放完由 onended 接下一首（整场连播，不与刚放完的重复），
 * 接替大厅把本体 BGM 按成静音；停止只发生在失败结算与整页重载。
 */
export function playBattleBgm() {
	battleOn = true;
	if (!battleBgm) {
		battleBgm = document.createElement("audio");
		battleBgm.loop = false;
		battleBgm.onended = playNextBattleBgm;
		document.body.appendChild(battleBgm);
	}
	playNextBattleBgm();
}

/** 停止战斗 BGM 并还原本体 BGM 音量（失败结算的 onover 调用；胜利结算故意不调——BGM 一路响到返回营地时的整页重载） */
export function stopBattleBgm() {
	battleOn = false;
	battleBgm?.pause();
	unmuteEngineBgm();
}
