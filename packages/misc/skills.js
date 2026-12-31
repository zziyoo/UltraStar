import { lib, game, ui, get, ai, _status } from "../../../../noname.js";
export const skills = {
	mcpxingshang: {
		getLimit: 9,
		_aiEffect: null,
		evaluateOption(effect, target, player) {
			const previous = this._aiEffect;
			try {
				this._aiEffect = effect;
				return get.effect(target, "mcpxingshang_aiSkill", player, player);
			} finally {
				this._aiEffect = previous;
			}
		},
		optionAiResult(key, args) {
			const result = this._aiEffect?.ai?.result;
			const fn = result?.[key];
			return typeof fn === "function" ? fn(...args) ?? 0 : 0;
		},
		getList: [
			{
				cost: 2,
				prompt: () => "令一名角色复原武将牌",
				filter: () => game.hasPlayer(target => target.isLinked() || target.isTurnedOver()),
				filterTarget: (card, player, target) => target.isLinked() || target.isTurnedOver(),
				async content(player, target) {
					if (target.isLinked()) {
						await target.link(false);
					}
					if (target.isTurnedOver()) {
						await target.turnOver(false);
					}
				},
				ai: {
					result: {
						target(player, target) {
							let res = 0;
							if (target.isLinked()) {
								res = 0.3;
							}
							if (target.isTurnedOver()) {
								res += 3.5 * get.threaten(target, player);
							}
							return res;
						},
					},
				},
			},
			{
				cost: 2,
				prompt: () => "令一名角色摸" + get.cnNumber(Math.min(5, Math.max(2, game.dead.length))) + "张牌",
				filter: () => true,
				filterTarget: true,
				async content(player, target) {
					await target.draw(Math.min(5, Math.max(2, game.dead.length)));
				},
				ai: {
					result: {
						player(player, target) {
							return get.effect(target, { name: "draw" }, player, player) * Math.min(5, Math.max(2, game.dead.length));
						},
					},
				},
			},
			{
				cost: 5,
				prompt: () => "令一名体力上限小于10的角色回复1点体力，增加1点体力上限，随机恢复一个废除的装备栏",
				filter: () => game.hasPlayer(target => target.maxHp < 10),
				filterTarget: (card, player, target) => target.maxHp < 10,
				async content(player, target) {
					await target.recover();
					await target.gainMaxHp();
					let list = Array.from({ length: 13 }).map((_, i) => "equip" + parseFloat(i + 1));
					list = list.filter(i => target.hasDisabledSlot(i));
					if (list.length) {
						await target.enableEquip(list.randomGet());
					}
				},
				ai: {
					result: {
						target(player, target) {
							let res = 0.2;
							if (target.isHealthy()) {
								res += 0.4;
							}
							if (
								Array.from({ length: 5 })
									.map((_, i) => "equip" + parseFloat(i + 1))
									.some(i => target.hasDisabledSlot(i))
							) {
								res += 0.3;
							}
							return res + get.recoverEffect(target, target, target) / 16;
						},
					},
				},
			},
			{
				cost: 5,
				prompt: () => "获得一名已阵亡角色的武将牌上的所有技能，然后失去〖行殇〗〖放逐〗〖颂威〗",
				filter: () => game.dead.some(target => target.getStockSkills(true, true).some(i => get.info(i) && !get.info(i).charlotte)),
				filterTarget(card, player, target) {
					if (!target.isDead()) {
						return false;
					}
					return target.getStockSkills(true, true).some(i => get.info(i) && !get.info(i).charlotte);
				},
				deadTarget: true,
				async content(player, target) {
					await player.changeSkills(
						target.getStockSkills(true, true).filter(skill => get.info(skill) && !get.info(skill).charlotte),
						["mcpxingshang", "mcpfangzhu", "mcpsongwei"]
					);
				},
				ai: {
					result: {
						player(player, target) {
							return ["name", "name1", "name2"].reduce((sum, name) => {
								if (!target[name] || !lib.character[target[name]] || (name == "name1" && target.name1 == target.name)) {
									return sum;
								}
								return sum + get.rank(target[name], true);
							}, 0);
						},
					},
				},
			},
		],
		marktext: "颂",
		intro: {
			name: "颂",
			content: "mark",
		},
		enable: "phaseUse",
		filter(event, player) {
			return get.info("mcpxingshang").getList.some(effect => {
				return player.countMark("mcpxingshang") >= effect.cost && effect.filter(player);
			});
		},
		usable: 2,
		chooseButton: {
			dialog() {
				let dialog = ui.create.dialog("行殇：请选择一项", "hidden");
				const list = get.info("mcpxingshang").getList.slice();
				dialog.add([
					list.map(effect => {
						return [effect, "移去" + effect.cost + "个“颂”标记，" + effect.prompt()];
					}),
					"textbutton",
				]);
				return dialog;
			},
			filter(button, player) {
				const effect = button.link;
				return player.countMark("mcpxingshang") >= effect.cost && effect.filter(player);
			},
			check(button) {
				const player = get.event().player,
					effect = button.link;
				return Math.max(
					...game
						.filterPlayer(target => {
							const filterTarget = effect.filterTarget;
							if (!filterTarget) {
								return target == player;
							}
							if (typeof filterTarget == "function") {
								return filterTarget(null, player, target);
							}
							return true;
						})
						.map(target => {
							return skills.mcpxingshang.evaluateOption(effect, target, player);
						})
				);
			},
			backup(links, player) {
				const effect = links[0];
				return {
					effect: effect,
					audio: ["ext:奥特之星/assets/audio/xingshang1", "ext:奥特之星/assets/audio/xingshang2"],
					filterCard: () => false,
					selectCard: -1,
					filterTarget: effect.filterTarget,
					deadTarget: effect.deadTarget,
					async content(event, trigger, player) {
						const target = event.targets[0],
							effect = lib.skill.mcpxingshang_backup.effect;
						player.removeMark("mcpxingshang", effect.cost);
						await effect.content(player, target);
					},
					ai: effect.ai,
				};
			},
			prompt(links, player) {
				const effect = links[0],
					str = "###行殇###";
				return str + '<div class="text center">' + "移去" + effect.cost + "个“颂”标记，" + effect.prompt() + "</div>";
			},
		},
		ai: {
			order: 6.5,
			result: {
				player(player) {
					const list = get.info("mcpxingshang").getList.filter(effect => {
						return player.countMark("mcpxingshang") >= effect.cost && effect.filter(player);
					});
					return Math.max(
						...list.map(effect => {
							return Math.max(
								...game
									.filterPlayer(target => {
										const filterTarget = effect.filterTarget;
										if (!filterTarget) {
											return target == player;
										}
										if (typeof filterTarget == "function") {
											return filterTarget(null, player, target);
										}
										return true;
									})
									.map(target => {
										return skills.mcpxingshang.evaluateOption(effect, target, player);
									})
							);
						})
					);
				},
			},
		},
		group: "mcpxingshang_gain",
		subSkill: {
			aiSkill: {
				ai: {
					result: {
						player(...args) {
							return skills.mcpxingshang.optionAiResult("player", args);
						},
						target(...args) {
							return skills.mcpxingshang.optionAiResult("target", args);
						},
					},
				},
			},
			backup: {},
			gain: {
				audio: ["ext:奥特之星/assets/audio/xingshang1", "ext:奥特之星/assets/audio/xingshang2"],
				trigger: { global: ["die", "damageEnd"] },
				filter(event, player) {
					if (player.countMark("mcpxingshang") >= get.info("mcpxingshang").getLimit) {
						return false;
					}
					return event.name == "die" || !player.getHistory("custom", evt => evt.mcpxingshang).length;
				},
				forced: true,
				locked: false,
				async content(event, trigger, player) {
					player.addMark("mcpxingshang", Math.min(2, get.info("mcpxingshang").getLimit - player.countMark("mcpxingshang")));
					if (trigger.name == "damage") {
						player.getHistory("custom").push({ mcpxingshang: true });
					}
				},
			},
		},
	},
	mcpfangzhu: {
		getList: [
			{
				cost: 1,
				prompt: () => "令一名其他角色于手牌中只能使用基本牌直到其回合结束",
				filter: player => game.hasPlayer(target => target != player && !target.getStorage("mcpfangzhu_ban").includes("basic")),
				filterTarget: (card, player, target) => target != player && !target.getStorage("mcpfangzhu_ban").includes("basic"),
				async content(player, target) {
					target.addTempSkill("mcpfangzhu_ban", { player: "phaseEnd" });
					target.markAuto("mcpfangzhu_ban", ["basic"]);
					lib.skill.mcpfangzhu_ban.init(target, "mcpfangzhu_ban");
				},
				ai: {
					result: {
						target(player, target) {
							return -(target.countCards("hs") + 2) / 3;
						},
					},
				},
			},
			{
				cost: 2,
				prompt: () => "令一名其他角色于手牌中只能使用锦囊牌直到其回合结束",
				filter: player => game.hasPlayer(target => target != player && !target.getStorage("mcpfangzhu_ban").includes("trick")),
				filterTarget: (card, player, target) => target != player && !target.getStorage("mcpfangzhu_ban").includes("trick"),
				async content(player, target) {
					target.addTempSkill("mcpfangzhu_ban", { player: "phaseEnd" });
					target.markAuto("mcpfangzhu_ban", ["trick"]);
					lib.skill.mcpfangzhu_ban.init(target, "mcpfangzhu_ban");
				},
				ai: {
					result: {
						target(player, target) {
							return -(target.countCards("hs") + 2) / 2;
						},
					},
				},
			},
			{
				cost: 3,
				prompt: () => "令一名其他角色于手牌中只能使用装备牌直到其回合结束",
				filter: player => game.hasPlayer(target => target != player && !target.getStorage("mcpfangzhu_ban").includes("equip")),
				filterTarget: (card, player, target) => target != player && !target.getStorage("mcpfangzhu_ban").includes("equip"),
				async content(player, target) {
					target.addTempSkill("mcpfangzhu_ban", { player: "phaseEnd" });
					target.markAuto("mcpfangzhu_ban", ["equip"]);
					lib.skill.mcpfangzhu_ban.init(target, "mcpfangzhu_ban");
				},
				ai: {
					result: {
						target(player, target) {
							return -target.countCards("hs") - 2;
						},
					},
				},
			},
			{
				cost: 2,
				prompt: () => "令一名其他角色的非Charlotte技能失效直到其回合结束",
				filter: player => game.hasPlayer(target => target != player),
				filterTarget: lib.filter.notMe,
				async content(player, target) {
					target.addTempSkill("mcpfangzhu_baiban", { player: "phaseEnd" });
				},
				ai: {
					result: {
						target(player, target) {
							return -target.getSkills(null, false).filter(i => get.info(i) && !get.info(i).charlotte).length * get.threaten(target, player);
						},
					},
				},
			},
			{
				cost: 2,
				prompt: () => "令一名其他角色不能响应除其外的角色使用的牌直到其回合结束",
				filter: player => game.hasPlayer(target => target != player && !target.hasSkill("mcpfangzhu_kill")),
				filterTarget: lib.filter.notMe,
				async content(player, target) {
					target.addTempSkill("mcpfangzhu_kill", { player: "phaseEnd" });
				},
				ai: {
					result: {
						target(player, target) {
							return -(target.countCards("hs") + 2) / target.hp;
						},
					},
				},
			},
			{
				cost: 3,
				prompt: () => "令一名其他角色将武将牌翻面",
				filter: player => game.hasPlayer(target => target != player),
				filterTarget: lib.filter.notMe,
				async content(player, target) {
					await target.turnOver();
				},
				ai: {
					result: {
						target(player, target) {
							return target.isTurnedOver() ? 3.5 : -3.5;
						},
					},
				},
			},
		],
		audio: ["ext:奥特之星/assets/audio/fangzhu1", "ext:奥特之星/assets/audio/fangzhu2"],
		enable: "phaseUse",
		filter(event, player) {
			return get.info("mcpfangzhu").getList.some(effect => {
				return player.countMark("mcpxingshang") >= effect.cost && effect.filter(player);
			});
		},
		usable: 1,
		chooseButton: {
			dialog() {
				let dialog = ui.create.dialog("放逐：请选择一项", "hidden");
				const list = get.info("mcpfangzhu").getList.slice();
				dialog.add([
					list.map(effect => {
						return [effect, "移去" + effect.cost + "个“颂”标记，" + effect.prompt()];
					}),
					"textbutton",
				]);
				return dialog;
			},
			filter(button, player) {
				const effect = button.link;
				return player.countMark("mcpxingshang") >= effect.cost && effect.filter(player);
			},
			check(button) {
				const player = get.event().player,
					effect = button.link;
				return Math.max(
					...game
						.filterPlayer(target => {
							const filterTarget = effect.filterTarget;
							if (!filterTarget) {
								return target == player;
							}
							if (typeof filterTarget == "function") {
								return filterTarget(null, player, target);
							}
							return true;
						})
						.map(target => {
							return skills.mcpxingshang.evaluateOption(effect, target, player);
						})
				);
			},
			backup(links, player) {
				const effect = links[0];
				return {
					effect: effect,
					audio: ["ext:奥特之星/assets/audio/fangzhu1", "ext:奥特之星/assets/audio/fangzhu2"],
					audioname: ["mb_caomao"],
					filterCard: () => false,
					selectCard: -1,
					filterTarget: effect.filterTarget,
					async content(event, trigger, player) {
						const target = event.targets[0],
							effect = lib.skill.mcpfangzhu_backup.effect;
						player.removeMark("mcpxingshang", effect.cost);
						await effect.content(player, target);
					},
					ai: effect.ai,
				};
			},
			prompt(links, player) {
				const effect = links[0],
					str = "###放逐###";
				return str + '<div class="text center">' + "移去" + effect.cost + "个“颂”标记，" + effect.prompt() + "</div>";
			},
		},
		ai: {
			combo: "mcpxingshang",
			order: 7,
			result: {
				player(player) {
					const list = get.info("mcpfangzhu").getList.filter(effect => {
						return player.countMark("mcpxingshang") >= effect.cost && effect.filter(player);
					});
					return Math.max(
						...list.map(effect => {
							return Math.max(
								...game
									.filterPlayer(target => {
										const filterTarget = effect.filterTarget;
										if (!filterTarget) {
											return target == player;
										}
										if (typeof filterTarget == "function") {
											return filterTarget(null, player, target);
										}
										return true;
									})
									.map(target => {
										return skills.mcpxingshang.evaluateOption(effect, target, player);
									})
							);
						})
					);
				},
			},
		},
		subSkill: {
			backup: {},
			baiban: {
				init(player, skill) {
					player.addSkillBlocker(skill);
					player.addTip(skill, "放逐 技能失效");
				},
				onremove(player, skill) {
					player.removeSkillBlocker(skill);
					player.removeTip(skill);
				},
				inherit: "baiban",
				marktext: "逐",
			},
			kill: {
				charlotte: true,
				mark: true,
				marktext: "禁",
				intro: { name: "放逐·禁响应", content: "不能响应其他角色使用的牌" },
				trigger: { global: "useCard1" },
				filter(event, player) {
					return event.player != player;
				},
				forced: true,
				popup: false,
				async content(event, trigger, player) {
					trigger.directHit.add(player);
				},
				init(player, skill) {
					player.addTip(skill, "放逐 无法响应");
				},
				onremove(player, skill) {
					player.removeTip(skill);
				},
			},
			ban: {
				charlotte: true,
				marktext: "禁",
				intro: {
					name: "放逐·限牌",
					markcount: () => 0,
					content(storage, player) {
						storage = Array.isArray(storage) ? storage : player.getStorage("mcpfangzhu_ban");
						if (!storage.length) return "暂无手牌类别限制";
						if (storage.length > 1) {
							return "不能使用手牌";
						}
						return "于手牌中只能使用" + get.translation(storage[0]) + "牌";
					},
				},
				init(player, skill) {
					let storage = player.getStorage(skill);
					if (storage.length) {
						player.addTip(skill, "放逐 限" + (storage.length === 1 ? get.translation(storage[0])[0] : "手牌"));
					}
				},
				onremove(player, skill) {
					player.removeTip(skill);
					delete player.storage[skill];
				},
				mod: {
					cardEnabled(card, player) {
						const storage = player.getStorage("mcpfangzhu_ban");
						if (!storage.length) return;
						const hs = player.getCards("h"),
							cards = [card];
						if (Array.isArray(card.cards)) {
							cards.addArray(card.cards);
						}
						if (cards.containsSome(...hs) && (storage.length > 1 || !storage.includes(get.type2(card)))) {
							return false;
						}
					},
					cardSavable(card, player) {
						return lib.skill.mcpfangzhu_ban.mod.cardEnabled(card, player);
					},
				},
			},
		},
	},
	mcpsongwei: {
		audio: ["ext:奥特之星/assets/audio/songwei1", "ext:奥特之星/assets/audio/songwei2"],
		trigger: { player: "phaseUseBegin" },
		filter(event, player) {
			if (player.countMark("mcpxingshang") >= get.info("mcpxingshang").getLimit) {
				return false;
			}
			return game.hasPlayer(target => target.group == "wei" && target != player);
		},
		zhuSkill: true,
		forced: true,
		locked: false,
		async content(event, trigger, player) {
			player.addMark("mcpxingshang", Math.min(get.info("mcpxingshang").getLimit - player.countMark("mcpxingshang"), 2 * game.countPlayer(target => target.group == "wei" && target != player)));
		},
		group: "mcpsongwei_delete",
		subSkill: {
			delete: {
				audio: ["ext:奥特之星/assets/audio/songwei1", "ext:奥特之星/assets/audio/songwei2"],
				enable: "phaseUse",
				filter(event, player) {
					if (player.getStorage("mcpsongwei_delete", false)) {
						return false;
					}
					return game.hasPlayer(target => lib.skill.mcpsongwei.subSkill.delete.filterTarget(null, player, target));
				},
				filterTarget(card, player, target) {
					return target != player && target.group == "wei" && target.getStockSkills(false, true).length;
				},
				skillAnimation: true,
				animationColor: "thunder",
				async content(event, trigger, player) {
					player.setStorage("mcpsongwei_delete", true);
					player.awakenSkill(event.name);
					await event.target.removeSkills(event.target.getStockSkills(false, true));
				},
				ai: {
					order: 13,
					result: {
						target(player, target) {
							return -target.getStockSkills(false, true).length;
						},
					},
				},
			},
		},
	},
	yaoyaoyi: {
		audio: 2,
		init(player, skill) {
			game.broadcastAll(
				(player, skill) => {
					if (player._yaoyaoyi_observer) {
						player._yaoyaoyi_observer.disconnect();
						delete player._yaoyaoyi_observer;
					}
					player._yaoyaoyi_observer = new MutationObserver(mutationsList => {
						for (const mutation of mutationsList) {
							if (mutation.type === "childList") {
								const cards = player._start_cards ?? [];
								if (player.node.handcards1.cardMod[skill] && !_status.gameDrawed) {
									for (const card of mutation.addedNodes) {
										if (cards.includes(card)) {
											game.broadcastAll(
												(card, player, skill) => {
													card.addGaintag(`${skill}_tag`);
													game.addVideo("addGaintag", player, [[get.cardInfo(card)], `${skill}_tag`]);
													card.classList.add(skill);
													game.addVideo("skill", player, [skill, [true, [get.cardInfo(card)]]]);
												},
												card,
												player,
												skill
											);
										}
									}
								}
								for (const card of mutation.removedNodes) {
									if (cards.includes(card) && !card.hasGaintag(`${skill}_tag`)) {
										game.broadcastAll(
											(card, player, skill) => {
												card.classList.remove(skill);
												game.addVideo("skill", player, [skill, [false, [get.cardInfo(card)]]]);
											},
											card,
											player,
											skill
										);
									}
								}
							}
						}
					});
					const config = { childList: true };
					player._yaoyaoyi_observer.observe(player.node.handcards1, config);
					player._yaoyaoyi_observer.observe(player.node.handcards2, config);
					player.node.handcards1.cardMod ??= {};
					player.node.handcards2.cardMod ??= {};
					const cardMod = card => {
						if (card.classList.contains(skill)) {
							return ["爻疑", "此牌对你不可见"];
						}
					};
					player.node.handcards1.cardMod[skill] = cardMod;
					player.node.handcards2.cardMod[skill] = cardMod;
					player.node.handcards1.classList.add(skill);
					player.node.handcards2.classList.add(skill);
					if (_status.gameDrawed) {
						const cards = player._start_cards ?? [];
						player.getCards("h").forEach(card => {
							if (cards.includes(card)) {
								game.broadcastAll(
									(card, player, skill) => {
										card.addGaintag(`${skill}_tag`);
										game.addVideo("addGaintag", player, [[get.cardInfo(card)], `${skill}_tag`]);
										card.classList.add(skill);
										game.addVideo("skill", player, [skill, [true, [get.cardInfo(card)]]]);
									},
									card,
									player,
									skill
								);
							}
						});
					}
					const presets = ui.create.buttonPresets ?? {};
					if (presets.__yaoyaoyi_wrapped === skill) {
						presets.__yaoyaoyi_holders = (presets.__yaoyaoyi_holders ?? 1) + 1;
						return;
					}
					const { card, blank, ...others } = presets;
					ui.create.buttonPresets = {
						...others,
						card(item, ...args) {
							if (item.classList.contains(skill) && args[args.length - 1] !== skill) {
								return blank(item, ...args, skill);
							}
							return card(item, ...args);
						},
						blank(item, ...args) {
							if (item.classList.contains(skill) && args[args.length - 1] !== skill) {
								return card(item, ...args, skill);
							}
							return blank(item, ...args);
						},
						__yaoyaoyi_wrapped: skill,
						__yaoyaoyi_holders: 1,
						__yaoyaoyi_backup: presets,
					};
				},
				player,
				skill
			);
		},
		onremove(player, skill) {
			player.removeGaintag(`${skill}_tag`);
			if (player._yaoyaoyi_observer) {
				player._yaoyaoyi_observer.disconnect();
				delete player._yaoyaoyi_observer;
			}
			game.broadcastAll(
				(player, skill) => {
					const wrapped = ui.create.buttonPresets;
					if (wrapped && wrapped.__yaoyaoyi_wrapped === skill) {
						const holders = Math.max(0, (wrapped.__yaoyaoyi_holders ?? 1) - 1);
						if (holders > 0) {
							wrapped.__yaoyaoyi_holders = holders;
						} else {
							ui.create.buttonPresets = wrapped.__yaoyaoyi_backup ?? wrapped;
						}
					}
					player.node.handcards1.classList.remove(skill);
					player.node.handcards2.classList.remove(skill);
					delete player.node.handcards1.cardMod[skill];
					delete player.node.handcards2.cardMod[skill];
					player.getCards("h").forEach(card => {
						if (card.classList.contains(skill)) {
							card.classList.remove(skill);
							game.addVideo("skill", player, [skill, [false, [get.cardInfo(card)]]]);
						}
					});
				},
				player,
				skill
			);
		},
		video(player, info) {
			for (const cardid of info[1]) {
				for (const card of player.getCards("h")) {
					if (card.cardid === cardid[4]) {
						card.classList[info[0] ? "add" : "remove"]("yaoyaoyi");
					}
				}
			}
		},
		enable: "chooseToUse",
		filter(event, player) {
			return get
				.inpileVCardList(info => lib.skill.yaoyaoyi.hiddenCard(player, info[2]))
				.some(info => {
					const card = { name: info[2], nature: info[3] };
					return player.hasCard(cardx => cardx.classList.contains("yaoyaoyi") && event.filterCard({ ...card, cards: [cardx] }, player, event), "h");
				});
		},
		chooseButton: {
			dialog(event, player) {
				const list = get
					.inpileVCardList(info => lib.skill.yaoyaoyi.hiddenCard(player, info[2]))
					.filter(info => {
						const card = { name: info[2], nature: info[3] };
						return player.hasCard(cardx => cardx.classList.contains("yaoyaoyi") && event.filterCard({ ...card, cards: [cardx] }, player, event), "h");
					});
				return ui.create.dialog("爻疑", [list, "vcard"]);
			},
			filter(button, player) {
				const event = get.event().getParent(),
					info = button.link,
					card = { name: info[2], nature: info[3] };
				return player.hasCard(cardx => cardx.classList.contains("yaoyaoyi") && event.filterCard({ ...card, cards: [cardx] }, player, event), "h");
			},
			check(button) {
				const event = get.event().getParent();
				if (event.type !== "phase") {
					return 1;
				}
				return get.player().getUseValue({ name: button.link[2], nature: button.link[3] });
			},
			prompt(links) {
				const event = get.event().getParent();
				return "将一张背置牌当作" + (get.translation(links[0][3]) || "") + "【" + get.translation(links[0][2]) + "】" + (event.name === "chooseToRespond" ? "打出" : "使用");
			},
			backup(links, player) {
				return {
					audio: "yaoyaoyi",
					filterCard(card) {
						return get.itemtype(card) == "card" && card.classList.contains("yaoyaoyi");
					},
					popname: true,
					check(card) {
						return 1 + Math.random();
					},
					position: "hse",
					viewAs: { name: links[0][2], nature: links[0][3] },
					async precontent(event, trigger, player) {
						player.addTempSkill("yaoyaoyi_used");
						player.markAuto("yaoyaoyi_used", [event.result.card?.name]);
					},
				};
			},
		},
		hiddenCard(player, name) {
			if (!lib.inpile.includes(name) || player.getStorage("yaoyaoyi_used").includes(name)) {
				return false;
			}
			return ["basic", "trick"].includes(get.type(name)) && player.hasCard(card => _status.connectMode || card.classList.contains("yaoyaoyi"), "h");
		},
		locked: false,
		mod: {
			cardEnabled(card, player) {
				if (!card || get.is.convertedCard(card)) {
					return;
				}
				if (card?.cards?.some(cardx => cardx.classList.contains("yaoyaoyi"))) {
					return false;
				}
			},
			cardRespondable(card, player) {
				return get.info("yaoyaoyi").mod.cardEnabled.apply(this, arguments);
			},
			cardSavable(card, player) {
				return get.info("yaoyaoyi").mod.cardEnabled.apply(this, arguments);
			},
		},
		ai: {
			respondSha: true,
			respondShan: true,
			skillTagFilter(player) {
				if (!player.hasCard(card => _status.connectMode || card.classList.contains("yaoyaoyi"), "h")) {
					return false;
				}
			},
			order(item, player) {
				if (player && _status.event.type == "phase") {
					const list = get.inpileVCardList(info => lib.skill.yaoyaoyi.hiddenCard(player, info[2]));
					let max = 0;
					list.forEach(info => {
						const card = { name: info[2], nature: info[3] };
						if (player.getUseValue(card) > 0) {
							const temp = get.order(card);
							if (temp > max) {
								max = temp;
							}
						}
					});
					if (max > 0) {
						max += 1;
					}
					return max;
				}
				return 1;
			},
			result: {
				player(player) {
					return get.event().dying ? get.attitude(player, get.event().dying) : 1;
				},
			},
		},
		subSkill: {
			backup: {},
			tag: {},
			used: {
				charlotte: true,
				onremove: true,
			},
		},
	},
	yaochenwei: {
		audio: 2,
		trigger: { player: "useCard" },
		filter(event, player) {
			const storage = player.storage.yaochenwei;
			if (!storage) {
				if (
					!player.hasHistory("lose", evt => {
						if (evt.getParent() !== event) return false;
						return Object.values(evt.gaintag_map).flat().includes("yaoyaoyi_tag");
					})
				) {
					return false;
				}
				return player.countCards("h") > 0;
			}
			const usedBackCard = player.hasHistory("lose", evt => {
				if (evt.getParent() !== event) return false;
				return Object.values(evt.gaintag_map).flat().includes("yaoyaoyi_tag");
			});
			if (usedBackCard) return false;
			return game.hasPlayer(target => target !== player && target.countGainableCards(player, "he"));
		},
		async cost(event, trigger, player) {
			const storage = player.storage[event.skill];
			const next = player.chooseTarget(get.prompt(event.skill));
			if (storage) {
				next.prompt2 = "获得一名其他角色的一张牌并将此牌背置";
				next.filterTarget = function (card, player, target) {
					return target !== player && target.countGainableCards(player, "he");
				};
				next.ai = function (target) {
					const player = get.player();
					return get.effect(target, { name: "shunshou_copy2" }, player, player);
				};
			} else {
				next.prompt2 = "令一名角色将你的一张手牌翻面";
				next.ai = function (target) {
					const player = get.player();
					return 1 + Math.sign(get.attitude(player, target)) + Math.random();
				};
			}
			event.result = await next.forResult();
		},
		async content(event, trigger, player) {
			const storage = player.storage[event.name],
				target = event.targets[0];
			player.changeZhuanhuanji(event.name);
			if (storage) {
				const result = await player.gainPlayerCard(target, "he", true).forResult();
				if (result?.bool && result.cards?.some(i => get.position(i) === "h" && get.owner(i) === player && !i.classList.contains("yaoyaoyi"))) {
					game.broadcastAll(
						cards => {
							for (const card of cards) {
								card.classList.add("yaoyaoyi");
								card.addGaintag("yaoyaoyi_tag");
							}
						},
						result.cards.filter(i => get.position(i) === "h" && get.owner(i) === player && !i.classList.contains("yaoyaoyi"))
					);
				}
			} else {
				const result = await target
					.choosePlayerCard(player, "h", true)
					.set("prompt2", `将${get.translation(player)}的一张手牌翻面`)
					.forResult();
				if (result?.bool && result.cards?.some(i => get.position(i) === "h" && get.owner(i) === player)) {
					game.broadcastAll(
						cards => {
							for (const card of cards) {
								if (card.hasGaintag("yaoyaoyi_tag")) {
									card.removeGaintag("yaoyaoyi_tag");
									game.addVideo("removeGaintag", player, ["yaoyaoyi_tag", [get.cardInfo(card)]]);
									card.classList.remove("yaoyaoyi");
									game.addVideo("skill", player, ["yaoyaoyi", [false, [get.cardInfo(card)]]]);
								} else {
									card.addGaintag("yaoyaoyi_tag");
									game.addVideo("addGaintag", player, [[get.cardsInfo(card)], "yaoyaoyi_tag"]);
									card.classList.add("yaoyaoyi");
									game.addVideo("skill", player, ["yaoyaoyi", [true, [get.cardInfo(card)]]]);
								}
							}
						},
						result.cards.filter(i => get.position(i) === "h" && get.owner(i) === player)
					);
				}
			}
		},
		zhuanhuanji: true,
		marktext: "☯",
		mark: true,
		intro: {
			content(storage, player) {
				return storage ? "阴：当你使用一张非背置牌时，你可以获得一名其他角色的一张牌并将此牌背置" : "阳：当你使用一张背置牌时，你可以令一名角色将你的一张手牌翻面";
			},
		},
		ai: {
			combo: "yaoyaoyi",
		},
	},
	wsgucheng: {
		audio: ["ext:奥特之星/assets/audio/gucheng.mp3"],
		trigger: {
			player: ["recoverBefore", "gainBefore"],
		},
		forced: true,
		firstDo: true,
		filter(event, player) {
			if (event.name === "recover" || event.name === "gain") {
				return event.source && event.source !== player;
			}
		},
		async content(event, trigger) {
			trigger.cancel();
			game.log(trigger.player, "的", "#g【孤承】", "生效，取消了", trigger.name);
		},
		ai: {
			effect: {
				target(card, player, target) {
					if (target.hasSkill("wsgucheng")) {
						if (get.tag(card, "recover")) return "zeroplayertarget";
						if (get.tag(card, "gain")) return "zeroplayertarget";
					}
				},
			},
		},
	},
	wsgeshi: {
		audio: ["ext:奥特之星/assets/audio/geshi.mp3"],
		forced: true,
		trigger: {
			global: "phaseEnd",
		},
		filter(event, player) {
			return !player.hasHistory("damage");
		},
		async content(event, trigger, player) {
			player.addMark("wsgeshi", 1);
		},
		group: ["wsgeshi_turn"],
		subSkill: {
			turn: {
				trigger: { player: "phaseBegin" },
				forced: true,
				filter(event, player) {
					return player.countMark("wsgeshi") > 0;
				},
				async content(event, trigger, player) {
					const count = player.countMark("wsgeshi");
					player.removeMark("wsgeshi", count);
					game.playSkillBgm("ws");
					await player.recover(count);
					const result = await player
						.chooseTarget(`隔世：选择一名其他角色造成${count}点伤害`, true, (card, player, target) => player !== target)
						.set("ai", target => (get.attitude(player, target) < 0 ? 1 : 0))
						.forResult();
					if (result.bool && result.targets?.length) {
						await result.targets[0].damage(count, "nosource", player);
					}
					await player.draw(count);
				},
			},
		},
		marktext: "世",
		intro: {
			name: "世",
			content: "mark",
		},
	},
	gptfenxi: {
		audio: ["ext:奥特之星/assets/audio/fenxi1.mp3", "ext:奥特之星/assets/audio/fenxi2.mp3"],
		trigger: { global: "useCardToTargeted" },
		filter(event, player) {
			return player.isIn() && event.target != player && event.target.isIn() && event.target.countCards("h") > 0;
		},
		logTarget: "target",
		check(event, player) {
			return get.attitude(player, event.target) < 0 ? 1 : 0;
		},
		async content(event, trigger, player) {
			const target = trigger.target;
			const result = await player
				.choosePlayerCard(target, "h", true)
				.set("prompt", `分析：观看${get.translation(target)}的手牌，选择其中一张牌`)
				.set("visible", true)
				.forResult();
			if (!result?.bool || !result.links?.length) {
				return;
			}
			const chosen = result.links[0];
			const same = get.type2(chosen) === get.type2(trigger.card);
			const bool = await player
				.chooseControl("确定", "cancel2")
				.set("prompt", same ? `分析：是否令${get.translation(target)}弃置${get.translation(chosen)}？` : `分析：是否获得${get.translation(chosen)}？`)
				.set("ai", () => (get.attitude(player, target) < 0 ? "确定" : "cancel2"))
				.forResult();
			if (bool?.control != "确定") {
				return;
			}
			if (same) {
				await target.discard(chosen);
			} else {
				await player.gain(chosen, target, "give");
			}
		},
	},
	gptjiansuo: {
		audio: ["ext:奥特之星/assets/audio/jiansuo1.mp3", "ext:奥特之星/assets/audio/jiansuo2.mp3"],
		enable: "phaseUse",
		usable: 2,
		filter(event, player) {
			return ui.cardPile.hasChildNodes() || ui.discardPile.hasChildNodes();
		},
		async content(event, trigger, player) {
			if (ui.cardPile.childNodes.length < 5) {
				await game.washCard();
			}
			const cards = get.cards(5);
			if (!cards.length) {
				return;
			}
			const result = await player
				.chooseCardButton(cards, 1, `检索：观看牌堆顶的${get.cnNumber(cards.length)}张牌，选择其中一张牌获得之`, true)
				.set("ai", button => get.buttonValue(button))
				.forResult();
			if (!result?.bool || !result.links?.length) {
				return;
			}
			const chosen = result.links[0];
			const rest = cards.filter(card => card != chosen);
			game.addCardKnower(cards, player);
			await player.gain(chosen, "gain2");
			if (rest.length) {
				const move = await player
					.chooseToMove_new(`检索：将其余${get.cnNumber(rest.length)}张牌以任意顺序置于牌堆顶（靠左的牌更靠上）`, true)
					.set("list", [["牌堆顶", rest]])
					.set("filterMove", (from, to) => typeof to != "number")
					.set("filterOk", moved => moved[0].length == rest.length)
					.set("processAI", list => [list[0][1].slice().sort((a, b) => get.value(b) - get.value(a))])
					.forResult();
				if (move?.bool && move.moved?.length) {
					const arranged = move.moved[0];
					for (let i = arranged.length - 1; i >= 0; i--) {
						arranged[i].fix();
						ui.cardPile.insertBefore(arranged[i], ui.cardPile.firstChild);
					}
				}
			}
			const type = get.type2(chosen);
			if (type === "basic") {
				const bool = await player.chooseBool("检索：是否摸一张牌？", () => true).forResult();
				if (bool?.bool) {
					await player.draw();
				}
			} else if (type === "trick") {
				const result2 = await player
					.chooseTarget("检索：弃置一名角色的一张牌", (card, player, target) => target.hasDiscardableCards(player, "hej"))
					.set("ai", target => lib.card.guohe.ai.result.target(player, target))
					.forResult();
				if (result2?.bool && result2.targets?.length) {
					await player.discardPlayerCard(result2.targets[0], "hej", true).set("target", result2.targets[0]).set("ai", lib.card.guohe.ai.button);
				}
			} else if (type === "equip") {
				const result2 = await player
					.chooseTarget("检索：令一名角色回复1点体力", (card, player, target) => target.isDamaged())
					.set("ai", target => get.recoverEffect(target, player, player))
					.forResult();
				if (result2?.bool && result2.targets?.length) {
					await result2.targets[0].recover();
				}
			}
		},
		ai: {
			order: 7,
			result: {
				player: 1,
			},
		},
	},
	gptdaan: {
		audio: ["ext:奥特之星/assets/audio/daan1.mp3", "ext:奥特之星/assets/audio/daan2.mp3"],
		enable: ["chooseToUse", "chooseToRespond"],
		usable: 1,
		filter(event, player) {
			return (ui.cardPile.hasChildNodes() || ui.discardPile.hasChildNodes()) && get.inpileVCardList(info => event.filterCard({ name: info[2], nature: info[3], isCard: true }, player, event)).length > 0;
		},
		hiddenCard(player, name) {
			if (get.skillCount("gptdaan", player) >= 1) {
				return false;
			}
			if (!lib.inpile.includes(name)) {
				return false;
			}
			return ui.cardPile.hasChildNodes() || ui.discardPile.hasChildNodes();
		},
		guessTypes: ["basic", "trick", "equip"],
		guessLabel(types) {
			return types.map(type => `${get.translation(type)}牌`).join("≥");
		},
		countType(cards) {
			const counts = { basic: 0, trick: 0, equip: 0 };
			cards.forEach(card => {
				const type = get.type2(card, false);
				if (counts[type] !== undefined) {
					counts[type]++;
				}
			});
			return counts;
		},
		checkGuess(types, counts) {
			return counts[types[0]] >= counts[types[1]] && counts[types[1]] >= counts[types[2]];
		},
		chooseButton: {
			dialog(event, player) {
				const list = get.inpileVCardList(info => lib.skill.gptdaan.hiddenCard(player, info[2]));
				return ui.create.dialog("答案", [list, "vcard"]);
			},
			filter(button, player) {
				const evt = get.event().getParent();
				return evt.filterCard({ name: button.link[2], nature: button.link[3], isCard: true }, player, evt);
			},
			check(button) {
				const player = get.player();
				const evt = get.event().getParent();
				if (evt.dying) {
					return get.attitude(player, evt.dying);
				}
				if (evt.type !== "phase") {
					return 1;
				}
				return player.getUseValue({ name: button.link[2], nature: button.link[3] });
			},
			prompt(links) {
				const evt = get.event().getParent();
				return `答案：将牌堆顶的牌当作${get.translation(links[0][3]) || ""}【${get.translation(links[0][2])}】${evt.name == "chooseToRespond" ? "打出" : "使用"}`;
			},
			backup(links) {
				const name = links[0][2];
				const nature = links[0][3];
				return {
					viewAs: { name: name, nature: nature, isCard: true },
					filterCard: () => false,
					selectCard: -1,
					log: false,
					async precontent(event, trigger, player) {
						if (ui.cardPile.childNodes.length < 7) {
							await game.washCard();
						}
						const num = Math.min(7, ui.cardPile.childNodes.length);
						if (!num) {
							event.result = {};
							return;
						}
						const types = lib.skill.gptdaan.guessTypes;
						const labels = types.map(type => lib.skill.gptdaan.guessLabel([type]));
						const estimated = lib.skill.gptdaan.countType(Array.from(ui.cardPile.childNodes).concat(Array.from(ui.discardPile.childNodes)));
						const byLabel = {};
						types.forEach((type, i) => {
							byLabel[labels[i]] = estimated[type];
						});
						const picked = [];
						for (let i = 0; i < types.length; i++) {
							const controls = labels.filter(label => !picked.includes(label));
							const step = await player
								.chooseControl({
									controls,
									prompt: i
										? `答案：数量第${get.cnNumber(i + 1, true)}多的是`
										: `答案：猜测牌堆顶的${get.cnNumber(num)}张牌中各类型牌的数量关系，第一多的是`,
									ai: () => {
										const evt = get.event();
										let best = evt.controls[0];
										for (const control of evt.controls) {
											if (evt.byLabel[control] > evt.byLabel[best]) {
												best = control;
											}
										}
										return best;
									},
								})
								.set("byLabel", byLabel)
								.forResult();
							if (!controls.includes(step?.control)) {
								event.result = {};
								return;
							}
							picked.push(step.control);
						}
						const guessed = picked.map(label => types[labels.indexOf(label)]);
						const cards = get.cards(num);
						if (!cards.length) {
							event.result = {};
							return;
						}
						const result = await player
							.chooseCardButton(cards, 1, `答案：展示牌堆顶的${get.cnNumber(cards.length)}张牌，选择其中一张牌当作【${get.translation(name)}】使用或打出`, true)
							.set("ai", button => {
								let val = get.value(button.link);
								if (get.name(button.link) === name) {
									val += 5;
								}
								return val;
							})
							.forResult();
						const chosen = result?.bool && result.links?.length ? result.links[0] : null;
						const rest = cards.filter(card => card !== chosen);
						game.addCardKnower(cards, player);
						for (let i = rest.length - 1; i >= 0; i--) {
							rest[i].fix();
							ui.cardPile.insertBefore(rest[i], ui.cardPile.firstChild);
						}
						if (!chosen) {
							event.result = {};
							return;
						}
						const counts = lib.skill.gptdaan.countType(cards);
						const correct = lib.skill.gptdaan.checkGuess(guessed, counts);
						const detail = lib.skill.gptdaan.guessTypes.map(type => `${get.translation(type)}牌${counts[type]}张`).join("，");
						game.log(player, `的答案：牌堆顶的${get.cnNumber(cards.length)}张牌中${detail}，猜测${lib.skill.gptdaan.guessLabel(guessed)}`, correct ? "#g正确" : "#r错误");
						event.result.cards = [chosen];
						event.result.card = get.autoViewAs({ name: name, nature: nature }, [chosen]);
						event.result._apply_args = { gptdaan_guess: correct };
					},
				};
			},
		},
		group: ["gptdaan_draw"],
		subSkill: {
			draw: {
				audio: "gptdaan",
				charlotte: true,
				forced: true,
				popup: false,
				trigger: { player: ["useCard", "respond"] },
				filter(event, player) {
					return event.skill === "gptdaan_backup" && event.gptdaan_guess === true;
				},
				async content(event, trigger, player) {
					await player.draw(2);
					player.refreshSkill("gptdaan");
				},
			},
		},
		ai: {
			respondSha: true,
			respondShan: true,
			skillTagFilter(player) {
				if (get.skillCount("gptdaan", player) >= 1) {
					return false;
				}
				return ui.cardPile.hasChildNodes() || ui.discardPile.hasChildNodes();
			},
			order(item, player) {
				if (player && _status.event.type == "phase") {
					const list = get.inpileVCardList(info => lib.skill.gptdaan.hiddenCard(player, info[2]));
					let max = 0;
					list.forEach(info => {
						const card = { name: info[2], nature: info[3] };
						if (player.getUseValue(card) > 0) {
							const temp = get.order(card);
							if (temp > max) {
								max = temp;
							}
						}
					});
					if (max > 0) {
						max += 1;
					}
					return max;
				}
				return 1;
			},
			result: {
				player(player) {
					return get.event().dying ? get.attitude(player, get.event().dying) : 1;
				},
			},
		},
	},
};
