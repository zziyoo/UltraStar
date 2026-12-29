// 战斗落地：全部用本体事件系统（prepareArena → init → gameDraw → phaseLoop），
// 不自建第二套回合系统。敌人与玩家的强化只作用在当前 Player 上，
// 绝不写 lib.character / lib.skill。

import { lib, game, _status } from "../../../../noname.js";
import { ROSTER_WHITE_LIST, RUN_MODE } from "./config.js";
import { sumStatEffects } from "./data/stats.js";
import { COPY_MARK_SKILL } from "./data/skills.js";
import { sumCurioEffects, CURIOSITY_BATTLE_KEYS, CURIOSITY_STORAGE_KEYS } from "./curioManager.js";
import { abyssContextForEnemy, normalizeAbyssIds } from "./endless/abyss.js";
import { ABYSS_MARK_SKILL } from "./endless/abyssAffixes.js";
import { isEnemyUsable } from "./enemy.js";
import { perfEnd, perfMark } from "./perf.js";
import { runSkillSacrifice } from "./skillSacrifice.js";
import { skillsOf } from "./skillPool.js";
import { showBattleCurios, showBattleStats, showEnemyAbyss, showEnemyCopySkills, showEnemyEnhance } from "./ui/common.js";

export { isEnemyUsable };

const BASE_START_HAND = 4;
let rogueBattleEnemies = [];
// 只覆盖本局原始玩家的固有技能查询，不改全局武将定义或 Player 原型。
const battleStockOwners = new Map();

function clearBattleStockSkills() {
	for (const [player, record] of battleStockOwners) {
		for (const name of ["getOriginalSkills", "getStockSkills"]) {
			if (record.descriptors[name]) Object.defineProperty(player, name, record.descriptors[name]);
			else delete player[name];
		}
	}
	battleStockOwners.clear();
}

export function clearBattleState() {
	clearBattleStockSkills();
	rogueBattleEnemies = [];
}

/**
 * 已装备的肉鸽技能属于本局武将牌原有技能，和本体双将的技能归属相同。
 * 仍由 addSkill 正常登记触发器；只补充本体两个固有技能查询的来源。
 * 保留 getStockSkills 的 unowned / unique / hidden 过滤及原武将（含双将）的查询结果，
 * 因此 group 伙伴由 hasStockSkill 正常展开，失去或被屏蔽的技能不会被当作当前仍拥有。
 * 不纳入未装备背包、奇物临时技能、属性与奇物机制载体；不写 lib.character。
 */
export function installBattleStockSkills(player, skillIds) {
	const ids = [...new Set((Array.isArray(skillIds) ? skillIds : []).filter(id => typeof id === "string" && lib.skill[id]))];
	let record = battleStockOwners.get(player);
	if (record) {
		record.ids = ids;
		return;
	}
	// 兼容未提供固有技能查询的旧客户端：仍保持正常 addSkill 能力。
	if (typeof player.getOriginalSkills !== "function" || typeof player.getStockSkills !== "function") return;
	const original = player.getOriginalSkills;
	const stock = player.getStockSkills;
	record = {
		ids,
		descriptors: {
			getOriginalSkills: Object.getOwnPropertyDescriptor(player, "getOriginalSkills"),
			getStockSkills: Object.getOwnPropertyDescriptor(player, "getStockSkills"),
		},
	};
	battleStockOwners.set(player, record);
	Object.defineProperty(player, "getOriginalSkills", {
		configurable: true, writable: true,
		value(...args) {
			const base = original.apply(this, args);
			if (this !== player || this.isUnseen(0)) return base;
			return [...new Set([...base, ...record.ids])];
		},
	});
	Object.defineProperty(player, "getStockSkills", {
		configurable: true, writable: true,
		value(unowned, unique, hidden) {
			const base = stock.call(this, unowned, unique, hidden);
			if (this !== player || (!hidden && this.isUnseen(0))) return base;
			const equipped = record.ids.filter(id => {
				const info = lib.skill[id];
				return (unowned || this.hasSkill(id)) && (unique || (info && !info.unique && !info.temp && !info.sub && !info.charlotte));
			});
			return [...new Set([...base, ...equipped])];
		},
	});
}

function characterExists(id) {
	return typeof id === "string" && !!id && !!lib.character[id];
}

