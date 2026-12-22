import { lib, game, ui, get, ai, _status } from "../../../../../../noname.js";

export const skills = {
	gozkluyou: {
		group: ["gozkluyou_record", "gozkluyou_gain"],
		getBuffList(player) {
			return player.storage.gozkluyou_buff ?? [];
		},
		inBuff(player, card) {
			return Boolean(card?.cardid) && lib.skill.gozkluyou.getBuffList(player).some(item => item.id === card.cardid);
		},
		marktext: "游",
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
			record: {
				trigger: { global: "phaseZhunbeiBegin" },
				prompt2: "亮出牌堆底的两张牌并记录其中一张牌的牌名（均已记录则摸一张牌）",
				check: () => true,
				async content(event, trigger, player) {
					const cards = get.bottomCards(2, true);
					if (!cards.length) return;
					await player.showCards(cards, `${get.translation(player)}发动了【陆游】，亮出牌堆底的两张牌`, true);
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
						const matches = cards.filter(c => c.name === name);
						if (!matches.length) continue;
						if (matches.length === 1) {
							gains.push(matches[0]);
							continue;
						}
						const result = await player
							.chooseButton([`陆游：选择获得一张【${get.translation(name)}】`, matches], true)
							.set("ai", button => get.value(button.link))
							.forResult();
						gains.push(result?.links?.[0] ?? matches[0]);
					}
					if (!gains.length) return;
					player.unmarkAuto("gozkluyou", gains.map(card => card.name));
					game.playSkillBgm("guaishou");
					await player.gain(gains, "gain2").set("gaintag", ["gozkluyou"]);
					player.storage.gozkluyou_buff = [...lib.skill.gozkluyou.getBuffList(player), ...gains.map(card => ({ id: card.cardid, since: game.phaseNumber }))];
					player.addSkill("gozkluyou_buff");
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
			buff: {
				charlotte: true,
				forced: true,
				popup: false,
				trigger: { player: ["useCard1", "respond", "loseAfter", "phaseEnd"] },
				onremove(player) {
					const cards = player.getCards("hej", card => card.hasGaintag("gozkluyou"));
					if (cards.length) player.removeGaintag("gozkluyou", cards);
					delete player.storage.gozkluyou_buff;
				},
				mod: {
					aiOrder(player, card, num) {
						if (num <= 0) return;
						if (lib.skill.gozkluyou.inBuff(player, card) || card.cards?.some(cx => lib.skill.gozkluyou.inBuff(player, cx))) return num + 1.5;
					},
				},
				filter(event, player, name) {
					if (name === "phaseEnd") {
						return lib.skill.gozkluyou.getBuffList(player).some(item => item.since < game.phaseNumber);
					}
					if (!event.cards?.some(card => lib.skill.gozkluyou.inBuff(player, card))) return false;
					if (name === "useCard1" || name === "respond") return true;
					return event.type !== "use";
				},
				async content(event, trigger, player) {
					const list = lib.skill.gozkluyou.getBuffList(player);
					if (event.triggername === "phaseEnd") {
						const expired = list.filter(item => item.since < game.phaseNumber);
						const rest = list.filter(item => !expired.includes(item));
						const cards = player.getCards("hej", card => expired.some(item => item.id === card.cardid));
						if (cards.length) player.removeGaintag("gozkluyou", cards);
						if (!rest.length) {
							player.removeSkill("gozkluyou_buff");
							return;
						}
						player.storage.gozkluyou_buff = rest;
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
				},
			},
		},
		getRecordWeight(name, player) {
			const pile = Array.from(ui.cardPile.childNodes);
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
