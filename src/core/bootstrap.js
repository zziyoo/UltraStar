import { lib, game, ui, get, ai, _status } from "../../../../noname.js";

import assetsManifest from "../../data/assets.js";
import easterEggs from "../systems/easterEgg.js";
import { initBgmSystem } from "../systems/bgm.js";
import { registerCharacterRanks } from "../systems/tierlist.js";
import { registerAllEquipment } from "./loader.js";
import { registerRogueMode } from "../rogue/mode.js";
import { VERSION, VERSION_NOTE } from "./version.js";

export function arenaReady() {
			const currentVersion = VERSION;
			const extensionName = "奥特之星";
			const savedVersion = lib.config[`extension_${extensionName}_version`] || "1.0.0";

			if (savedVersion !== currentVersion) {
				game.saveExtensionConfig(extensionName, "version", currentVersion);
				setTimeout(() => {
					const updateContent = ["【奥特之星】v" + currentVersion, "本次更新内容：", VERSION_NOTE];
					const mask = document.createElement("div");
					Object.assign(mask.style, {
						position: "fixed",
						left: "0",
						top: "0",
						width: "100%",
						height: "100%",
						zIndex: 9998,
						background: "rgba(0,0,0,0.5)"
					});
					ui.window.appendChild(mask);
					const dialog = ui.create.dialog("hidden");
					dialog.classList.add("fixed");
					dialog.style.zIndex = 9999;
					dialog.add('<div style="text-align:left">' + updateContent.join("<br>") + "</div>");
					dialog.open();
					const closeNotice = () => {
						dialog.close();
						mask.remove();
					};
					mask.addEventListener("click", closeNotice);
					dialog.addEventListener("click", closeNotice);
				}, 100);
			}

			try {
				if (game.promises && game.promises.checkFile) {
					Promise.all(assetsManifest.map(f => game.promises.checkFile("extension/" + extensionName + "/" + f)))
						.then(results => {
							const missing = assetsManifest.filter((f, i) => results[i] !== 1);
							const savedMissing = lib.config[`extension_${extensionName}_assetMissing`] || 0;
							if (missing.length > 0 && savedMissing !== missing.length) {
								game.saveExtensionConfig(extensionName, "assetMissing", missing.length);
								const shown = missing.slice(0, 8).map(f => "· " + f).join("<br>");
								const more = missing.length > 8 ? "<br>...等，共缺失 " + missing.length + " 个文件" : "";
								const content = [
									"【奥特之星】检测到素材缺失",
									"检测到 " + missing.length + " 个语音/图片素材文件缺失，通常是因为跳过了中间版本更新。",
									"请使用最新完整包覆盖安装，否则部分角色语音、立绘或卡牌图片将无法正常显示。",
									"可进qq群1093895089获取最新完整包。",
									"缺失文件：",
									shown + more,
								];
								const mask = document.createElement("div");
								Object.assign(mask.style, {
									position: "fixed",
									left: "0",
									top: "0",
									width: "100%",
									height: "100%",
									zIndex: 9998,
									background: "rgba(0,0,0,0.5)"
								});
								ui.window.appendChild(mask);
								const dialog = ui.create.dialog("hidden");
								dialog.classList.add("fixed");
								dialog.style.zIndex = 9999;
								dialog.add('<div style="text-align:left">' + content.join("<br>") + "</div>");
								dialog.open();
								const closeNotice = () => {
									dialog.close();
									mask.remove();
								};
								mask.addEventListener("click", closeNotice);
								dialog.addEventListener("click", closeNotice);
							} else if (missing.length === 0 && savedMissing !== 0) {
								game.saveExtensionConfig(extensionName, "assetMissing", 0);
							}
						})
						.catch(e => console.error(e));
				}
			} catch (e) {
				console.error(e);
			}

			registerCharacterRanks();

			initBgmSystem();
			easterEggs.init();
}

