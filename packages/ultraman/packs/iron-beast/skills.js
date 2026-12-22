import { lib, game, ui, get, ai, _status } from "../../../../../../noname.js";

// 「陆游牌」清单：storage.gozkluyou_buff = [{ id: 牌的 cardid, since: 获得时的 game.phaseNumber }]。
// 只存纯数据（联机同步 storage 时不带牌对象）；牌用 cardid 对应，而不依赖 gaintag——
// 使用牌时牌已离开手牌，标记会被引擎清掉，useCard1 里查不到
const buffList = player => player.storage.gozkluyou_buff ?? [];
const inBuff = (player, card) => Boolean(card?.cardid) && buffList(player).some(item => item.id === card.cardid);

export const skills = {
	// 陆游：准备阶段「亮底牌记牌名」+ 结束阶段「观顶牌取同名牌并造成伤害」。
	// 主技能只承载「已记录牌名」的标记显示，两段效果拆成 group 子技能（触发时机不同）
	gozkluyou: {
		// buff 不进 group：它只在获得牌后才按需挂上
		group: ["gozkluyou_record", "gozkluyou_gain"],
		marktext: "游",
		// 失去陆游（换将、被断肠等）时，一并收掉 buff 与已记录的牌名
		onremove(player) {
			player.removeSkill("gozkluyou_buff");
			delete player.storage.gozkluyou;
			player.unmarkSkill("gozkluyou");
		},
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
				check: () => true,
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
				check: () => true,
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
					// 每一批牌各自记录获得时间，到期互不影响（后一批不会把前一批的期限顺延）
					player.storage.gozkluyou_buff = [...buffList(player), ...gains.map(card => ({ id: card.cardid, since: game.phaseNumber }))];
					player.addSkill("gozkluyou_buff");
					player.markSkill("gozkluyou_buff");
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
			// 获得的牌在「自己的下个回合结束」前无法被响应
			buff: {
				charlotte: true,
				forced: true,
				popup: false,
				trigger: { player: ["useCard1", "loseAfter", "phaseEnd"] },
				mark: true,
				marktext: "裂",
				intro: {
					name: "陆游·裂",
					content: "使用通过【陆游】获得的牌无法被响应，直到你下个回合结束",
				},
				// 技能被移除（到期、失去陆游）时，清掉剩余的清单与牌上的标记
				onremove(player) {
					const cards = player.getCards("hej", card => card.hasGaintag("gozkluyou"));
					if (cards.length) player.removeGaintag("gozkluyou", cards);
					delete player.storage.gozkluyou_buff;
				},
				mod: {
					// 同名牌里优先打出无法被响应的陆游牌（做法同芙宁娜芙卡洛斯的颂诗牌）
					aiOrder(player, card, num) {
						if (num <= 0) return;
						if (inBuff(player, card) || card.cards?.some(cx => inBuff(player, cx))) return num + 1.5;
					},
				},
				filter(event, player, name) {
					if (name === "phaseEnd") {
						return buffList(player).some(item => item.since < game.phaseNumber);
					}
					if (!event.cards?.some(card => inBuff(player, card))) return false;
					if (name === "useCard1") return true;
					// 离手但不是「使用」的牌（弃置、被拿走、打出响应……）不再享受效果；
					// 打出响应的 lose 也带 type: "use"，所以只能看有没有 useCard 父事件，由 useCard1 处理真正的使用
					return !event.getParent("useCard");
				},
				async content(event, trigger, player) {
					const list = buffList(player);
					if (event.triggername === "phaseEnd") {
						// 只收「获得时间早于当前回合」的批次：在自己回合里新获得的牌，要到下个回合结束才失效
						const expired = list.filter(item => item.since < game.phaseNumber);
						const rest = list.filter(item => !expired.includes(item));
						const cards = player.getCards("hej", card => expired.some(item => item.id === card.cardid));
						if (cards.length) player.removeGaintag("gozkluyou", cards);
						if (!rest.length) {
							player.removeSkill("gozkluyou_buff");
							return;
						}
						player.storage.gozkluyou_buff = rest;
						player.markSkill("gozkluyou_buff");
						return;
					}
					if (event.triggername === "useCard1") {
						trigger.directHit.addArray(game.players);
						game.log(trigger.card, "不可被响应");
					}
					const rest = list.filter(item => !trigger.cards.some(card => card.cardid === item.id));
					if (!rest.length) {
						player.removeSkill("gozkluyou_buff");
						return;
					}
					player.storage.gozkluyou_buff = rest;
					player.markSkill("gozkluyou_buff");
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
