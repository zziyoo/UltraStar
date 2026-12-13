// 事件流程：事件页、选项结算、四类交互型选项（流浪商人 / 融合炉 / 技能熔炉 / 深渊裂隙）。
// 事件奖励口径在 eventManager.js，这里只负责「按存档里定死的选项落地 → 落盘 → 弹结果」。
// 裂隙的开打不在本文件：这里只把阵容定死落盘并重载，真正的开局由恢复页在全新会话里做。

import { BATTLE_STATUS, RUN_MODE } from "../config.js";
import { getCurio, getNextCurioQuality, grantCurioById, pickTemporarySkill, upgradeCurio, CURIOSITY_RARITY } from "../curioManager.js";
import { createEnemyConfigs } from "../enemy.js";
import { applyEventCurrency, boostEventExp, getEvent, pickRandomSkillId, resolveEventChoice } from "../eventManager.js";
import { loseSkill } from "../penalty.js";
import { getShopPool } from "../skillPool.js";
import { updateBest } from "../state.js";
import { commit, context, now, reloadNow, saveBest, skillGate } from "../runtime.js";
import { closeScreen, showChoice, showNotice, skillName } from "../ui/common.js";
import { showCurioForge, showMerchant, showSkillForge } from "../ui/hub.js";
import { showEvent } from "../ui/event.js";
import { resolveBattle } from "../battle.js";
import { characterSkillIds } from "./shop.js";