/** 玩家侧能否用这个角色：选将页与商店候选池（skillPool.js）共用同一套判断 */
export function isPlayerUsable(id) {
	if (!characterExists(id)) {
		return false;
	}
	const info = lib.character[id];
	if (info.isBoss === true || info.isHiddenBoss === true) {
		return false;
	}
	if (typeof lib.filter?.characterDisabled2 === "function") {
		try {
			if (lib.filter.characterDisabled2(id)) {
				return false;
			}
		} catch (error) {
			console.error("[rogue] 角色过滤失败，按可选处理：", id, error);
		}
	}
	return true;
}

/** 玩家可选角色：白名单优先，否则按通用规则从 lib.character 里筛 */
export function getRoster() {
	const source = Array.isArray(ROSTER_WHITE_LIST) && ROSTER_WHITE_LIST.length
		? ROSTER_WHITE_LIST
		: Object.keys(lib.character);
	const list = new Set();
	for (const id of source) {
		if (!list.has(id) && isPlayerUsable(id)) list.add(id);
	}
	return [...list];
}

/**
 * 数值型强化（摸牌/手牌上限/伤害概率/出杀次数）统一由一个机制技能承载：
 * 四项数值一次性写进 player.storage.rogue_stat，只 addSkill 一次——
 * 玩家旁边因此只有一个「强化」标记，也不会因为重复调用而叠加。
 */
const STAT_BUFF_SKILL = "rogue_stat";
const STAT_BUFF_KEYS = ["extraDraw", "handLimit", "damageChance", "shaLimit"];
/** 奇物的战斗内效果载体技能 id（同名 storage 由 data/skills.js 的机制技读） */
const CURIO_SKILL = "rogue_curio";

/**
 * 把一枚徽记接成「点一下就打开强化面板」。
 * 与玩家那枚 rogue_stat 完全同一套做法：preventDefault 掐掉轻触后浏览器补发的合成 click，
 * stopImmediatePropagation 免得本体把这次点击当成选中角色（面板会被随后的本体逻辑盖掉）。
 */
function bindMarkTap(mark, open) {
	if (!mark || typeof mark.addEventListener !== "function") {
		return false;
	}
	const eventName = lib.config.touchscreen ? "touchend" : "click";
	mark.addEventListener(eventName, event => {
		event.preventDefault?.();
		event.stopImmediatePropagation?.();
		event.stopPropagation?.();
		open();
	}, true);
	return true;
}

/**
 * 运行时给一个 Player 发技能：只对调用方给的主技能调用 `player.addSkill`。
 *
 * 本体 `addSkill` 内部会调 `addSkillTrigger`（player.js:10946），而后者先 `game.expandSkills`
 * 展开 `group`（player.js:10744），再逐个登记 `global` / `init` / `initedSkills` / 触发器——
 * 所以 `group` 伙伴的效果与触发器照常生效，但**不会**被写进 `player.skills`，
 * 也就不会在技能面板里额外显示一条（本体角色初始化就是这么挂的：player.js:3505）。
 * 以前这里先 `game.expandSkills` 再逐个 `addSkill`，等于把伙伴当成独立技能挂上去：
 * 带 `group` 的技能（如 yyfuqi → yyfuqi_fuqi）会在面板里出现两个同名技能。
 *
 * 展开出来的伙伴技能只活在当前 Player 上：不写回 run.skills / 敌人配置 / 属性表，也就一个都不占装备位。
 * @param {object} player 目标 Player
 * @param {string[]} skillIds 调用方给的技能 id（来自存档、敌人配置或属性表）
 * @param {string} missingLabel 未注册 id 的警告文案前缀，保持原来的三种提示不变
 * @returns {string[]} 实际调用 addSkill 的主技能 id（去重、已过滤未注册项；不含 group 伙伴）
 */
export function grantSkills(player, skillIds, missingLabel) {
	const list = [];
	for (const id of Array.isArray(skillIds) ? skillIds : []) {
		if (typeof id !== "string" || !id) {
			continue;
		}
		if (!lib.skill[id]) {
			console.warn(`[rogue] ${missingLabel}：${id}`);
			continue;
		}
		if (!list.includes(id)) {
			list.push(id);
		}
	}
	for (const id of list) {
		player.addSkill(id);
	}
	return list;
}

/** 把属性表算出的效果施加到具体 Player 上。deferUpdate=true 时把末尾的 player.update() 交给调用方，
 *  避免同一段初始化里连续刷新两次（调用方必须保证之后真的刷新一次） */
