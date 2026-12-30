import { lib, game, get, _status } from "../../../../../noname.js";
export function registerEquipmentSkills() {
	lib.skill.atpf_skill = {
		equipSkill: true,
		trigger: { player: ["chooseToRespondBegin", "chooseToUseBegin"] },
		filter(event, player) {
			if (event.responded || event.atpf_skill || player === _status.currentPhase) return false;
			let cloak;
			for (let i = 1; i <= 6; i++) {
				cloak = player.getEquip("atpf" + i);
				if (cloak) break;
			}
			if (!cloak) return false;
			return ["sha", "shan"].filter(name => {
				const card = { name, isCard: true };
				if (!event.filterCard?.(card, player, event)) return false;
				return event.name !== "chooseToRespond" || lib.filter.cardRespondable?.(card, player, event) !== false;
			}).length > 0;
		},
		check(event, player) {
			if (!event.ai) return true;
			const tmp = _status.event;
			_status.event = event;
			try {
				const choices = ["sha", "shan"].filter(name => {
					const card = { name, isCard: true };
					if (!event.filterCard?.(card, player, event)) return false;
					return event.name !== "chooseToRespond" || lib.filter.cardRespondable?.(card, player, event) !== false;
				});
				return choices.some(name => event.ai({ name, isCard: true }, player, event) > 0);
			} finally {
				_status.event = tmp;
			}
		},
		async content(event, trigger, player) {
			let cloak;
			for (let i = 1; i <= 6; i++) {
				cloak = player.getEquip("atpf" + i);
				if (cloak) break;
			}
			if (!cloak) return;
			const choices = ["sha", "shan"].filter(name => {
				const card = { name, isCard: true };
				if (!trigger.filterCard?.(card, player, trigger)) return false;
				return trigger.name !== "chooseToRespond" || lib.filter.cardRespondable?.(card, player, trigger) !== false;
			});
			if (!choices.length) return;
			let name = choices[0];
			if (choices.length > 1) {
				const list = choices.map(id => ["基本", "", id]);
				const result = await player.chooseButton(["奥特披风：选择要判定使用的牌", [list, "vcard"]], true).forResult();
				name = result.links?.[0]?.[2];
				if (!choices.includes(name)) return;
			}
			trigger.atpf_skill = true;
			const suit = get.suit(cloak);
			const judge = player.judge(card => get.suit(card) !== suit ? 1.5 : -0.5);
			judge.judge2 = result => result.bool;
			const result = await judge.forResult();
			if (!(result?.judge > 0)) return;
			if (trigger.name === "chooseToUse" && name === "sha") {
				trigger.untrigger("currentOnly");
				trigger.set("_backupevent", "atpf_skill_sha");
				trigger.backup("atpf_skill_sha");
				return;
			}
			trigger.untrigger();
			trigger.set("responded", true);
			trigger.result = { bool: true, card: { name, isCard: true } };
		},
		ai: {
			respondShan: true,
			respondSha: true,
			freeShan: true,
			freeSha: true,
		},
	};
	lib.skill.atpf_skill_sha = {
		viewAs: { name: "sha", isCard: true },
		filterCard: () => false,
		selectCard: -1,
		log: false,
	};
	lib.skill.sgb_skill = {
		equipSkill: true,
		trigger: { player: "useCardToPlayered" },
		filter(event, player) {
			if (!event.isFirstTarget || (event.card.storage && event.card.storage.sgb_skill)) return false;
			const type = get.type(event.card);
			if (type !== "trick") return false;
			if (get.tag(event.card, "damage")) return false;
			return true;
		},
		check(event, player) {
			return !get.tag(event.card, "norepeat");
		},
		prompt2(event, player) {
			return "令【" + get.translation(event.card) + "】额外结算一次";
		},
		async content(event, trigger, player) {
			trigger.getParent().effectCount += 1;
		},
	};
	lib.skill.hasgb_skill = {
		equipSkill: true,
		trigger: { player: "damageEnd" },
		filter(event, player) {
			return player.countCards("he") >= 2 && !player.hasSkill("hasgb_skill_used");
		},
		check(event, player) {
			return player.countCards("he") >= 2;
		},
		prompt2(event, player) {
			return "是否发动【黑暗神光棒】弃置两张牌并回复一点体力";
		},
		async content(event, trigger, player) {
			const result = await player.chooseToDiscard("he", 2, true, "黑暗神光棒：弃置两张牌，回复一点体力").set("ai", card => 5 - get.value(card)).forResult();
			if (result.bool) {
				await player.recover(1);
				player.addTempSkill("hasgb_skill_used", "phaseAfter");
			}
		},
	};
	lib.skill.atyl_skill = {
		equipSkill: true,
		trigger: { global: "judgeFixing" },
		filter(event, player) {
			return !!event.result;
		},
		check(event, player) {
			const target = event.player;
			const card = event.card;
			if (card && get.type(card) === "delay") {
				if (get.attitude(player, target) > 0) return true;
			}
			const parent = event.getParent(1, true);
			return !!parent?.player && parent.player !== target && parent.name !== "useCard";
		},
		prompt2(event, player) {
			return "是否发动【奥特哑铃】终止此次判定";
		},
		async content(event, trigger, player) {
			const evt = trigger.getParent(1, true);
			if (!evt) return;
			evt.finish();
			evt._triggered = null;
			if (evt.name.startsWith("pre_")) {
				const evtx = evt.getParent(1, true);
				if (evtx) {
					evtx.finish();
					evtx._triggered = null;
				}
			}
			const nexts = trigger.next.slice();
			for (let i = nexts.length - 1; i >= 0; i--) {
				if (nexts[i].name === "judgeCallback") {
					trigger.next.remove(nexts[i]);
				}
			}
		},
	};
	lib.translate.atpf_skill = "奥特披风";
	lib.translate.sgb_skill = "神光棒";
	lib.translate.hasgb_skill = "黑暗神光棒";
	lib.translate.atyl_skill = "奥特哑铃";
}
