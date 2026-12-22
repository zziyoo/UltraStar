// 技能池：商店里卖的东西。作者填的是「技能效果、名称描述、价格」。
//
// 填什么
//   pool[]        作者手写的上架底线，每项 { id, price }；price 只是留给作者标注“基础价”的位子，
//                 实际售价由 shop.js 按模式基准价 ±25% 随机生成（闯关恒 50、无尽 floor(50×√当前关卡)），
//                 所以这里写多少都不会成为最终售价，省略也行
//                 扩展各分包的全部顶级技能会自动汇总进 pool（统一价 100），新增分包技能无需来这里登记
//                 商店真正的候选池还要并上「全体武将的技能」，并剔掉玩家禁用过的武将——见 skillPool.js
//   skill{}       补充技能本体，写法同本体 lib.skill（trigger / enable / mod / content…）；
//                 目前为空——商店只卖分包技能与武将技能，肉鸽不再有原创技能
//   translate{}   上述技能的翻译，格式必须是「技能名<hr>描述」；分包技能沿用分包的 id / id_info 双键翻译
//   helpers{}     属性强化的机制技能（见文件末尾），不进商店
//
// 自检会查
//   pool 里每条都有 skill 定义（且含 trigger/enable/mod/group 之一）和齐备的翻译；
//   price 若填写必须为正数；有定义但不在 pool 里的 rogue_ 技能会被提示（商店永远刷不到）。
//
// 注意：技能 id 一旦发布就不要改（存档只存 id）；已下架技能（旧存档还持有的）由 state.js 读档时清除。
//
// 填完跑：node tools/test/rogue-data.test.mjs（会校验上面的每一条约束，不用开游戏）

import { lib, game, get } from "../../../../../noname.js";
import { packages } from "../../core/loader.js";
import { describeStatEffects } from "./stats.js";
import { describeCurioEffects } from "../curioManager.js";

// ---------------------------------------------------------------- 分包技能汇总
//
// 扩展全部作品分包的顶级技能整体进入商店池：定义与翻译沿用分包原样
// （翻译为「id：技能名 / id_info：描述」双键，与本体扩展注册格式一致），
// 这里只做引用汇总，不复制定义，分包改动自动生效。

const packSkill = {};
const packSkillTranslate = {};
for (const pkg of packages) {
	Object.assign(packSkill, pkg.skills ?? {});
	Object.assign(packSkillTranslate, pkg.skillTranslate ?? {});
}

// 死龙的换人控制技和小伊卡的破霭依赖专属机制，没有独立发动入口。
// aohonghei 是三名高斯形态红黑效果经 inherit 复用的公共基座，单独上架只有半截效果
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

// ---------------------------------------------------------------- 机制技能
//
// 属性强化（data/stats.js）的数值加成载体，不进商店、不进奖励池。
// battle.js 建局时按存档一次性算好总数，写进 player.storage.rogue_stat 并 addSkill 一次：
// 一个技能同时承担四种效果，玩家旁边因此只有一个「强化」标记，点开能看到全部当前效果。
// 技能本体只读 storage，不在 lib 里登记任何针对具体存档的内容。

/**
 * 「本回合」的判据：拿 phase 事件对象本身比——同一个 phase 事件才是同一个回合。
 * 不必挂临时技去清状态，回合一走两边自然不再相等（本体没有 `player.turnFlag`，深渊词缀也这么判）。
 */
function phaseOf(event) {
	const found = event && typeof event.getParent === "function" ? event.getParent("phase") : null;
	return found && found.name === "phase" ? found : null;
}

function samePhase(stored, phase) {
	return !!stored && !!phase && stored === phase;
}

/** 血怒核心的体力闸门：带 lowHp 标记的档只在「体力低于体力上限的一半（向上取整）」时生效 */
function curioUnrespondableActive(player) {
	const storage = player.storage?.rogue_curio ?? {};
	if (!((storage.unrespondable || 0) > 0)) {
		return false;
	}
	if ((storage.unrespondableLowHp || 0) > 0) {
		return player.hp < Math.ceil(player.maxHp / 2);
	}
	return true;
}

/**
 * 此刻这名玩家「造成伤害时」能加的点数（纯查询，绝不在这里消耗任何东西）。
 * filter 与 content 都调它，判据因此只有一份；消耗（下一次那一层）只在 content 里做一次。
 * 反击护符三档都只加一层：布尔/回合标记被反复受伤刷新也不会变成 +2。
 */