function applyEffects(player, effects, showStatEntry = false, deferUpdate = false) {
	if (effects.maxHp) {
		player.maxHp += effects.maxHp;
		if (effects.maxHp > 0) {
			player.hp += effects.maxHp;
		} else if (player.hp > player.maxHp) {
			player.hp = player.maxHp;
		}
	}
	if (effects.armor) {
		player.hujia = (player.hujia || 0) + effects.armor;
	}
	grantSkills(player, effects.extraSkills, "属性效果引用的技能不存在");
	const statStorage = {};
	let hasStat = false;
	for (const key of STAT_BUFF_KEYS) {
		const value = Math.floor(effects[key] ?? 0);
		statStorage[key] = value > 0 ? value : 0;
		if (value > 0) {
			hasStat = true;
		}
	}
	if (hasStat || showStatEntry) {
		if (lib.skill[STAT_BUFF_SKILL]) {
			// 赋值而不是累加：同一场战斗里重复调用也只保留这一份最终结果
			player.storage[STAT_BUFF_SKILL] = statStorage;
			player.addSkill(STAT_BUFF_SKILL);
		} else {
			console.warn(`[rogue] 属性强化技能未注册：${STAT_BUFF_SKILL}`);
		}
	}
	if (!deferUpdate) {
		player.update();
	}
}

/**
 * 奇物的战斗内效果：curioManager.sumCurioEffects 按**当前品质**把全部奇物的 effect 叠成总表，
 * 一次写进 player.storage.rogue_curio，由机制技 rogue_curio 统一承载。品质判定全在 curioManager，
 * 这里与 reward.js 都不看 def.rarity。结算类效果（expRate/goldRate/goldOfHeld…）不在这里处理，
 * 由 reward.js 胜利结算时现查。与属性强化同一条纪律：绝不写 lib.skill。
 *
 * 写进去的是 `CURIOSITY_STORAGE_KEYS` 这张表（战斗内键 + 它们的配套键），**按表遍历而不是逐个键手写**：
 * 以前这里是六行硬编码，加一件新战斗内奇物就得记得回来补一行，漏了就是「技能挂上了但数值全是 0」——
 * 桩测里 storage 是测试自己塞的所以照绿，真机上表现为效果完全没生效。
 */
function applyCurioEffects(player, curioIds, qualityMap) {
	const effects = sumCurioEffects(curioIds, qualityMap);
	if (!CURIOSITY_BATTLE_KEYS.some(key => (effects[key] ?? 0) > 0)) {
		return false;
	}
	grantSkills(player, [CURIO_SKILL], "奇物技能未注册");
	const storage = {};
	for (const key of CURIOSITY_STORAGE_KEYS) {
		const value = effects[key];
		// 每一项都写（没给就写 0），storage 的形状因此稳定，机制技读哪个键都不会拿到 undefined；
		// 比例与概率类不取整——0.5 要原样进去，由机制技去乘体力上限或掷概率（Ratio / Chance 结尾都保留小数）
		storage[key] = Number.isFinite(value)
			? (key.endsWith("Ratio") || key.endsWith("Chance") ? Math.max(0, value) : Math.max(0, Math.floor(value)))
			: 0;
	}
	player.storage.rogue_curio = storage;
	player.update();
	return true;
}

/**
 * 这名敌人该展示哪些复制技能：只有 Boss 有，且排除其角色的直接技能。
 * 纯读存档——不掷随机、不补来源、也不在这里挂任何技能。
 */
export function getCopySkillIds(entry) {
	if (entry?.boss !== true) {
		return [];
	}
	const native = new Set(skillsOf(lib.character?.[entry.characterId] ?? [])
		.filter(id => typeof id === "string" && id));
	return (Array.isArray(entry.skills) ? entry.skills : [])
		.filter(id => typeof id === "string" && id && !native.has(id));
}

/**
 * 敌人自身的 Roguelike 强化：属性等级复用玩家的同一张效果表（data/stats.js），
 * 旧档迁移来的阵容可能还带 maxHp/hp 覆盖与额外技能，一并作用在该 Player 上；
 * 深渊词缀（abyss）按存档里已定死的 id 列表原样挂上，绝不在此处重掷。
 * Boss 战（entry.boss）的体力在这里翻倍：只乘**角色自身的基础体力**（init 刚给出的那一份），
 * 且只在应用属性强化之前做一次——属性/词条给的体力修正在其上正常累加，绝不重复乘 2。
 * 绝不写 lib.character / 全局技能。
 */
