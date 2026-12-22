import { lib, game, ui, get, ai, _status } from "../../../../../../noname.js";

export const skills = {
	// 陆游：准备阶段「亮底牌记牌名」+ 结束阶段「观顶牌取同名牌并造成伤害」。
	// 主技能只承载「已记录牌名」的标记显示，两段效果拆成 group 子技能（触发时机不同）
	gozkluyou: {
		// buff 不进 group：它只在获得牌后才按需挂上
		group: ["gozkluyou_record", "gozkluyou_gain"],
		marktext: "游",
		intro: {
			name: "陆游",
			content(storage) {
				const names = Array.isArray(storage) ? storage : [];
				return names.length ? "已记录牌名：" + names.map(name => get.translation(name)).join("、") : "尚未记录牌名";
			},
		},
		subSkill: {
			// 任意角色准备阶段开始：亮出牌堆底两张牌，记录其中一张的牌名；若两张的牌名均已记录则摸一张牌
			record: {
				trigger: { global: "phaseZhunbeiBegin" },
				prompt2: "亮出牌堆底的两张牌并记录其中一张牌的牌名（均已记录则摸一张牌）",
				async content(event, trigger, player) {
					const cards = get.bottomCards(2, true);
					if (!cards.length) return;
					await player.showCards(cards, `${get.translation(player)}发动了【陆游】，亮出牌堆底的两张牌`);
					const recorded = player.getStorage("gozkluyou");
					const options = [];
					for (const card of cards) {
						if (!recorded.includes(card.name) && !options.some(item => item.name === card.name)) options.push(card);
					}
					if (!options.length) {
						await player.draw();
						return;
					}
					let name = options[0].name;
					if (options.length > 1) {
						const result = await player
							.chooseButton(["陆游：记录其中一张牌的牌名", options], true)
							.set("ai", button => lib.skill.gozkluyou.getRecordWeight(button.link.name, get.player()))
							.forResult();
						if (result?.links?.length) name = result.links[0].name;
					}
					player.markAuto("gozkluyou", [name]);
					game.log(player, "记录了牌名", "#g【" + get.translation(name) + "】");
				},
			},
			// 任意角色结束阶段结束：观看牌堆顶 X 张牌；与已记录牌名相同的牌，移除记录、获得之，并各造成一点伤害
			gain: {
				trigger: { global: "phaseJieshuEnd" },
				prompt2: "观看牌堆顶的X张牌（X为场上存活角色数，且至少为3），获得其中与已记录牌名相同的牌并对其他角色造成伤害",
				filter(event, player) {
					return player.getStorage("gozkluyou").length > 0;
				},
				async content(event, trigger, player) {
					const num = Math.max(3, game.countPlayer());
					const cards = get.cards(num, true);
					if (!cards.length) return;
					await player.viewCards(`陆游：观看牌堆顶的${num}张牌`, cards);
					const gains = [];
					for (const name of player.getStorage("gozkluyou").slice()) {
						const card = cards.find(c => c.name === name);
						if (card) gains.push(card);
					}
					if (!gains.length) return;
					player.unmarkAuto("gozkluyou", gains.map(card => card.name));
					game.playSkillBgm("guaishou");
					await player.gain(gains, "gain2").set("gaintag", ["gozkluyou"]);
					// 直到自己下个回合结束，这些牌无法被响应（见 gozkluyou_buff）
					player.storage.gozkluyou_buff = [...(player.storage.gozkluyou_buff ?? []), ...gains];
					player.storage.gozkluyou_since = game.phaseNumber;
					player.addSkill("gozkluyou_buff");
					// 一次获得几张牌，就能造成几次一点伤害（每次可选不同目标）
					for (let i = 0; i < gains.length; i++) {
						if (!player.isIn() || !game.hasPlayer(current => current !== player)) break;
						const result = await player
							.chooseTarget(`陆游：对一名其他角色造成1点伤害（${i + 1}/${gains.length}）`, lib.filter.notMe, true)
							.set("ai", target => get.damageEffect(target, get.player(), get.player()))
							.forResult();
						if (!result?.bool || !result.targets?.length) continue;
						player.line(result.targets[0], "green");
						await result.targets[0].damage(1, player);
					}
				},
			},
			// 获得的牌在「自己的下个回合结束」前无法被响应。
			// 牌离开手牌时标记会被引擎清掉，且 useCard1 时牌已离开手牌，所以用牌对象清单记录，而不依赖 gaintag
			buff: {
				charlotte: true,
				forced: true,
				silent: true,
				trigger: { player: ["useCard1", "loseAfter", "phaseEnd"] },
				mark: true,
				marktext: "裂",
				intro: {
					name: "陆游",
					content: "使用通过【陆游】获得的牌无法被响应，直到你下个回合结束",
				},
				mod: {
					// 同名牌里优先打出无法被响应的陆游牌（做法同芙宁娜芙卡洛斯的颂诗牌）
					aiOrder(player, card, num) {
						if (num <= 0) return;
						const list = player.storage.gozkluyou_buff ?? [];
						if (list.includes(card) || card.cards?.some(cx => list.includes(cx))) return num + 1.5;
					},
				},
				filter(event, player, name) {
					const list = player.storage.gozkluyou_buff ?? [];
					if (name === "phaseEnd") {
						return game.phaseNumber > (player.storage.gozkluyou_since ?? 0);
					}
					if (name === "useCard1") {
						return event.cards?.some(card => list.includes(card));
					}
					// 非使用方式离开手牌（弃置、被拿走等）的牌不再享受效果
					return event.type !== "use" && event.cards?.some(card => list.includes(card));
				},
				async content(event, trigger, player) {
					const list = player.storage.gozkluyou_buff ?? [];
					if (event.triggername === "phaseEnd") {
						player.removeGaintag("gozkluyou");
						delete player.storage.gozkluyou_buff;
						delete player.storage.gozkluyou_since;
						player.removeSkill("gozkluyou_buff");
						return;
					}
					if (event.triggername === "useCard1") {
						trigger.directHit.addArray(game.players);
						game.log(trigger.card, "不可被响应");
					}
					const gone = trigger.cards.filter(card => list.includes(card));
					player.storage.gozkluyou_buff = list.filter(card => !gone.includes(card));
				},
			},
		},
		// AI 记牌名的权重：预估「牌堆顶 X 张里能出现该牌名」的概率；装备牌优先级最低；
		// 手里已有该牌名的陆游牌时略微降权（同名牌一回合出不了几张，再多拿收益有限）
		getRecordWeight(name, player) {
			const pile = Array.from(ui.cardPile.childNodes);
			// 牌堆底的两张是刚亮出的，观看牌堆顶时基本碰不到，不计入样本
			const total = Math.max(1, pile.length - 2);
			const same = pile.slice(0, total).filter(card => card.name === name).length;
			const num = Math.max(3, game.countPlayer());
			const hit = 1 - Math.pow(1 - same / total, num);
			const held = player.getCards("h", card => card.name === name && card.hasGaintag("gozkluyou")).length;
			const tier = get.type(name) === "equip" ? 0 : 10;
			return tier + hit * (1 - 0.15 * Math.min(held, 4)) + Math.random() * 0.01;
		},
	},
};