export function createEventFlow() {
	/**
	 * 事件页。onDone 是「事件处理完毕（含读档恢复的场景）」的统一出口：
	 * 战斗胜利后的流程重载回营地；读档恢复的流程直接进营地（没有战斗需要收尾）。
	 */
	function openEventPage(onDone) {
		const finishEvent = () => {
			closeScreen();
			onDone();
		};
		showEvent({
			getRun: () => context.run,
			choose: choiceIndex => chooseEventFlow(choiceIndex, finishEvent),
			// 事件定义缺失时的出口：不传的话那条兜底分支会抛 TypeError
			onDone: finishEvent,
		});
	}

	/**
	 * 交互型子页（流浪商人 / 技能熔炉 / 奇物融合炉）的「右上角返回」＝**玩家明确放弃本次事件**：
	 * 先把 pendingEvent 清掉并落盘，再走出口。
	 *
	 * 为什么必须落盘：以前这里只 closeScreen + 出口，事件仍挂在存档上，于是
	 * ① 从胜利流程进来时出口是 reloadNow —— 重载后 openEntry 见 pendingEvent 还在，立刻又把同一个事件弹一遍；
	 * ② 从读档流程进来时出口是 openHub —— 玩家回营地接着打，下一场胜利结算里 maybeCreatePendingEvent
	 *    见 pendingEvent 非空就原样返回，旧事件于是**每场胜利后都弹一次**，直到他再点一次那个选项。
	 * 真机症状「进商人页不交易、点返回，之后每场战斗后流浪商人都来一遍」就是这么来的。
	 *
	 * 三条纪律：
	 *   · 只有子页的返回走这里；深渊裂隙的「再想想」仍原样留在事件页（它压根没进子页）；
	 *   · 结束事件**不发放任何奖励**，也不扣一分钱——放弃就是放弃；
	 *   · 子页里交易失败（金币不足 / 那件已练满）不叫放弃：那些分支只弹一句，事件照旧挂着，
	 *     玩家可以重试，也可以按返回明确作罢。
	 */
	function abandonEventFlow(onDone) {
		if (context.run?.pendingEvent) {
			context.run = { ...context.run, pendingEvent: null };
			if (!commit()) {
				return;
			}
		}
		closeScreen();
		onDone();
	}

	/**
	 * 玩家在事件页点了某个选项：结算事件奖励并落盘，弹层展示结果后走 finishEvent 出口。
	 * followUpTaken 只在「带追问句的选项答完之后再进来一趟」时给布尔值（要 / 不要）：
	 * 第一趟不传，结算层认这个缺字段，只把追问那一句回过来、一个钱都不扣、事件照旧挂着。
	 */
	function chooseEventFlow(choiceIndex, finishEvent, followUpTaken) {
		const levelBefore = Math.max(0, Math.floor(Number(context.run?.level) || 0));
		const ctx = {
			characterSkills: characterSkillIds(context.run.characterId),
			candidates: getShopPool(),
		};
		if (followUpTaken !== undefined) {
			ctx.followUpTaken = !!followUpTaken;
		}
		const result = resolveEventChoice(context.run, choiceIndex, ctx, Math.random);
		if (!result.ok) {
			showNotice([result.error]);
			return;
		}
		// 追问句（经验泉的「再饮一口」）：先问一句，答了才落地。这一趟什么都没改，不能落盘
		if (result.followUp) {
			askFollowUpFlow(choiceIndex, result.followUp, finishEvent);
			return;
		}
		// 交互型选项：resolveEventChoice 一个钱都没扣、pendingEvent 也还挂着，
		// 全部交给下面的子页面或裂隙战在玩家真选定那一刻才落地
		if (result.action) {
			const choice = context.run.pendingEvent?.choices?.[choiceIndex] ?? null;
			runEventAction(result.action, choice, ctx, finishEvent);
			return;
		}
		context.run = result.run;
		if (!commit()) {
			return;
		}
		// 虫洞这类「一次跨过好几关」的选项要写进无尽最高记录：记到跳过的最后一关（新关卡数 - 1），
		// 与「打赢 X 关记 X」同一条语义——否则玩家死在第 15 关时，纪录还停在第 4 关。
		// 普通事件一关都不推，这个分支不会被触发
		const reached = Math.max(0, Math.floor(Number(result.run.level) || 0));
		if (reached > levelBefore + 1) {
			const best = updateBest(context.best, reached - 1, result.run.characterId, now());
			if (best !== context.best) {
				saveBest(best);
			}
		}
		const lines = result.lines.slice(0);
		if (result.skillId) {
			lines.push(`获得技能：${skillName(result.skillId)}`);
		}
		showNotice(lines.length ? lines : ["什么也没有发生。"], finishEvent);
	}

	/**
	 * 追问那一句（经验泉：点了「饮用」之后才问「再饮一口」）的弹层。
	 * 一句话浮层 + 两个按钮：答应 = 两口并成一次结算，拒绝 = 只落第一口。
	 * 按钮文字读的是随存档定死的 followUp（后果说明在构建期就追加在里面），这里不抄第二份数字。
	 */
	function askFollowUpFlow(choiceIndex, followUp, finishEvent) {
		const question = typeof followUp.question === "string" && followUp.question.trim()
			? followUp.question.trim()
			: `还要${followUp.text}吗？`;
		showChoice([question], [
			{ label: followUp.text, onClick: () => chooseEventFlow(choiceIndex, finishEvent, true) },
			{ label: "不了", onClick: () => chooseEventFlow(choiceIndex, finishEvent, false) },
		]);
	}

	/** 交互型选项的分发：四类各走一条落地路径，未落地前事件始终挂著 */
	function runEventAction(action, choice, ctx, finishEvent) {
		// 三个子页共用的「右上角返回」：明确放弃本次事件（见 abandonEventFlow 的取证说明）
		const leaveEvent = () => abandonEventFlow(finishEvent);
		switch (action.kind) {
			case "rift":
				// 裂隙不在这里开打：确认后是「落盘 + 整页重载」，由恢复页在全新会话里开。
				// 「再想想」什么都不做——它没进子页，事件必须原样留在事件页可重选
				confirmRiftFlow(action);
				return;
			case "merchant":
				showMerchant({
					action,
					getRun: () => context.run,
					buy: () => merchantBuyFlow(action, finishEvent),
					leave: leaveEvent,
				});
				return;
			case "curioForge":
				showCurioForge({
					getRun: () => context.run,
					// 融合费在事件构建期就定死了，页面只负责显示与判经验够不够，不在这里重算
					action,
					forge: curioId => curioForgeFlow(action, curioId, finishEvent),
					leave: leaveEvent,
				});
				return;
			case "skillForge": {
				// 以熔炼前的完整持有列表排重，避免把投入的技能原样抽回。
				const replacement = action.grant === "skill" ? pickRandomSkillId(context.run, ctx) : null;
				if (action.grant === "skill" && !replacement) {
					showNotice(["没有可换取的新技能，请选择其他选项。"]);
					return;
				}
				// 选技页两处事件共用（技能熔炉 / 记忆回廊的「遗忘过去」）：标题恒为**事件名**，
				// 页面那两句话由事件在 action 上自带（不写就回落熔炉默认文案），都随存档定死
				showSkillForge({
					getRun: () => context.run,
					title: getEvent(context.run?.pendingEvent?.id)?.name,
					subtitle: choice?.action?.subtitle,
					pickLabel: choice?.action?.pickLabel,
					pick: skillId => skillForgeFlow(choice, skillId, replacement, finishEvent),
					leave: leaveEvent,
				});
				return;
			}
			default:
				// 认不出的 action（理论上读档清洗已经挡掉）就当无事发生，把事件收掉别卡死
				finishEvent();
		}
	}

	/**
	 * 流浪商人成交：付金币，拿到那件奇物。
	 * 与奇物商店的区别照规格落地——允许买已经拥有的，买完是把**那一件升一级**而不是多一件。
	 * 已拥有且已到最高档：这是「没有可作用的对象」，所以照常可点、只弹一句，金币一个不动。
	 */
	function merchantBuyFlow(action, finishEvent) {
		const run = context.run;
		const def = getCurio(action.curioId);
		if (!def) {
			showNotice(["那件东西已经不见了。"], finishEvent);
			return;
		}
		const owned = (run.curios ?? []).includes(action.curioId);
		const next = owned ? getNextCurioQuality(action.curioId, run.curioQuality) : null;
		if (owned && !next) {
			showNotice([`${def.name} 最好的那件他已经卖给你了，这一笔做不成。`]);
			return;
		}
		if ((run.currency?.gold ?? 0) < action.price) {
			showNotice(["金币不足，商人摊开的手掌合上了。"]);
			return;
		}
		let settled = {
			...run,
			currency: { ...run.currency, gold: (run.currency.gold ?? 0) - action.price },
		};
		const lines = [`金币 -${action.price}`];
		if (owned) {
			settled = { ...settled, curioQuality: { ...(settled.curioQuality ?? {}) } };
			settled.curioQuality[action.curioId] = next;
			lines.unshift(`${def.name} 品质升为${CURIOSITY_RARITY[next] ?? next}`);
		} else {
			const granted = grantCurioById(settled, action.curioId);
			if (!granted.ok) {
				showNotice([granted.error]);
				return;
			}
			settled = granted.run;
			lines.unshift(`获得奇物：${def.name}`);
		}
		context.run = { ...settled, pendingEvent: null };
		if (!commit()) {
			return;
		}
		showNotice(lines, finishEvent);
	}

	/** 奇物融合炉：选一件已拥有的奇物，付事件里定死的那笔经验，品质直接升一级 */
	function curioForgeFlow(action, curioId, finishEvent) {
		const result = upgradeCurio(context.run, curioId, action.costExp);
		if (!result.ok) {
			showNotice([result.error]);
			return;
		}
		const def = getCurio(curioId);
		const name = def?.name ?? curioId;
		context.run = { ...result.run, pendingEvent: null };
		if (!commit()) {
			return;
		}
		showNotice([
			`融合成功：${name} 品质升为${CURIOSITY_RARITY[result.to] ?? result.to}`,
			`经验 -${result.cost}`,
		], finishEvent);
	}

	/**
	 * 技能熔炉：先失去选定的那一个技能，再按档位补奖励。
	 * 失去走 penalty.loseSkill 的统一动作（背包删除 + 已装备的一并卸下 + 遗忘之石/贪食魔盒按件结算），
	 * 换到手的新技能进**背包**（不自动装备，装备位满也照收）；经验走 applyEventCurrency
	 * （与事件结算同一份口径），两处都不另起炉灶，免得数字漂移。
	 */
	function skillForgeFlow(choice, skillId, replacement, finishEvent) {
		const lost = loseSkill(context.run, skillId, now());
		if (!lost.ok) {
			showNotice([lost.error]);
			return;
		}
		let run = lost.run;
		const lines = [`失去技能：${skillName(skillId)}`, ...lost.lines];
		if (replacement) {
			if (run.mode === RUN_MODE.endless) {
				run = { ...run, skillInventory: [...(run.skillInventory ?? []), replacement] };
			} else {
				// 闯关：失去一个刚腾出位置，新技能直接进技能栏（没有背包可放）
				run = {
					...run,
					skills: [...(run.skills ?? []), replacement],
					skillInventory: [...new Set([...(run.skillInventory ?? []), replacement])],
				};
			}
			lines.push(`获得技能：${skillName(replacement)}`);
		} else {
			// 经验走 applyEventCurrency（与事件结算同一份口径），记忆棱镜的加成也在这里生效一次——
			// 熔炉与「遗忘过去」共用这条；加成后的数字进余额、也进下面那行账目
			const credited = applyEventCurrency(run, boostEventExp(run, choice?.reward ?? {}), true);
			run = credited.run;
			lines.push(...credited.lines);
		}
		context.run = { ...run, pendingEvent: null };
		if (!commit()) {
			return;
		}
		showNotice(lines, finishEvent);
	}

	/**
	 * 深渊裂隙：先确认再开打——这一场不算入层数，可战败与平常失败同罪（无尽直接删档），
	 * 误点的代价太重。「再想想」关掉询问浮层回到事件页，事件原样留着。
	 */
	function confirmRiftFlow(action) {
		const lines = [
			`裂隙的另一头传来动静：这一场要面对 ${action.enemies} 名敌人。`,
			action.affixes > 0 ? `且每名敌人额外自带 ${action.affixes} 个深渊强化。` : "",
			`胜利可得 ${action.gold} 金币与 ${action.exp} 经验；这一场不计入关卡层数，也不会触发事件与奇物商店。`,
			"战败的处理与普通战败完全一样——无尽模式下本存档会被整个删除。",
		];
		showChoice(lines.filter(line => line), [
			{ label: "进去", onClick: () => enterRift(action) },
			{ label: "再想想", onClick: () => {} },
		]);
	}

	/**
	 * 进入深渊裂隙：**先把阵容定死落盘，再整页重载**，由读档恢复页接着开打。
	 *
	 * 为什么不能在这一刻直接开局：走到这里时，本体的 `game.over` 已经跑过了
	 * （`_status.over = true`、`ui.clear()`、这一局已被拆掉），而引擎里**没有任何「同一页面里再开一局」
	 * 的先例**——本体所有模式打完一局都走 `game.reload()`。真机症状就是「点了进去、界面没反应、
	 * 存档里却已经躺着这场未结算战斗」（他 2026-10-05 就是这样遇到的）。
	 * 所以这里和其余所有开战路径保持同一个形状：只写存档 + 重载；
	 * 恢复页 → startFromSavedBattle → launch 跑在全新页面上，与「开始下一关」逐字同一条路。
	 *
	 * 经验泉欠的债照样在这一场兑现（它就是「下一场战斗」），一并清零。
	 */
	function enterRift(action) {
		const run = context.run;
		const debt = Math.max(0, Math.floor(Number(run.abyssDebt) || 0));
		const enemies = createEnemyConfigs(action.level, run.mode, Math.random, {
			enemies: action.enemies,
			extraAffixes: action.affixes + debt,
		});
		if (!enemies.length) {
			showNotice(["本体角色池为空：请检查游戏角色数据与禁将配置。"]);
			return;
		}
		const resolved = resolveBattle(run, enemies);
		if (!resolved.ok) {
			showNotice([resolved.error]);
			return;
		}
		context.run = {
			...run,
			pendingEvent: null,
			abyssDebt: 0,
			currentBattle: {
				status: BATTLE_STATUS.battle,
				enemies,
				rift: { level: action.level, enemies: action.enemies, affixes: action.affixes + debt, gold: action.gold, exp: action.exp },
				// 裂隙战有自己的独立结算，不参与逐场的 Boss 判定：显式记为普通战斗
				isBossBattle: false,
				// 万象武装匣同样在「每场战斗」生效；这一场结束时 currentBattle 整体清空，临时技能自然消失
				tempSkill: pickTemporarySkill(run, Math.random, skillGate.isSkillAllowed),
			},
		};
		reloadNow(false);
	}

	return { openEventPage, chooseEventFlow, confirmRiftFlow, enterRift };
}