function curioDealtDamageBonus(player, event) {
	const storage = player.storage?.rogue_curio ?? {};
	const phase = phaseOf(event);
	let bonus = 0;
	if ((storage.firstDamageBonus || 0) > 0 && samePhase(player.rogueCurioRagePhase, phase)) {
		bonus += storage.firstDamageBonus;
	}
	if ((storage.hurtDamageGame || 0) > 0 && player.rogueCurioCounterGame) {
		bonus += storage.hurtDamageGame;
	}
	if ((storage.hurtDamageNextTurn || 0) > 0 && samePhase(player.rogueCurioCounterPhase, phase)) {
		bonus += storage.hurtDamageNextTurn;
	}
	if ((storage.hurtDamageNext || 0) > 0 && player.rogueCurioCounterNext) {
		bonus += storage.hurtDamageNext;
	}
	// 「此牌伤害 +1」只对**有牌**的伤害生效：纯技能伤害没有「这张牌」
	if ((storage.unrespondableCardDamage || 0) > 0 && !!event.card && curioUnrespondableActive(player)) {
		bonus += storage.unrespondableCardDamage;
	}
	return bonus;
}

/** 复制技能的名字与描述：双键翻译（id / id_info）与「名<hr>描述」单键都认，取不到就退回 id */
function copySkillText(id) {
	const full = typeof lib.translate[id] === "string" ? lib.translate[id] : "";
	const parts = full.split("<hr>");
	const name = (parts[0] || "").trim() || id;
	const doubleKey = typeof lib.translate[`${id}_info`] === "string" ? lib.translate[`${id}_info`] : "";
	const desc = (parts[1] || doubleKey).trim();
	return { name, desc };
}

/** 徽记浮窗里的一行一条技能名（点开面板才看描述与来源，与「深渊」徽记同一套做法） */
function copySkillLines(ids) {
	const list = Array.isArray(ids) ? ids : [];
	return list.map(id => copySkillText(id).name);
}

/** Boss「复制技能」徽记的载体技能 id（battle.js 挂技能、故人的心摘技能后同步徽记都按它读写 storage） */
export const COPY_MARK_SKILL = "rogue_copy";

