import { lib, game, get } from "../../../../../noname.js";
import { packages } from "../../core/loader.js";
import { describeStatEffects } from "./stats.js";
import { describeCurioEffects } from "../curioManager.js";
const packSkill = {};
const packSkillTranslate = {};
for (const pkg of packages) {
	Object.assign(packSkill, pkg.skills ?? {});
	Object.assign(packSkillTranslate, pkg.skillTranslate ?? {});
}
const NON_SELLABLE = new Set(["slcontrol", "aohonghei", "xykapoai"]);
export const pool = Object.keys(packSkill)
	.filter(id => !NON_SELLABLE.has(id))
	.map(id => ({ id, price: 100 }));
export const skill = {
	...packSkill,
};
export const translate = {
	...packSkillTranslate,
};
export const COPY_MARK_SKILL = "rogue_copy";
export const helpers = {
	rogue_copy: {
		charlotte: true,
		forced: true,
		mark: true,
		marktext: "复制技能",
		nopop: true,
		popup: false,
		intro: {
			name: "复制技能",
			nocount: true,
			mark(uiintro, storage) {
				void uiintro;
				const lines = (Array.isArray(storage) ? storage : []).map(id => {
					const full = typeof lib.translate[id] === "string" ? lib.translate[id] : "";
					return (full.split("<hr>")[0] || "").trim() || id;
				});
				return `<div class="text">${lines.length ? lines.join("<br>") : "无复制技能"}</div>`;
			},
		},
	},
	rogue_stat: {
		charlotte: true,
		silent: true,
		trigger: { player: "phaseDrawBegin2", source: "damageBegin1" },
		mod: {
			maxHandcard(player, num) {
				return num + (player.storage.rogue_stat?.handLimit || 0);
			},
			cardUsable(card, player, num) {
				if (card.name == "sha") {
					return num + (player.storage.rogue_stat?.shaLimit || 0);
				}
			},
		},
		forced: true,
		mark: true,
		marktext: "强化",
		nopop: true,
		popup: false,
		intro: {
			name: "属性强化",
			nocount: true,
			mark(uiintro, storage) {
				const lines = describeStatEffects(storage);
				return `<div class="text">${lines.length ? lines.join("<br>") : "未强化"}</div>`;
			},
		},
		filter(event, player, triggername) {
			const storage = player.storage.rogue_stat ?? {};
			if (triggername === "phaseDrawBegin2") {
				return !event.numFixed && (storage.extraDraw || 0) > 0;
			}
			if (triggername === "damageBegin1") {
				return !event.numFixed && (storage.damageChance || 0) > 0;
			}
			return false;
		},
		content(event, trigger, player) {
			const storage = player.storage.rogue_stat ?? {};
			if (event.triggername === "phaseDrawBegin2") {
				trigger.num += storage.extraDraw || 0;
			} else if (event.triggername === "damageBegin1") {
				if (Math.random() * 100 < Math.max(0, Math.min(100, storage.damageChance || 0))) {
					trigger.num += 1;
				}
			}
		},
	},
	rogue_curio: {
		charlotte: true,
		silent: true,
		trigger: {
			player: ["phaseBegin", "phaseZhunbeiBegin", "dying", "phaseEnd", "damageEnd", "useCard"],
			source: ["damageBegin1", "damage", "die"],
			global: "roundEnd",
		},
		ai: {
			norespond: true,
			playernowuxie: true,
			skillTagFilter(player, tag) {
				if (tag === "norespond" || tag === "playernowuxie") {
					const storage = player.storage?.rogue_curio ?? {};
					return ((storage.unrespondable || 0) > 0 && (!((storage.unrespondableLowHp || 0) > 0) || player.hp < Math.ceil(player.maxHp / 2)));
				}
				return false;
			},
		},
		group: "rogue_barrier",
		forced: true,
		mark: true,
		marktext: "奇物",
		nopop: true,
		popup: false,
		intro: {
			name: "奇物",
			nocount: true,
			mark(uiintro, storage) {
				const lines = describeCurioEffects(storage);
				return `<div class="text">${lines.length ? lines.join("<br>") : "无战斗效果"}</div>`;
			},
		},
		filter(event, player, triggername) {
			const storage = player.storage.rogue_curio ?? {};
			if (triggername === "phaseBegin") {
				return (!player.storage.rogue_curio_watch && game.phaseNumber <= 1 && (storage.extraPhase || 0) > 0)
					|| ((storage.hurtDamageNextTurn || 0) > 0 && player.rogueCurioCounterPending === true);
			}
			if (triggername === "phaseZhunbeiBegin") {
				return (storage.prepareDraw || 0) > 0;
			}
			if (triggername === "dying") {
				const beltReady = (storage.dyingSave || 0) > 0 && !player.storage.rogue_curio_belt;
				const echoReady = (storage.dyingRecallChance || 0) > 0;
				return player.hp < 1 && (beltReady || echoReady);
			}
			if (triggername === "useCard") {
				return (storage.suitCycleRefresh || 0) > 0 || (storage.dyingRecallChance || 0) > 0 || ((storage.unrespondable || 0) > 0 && (!((storage.unrespondableLowHp || 0) > 0) || player.hp < Math.ceil(player.maxHp / 2)));
			}
			if (triggername === "die") {
				return event.player !== player && (storage.killGainMaxHp || 0) > 0;
			}
			if (triggername === "roundEnd") {
				return player.isAlive() && player.hp < player.maxHp && (storage.roundHeal || 0) > 0;
			}
			if (triggername === "phaseEnd") {
				return player.isAlive() && player.hp < player.maxHp && (storage.turnHeal || 0) > 0;
			}
			if (triggername === "damageEnd") {
				return event.num > 0
					&& (storage.hurtDamageNext || 0) + (storage.hurtDamageNextTurn || 0) + (storage.hurtDamageGame || 0) > 0;
			}
			if (triggername === "damage") {
				if (!(event.num > 0 && (storage.firstDamageBonus || 0) > 0)) return false;
				const found = event && typeof event.getParent === "function" ? event.getParent("phase") : null;
				const phase = found && found.name === "phase" ? found : null;
				return !(player.rogueCurioRagePhase && phase && player.rogueCurioRagePhase === phase);
			}
			if (triggername === "damageBegin1") {
				if (event.numFixed) return false;
				const found = event && typeof event.getParent === "function" ? event.getParent("phase") : null;
				const phase = found && found.name === "phase" ? found : null;
				let bonus = 0;
				if ((storage.firstDamageBonus || 0) > 0 && player.rogueCurioRagePhase && phase && player.rogueCurioRagePhase === phase) {
					bonus += storage.firstDamageBonus;
				}
				if ((storage.hurtDamageGame || 0) > 0 && player.rogueCurioCounterGame) {
					bonus += storage.hurtDamageGame;
				}
				if ((storage.hurtDamageNextTurn || 0) > 0 && player.rogueCurioCounterPhase && phase && player.rogueCurioCounterPhase === phase) {
					bonus += storage.hurtDamageNextTurn;
				}
				if ((storage.hurtDamageNext || 0) > 0 && player.rogueCurioCounterNext) {
					bonus += storage.hurtDamageNext;
				}
				if ((storage.unrespondableCardDamage || 0) > 0 && !!event.card && ((storage.unrespondable || 0) > 0 && (!((storage.unrespondableLowHp || 0) > 0) || player.hp < Math.ceil(player.maxHp / 2)))) {
					bonus += storage.unrespondableCardDamage;
				}
				return bonus > 0;
			}
			return false;
		},
		async content(event, trigger, player) {
			const storage = player.storage.rogue_curio ?? {};
			if (event.triggername === "phaseBegin") {
				if ((storage.hurtDamageNextTurn || 0) > 0 && player.rogueCurioCounterPending === true) {
					player.rogueCurioCounterPhase = trigger;
					player.rogueCurioCounterPending = false;
				}
				if (!player.storage.rogue_curio_watch && game.phaseNumber <= 1 && (storage.extraPhase || 0) > 0) {
					player.storage.rogue_curio_watch = true;
					for (let i = 0; i < (storage.extraPhase || 0); i++) {
						trigger.phaseList.splice(trigger.num, 0, "phaseUse|rogue_curio");
					}
				}
			} else if (event.triggername === "phaseZhunbeiBegin") {
				await player.draw(storage.prepareDraw || 0);
			} else if (event.triggername === "dying") {
				if ((storage.dyingSave || 0) > 0 && !player.storage.rogue_curio_belt) {
					player.storage.rogue_curio_belt = true;
					const ratio = storage.dyingRecoverToRatio || 0;
					await player.recoverTo(ratio > 0 ? Math.ceil(player.maxHp * ratio) : 1);
				}
				const chance = storage.dyingRecallChance || 0;
				if (chance > 0 && (chance >= 1 || Math.random() < chance)) {
					const cards = (player.rogueCurioUsedCards ?? []).filter(card => get.position(card, true) === "d");
					if (cards.length) {
						await player.gain(cards, "gain2");
					}
				}
			} else if (event.triggername === "useCard") {
				if (((storage.unrespondable || 0) > 0 && (!((storage.unrespondableLowHp || 0) > 0) || player.hp < Math.ceil(player.maxHp / 2)))) {
					for (const current of game.players.concat(game.dead)) {
						if (!trigger.directHit.includes(current)) trigger.directHit.push(current);
					}
				}
				if ((storage.dyingRecallChance || 0) > 0) {
					const used = trigger.card?.isCard && trigger.cards?.length === 1 ? trigger.cards[0] : trigger.card;
					if (get.itemtype(used) === "card") {
						const ledger = player.rogueCurioUsedCards ?? (player.rogueCurioUsedCards = []);
						if (!ledger.includes(used)) ledger.push(used);
					}
				}
				if ((storage.suitCycleRefresh || 0) > 0) {
					const suit = get.suit(trigger.card, player);
					const type = get.type2(trigger.card, player);
					const recent = [...(player.storage.rogue_curio_cycle ?? []), [suit, type]].slice(-4);
					player.storage.rogue_curio_cycle = recent;
					const symbols = { heart: "♥", diamond: "♦", spade: "♠", club: "♣" };
					const types = { basic: "基", trick: "锦", equip: "装" };
					player.addTip?.("rogue_curio_cycle", "四象 " + recent.map(([s, t]) => (symbols[s] ?? "?") + (types[t] ?? "?")).join(" "));
					if (recent.map(([s]) => s).join(",") === "heart,diamond,spade,club" &&
						["basic,basic,trick,equip", "basic,trick,trick,equip", "basic,trick,equip,equip"].includes(recent.map(([, t]) => t).join(","))) {
						const owned = new Set(game.expandSkills(player.getSkills("invisible", false, false)));
						const roots = player.getStockSkills(true, true, true).filter(id => owned.has(id));
						const skills = game.expandSkills(roots).filter(id => owned.has(id));
						const refreshed = [];
						for (const id of skills) {
							const info = lib.skill[id];
							if (!info) continue;
							let changed = false;
							if (info.usable !== undefined) {
								for (const key of ["skill", "triggerSkill"]) {
									const stat = player.getStat(key);
									if ((stat?.[id] ?? 0) > 0) {
										delete stat[id];
										changed = true;
									}
								}
							}
							if (info.round && Number.isFinite(player.storage[id + "_roundcount"])) {
								delete player.storage[id + "_roundcount"];
								player.unmarkSkill(id + "_roundcount");
								changed = true;
							}
							if ((info.limited || info.juexingji) && player.awakenedSkills.includes(id)) {
								player.restoreSkill(id);
								changed = true;
							}
							if (changed) refreshed.push(id);
						}
						game.log(player, "触发了", "#g【四象轮转】");
						if (refreshed.length) game.log(player, "刷新了", "#g" + refreshed.map(id => `【${get.translation(id)}】`).join("、"), "的使用次数");
					}
				}
			} else if (event.triggername === "die") {
				const gain = storage.killGainMaxHp || 0;
				if (gain > 0) {
					await player.gainMaxHp(gain);
				}
				if ((storage.killHealToMax || 0) > 0) {
					await player.recoverTo(player.maxHp);
				} else if ((storage.killHeal || 0) > 0) {
					await player.recover(storage.killHeal);
				}
				if ((storage.killDrawMaxHp || 0) > 0) {
					await player.draw(player.maxHp);
				} else if ((storage.killDrawToMaxHp || 0) > 0) {
					const gap = player.maxHp - player.countCards("h");
					if (gap > 0) {
						await player.draw(gap);
					}
				}
			} else if (event.triggername === "roundEnd") {
				await player.recover(storage.roundHeal || 0);
			} else if (event.triggername === "phaseEnd") {
				await player.recover(storage.turnHeal || 0);
			} else if (event.triggername === "damageEnd") {
				if ((storage.hurtDamageNext || 0) > 0) {
					player.rogueCurioCounterNext = true;
				}
				if ((storage.hurtDamageNextTurn || 0) > 0) {
					player.rogueCurioCounterPending = true;
				}
				if ((storage.hurtDamageGame || 0) > 0) {
					player.rogueCurioCounterGame = true;
				}
			} else if (event.triggername === "damage") {
				const found = trigger && typeof trigger.getParent === "function" ? trigger.getParent("phase") : null;
				player.rogueCurioRagePhase = found && found.name === "phase" ? found : null;
			} else if (event.triggername === "damageBegin1") {
				const found = trigger && typeof trigger.getParent === "function" ? trigger.getParent("phase") : null;
				const phase = found && found.name === "phase" ? found : null;
				let bonus = 0;
				if ((storage.firstDamageBonus || 0) > 0 && player.rogueCurioRagePhase && phase && player.rogueCurioRagePhase === phase) {
					bonus += storage.firstDamageBonus;
				}
				if ((storage.hurtDamageGame || 0) > 0 && player.rogueCurioCounterGame) {
					bonus += storage.hurtDamageGame;
				}
				if ((storage.hurtDamageNextTurn || 0) > 0 && player.rogueCurioCounterPhase && phase && player.rogueCurioCounterPhase === phase) {
					bonus += storage.hurtDamageNextTurn;
				}
				if ((storage.hurtDamageNext || 0) > 0 && player.rogueCurioCounterNext) {
					bonus += storage.hurtDamageNext;
				}
				if ((storage.unrespondableCardDamage || 0) > 0 && !!trigger.card && ((storage.unrespondable || 0) > 0 && (!((storage.unrespondableLowHp || 0) > 0) || player.hp < Math.ceil(player.maxHp / 2)))) {
					bonus += storage.unrespondableCardDamage;
				}
				if (bonus > 0) {
					trigger.num += bonus;
					if ((storage.hurtDamageNext || 0) > 0 && player.rogueCurioCounterNext) {
						player.rogueCurioCounterNext = false;
					}
				}
			}
		},
	},
	rogue_barrier: {
		trigger: { player: "damageBegin4" },
		lastDo: true,
		charlotte: true,
		forced: true,
		popup: false,
		nopop: true,
		filter(event, player, triggername) {
			if (triggername !== "damageBegin4") {
				return false;
			}
			const storage = player.storage.rogue_curio ?? {};
			const reduce = storage.highDamageReduce || 0;
			const min = Number.isFinite(storage.highDamageMin) ? storage.highDamageMin : 2;
			return reduce > 0 && !event.numFixed && event.num >= min;
		},
		async content(event, trigger, player) {
			const storage = player.storage.rogue_curio ?? {};
			const reduce = Math.max(0, storage.highDamageReduce || 0);
			const draw = Math.max(0, storage.highDamageDraw || 0);
			const min = Number.isFinite(storage.highDamageMin) ? storage.highDamageMin : 2;
			if (reduce > 0 && !trigger.numFixed && trigger.num >= min) {
				trigger.num = Math.max(0, trigger.num - reduce);
				if (draw > 0) {
					await player.draw(draw);
				}
			}
		},
	},
};
export const helperTranslate = {
	rogue_stat: "属性强化",
	rogue_curio: "奇物",
	rogue_copy: "复制技能",
	rogue_copy_info: "Boss 从另外两名角色抄来的技能，点徽记查看。",
	rogue_barrier: "星穹壁垒",
};