export function precontent() {
			game.addGroup("ao_red", "奥", "奥", {
				color: [255, 0, 0, 1],
				image: "ext:奥特之星/assets/camp/ao_red.png",
			});
			game.addGroup("ao", "奥", "奥", {
				color: [255, 225, 76, 1],
				image: "ext:奥特之星/assets/camp/ao.png",
			});
			game.addGroup("ao_black", "奥", "奥", {
				color: [255, 255, 255, 1],
				image: "ext:奥特之星/assets/camp/ao_black.png",
			});
			game.addGroup("yv", "宇", "宇", {
				color: [129, 60, 133, 1],
				image: "ext:奥特之星/assets/camp/yv.png",
			});
			game.addGroup("shou", "兽", "兽", {
				color: [246, 246, 246, 1],
				image: "ext:奥特之星/assets/camp/shou.png",
			});
			game.addGroup("ji", "机", "机", {
				color: [176, 208, 226, 1],
				image: "ext:奥特之星/assets/camp/ji.png",
			});

			lib.characterSubstitute = lib.characterSubstitute || {};
			lib.characterSubstitute["梦比优斯"] = [
				["梦比优斯-炎之勇者", ["ext:奥特之星/assets/image/梦比优斯-炎之勇者.jpg"]],
			];
			lib.characterSubstitute["奈克瑟斯"] = [
				["奈克瑟斯-青年型", ["ext:奥特之星/assets/image/奈克瑟斯-青年型.jpg"]],
				["奈克瑟斯-蓝色青年型", ["ext:奥特之星/assets/image/奈克瑟斯-蓝色青年型.jpg"]],
			];
			lib.characterSubstitute["芙宁娜芙卡洛斯"] = [
				["芙宁娜-成功", ["ext:奥特之星/assets/image/芙宁娜-成功.jpg"]],
				["芙宁娜-失败", ["ext:奥特之星/assets/image/芙宁娜-失败.jpg"]],
			];
			lib.characterSubstitute["迪迦"] = [
				["迪迦-复合", ["ext:奥特之星/assets/image/迪迦-复合.jpg"]],
				["迪迦-强力", ["ext:奥特之星/assets/image/迪迦-强力.jpg"]],
				["迪迦-空中", ["ext:奥特之星/assets/image/迪迦-空中.jpg"]],
			];
			lib.characterSubstitute["戴拿"] = [
				["戴拿-闪亮", ["ext:奥特之星/assets/image/戴拿-闪亮.jpg"]],
				["戴拿-奇迹", ["ext:奥特之星/assets/image/戴拿-奇迹.jpg"]],
				["戴拿-强壮", ["ext:奥特之星/assets/image/戴拿-强壮.jpg"]],
			];
			lib.characterSubstitute["杰斯提斯"] = [["杰斯提斯-粉碎", ["ext:奥特之星/assets/image/杰斯提斯-粉碎.jpg"]]];
			lib.characterSubstitute["黄泉"] = [["黄泉-啼泽", ["ext:奥特之星/assets/image/黄泉-啼泽.jpg"]]];

			lib.characterReplace = lib.characterReplace || {};
			lib.characterReplace["迪迦"] = ["迪迦", "闪耀迪迦", "黑暗迪迦"];
			lib.characterReplace["芙宁娜"] = ["芙宁娜", "芙宁娜芙卡洛斯"];
			lib.characterReplace["盖亚"] = ["盖亚", "至高盖亚"];
			lib.characterReplace["高斯"] = ["月神高斯", "日冕高斯", "宇宙日冕高斯", "日蚀高斯", "未来高斯"];

			lib.character["死龙"] = ["none", "shen", 34, ["slyanxi", "slyinbi", "slhuiyi"], ["ext:奥特之星/assets/image/死龙.jpg"]];
			lib.character["死龙"].isHiddenBoss = true;
			lib.character["死龙"].isAiForbidden = true;
			lib.translate["死龙"] = "死龙";

			lib.namePrefix = lib.namePrefix || new Map();
			lib.namePrefix.set("闪耀", { color: "#ffd700", nature: "glodenmm" });
			lib.namePrefix.set("黑暗", { color: "#000000", nature: "blackmm" });
			lib.namePrefix.set("至高", { color: "#FF0000", nature: "redmm" });
			lib.namePrefix.set("月神", { color: "#4895FF" });
			lib.namePrefix.set("日蚀", { color: "#F3B544" });
			lib.namePrefix.set("日冕", { color: "#FF633F" });
			lib.namePrefix.set("宇宙日冕", { color: "#A276E8" });
			lib.namePrefix.set("未来", { color: "#27E6D2" });
			lib.namePrefix.set("凤凰", { color: "#FF8A45" });
			lib.namePrefix.set("无限", { color: "#E8F0F8" });

			if (!document.getElementById("wm-ranhui-back-style")) {
				const style = document.createElement("style");
				style.id = "wm-ranhui-back-style";
				style.textContent = `
					.card.button.blank[data-wm-ranhui-back]::after {
						content: "燃毁";
						position: absolute;
						inset: 0;
						width: 100%;
						height: 100%;
						box-sizing: border-box;
						margin: 0;
						padding: 0 5px 5px;
						z-index: 5;
						display: flex !important;
						align-items: flex-end;
						justify-content: flex-start;
						opacity: 1 !important;
						color: #fff;
						font-size: 14px;
						line-height: 1.2;
						text-shadow: 0 0 2px #ff7800, 0 0 3px #ff7800, 0 0 1px #000;
						pointer-events: none;
					}
					.card.button.blank[data-wm-ranhui-back]:not(.selected)::after {
						box-shadow: none;
					}
					:root:has(#arena.decadeUI) .card.button.blank[data-wm-ranhui-back]::after {
						inset: calc(50% - 16px) 4px auto;
						width: auto;
						height: auto;
						box-sizing: content-box;
						padding: 0;
						z-index: 2;
						display: block !important;
						font-size: 20px;
						font-family: yuanli;
						line-height: 24px;
						color: #fffff0;
						text-align: center;
						text-shadow: none;
						white-space: normal;
						background-image: url("${lib.assetURL}extension/十周年UI/image/ui/card-base/cardBaseMap.png") !important;
						background-size: cover;
						border: 1px solid black;
						border-radius: 2px;
						box-shadow: none;
					}
					:root:has(#arena.decadeUI) .card.button.blank[data-wm-ranhui-back][data-low="1"]::after {
						top: calc(70% - 16px);
					}
				`;
				document.head.appendChild(style);
			}
			const blankPreset = ui.create.buttonPresets?.blank;
			if (typeof blankPreset === "function" && !blankPreset._wmRanhuiTag) {
				const wrappedBlank = function (item, ...args) {
					const button = blankPreset.call(this, item, ...args);
					if (button?.classList?.contains("blank")) {
						if (item?.gaintag?.some(tag => tag.startsWith("wxmbysranhui_tag_"))) button.dataset.wmRanhuiBack = "";
						else delete button.dataset.wmRanhuiBack;
					}
					return button;
				};
				wrappedBlank._wmRanhuiTag = true;
				ui.create.buttonPresets.blank = wrappedBlank;
			}

			registerAllEquipment();

			// 肉鸽模式注册失败不应连带影响角色包与其余扩展功能，故单独兜住
			try {
				registerRogueMode();
			} catch (e) {
				console.error("[奥特之星] 肉鸽模式注册失败", e);
			}
}