export const helpers = {
	// Boss「复制技能」标记载体：**纯展示**，没有 trigger / mod / content，一条效果都不带。
	// 复制来的技能由 battle.js 的 grantSkills 挂好，这里只负责在 Boss 身边多一枚可点的徽记；
	// storage 里是这一场已定死的技能 id 列表（与 abyss_affix / rogue_stat 同一套做法）。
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
				const lines = copySkillLines(storage);
				return `<div class="text">${lines.length ? lines.join("<br>") : "无复制技能"}</div>`;
			},
		},
	},
	rogue_stat: {
		charlotte: true,
		// 静默：本体 arrangeTrigger 在同一时机有多个同优先级技能时会弹「选择下一个触发的技能」让玩家排序，
		// 但只要其中有 silent 技能就直接先跑它、不弹窗（content.ts arrangeTrigger）。
		// 属性强化与奇物都只是在 damageBegin1 上各自 +N，加法互不依赖先后，没必要让玩家选
		silent: true,
		// 一个技能可以同时挂多个时机与 mod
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
		// popup:false 让本体跳过 logSkill 整条链路（content.ts 触发技路径），
		// 既不写战斗日志也不弹十周年UI的「技能名+描述」大字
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
			// trigger 是本体传进来的基事件，name 只会是 phaseDraw / damage；
			// 时机名读 event.triggername（照本体战法 zf_hengfeng 的写法）
			if (event.triggername === "phaseDrawBegin2") {
				trigger.num += storage.extraDraw || 0;
			} else if (event.triggername === "damageBegin1") {
				if (Math.random() * 100 < Math.max(0, Math.min(100, storage.damageChance || 0))) {
					trigger.num += 1;
				}
			}
		},
	},
	// 奇物的战斗内效果载体（curioManager.sumCurioEffects 按当前品质算出的总表，由 battle.js 建局时一次写进 storage）：
	// 破损怀表（游戏开始时额外出牌阶段，照官方「当先」的 phaseList.splice 写法）、
	// 能量核心（准备阶段摸牌，按品质 +1/+2/+4）、气息腰带（每局首次濒死回复）、剩饭（每轮结束回血；升到史诗改每回合）。
	// 结算类效果（幸运石的经验加成、诅咒金币的金币加成）不走这里，由 reward.js 胜利结算时用 curioManager.getBonus 现查。
	rogue_curio: {
		charlotte: true,
		// 同 rogue_stat：与属性强化同时机触发时不弹排序选择（两者加伤互相独立，顺序不影响结果）
		silent: true,
		trigger: {
			// phaseEnd 是「这个玩家的整个回合走完」的时机（本体在 phaseList 跑完后 trigger 一次），
			// roundEnd 才是全场一轮结束——剩饭的史诗档换的就是这两者。
			// damageEnd = 受到伤害后（反击护符上 buff）；source 那两个是「我造成的伤害」：
			// damageBegin1 加伤、damage 用来认出「本回合的首次造成伤害」。
			// useCard 负责血怒核心的直击和回响之铃的记账，打出牌走 respond，不记账。
			// source: die = 破碎王冠认「我杀死了谁」（自伤致死不算，见 filter）。
			player: ["phaseBegin", "phaseZhunbeiBegin", "dying", "phaseEnd", "damageEnd", "useCard"],
			source: ["damageBegin1", "damage", "die"],
			global: "roundEnd",
		},
		// 血怒核心在 useCard 写入 directHit，覆盖【杀】要求使用【闪】的 chooseToUse。
		// 两个标签仍分别用于 cardRespondable 和 _wuxie 的检查。
		ai: {
			norespond: true,
			playernowuxie: true,
			skillTagFilter(player, tag) {
				if (tag === "norespond" || tag === "playernowuxie") {
					return curioUnrespondableActive(player);
				}
				return false;
			},
		},
		// 星穹壁垒的最终伤害载体：作为 group 伙伴随 rogue_curio 一起登记触发器，
		// 但不进 player.skills、不额外显示技能。它必须排在普通 damageBegin4 之后（lastDo），
		// 才能看到坚壁等 damageBegin4 减伤后的最终值。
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
				// 怀表在开局插阶段；反击护符稀有档在受伤后下一次自己的回合开始时激活。
				return (!player.storage.rogue_curio_watch && game.phaseNumber <= 1 && (storage.extraPhase || 0) > 0)
					|| ((storage.hurtDamageNextTurn || 0) > 0 && player.rogueCurioCounterPending === true);
			}
			if (triggername === "phaseZhunbeiBegin") {
				return (storage.prepareDraw || 0) > 0;
			}
			if (triggername === "dying") {
				// 气息腰带（每局只救一次）与回响之铃（每次濒死都掷）共用这一个时机：
				// 两件都没有才不触发，有一件就进来，content 里各做各的
				const beltReady = (storage.dyingSave || 0) > 0 && !player.storage.rogue_curio_belt;
				const echoReady = (storage.dyingRecallChance || 0) > 0;
				return player.hp < 1 && (beltReady || echoReady);
			}
			if (triggername === "useCard") {
				return (storage.dyingRecallChance || 0) > 0 || curioUnrespondableActive(player);
			}
			if (triggername === "die") {
				// 破碎王冠：只认「你杀死一名角色」，自伤致死不算
				return event.player !== player && (storage.killGainMaxHp || 0) > 0;
			}
			if (triggername === "roundEnd") {
				return player.isAlive() && player.hp < player.maxHp && (storage.roundHeal || 0) > 0;
			}
			if (triggername === "phaseEnd") {
				return player.isAlive() && player.hp < player.maxHp && (storage.turnHeal || 0) > 0;
			}
			if (triggername === "damageEnd") {
				// 反击护符：受到伤害后上一层 buff。当前品质下三档只有一个键存在（qualityEffects 整份替换），
				// 所以「不累加」天然成立；反复受伤也只是把同一层重新按上
				return event.num > 0
					&& (storage.hurtDamageNext || 0) + (storage.hurtDamageNextTurn || 0) + (storage.hurtDamageGame || 0) > 0;
			}
			if (triggername === "damage") {
				// 狂战徽章要的是「首次造成伤害**后**」，所以第一下之前不该武装——已经武装过本回合就不再重复
				return event.num > 0
					&& (storage.firstDamageBonus || 0) > 0
					&& !samePhase(player.rogueCurioRagePhase, phaseOf(event));
			}
			if (triggername === "damageBegin1") {
				// 加伤一律排在 damageBegin1（damageBegin4 是最后一档减伤/改值；本技能不参与那一档，
				// 避免与星穹壁垒/坚壁抢顺序）；
				// 固定伤害不参与
				return !event.numFixed && curioDealtDamageBonus(player, event) > 0;
			}
			return false;
		},
		async content(event, trigger, player) {
			const storage = player.storage.rogue_curio ?? {};
			if (event.triggername === "phaseBegin") {
				// 稀有反击护符：仅在下一次自己的回合激活，按同一个回合对象判整回合加伤。
				if ((storage.hurtDamageNextTurn || 0) > 0 && player.rogueCurioCounterPending === true) {
					player.rogueCurioCounterPhase = trigger;
					player.rogueCurioCounterPending = false;
				}
				// 怀表额外出牌阶段仅开局插一次，不被反击护符的触发重复执行。
				if (!player.storage.rogue_curio_watch && game.phaseNumber <= 1 && (storage.extraPhase || 0) > 0) {
					player.storage.rogue_curio_watch = true;
					for (let i = 0; i < (storage.extraPhase || 0); i++) {
						trigger.phaseList.splice(trigger.num, 0, "phaseUse|rogue_curio");
					}
				}
			} else if (event.triggername === "phaseZhunbeiBegin") {
				await player.draw(storage.prepareDraw || 0);
			} else if (event.triggername === "dying") {
				// 气息腰带：每局游戏首次濒死，回复目标数据驱动——写了比例就回「体力上限 × 比例」，否则固定回 1
				if ((storage.dyingSave || 0) > 0 && !player.storage.rogue_curio_belt) {
					player.storage.rogue_curio_belt = true;
					const ratio = storage.dyingRecoverToRatio || 0;
					await player.recoverTo(ratio > 0 ? Math.ceil(player.maxHp * ratio) : 1);
				}
				// 回响之铃：每次濒死都掷一次；命中就把本局使用过、此刻躺在弃牌堆里的实体牌全收回手牌。
				// 判据是 get.position(card, true) === "d"（本体的弃牌堆位置代号；ordering 传 true 才不会把
				// 正在结算区里飞的那张也算成「已在弃牌堆」，与官方技能同一条口径），装备区/别人手上的自然被排除
				const chance = storage.dyingRecallChance || 0;
				if (chance > 0 && (chance >= 1 || Math.random() < chance)) {
					const cards = (player.rogueCurioUsedCards ?? []).filter(card => get.position(card, true) === "d");
					if (cards.length) {
						await player.gain(cards, "gain2");
					}
				}
			} else if (event.triggername === "useCard") {
				if (curioUnrespondableActive(player)) {
					// 包含非目标角色，避免第三方响应或后续追加目标漏判。保留已有的直击记录。
					for (const current of game.players.concat(game.dead)) {
						if (!trigger.directHit.includes(current)) trigger.directHit.push(current);
					}
				}
				if ((storage.dyingRecallChance || 0) > 0) {
					// 本体把普通用牌包装为 isCard 的 VCard，实体保存在 cards 中。
					// 兼容直接传实体牌的事件，转化牌的素材与纯虚拟牌不计入。
					const used = trigger.card?.isCard && trigger.cards?.length === 1 ? trigger.cards[0] : trigger.card;
					if (get.itemtype(used) === "card") {
						const ledger = player.rogueCurioUsedCards ?? (player.rogueCurioUsedCards = []);
						if (!ledger.includes(used)) ledger.push(used);
					}
				}
			} else if (event.triggername === "die") {
				// 破碎王冠：先涨体力上限，再按档位回血，最后按（涨过的）体力上限摸牌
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
				// 反击护符三个档位均不叠层：稀有档只预约下一次自己的回合。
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
				// 狂战徽章：记下「本回合已经造成过伤害」的那个回合对象，之后同回合的伤害才吃加成
				player.rogueCurioRagePhase = phaseOf(trigger);
			} else if (event.triggername === "damageBegin1") {
				const bonus = curioDealtDamageBonus(player, trigger);
				if (bonus > 0) {
					trigger.num += bonus;
					// 「下一次造成伤害 +1」是消耗品：吃到就清空，之后要重新挨一发才再有一层
					if ((storage.hurtDamageNext || 0) > 0 && player.rogueCurioCounterNext) {
						player.rogueCurioCounterNext = false;
					}
				}
			}
		},
	},
	// 星穹壁垒：作为 rogue_curio 的 group 伙伴登记，只做 damageBegin4 的最终伤害判定。
	// 本体伤害链（content.js 的 damage 步骤）：damageBegin1/2/3 都 await，damageBegin4 的
	// trigger 虽未 await，但 game.createEvent(..., event) 会把 arrangeTrigger 挂进 event.next，
	// 下一步开始前的 GameEvent.waitNext() 会 await 它，所以 damageBegin4 的改值在读取
	// `const { num } = event`、changeHp 之前生效。lastDo 让本技能排在普通 damageBegin4
	// 技能（如深渊·坚壁）之后，读到的是所有普通减伤算完后的最终 num。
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
			// 与 filter 同一判据再守一道：绝不在 1 点伤害或固定伤害上动手。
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