function applyEnemyModifiers(player, entry) {
	if (entry.boss === true) {
		player.maxHp *= 2;
		player.hp = Math.min(player.hp * 2, player.maxHp);
	}
	const effects = sumStatEffects(entry.stats);
	// rogue_stat 只在四项战斗键非零时才挂（hasStat），但防御给的护甲/体力上限不走那四个键——
	// 只看它们的话，「只有防御」的敌人就没有「强化」徽记，属性面板也就点不开了。
	// 所以这里按「面板上确实有东西可看」来决定要不要这个入口
	const hasAnyStat = STAT_BUFF_KEYS.some(key => (effects[key] ?? 0) > 0) || (effects.armor ?? 0) > 0 || (effects.maxHp ?? 0) > 0;
	// 敌人在这一段里要挂好几批技能（属性效果 / 复制技能 / 徽记 / 深渊词缀），全程只刷新一次：
	// 中间那次 update 不改任何游戏状态，只是重复的 DOM 刷新
	applyEffects(player, effects, hasAnyStat, true);

	const deltaMaxHp = Number.isFinite(entry.maxHp) ? Math.floor(entry.maxHp) : 0;
	if (deltaMaxHp) {
		player.maxHp += deltaMaxHp;
		if (deltaMaxHp > 0) {
			player.hp += deltaMaxHp;
		}
	}
	const fixedHp = Number.isFinite(entry.hp) ? Math.floor(entry.hp) : 0;
	if (fixedHp > 0) {
		player.hp = Math.min(fixedHp, player.maxHp);
	}

	grantSkills(player, entry.skills, "敌人额外技能不存在");
	// Boss 的复制技能只读徽记：以**存档里这一份**为准，展示时不重掷来源、也不重复挂技能
	// （上面那次 grantSkills 已经把复制来的技能挂上了，载体自己一条效果都不带）。
	// 旧档里若混进了本体直接技能，这里也从展示列表中排除——那是展示口径，不动战斗口径。
	const copySkills = getCopySkillIds(entry);
	if (copySkills.length) {
		player.storage[COPY_MARK_SKILL] = copySkills;
		grantSkills(player, [COPY_MARK_SKILL], "复制技能标记载体未注册");
	}
	const abyss = applyAbyssAffixes(player, entry.abyss, abyssContextForEnemy(entry.boss === true));
	// 战斗里点敌人标记要看的就是这几份数据：属性等级、词缀与复制技能一律来自存档
	player.rogueEnhanceInfo = { stats: entry.stats, abyss, copySkills, copySources: entry.skillSources ?? {} };
	player.update();
}

/**
 * 深渊词缀落地：把存档里已定死的 id 列表逐个 addSkill，并挂一个纯标记载体 abyss_affix
 * （敌人身边只出现一个「深渊」徽记，点开看全部词缀，与玩家的单枚「强化」徽记同一套做法）。
 * 清洗上下文由调用方按**最终 boss 状态**给出（`state.js` 读档时用的是同一个函数），
 * 免得某条强化在存档里还留着、进战斗却被这里删掉。
 * @param {object} player 敌方 Player
 * @param {string[]} ids 存档里已定死的词缀 id
 * @param {{ tags?: string[] }} [abyssContext] 与读档清洗同一条口径
 * @returns {string[]} 实际生效的词缀 id
 */
function applyAbyssAffixes(player, ids, abyssContext) {
	const list = normalizeAbyssIds(ids, abyssContext);
	if (!list.length) {
		return list;
	}
	grantSkills(player, list, "深渊强化不存在");
	player.storage[ABYSS_MARK_SKILL] = list;
	grantSkills(player, [ABYSS_MARK_SKILL], "深渊标记载体未注册");
	return list;
}

/**
 * 建局前置校验：run 里已定死的敌方阵容 + 玩家角色是否可用。
 * 单个敌人当前不可用就跳过它；全不可用才报错。返回可用阵容与缺失数，供上层给出明确提示。
 * options.allowBanned：把敌人的跳过判定放宽为「角色存在即可」，禁将（forbidai / 全局禁将 /
 * 本体判禁）不再拦——闯关前 10 关的关卡配置专用（定稿：配置池的角色即使被禁也照抽照打）；
 * 其余战斗路径不传本项，维持原来的 isEnemyUsable 口径。
 */
export function resolveBattle(run, enemies, options = {}) {
	if (!Array.isArray(enemies) || !enemies.length) {
		return { ok: false, error: "本关敌方阵容为空，请重新开始本关" };
	}
	if (!isPlayerUsable(run.characterId)) {
		return { ok: false, error: `角色「${run.characterId || "未选择"}」当前不可用，请重新选择角色` };
	}
	const allowBanned = options?.allowBanned === true;
	const usable = enemies.filter(entry => entry?.characterId && (allowBanned ? characterExists(entry.characterId) : isEnemyUsable(entry.characterId)));
	if (!usable.length) {
		return {
			ok: false,
			error: allowBanned
				? "敌方阵容里的角色在当前游戏中都不存在（配置可能被修改过），请重新开始本关"
				: "敌方阵容里没有当前可用的角色，请重新开始本关",
		};
	}
	return { ok: true, enemies: usable, missing: enemies.length - usable.length };
}

/**
 * 正式开一局。调用方（mode.js）负责在这之前把 currentBattle（含敌方阵容）写进存档，
 * 因此中途刷新/崩溃也不会重掷敌人。
 * @param {object} event 承载本局的 GameEvent
 */
export async function beginBattle(event, run, enemies) {
	clearBattleStockSkills();
	game.prepareArena(1 + enemies.length);
	perfMark("prepareArena 建局");

	// prepareArena 走的 ui.create.players 不会分配 playerid，而本体 addSkill 里
	// 只有 playerid 存在才会把技能写进 lib.hook / lib.hookmap（player.js:11088），
	// 缺了它所有触发类技能都不会触发。
	assignPlayerIds();
	game.me.init(run.characterId);
	game.me.rogueStatRun = { openPanel: () => showBattleStats(run) };
	game.me.rogueCurioRun = { openPanel: () => showBattleCurios(run) };
	// 装备中的技能在这里挂上；group 伙伴由本体 addSkill→addSkillTrigger 内部展开登记，
	// 不进 player.skills（面板只显示主技能），存档与「装备位」统计始终只看 run.skills 本身（背包里的不参战）
	// 先登记原有技能归属，让实际技能 init 中调用固有技能接口也识别本局装备。
	installBattleStockSkills(game.me, run.skills);
	grantSkills(game.me, run.skills, "存档里的技能未注册");
	const bonuses = sumStatEffects(run.stats);
	applyEffects(game.me, bonuses, true);
	applyCurioEffects(game.me, run.curios, run.curioQuality);
	// 万象武装匣：临时技能必须在**原有装备技能之后、故人的心之前**挂上（故人的心要能选中它）。
	// 抽选已在新战斗创建时完成并写进 currentBattle.tempSkill，这里只挂、绝不重抽；
	// addSkill 会一并登记它的触发器与 group 伙伴，所以它在技能面板里是一个正常可发动的技能。
	// 它只活在当前 Player 上：不写 run.skills、不占 SKILL_SLOTS，普通战斗结束随 currentBattle 一起消失。
	// 只属于无尽：闯关存档即使被塞进 tempSkill（异常/改档）也不在这里多挂一个技能，
	// 不能绕过「技能栏最多 3 个、满槽必须替换」的旧机制。
	const tempSkill = run.mode === RUN_MODE.endless && typeof run.currentBattle?.tempSkill === "string"
		? run.currentBattle.tempSkill
		: "";
	if (tempSkill) {
		grantSkills(game.me, [tempSkill], "万象武装匣的临时技能未注册");
	}
	bindMarkTap(game.me.marks?.[STAT_BUFF_SKILL], () => game.me.rogueStatRun.openPanel());
	bindMarkTap(game.me.marks?.[CURIO_SKILL], () => game.me.rogueCurioRun.openPanel());
	game.zhu = game.me;
	markSides(game.me, game.players.slice(1));
	perfMark("玩家初始化与技能挂载");

	for (let i = 0; i < enemies.length; i++) {
		const player = game.players[i + 1];
		if (!player) {
			continue;
		}
		player.init(enemies[i].characterId);
		applyEnemyModifiers(player, enemies[i]);
		// 徽记是在 applyEnemyModifiers 里 addSkill 时才建出来的，所以绑定必须排在它后面。
		// 三枚徽记各开各的面板：属性归属性、深渊归深渊、Boss 的复制技能归复制技能
		bindMarkTap(player.marks?.[STAT_BUFF_SKILL], () => showEnemyEnhance(player));
		bindMarkTap(player.marks?.[ABYSS_MARK_SKILL], () => showEnemyAbyss(player));
		bindMarkTap(player.marks?.[COPY_MARK_SKILL], () => showEnemyCopySkills(player));
	}
	perfMark("敌方初始化与技能挂载（Boss 含复制技能）");
	rogueBattleEnemies = game.players.slice(1, 1 + enemies.length).filter(Boolean);
	game.me.update();

	// 「故人的心」：双方技能都挂完之后、正式开打之前，让玩家把技能当筹码换一次。
	// 取的是**这一场已经算好的效果总表**，与 applyCurioEffects 同一份数据；没有这件奇物时一次判断就过。
	// 结算只作用在战斗里的 Player 上（见 skillSacrifice.js 顶部三条纪律），存档与背包一个字都不动。
	if ((sumCurioEffects(run.curios, run.curioQuality).skillSacrifice ?? 0) > 0) {
		await runSkillSacrifice(game.me, rogueBattleEnemies);
		perfMark("故人的心：开局技能筹码");
	}

	const startHand = BASE_START_HAND + bonuses.startHand;
	// 黑市契约·鲜血契约：进场把当前体力直接置为 1（上限一个字不动，战斗内照常回复）。
	// 时机按本体建局顺序选在**全部会碰体力的初始化**（角色 init / 属性效果 / 奇物 / 临时技能 /
	// 敌方挂载 / 故人的心）之后、`gameStart` 触发**之前**——这是开局前最后一个初始化点，
	// gameStart 与其后的回合循环读到的当前体力都是 1，任何初始化修正都盖不过它；
	// gameStart 之后若被玩家自己的技能回复，那是战斗内的正常回复，契约语义本就允许。
	// 深渊裂隙不是正式战斗，不吃这笔代价、也不在这里清债（正式胜利才解除，见 reward.settleVictory），
	// 所以失败重试、中途退出的恢复进场时照样是 1，不能靠重开规避
	if (run.bloodDebt === true && !run.currentBattle?.rift) {
		game.me.hp = 1;
		game.me.update();
	}
	// 与身份模式一致：先 gameStart，再起手牌，最后进回合循环
	await event.trigger("gameStart");
	perfMark("触发 gameStart");
	game.gameDraw(game.me, player => (player === game.me ? startHand : BASE_START_HAND));
	perfMark("起手发牌 gameDraw");
	game.phaseLoop(game.me);
	perfEnd("已进入回合循环");
	return { enemies: enemies.length };
}

export const SIDE_PLAYER = 0;
export const SIDE_ENEMY = 1;

/**
 * 阵营必须记在 Player 对象上，而不是比较对象身份。
 * 本体五个模式都是这么做的（versus 比较 `from.side == to.side`、identity 比较 identity、chess 比较 side）：
 * 身份比较在跨域/克隆出来的 player 副本上会失效，一旦失效所有人都会被判成同一阵营，
 * 所有「找敌人」的技能（get.attitude(...) < 0）就都找不到目标、无法发动。
 */
export function markSides(me, enemies) {
	if (me) {
		me.rogueSide = SIDE_PLAYER;
	}
	for (const enemy of enemies) {
		enemy.rogueSide = SIDE_ENEMY;
	}
}

export function sideOf(player) {
	if (player?.rogueSide === SIDE_PLAYER || player?.rogueSide === SIDE_ENEMY) {
		return player.rogueSide;
	}
	// 兜底：中途加入的玩家没有标记时按是否本人判断
	return game.me && player === game.me ? SIDE_PLAYER : SIDE_ENEMY;
}

/**
 * 阵营态度：玩家一方为友、其余为敌。量级参照 versus（自己 7、同阵营 6、敌对 -6）。
 * 本体 get.attitude 会无条件调用 get.rawAttitude（get/index.js:6251），
 * 五个本体模式全都提供它——缺了会在 AI 评估出牌目标时直接抛错。
 */
export function rawAttitude(from, to) {
	if (!from || !to) {
		return 0;
	}
	if (from === to) {
		return 7;
	}
	return sideOf(from) === sideOf(to) ? 6 : -6;
}

/** 给场上每个座位分配 playerid——触发类技能登记钩子的前提 */
export function assignPlayerIds() {
	for (const player of game.players) {
		if (player && !player.playerid && typeof player.getId === "function") {
			player.getId();
		}
	}
}

/** 胜负只认「玩家死 / 所有敌人死」，不依赖身份 */
export function checkResult() {
	if (_status.over || !game.me) {
		return;
	}
	if (!game.me.isAlive()) {
		clearBattleState();
		delete game.me.rogueStatRun;
		delete game.me.rogueCurioRun;
		game.over(false);
		return;
	}
	if (rogueBattleEnemies.length && rogueBattleEnemies.every(player => !player.isAlive())) {
		clearBattleState();
		delete game.me.rogueStatRun;
		delete game.me.rogueCurioRun;
		game.over(true);
	}
}
