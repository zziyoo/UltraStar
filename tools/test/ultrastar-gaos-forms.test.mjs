﻿﻿﻿﻿﻿﻿﻿﻿﻿// 宇宙日冕高斯 / 日蚀高斯 / 未来高斯 专项测试（含红黑公共基座）。
// shared 与各包 skills.js 直接 import 浏览器包 noname.js 及 shared 工具，
// 这里剥掉 import 后用最小桩件求值，验证红黑基座、“宇”扩展区、拼点奖励与弃牌堆获得的实际代码路径。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const ultraman = path.join(root, "packages", "ultraman");
const sharedFile = path.join(ultraman, "shared", "skills.js");
const eternalSkillsFile = path.join(ultraman, "packs", "eternal-torch", "skills.js");
const daybreakSkillsFile = path.join(ultraman, "packs", "daybreak", "skills.js");

function loadExports(file, names) {
	const source = fs
		.readFileSync(file, "utf8")
		.replace(/^import[^\n]*;/gm, "")
		.replace(/^export\s+(const|let|var|async function|function)\s+/gm, "$1 ");
	const argNames = ["lib", "game", "ui", "get", "ai", "_status"];
	return new Function(...argNames, `${source}\nreturn {${names.join(",")}};`);
}

function makeCard(name, suit, number, type = "basic", tags = {}) {
	const color = suit === "heart" || suit === "diamond" ? "red" : suit === "spade" || suit === "club" ? "black" : "none";
	return {
		name,
		suit,
		number,
		type,
		color,
		tags,
		gaintag: [],
		pos: null,
		isCard: true,
		addGaintag(tag) {
			if (!this.gaintag.includes(tag)) this.gaintag.push(tag);
		},
		hasGaintag(tag) {
			return this.gaintag.includes(tag);
		},
		removeGaintag(tag) {
			this.gaintag = this.gaintag.filter(value => value !== tag);
		},
	};
}

function makeVCard(name, cards) {
	return { name, cards, isVCard: true };
}

const _status = { mode: "identity", event: null };
const logs = [];
const game = {
	players: [],
	dead: [],
	additionaldead: [],
	events: [],
	createEvent(name) {
		const event = { name, setContent(content) { this.content = content; return this; } };
		this.events.push(event);
		return event;
	},
	phaseNumber: 0,
	roundNumber: 1,
	history: [],
	getAllGlobalHistory(key, filter = () => true) {
		return this.history.filter(filter);
	},
	log(...args) {
		logs.push(args);
	},
	playSkillBgm() {},
};
const ui = {
	cardPile: { childNodes: [] },
	discardPile: { childNodes: [] },
};
const get = {
	mode() {
		return _status.mode;
	},
	player() {
		return _status.event?.player;
	},
	event() {
		return _status.event;
	},
	itemtype(value) {
		if (!value || typeof value !== "object") return undefined;
		if (value.isVCard) return "vcard";
		if (value.isCard) return "card";
		return undefined;
	},
	position(card) {
		return card ? card.pos : null;
	},
	owner(card) {
		return game.players.find(player => player.hand.includes(card));
	},
	suit(card, owner) {
		return owner !== false && card.pos === "h" ? card.suitMod ?? card.suit : card.suit;
	},
	number(card, owner) {
		return owner !== false && card?.pos === "h" ? card.numberMod ?? card.number : card?.number;
	},
	value(card) { return card.aiValue ?? 5; },
	color(card) {
		if (card?.color !== undefined) return card.color;
		const suit = card?.suit;
		if (suit === "heart" || suit === "diamond") return "red";
		if (suit === "spade" || suit === "club") return "black";
		return "none";
	},
	cards(num) {
		const list = [];
		while (num-- > 0 && ui.cardPile.childNodes.length) {
			const card = ui.cardPile.childNodes.shift();
			card.pos = "o";
			list.push(card);
		}
		return list;
	},
	cnNumber(value) {
		return String(value);
	},
	translation(value) {
		return value;
	},
	damageEffect(target, source, viewer) {
		return -get.attitude(viewer, target);
	},
	attitude(from, to) {
		if (!from || !to) return 0;
		if (typeof from.side === "boolean" && typeof to.side === "boolean") return from.side === to.side ? 5 : -5;
		return 1;
	},
};
const ai = {};

const libTable = {
	skill: {},
	translate: {},
	character: {},
	filter: {
		notMe() {},
		all() {
			return true;
		},
	},
};

// 1) 先加载 shared，得到基座技能与弃牌堆工具
const shared = loadExports(sharedFile, ["skills"])(libTable, game, ui, get, ai, _status);

const eternalSkills = loadExports(eternalSkillsFile, ["skills"])(
	libTable,
	game,
	ui,
	get,
	ai,
	_status,
).skills;
const daybreakSkills = loadExports(daybreakSkillsFile, ["skills"])(
	libTable,
	game,
	ui,
	get,
	ai,
	_status,
).skills;

// 3) 模拟本体 game.finishSkill 的 inherit 处理（仅键级覆盖语义）
function applyInherit(table, id) {
	const info = table[id];
	if (!info?.inherit) return;
	const parent = table[info.inherit];
	if (!parent) throw new Error(`inherit 目标不存在: ${info.inherit}`);
	for (const key of Object.keys(parent)) {
		if (info[key] == null) {
			const value = parent[key];
			info[key] = Array.isArray(value) ? value.slice() : value && typeof value === "object" ? { ...value } : value;
		}
	}
}
const skills = {
	...shared.skills,
	...eternalSkills,
	...daybreakSkills,
};
for (const id of ["yzrmgsyuzhou", "rsgsrishi", "wlgswl"]) applyInherit(skills, id);
Object.assign(libTable.skill, skills);
for (const [id, info] of Object.entries(skills)) {
	for (const [name, sub] of Object.entries(info.subSkill ?? {})) libTable.skill[`${id}_${name}`] = sub;
}

let passed = 0;
const failures = [];
async function check(name, fn) {
	try {
		await fn();
		passed++;
		console.log(`  ok   ${name}`);
	} catch (error) {
		failures.push({ name, error });
		console.error(`  FAIL ${name}: ${error.message}`);
	}
}
function assert(condition, message) {
	if (!condition) throw new Error(message);
}
function equal(actual, expected, message) {
	if (actual !== expected) throw new Error(`${message}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`);
}
function resetBoard() {
	ui.cardPile.childNodes.length = 0;
	ui.discardPile.childNodes.length = 0;
	logs.length = 0;
	game.history.length = 0;
	game.events.length = 0;
	game.players.length = 0;
	game.dead.length = 0;
	game.additionaldead.length = 0;
	game.roundNumber = 1;
}

function makePlayer(options = {}) {
	const name = options.name ?? "宇宙日冕高斯";
	const player = {
		name,
		hp: options.hp ?? 4,
		maxHp: options.maxHp ?? 4,
		side: options.side,
		storage: options.storage ?? {},
		skills: options.skills ?? [{ 宇宙日冕高斯: "yzrmgsyuzhou", 日蚀高斯: "rsgsrishi", 未来高斯: "wlgswl" }[name]].filter(Boolean),
		damageHistory: [],
		gainHistory: [],
		customHistory: new Map(),
		gaintagCalls: [],
		hand: options.hand ?? [],
		equipment: options.equipment ?? [],
		cardQueue: options.cardQueue ?? [],
		cardChoices: [],
		expansions: [],
		dead: options.dead ?? false,
		markCalls: [],
		insertCalls: [],
		drawCalls: [],
		gainCalls: [],
		loseCalls: [],
		recoverCalls: [],
		compareQueue: options.compareQueue ?? [],
		noCompareTarget: options.noCompareTarget,
		compareCalls: [],
		lineCalls: [],
		controlQueue: options.controlQueue ?? null,
		targetQueue: options.targetQueue ?? [],
		targetCalls: [],
		damageCalls: [],
		isDamaged() {
			return this.hp < this.maxHp;
		},
		countCards(position) {
			return this.getCards(position).length;
		},
		isIn() {
			return !this.dead;
		},
		hasSkill(id) {
			return this.skills.some(skill => skill === id || skills[skill]?.group?.includes(id));
		},
		getAllHistory(key, filter) {
			const list = key === "damage" ? this.damageHistory : [];
			this.historyQueries = (this.historyQueries ?? 0) + 1;
			this.historyVisits = (this.historyVisits ?? 0) + list.length;
			return filter ? list.filter(filter) : list;
		},
		getHistory(key, filter) {
			let list = key === "gain" ? this.gainHistory : [];
			if (key === "custom") {
				if (!this.customHistory.has(game.roundNumber)) this.customHistory.set(game.roundNumber, []);
				list = this.customHistory.get(game.roundNumber);
			}
			return filter ? list.filter(filter) : list;
		},
		getRoundHistory(key, filter) { return this.getHistory(key, filter); },
		addGaintag(cards, tag) {
			for (const card of Array.isArray(cards) ? cards : [cards]) card.addGaintag(tag);
			this.gaintagCalls.push(["add", tag]);
		},
		removeGaintag(tag, cards) {
			for (const card of cards) card.removeGaintag(tag);
			this.gaintagCalls.push(["remove", tag]);
		},
		getStorage(name2, defaultValue = []) {
			return this.storage[name2] || defaultValue;
		},
		setStorage(name2, value) {
			this.storage[name2] = value;
			return value;
		},
		countExpansions(tag) {
			return this.getExpansions(tag).length;
		},
		getExpansions(tag) {
			return this.expansions.filter(card => card.hasGaintag(tag));
		},
		addToExpansion(cards, source, animate) {
			const list = Array.isArray(cards) ? cards : [cards];
			for (const card of list) {
				const handIndex = this.hand.indexOf(card);
				if (handIndex >= 0) this.hand.splice(handIndex, 1);
				const equipIndex = this.equipment.indexOf(card);
				if (equipIndex >= 0) this.equipment.splice(equipIndex, 1);
				card.pos = "x";
				this.expansions.push(card);
			}
			// 本体 addToExpansion 同步返回可 await 的事件对象，gaintag.add 在 await 前调用
			return {
				gaintag: {
					add: tag => list.forEach(card => card.addGaintag(tag)),
				},
			};
		},
		markSkill(skill, sync) {
			this.markCalls.push(["mark", skill, sync]);
		},
		unmarkSkill(skill) {
			this.markCalls.push(["unmark", skill]);
		},
		async loseToDiscardpile(cards) {
			const list = Array.isArray(cards) ? cards : [cards];
			for (const card of list) {
				const index = this.expansions.indexOf(card);
				if (index >= 0) this.expansions.splice(index, 1);
				card.pos = "d";
				ui.discardPile.childNodes.push(card);
			}
			this.loseCalls.push(list.slice());
		},
		async gain(cards, animate) {
			const list = Array.isArray(cards) ? cards.slice() : [cards];
			for (const card of list) {
				const pileIndex = ui.cardPile.childNodes.indexOf(card);
				if (pileIndex >= 0) ui.cardPile.childNodes.splice(pileIndex, 1);
				const discardIndex = ui.discardPile.childNodes.indexOf(card);
				if (discardIndex >= 0) ui.discardPile.childNodes.splice(discardIndex, 1);
				const expansionIndex = this.expansions.indexOf(card);
				if (expansionIndex >= 0) this.expansions.splice(expansionIndex, 1);
				card.pos = "h";
				if (!this.hand.includes(card)) this.hand.push(card);
			}
			this.gainCalls.push(list.slice());
			return list;
		},
		hasUseTarget(card) { return card.aiUsable ?? true; },
		getUseValue(card) { return card.aiUseValue ?? (this.hasUseTarget(card) ? 5 : 0); },
		getCards(position) {
			if (position === "h") return this.hand.slice();
			if (position === "he") return [...this.hand, ...this.equipment];
			if (position === "x") return this.expansions.slice();
			return [...this.hand, ...this.expansions];
		},
		hasCard(filter, position) {
			return this.getCards(position ?? "h").some(filter);
		},
		insertPhase(skill) {
			this.insertCalls.push(skill);
			const next = { player: this, name: "phase", next: [], setContent(content) { this.content = content; return this; } };
			this.insertEvents ??= [];
			this.insertEvents.push(next);
			return next;
		},
		async draw(num = 1) {
			this.drawCalls.push(num);
			for (let i = 0; i < num; i++) this.hand.push(makeCard("shan", "heart", 1));
		},
		async damage(num, source) {
			this.damageCalls.push({ num, source });
			this.hp -= num;
		},
		canCompare(target, goon) {
			// 本体第二个参数仅允许发起方暂时没有手牌。
			return target !== this && (goon === true || this.hand.length > 0) && target.hand.length > 0 && !options.noCompareSource && !target.noCompareTarget;
		},
		chooseCard(config) {
			this.cardChoices.push(config);
			return {
				set(key, value) { config[key] = value; return this; },
				async forResult() {
					const candidates = player.getCards(config.position);
					const card = player.cardQueue.shift() ?? (options.aiChoose ? candidates.slice().sort((a, b) => config.ai(b) - config.ai(a))[0] : candidates[0]);
					return card && candidates.includes(card) ? { bool: true, cards: [card] } : { bool: false };
				},
			};
		},
		chooseTarget(prompt, forced, filter = () => true) {
			const event = { player, prompt, forced };
			return {
				set(key, value) {
					event[key] = value;
					return this;
				},
				async forResult() {
					const previous = _status.event;
					_status.event = event;
					try {
						const candidates = game.players.filter(target => target.isIn() && filter(null, player, target));
						player.targetCalls.push({ ...event, candidates });
						const picked = player.targetQueue.shift() ?? candidates.slice().sort((a, b) => event.ai(b) - event.ai(a))[0];
						assert(candidates.includes(picked), "日蚀只能选择合法目标");
						return { bool: true, targets: [picked] };
					} finally {
						_status.event = previous;
					}
				},
			};
		},
		chooseToCompare(target) {
			this.compareCalls.push(target);
			const result = this.compareQueue.shift() ?? { bool: true, winner: this };
			const api = {
				result,
				set() {
					return api;
				},
				async forResult() {
					return result;
				},
			};
			return api;
		},
		line(target) {
			this.lineCalls.push(target);
		},
		chooseControl(...choices) {
			this.controlChoices ??= [];
			this.controlChoices.push(choices.slice());
			const state = { choices, prompt: null, sets: {} };
			const api = {
				sets: state.sets,
				set(key, value) {
					state.sets[key] = value;
					return api;
				},
				async forResult() {
					const previous = _status.event;
					_status.event = { player, ...state.sets };
					try {
						const decision = player.controlQueue?.shift() ?? state.sets.ai();
						const control = typeof decision === "number" ? choices[decision] : decision;
						assert(choices.includes(control), "技能应返回合法选项");
						return { control };
					} finally {
						_status.event = previous;
					}
				},
			};
			return api;
		},
		async recover(num) {
			this.recoverCalls.push(num);
			this.hp = Math.min(this.maxHp, this.hp + num);
		},
	};
	return player;
}

function pileCard(name, suit, number, pos) {
	const card = makeCard(name, suit, number);
	card.pos = pos ?? "c";
	if (pos === "d") ui.discardPile.childNodes.push(card);
	else ui.cardPile.childNodes.push(card);
	return card;
}

console.log("宇宙日冕 / 日蚀 / 未来（红黑公共基座）");

await check("三名新角色登记齐全：角色、称号、前缀、介绍与素材", () => {
	const eternalChars = fs.readFileSync(path.join(ultraman, "packs", "eternal-torch", "characters.js"), "utf8");
	const daybreakChars = fs.readFileSync(path.join(ultraman, "packs", "daybreak", "characters.js"), "utf8");
	const eternalMeta = fs.readFileSync(path.join(ultraman, "packs", "eternal-torch", "characters-meta.js"), "utf8");
	const daybreakMeta = fs.readFileSync(path.join(ultraman, "packs", "daybreak", "characters-meta.js"), "utf8");
	assert(eternalChars.includes("宇宙日冕高斯") && eternalChars.includes("日蚀高斯"), "eternal-torch 角色未登记");
	assert(daybreakChars.includes("未来高斯"), "daybreak 角色未登记");
	for (const [name, title, prefix] of [
		["宇宙日冕高斯", "光辉与宇宙", "宇宙日冕"],
		["日蚀高斯", "仁慈与力量", "日蚀"],
	]) {
		assert(eternalMeta.includes(`${name}: "${title}"`), `${name} 称号`);
		assert(eternalMeta.includes(`${name}_prefix: "${prefix}"`), `${name} 前缀`);
	}
	assert(daybreakMeta.includes('未来高斯: "未来与希望"'), "未来高斯 称号");
	assert(daybreakMeta.includes('未来高斯_prefix: "未来"'), "未来高斯 前缀");
	const bootstrap = fs.readFileSync(path.join(root, "src", "core", "bootstrap.js"), "utf8");
	for (const [prefix, color] of [
		["宇宙日冕", "#A276E8"],
		["日蚀", "#F3B544"],
		["未来", "#27E6D2"],
	]) {
		assert(bootstrap.includes(`lib.namePrefix.set("${prefix}", { color: "${color}"`), `${prefix} 前缀颜色未注册`);
	}
	const registry = fs.readFileSync(path.join(root, "src", "core", "registry.js"), "utf8");
	for (const name of ["宇宙日冕高斯", "日蚀高斯", "未来高斯"]) {
		assert(registry.includes(`"${name}"`), `${name} 未进入 CHARACTER_ORDER`);
	}
	// 角色字段与占位图（复用现有高斯图片，文件必须真实存在）
	const eternalModule = loadExports(path.join(ultraman, "packs", "eternal-torch", "characters.js"), ["characters"])(
		libTable,
		game,
		ui,
		get,
		ai,
		_status,
	).characters;
	const daybreakModule = loadExports(path.join(ultraman, "packs", "daybreak", "characters.js"), ["characters"])(
		libTable,
		game,
		ui,
		get,
		ai,
		_status,
	).characters;
	const expectations = [
		[eternalModule["宇宙日冕高斯"], "yzrmgsyuzhou"],
		[eternalModule["日蚀高斯"], "rsgsrishi"],
		[daybreakModule["未来高斯"], "wlgswl"],
	];
	for (const [info, skill] of expectations) {
		assert(info, "角色信息缺失");
		equal(info.sex, "male", "性别");
		equal(info.group, "ao", "势力");
		equal(info.hp, 4, "体力");
		equal(info.names, "null|高斯", "names");
		equal(info.skills.join(","), skill, "技能");
		const imgPath = path.join(root, info.img.slice("extension/奥特之星/".length));
		assert(fs.existsSync(imgPath), `占位立绘不存在: ${info.img}`);
	}
});

await check("红黑基座：inherit 结构正确，不携带日冕的花色强化", () => {
	assert(skills.aohonghei, "基座技能缺失");
	assert(JSON.stringify(skills.aohonghei.group) === JSON.stringify(["aohonghei_use", "aohonghei_mark"]), "基座 group");
	assert(skills.aohonghei.subSkill.use.trigger.player === "useCard1", "基座触发时机");
	const expectedGroups = {
		yzrmgsyuzhou: ["aohonghei_use", "aohonghei_mark", "yzrmgsyuzhou_place", "yzrmgsyuzhou_gain"],
		rsgsrishi: ["aohonghei_use", "aohonghei_mark", "rsgsrishi_pindian"],
		wlgswl: ["aohonghei_use", "aohonghei_mark", "wlgswl_gain", "wlgswl_reset"],
	};
	for (const id of ["yzrmgsyuzhou", "rsgsrishi", "wlgswl"]) {
		equal(skills[id].inherit, "aohonghei", `${id} inherit 指向`);
		// group 必须显式列出基座 use 与全部自身子技能（引擎 expandSkills 只展开 group 引用）
		assert(JSON.stringify(skills[id].group) === JSON.stringify(expectedGroups[id]), `${id} group`);
		for (const entry of expectedGroups[id].filter(entry => !entry.startsWith("aohonghei_"))) {
			assert(skills[id].subSkill[entry.slice(id.length + 1)], `${id} group 引用的子技能已定义: ${entry}`);
		}
		equal(skills[id].locked, true, `${id} 锁定技`);
		assert(skills[id].mod === undefined, `${id} 不应继承任何 mod`);
		assert(skills[id].subSkill.use === undefined, `${id} 不应继承基座 use 子技能对象`);
	}
	// 既有日冕六项效果不受影响
	const rmgs = eternalSkills.rmgsrimian;
	assert(
		JSON.stringify(rmgs.group) ===
			JSON.stringify(["rmgsrimian_use", "rmgsrimian_heart", "rmgsrimian_spade", "rmgsrimian_gain", "rmgsrimian_mark", "rmgsrimian_suits"]),
		"日冕 group 被改动",
	);
	assert(rmgs.mod && rmgs.mod.targetInRange && rmgs.mod.cardUsable, "日冕 mod 被改动");
	// 分包技能 id 与 shared 无冲突
	const sharedIds = new Set(Object.keys(shared.skills));
	for (const id of Object.keys(eternalSkills)) assert(!sharedIds.has(id), `eternal-torch 技能重复: ${id}`);
	for (const id of Object.keys(daybreakSkills)) assert(!sharedIds.has(id), `daybreak 技能重复: ${id}`);
});

await check("红黑基座：红牌只额外结算一次，黑牌全体不可响应", async () => {
	const use = skills.aohonghei.subSkill.use;
	game.players = [makePlayer({ name: "甲" }), makePlayer({ name: "乙" })];
	const directHit = Object.assign([], {
		addArray(cards) {
			this.push(...cards);
		},
	});
	const redSha = makeCard("sha", "heart", 5);
	const redTrigger = { card: redSha, effectCount: 1, directHit };
	assert(use.filter(redTrigger), "红牌 filter");
	await use.content({}, redTrigger, game.players[0]);
	equal(redTrigger.effectCount, 2, "红牌额外结算次数");
	equal(redTrigger.directHit.length, 0, "红牌不应加 directHit");
	const blackSha = makeCard("sha", "spade", 5);
	const blackDirectHit = Object.assign([], {
		addArray(cards) {
			this.push(...cards);
		},
	});
	const blackTrigger = { card: blackSha, effectCount: 1, directHit: blackDirectHit };
	await use.content({}, blackTrigger, game.players[0]);
	equal(blackTrigger.effectCount, 1, "黑牌不应额外结算");
	equal(blackTrigger.directHit.length, game.players.length, "黑牌 directHit 覆盖全体玩家");
	const noneCard = makeCard("tao", "heart", 3);
	const noneTrigger = { card: noneCard, effectCount: 1, directHit: Object.assign([], { addArray() {} }) };
	await use.content({}, noneTrigger, game.players[0]);
	equal(noneTrigger.effectCount, 2, "红桃仍走红牌分支");
});

await check("getNewDiscardCards：loseAsync 包装去重与位置过滤", () => {
	const inDiscard = makeCard("sha", "spade", 7);
	inDiscard.pos = "d";
	const taken = makeCard("shan", "heart", 7);
	taken.pos = "h";
	const wrapped = {
		name: "lose",
		getd: () => [inDiscard, taken],
		getParent: () => ({ name: "loseAsync" }),
	};
	equal(shared.skills.aohonghei.getNewDiscardCards(wrapped).length, 0, "loseAsync 直属子 lose 事件应跳过");
	const standalone = {
		name: "lose",
		getd: () => [inDiscard, taken],
		getParent: () => ({ name: "discard" }),
	};
	const result = shared.skills.aohonghei.getNewDiscardCards(standalone);
	equal(result.length, 1, "独立 lose 只保留仍在弃牌堆的牌");
	equal(result[0], inDiscard, "独立 lose 保留的牌");
	const cardsDiscardEvent = {
		name: "cardsDiscard",
		getd: () => [inDiscard],
	};
	equal(shared.skills.aohonghei.getNewDiscardCards(cardsDiscardEvent)[0], inDiscard, "cardsDiscard 事件返回其牌");
	const swapped = makeCard("tao", "diamond", 9);
	swapped.pos = "d";
	const replaceEquipLose = {
		name: "lose",
		cards: [swapped],
		getd: () => [],
		getParent: () => ({ name: "replaceEquip" }),
	};
	const swappedCards = shared.skills.aohonghei.getNewDiscardCards(replaceEquipLose);
	equal(swappedCards.length, 1, "装备替换弃牌（getlx=false）计入弃牌堆");
	equal(swappedCards[0], swapped, "装备替换弃牌返回被替换的装备");
	const noGetd = { name: "phaseBegin" };
	equal(shared.skills.aohonghei.getNewDiscardCards(noGetd).length, 0, "无 getd 的事件安全返回空");
});

await check("宇宙：每轮开始与自己的回合开始分别摸一张并选择一张牌作为宇", async () => {
	resetBoard();
	const place = skills.yzrmgsyuzhou.subSkill.place;
	const hand = makeCard("sha", "spade", 9);
	const equip = makeCard("zhuge", "club", 1, "equip");
	const player = makePlayer({ hand: [hand], equipment: [equip], cardQueue: [hand, equip] });
	game.players = [player];
	const other = makePlayer({ name: "别人" });
	equal(place.trigger.global, "roundStart", "每轮开始时触发");
	equal(place.trigger.player, "phaseBegin", "仅自己回合开始时触发");
	assert(place.filter({ player: other }, player, "roundStart"), "轮开始触发");
	assert(!place.filter({ player: other }, player, "phaseBegin"), "无关回合不触发");
	assert(place.filter({ player }, player, "phaseBegin"), "自己回合触发");
	await place.content({}, { player: other }, player);
	equal(player.drawCalls.join(","), "1", "轮开始先摸一张");
	equal(player.expansions[0], hand, "选择手牌作为宇，不是额外取牌堆顶");
	assert(!player.hand.includes(hand), "宇离开手牌区");
	await place.content({}, { player }, player);
	equal(player.drawCalls.join(","), "1,1", "两个独立时机各摸一张");
	equal(player.expansions[1], equip, "可选择装备牌");
	assert(!player.equipment.includes(equip), "宇离开装备区");
	assert(player.expansions.every(card => card.hasGaintag("yzrmgsyuzhou_yu")), "宇有扩展标记");
	assert(player.markCalls.some(call => call[1] === "yzrmgsyuzhou_yu"), "宇标记显示");
	equal(skills.yzrmgsyuzhou.subSkill.yu.intro.content, "expansion", "宇显示扩展牌");
	await skills.yzrmgsyuzhou.onremove(player);
	equal(player.expansions.length, 0, "技能移除清理剩余宇");
	assert(ui.discardPile.childNodes.includes(hand) && ui.discardPile.childNodes.includes(equip), "剩余宇进入弃牌堆");
});

await check("宇宙：相同点数入弃牌堆触发，不同点数不触发", async () => {
	resetBoard();
	const gain = skills.yzrmgsyuzhou.subSkill.gain;
	const player = makePlayer();
	game.players = [player];
	const yu = makeCard("sha", "club", 6);
	yu.addGaintag("yzrmgsyuzhou_yu");yu.pos = "x";player.expansions.push(yu);
	const card = pileCard("shan", "heart", 6, "d");
	assert(gain.filter({ name: "cardsDiscard", getd: () => [card] }, player), "点数相同但花色不同也触发");
	const different = pileCard("shan", "heart", 5, "d");
	assert(!gain.filter({ name: "cardsDiscard", getd: () => [different] }, player), "点数不同不触发");
});

await check("宇宙：同点数宇自身的花色点数组合取并集、直接获得匹配宇并插入一次额外回合", async () => {
	resetBoard();
	const gain = skills.yzrmgsyuzhou.subSkill.gain;
	const player = makePlayer({ hand: Array.from({ length: 4 }, () => makeCard("sha", "heart", 3)) });
	game.players = [player];
	const yu6 = makeCard("sha", "club", 6), yu6b = makeCard("tao", "spade", 6), yu8 = makeCard("tao", "diamond", 8), yu9 = makeCard("sha", "heart", 9);
	for (const yu of [yu6, yu6b, yu8, yu9]) { yu.addGaintag("yzrmgsyuzhou_yu"); yu.pos = "x"; player.expansions.push(yu); }
	const disc1 = pileCard("shan", "heart", 6, "d"), disc2 = pileCard("tao", "diamond", 6, "d"), disc3 = pileCard("sha", "club", 8, "d");
	const pile1 = pileCard("wugu", "club", 6), pile2 = pileCard("juedou", "spade", 6), pile3 = pileCard("sha", "diamond", 8, "d");
	const wrongSuit = pileCard("sha", "heart", 6), wrongNum = pileCard("sha", "club", 8), irrelevant = pileCard("sha", "heart", 7, "d");
	const batch = [disc1, disc2, disc3, irrelevant, disc1];
	await gain.content({}, { name: "cardsDiscard", getd: () => batch }, player);
	const gained = player.gainCalls.flat();
	for (const card of [yu6, yu6b, yu8, pile1, pile2, pile3]) assert(gained.includes(card), "应获得匹配的宇/花色点数组合牌");
	for (const card of [disc1, disc2, disc3, wrongSuit, wrongNum, irrelevant, yu9]) assert(!gained.includes(card), "不能获得未匹配的牌");
	equal(new Set(gained).size, gained.length, "不重复获得");
	equal(player.loseCalls.length, 0, "宇直接获得，未进入弃牌堆");
	assert(player.expansions.includes(yu9), "不匹配宇保留");
	equal(player.insertCalls.length, 1, "一批触发一次额外回合且与获得同时生效");
	equal(skills.yzrmgsyuzhou.getUsedNumbers(player).join(","), "6,8", "同批额外回合记录全部匹配点数");
	assert(!player.controlChoices, "没有二选一");
	assert(!gain.filter({ name: "cardsDiscard", getd: () => batch }, player), "已获得的牌和宇不会重复触发");
});

await check("宇宙：方块3触发黑桃3的宇，只收黑桃3的组合", async () => {
	resetBoard();
	const player = makePlayer(); game.players = [player];
	const yu = makeCard("jiu", "spade", 3);
	yu.addGaintag("yzrmgsyuzhou_yu"); yu.pos = "x"; player.expansions.push(yu);
	const trigger = pileCard("shunshou", "diamond", 3, "d");
	const sameDeck = pileCard("sha", "spade", 3), sameDiscard = pileCard("jiu", "spade", 3, "d");
	const wrongSuit = pileCard("tao", "diamond", 3), wrongRank = pileCard("sha", "spade", 4);
	const gain = skills.yzrmgsyuzhou.subSkill.gain;
	assert(gain.filter({name:"cardsDiscard",getd:()=>[trigger]}, player), "方块3可以触发黑桃3的宇");
	await gain.content({}, {name:"cardsDiscard",getd:()=>[trigger]}, player);
	const gained = player.gainCalls.flat();
	assert([yu,sameDeck,sameDiscard].every(card=>gained.includes(card)), "获得宇及牌堆弃牌堆中所有黑桃3");
	assert([trigger,wrongSuit,wrongRank].every(card=>!gained.includes(card)), "不收方块3或异点黑桃");
});

await check("宇宙：AI 优先同点留可打的牌，难用牌置宇", async () => {
	resetBoard();
	const playable = makeCard("shunshou","diamond",3); playable.aiValue=5; playable.aiUsable=true; playable.aiUseValue=6;
	const difficult = makeCard("shan","spade",3); difficult.aiValue=7; difficult.aiUsable=false;
	const unique = makeCard("sha","club",9); unique.aiValue=1; unique.aiUsable=false;
	const player = makePlayer({hand:[playable,difficult,unique],aiChoose:true});game.players=[player];
	await skills.yzrmgsyuzhou.subSkill.place.content({}, {player}, player);
	assert(player.expansions.includes(difficult), "AI 实际选择难用且同点的牌");
	// 评分函数需要按选择时的牌区验证，而非硬编码卡名。
	player.hand.push(difficult);
	const score=player.cardChoices[0].ai;
	assert(score(difficult)>score(playable), "同点保留更容易打出的顺手");
	assert(score(difficult)>score(unique), "同点优先于无配对的低价值牌");
	assert(playable !== difficult, "不能把自己视作配对");
});

await check("宇宙：全部宇获得后保留本轮点数标记，仍执行一次额外回合", async () => {
	resetBoard();const player = makePlayer();game.players = [player];
	const yu = makeCard("shan", "spade", 2);yu.addGaintag("yzrmgsyuzhou_yu");yu.pos = "x";player.expansions.push(yu);
	const discarded = pileCard("sha", "club", 2, "d");
	await skills.yzrmgsyuzhou.subSkill.gain.content({}, { name: "cardsDiscard", getd: () => [discarded] }, player);
	assert(player.hand.includes(yu) && !player.hand.includes(discarded), "点数相同但花色不同的触发牌不获得");
	assert(player.markCalls.some(call => call[0] === "mark" && call[1] === "yzrmgsyuzhou_yu"), "无剩余宇仍显示本轮已触发点数");
	equal(player.insertCalls.length, 1, "奖励额外回合");
});

const pindian = skills.rsgsrishi.subSkill.pindian;
const opponent = (options = {}) => makePlayer({ name: "对手", hand: [makeCard("shan", "heart", 3)], side: false, ...options });
const eclipse = (options = {}) => makePlayer({ name: "日蚀高斯", side: true, ...options });

await check("日蚀：仅对可拼点的其他角色触发，发起方可以先摸牌", () => {
	const player = eclipse();
	const enemy = opponent();
	const canTrigger = target => pindian.filter({ card: makeCard("sha", "spade", 7), targets: [target] }, player);
	assert(pindian.forced && pindian.trigger.player === "useCardAfter", "使用牌后强制发动");
	assert(canTrigger(enemy), "日蚀空手也可以先摸牌再拼点");
	player.hand.push(makeCard("sha", "spade", 6));
	assert(!canTrigger(player), "只对自己使用不触发");
	assert(!canTrigger(opponent({ dead: true })), "死亡目标不触发");
	assert(!canTrigger(opponent({ hand: [] })), "空手目标不触发");
	assert(!canTrigger(opponent({ noCompareTarget: true })), "禁止成为拼点目标时不触发");
	assert(!pindian.filter({ targets: [] }, player), "无目标不触发");
	assert(!pindian.filter({ targets: [enemy] }, eclipse({ noCompareSource: true })), "禁止拼点时不触发");
});

await check("日蚀：拼点获胜后可对所选对手造成一点伤害", async () => {
	const player = eclipse({ controlQueue: ["对其造成一点伤害"] });
	const enemy = opponent();
	game.players = [player, enemy];
	await pindian.content({}, { targets: [enemy] }, player);
	equal(player.drawCalls.join(","), "1", "只在拼点前摸一张牌");
	equal(player.compareCalls[0], enemy, "与指定目标拼点");
	equal(enemy.damageCalls.length, 1, "伤害一次");
	equal(enemy.damageCalls[0].source, player, "伤害来源为日蚀");
	equal(enemy.hp, 3, "失去一点体力");
	equal(player.targetCalls.length, 1, "未选择第二个奖励");
});

await check("日蚀：获胜后可令自己、拼点对手或第三人回复并摸两张", async () => {
	for (const index of [0, 1, 2]) {
		const player = eclipse({ hp: 2, controlQueue: ["令一名角色回复一点体力并摸两张牌"] });
		const enemy = opponent({ hp: 2 });
		const ally = opponent({ hp: 2, side: true });
		game.players = [player, enemy, ally];
		const recipient = game.players[index];
		player.targetQueue.push(enemy, recipient);
		await pindian.content({}, { targets: [enemy] }, player);
		equal(recipient.hp, 3, "选择的角色回复一点体力");
		equal(recipient.drawCalls.join(","), index === 0 ? "1,2" : "2", "同一角色获得摸牌奖励");
		equal(enemy.damageCalls.length, 0, "未同时造成伤害");
		for (const other of game.players.filter(p => p !== recipient)) {
			equal(other.hp, 2, "未选中的角色不回复");
			equal(other.drawCalls.length, other === player ? 1 : 0, "未选中的角色不额外摸牌");
		}
	}
});

await check("日蚀：平局或落败双方各摸一张，取消拼点不发奖励", async () => {
	for (const result of [{ bool: false, tie: true }, { bool: false }, { cancelled: true }]) {
		const player = eclipse({ compareQueue: [result] });
		const enemy = opponent();
		game.players = [player, enemy];
		await pindian.content({}, { targets: [enemy] }, player);
		equal(player.drawCalls.join(","), result.cancelled ? "1" : "1,1", "日蚀先摸一张，未赢时再摸一张");
		equal(enemy.drawCalls.join(","), result.cancelled ? "" : "1", "对手仅在拼点完成后摸牌");
		assert(!player.controlChoices, "未获胜时不选择伤害或回复");
	}
});

await check("日蚀：多目标红牌额外结算后只选择一人拼点，排除无效目标", async () => {
	const first = opponent(), second = opponent(), empty = opponent({ hand: [] }), other = opponent();
	const player = eclipse({ targetQueue: [second], controlQueue: ["对其造成一点伤害"] });
	game.players = [player, first, second, empty, other];
	const event = { card: makeCard("wanjian", "heart", 7, "trick"), effectCount: 1, targets: [player, first, second, second, empty] };
	await skills.aohonghei.subSkill.use.content({}, event, player);
	equal(event.effectCount, 2, "红牌额外结算");
	assert(pindian.filter(event, player), "多目标应触发");
	await pindian.content({}, event, player);
	const choice = player.targetCalls[0];
	assert(choice.forced, "必须选择一名角色拼点");
	equal(choice.targets.length, 2, "可选目标去重");
	assert(choice.candidates.length === 2 && choice.candidates.includes(first) && choice.candidates.includes(second), "只能选择原目标中可拼点的其他角色");
	equal(player.lineCalls.length, 1, "只提示一次");
	equal(player.lineCalls[0], second, "提示选择的目标");
	equal(player.compareCalls.length, 1, "只拼点一次");
	equal(player.compareCalls[0], second, "与所选目标拼点");
	equal(player.drawCalls.join(","), "1", "只摸一次拼点牌");
	equal(first.hp, 4, "未选中目标不受影响");
	equal(second.hp, 3, "只伤害选中的目标");
});

await check("日蚀 AI：优先拼点敌方，濒危敌人受伤，否则优先帮助受伤友方", async () => {
	for (const hp of [1, 4]) {
		const player = eclipse();
		const ally = opponent({ side: true, hp: 2 });
		const enemy = opponent({ hp });
		game.players = [player, ally, enemy];
		await pindian.content({}, { targets: [ally, enemy] }, player);
		equal(player.compareCalls[0], enemy, "优先与敌方拼点");
		equal(enemy.damageCalls.length, hp === 1 ? 1 : 0, "对濒危敌人优先造成伤害");
		equal(ally.hp, hp === 1 ? 2 : 3, "选择帮助时优先回复受伤友方");
		equal(ally.drawCalls.join(","), hp === 1 ? "" : "2", "回复目标同时摸两张");
	}
});

function recordDamage(card, cards, extra = {}) {
 const victim = makePlayer({ name: "伤害承受者" });
 if (!game.players.includes(victim)) game.players.push(victim);
 const damage = { name: "damage", num: 1, card, cards, player: victim, ...extra };
 victim.damageHistory.push(damage);
 game.history.push(damage);
 return damage;
}
await check("未来：技能获得前的实体、转化与复合牌历史伤害持续生效", () => {
 resetBoard();
 const gain = skills.wlgswl.subSkill.gain;
 const player = makePlayer({ name: "未来高斯" });
 const cards = [makeCard("sha", "spade", 7), makeCard("shan", "heart", 3), makeCard("tao", "diamond", 9)];
 cards.forEach(card => card.pos = "d");
 recordDamage(cards[0]);
 recordDamage(makeVCard("huogong", [cards[1], cards[2]]), [cards[1], cards[2]]);
 for (const card of cards) assert(!gain.filter({ name: "cardsDiscard", getd: () => [card] }, player), "历史伤害载体不可获得");
 const clean = makeCard("sha", "spade", 7);
 clean.pos = "d";
 assert(gain.filter({ name: "cardsDiscard", getd: () => [clean] }, player), "同名同点数的不同实体不能共享记录");
 cards[0].pos = "h";
 cards[0].pos = "d";
 assert(!gain.filter({ name: "cardsDiscard", getd: () => [cards[0]] }, player), "移动或重新使用不清空历史");
});
await check("未来：取消、零点、视为伤害及无实体虚拟牌不污染实体", () => {
 resetBoard();
 const gain = skills.wlgswl.subSkill.gain;
 const player = makePlayer({ name: "未来高斯" });
 for (const extra of [{ num: 0 }, { unreal: true }, { cancelled: true }]) {
  const card = makeCard("sha", "spade", 7);
  card.pos = "d";
  const damage = recordDamage(card, undefined, extra);
  if (extra.cancelled) damage.player.damageHistory.length = 0;
  assert(gain.filter({ name: "cardsDiscard", getd: () => [card] }, player), "未实际造成伤害仍可获得");
 }
 recordDamage(makeVCard("sha", []));
 const card = makeCard("sha", "club", 8);
 card.pos = "d";
 assert(gain.filter({ name: "cardsDiscard", getd: () => [card] }, player), "纯虚拟伤害不影响同名实体");
});
await check("未来：未造成伤害的牌可获得，造成过伤害的牌不可获得", async () => {
	const gain = skills.wlgswl.subSkill.gain;
	const player = makePlayer({ name: "未来高斯" });
	game.players = [player];
	const cleanSha = makeCard("sha", "spade", 7);
	cleanSha.pos = "d";
	const dirtySha = makeCard("sha", "club", 8);
	recordDamage(dirtySha);
	dirtySha.pos = "d";
	const event = { name: "cardsDiscard", getd: () => [cleanSha, dirtySha] };
	assert(gain.filter(event, player), "存在可获得的牌应触发");
	// content：只获得未造成伤害的牌
	await gain.content({}, event, player);
	assert(player.hand.includes(cleanSha), "未造成伤害的杀已获得");
	assert(!player.hand.includes(dirtySha), "造成过伤害的牌不获得");
	equal(player.getStorage("wlgswl_used").join(","), "sha", "牌名记录");
});

await check("未来：同名手牌阻止获得，非伤害牌进入弃牌堆可正常获得", async () => {
	const gain = skills.wlgswl.subSkill.gain;
	const taoInHand = makeCard("tao", "heart", 3);
	const player = makePlayer({ name: "未来高斯", hand: [taoInHand] });
	game.players = [player];
	const taoDiscard = makeCard("tao", "diamond", 9);
	taoDiscard.pos = "d";
	const wugu = makeCard("wugu", "heart", 1);
	wugu.pos = "d";
	const event = { name: "lose", getd: () => [taoDiscard, wugu], getParent: () => ({ name: "discard" }) };
	await gain.content({}, event, player);
	assert(!player.hand.includes(taoDiscard), "手牌已有同名牌不获得");
	assert(player.hand.includes(wugu), "非伤害牌正常获得");
});

await check("未来：同回合每种牌名只获得一次，换回合后重置", async () => {
	const gain = skills.wlgswl.subSkill.gain;
	const reset = skills.wlgswl.subSkill.reset;
	const player = makePlayer({ name: "未来高斯" });
	game.players = [player];
	const sha1 = makeCard("sha", "spade", 7);
	sha1.pos = "d";
	const event1 = { name: "cardsDiscard", getd: () => [sha1] };
	await gain.content({}, event1, player);
	equal(player.hand.length, 1, "第一张获得");
	const sha2 = makeCard("sha", "club", 8);
	sha2.pos = "d";
	const event2 = { name: "cardsDiscard", getd: () => [sha2] };
	assert(!gain.filter(event2, player), "同回合同名不触发");
	await gain.content({}, event2, player);
	equal(player.hand.length, 1, "同回合同名不重复获得");
	const juedou = makeCard("juedou", "spade", 9);
	juedou.pos = "d";
	assert(gain.filter({ name: "cardsDiscard", getd: () => [juedou] }, player), "不同牌名分别计数");
	// 全场回合开始重置
	assert(reset.filter({ player: makePlayer({ name: "别人" }) }, player), "任意角色回合开始都重置");
	game.phaseNumber++;
	await reset.content({}, {}, player);
	equal(player.getStorage("wlgswl_used").length, 0, "重置后牌名记录清空");
	// 已获得的名牌仍在手牌时依旧受限；移出后新回合可重新获得
	assert(!gain.filter(event2, player), "手牌仍有同名牌时不获得");
	player.hand.length = 0;
	assert(gain.filter(event2, player), "换回合后同名可再次获得");
	await gain.content({}, event2, player);
	equal(player.hand.length, 1, "新回合重新获得");
});

await check("未来：一次事件多张同名牌只获得其中一张", async () => {
	const gain = skills.wlgswl.subSkill.gain;
	const player = makePlayer({ name: "未来高斯" });
	game.players = [player];
	const shan1 = makeCard("shan", "heart", 3);
	const shan2 = makeCard("shan", "diamond", 4);
	shan1.pos = "d";
	shan2.pos = "d";
	const event = { name: "lose", getd: () => [shan1, shan2], getParent: () => ({ name: "discard" }) };
	await gain.content({}, event, player);
	assert(player.hand.includes(shan1) !== player.hand.includes(shan2), "两张同名牌只获得一张");
	equal(player.getStorage("wlgswl_used").join(","), "shan", "牌名只记录一次");
});

await check("未来：被其他效果先拿走的牌不会重复获得", async () => {
	const gain = skills.wlgswl.subSkill.gain;
	const player = makePlayer({ name: "未来高斯" });
	const other = makePlayer({ name: "抢牌者" });
	game.players = [player, other];
	const card = makeCard("shan", "heart", 3);
	card.pos = "d";
	const event = { name: "cardsDiscard", getd: () => [card] };
	assert(gain.filter(event, player), "过滤时牌仍在弃牌堆");
	// 模拟另一角色在两次触发之间把牌拿走
	other.hand.push(card);
	card.pos = "h";
	assert(!gain.filter(event, player), "牌已离开弃牌堆不再触发");
	await gain.content({}, event, player);
	equal(player.hand.length, 0, "不会获得他人已拿走的牌");
});

await check("公共手牌标记：三形态开局、变色、转移、获得及移除技能", async () => {
	for (const id of ["yzrmgsyuzhou", "rsgsrishi", "wlgswl"]) {
		const red = makeCard("shan", "heart", 3), black = makeCard("sha", "spade", 7);
		red.addGaintag("other_skill");
		const player = makePlayer({ skills: [id], hand: [red, black] });
		game.players = [player];
		skills[id].init(player);
		equal(red.hasGaintag("aohonghei_mark_red"), true, "初始红色标记");
		equal(black.hasGaintag("aohonghei_mark_black"), true, "初始黑色标记");
		const mark = skills.aohonghei.subSkill.mark;
		assert(mark.trigger.global.includes("gameDrawEnd"), "初始发牌后必须刷新");
		const calls = player.gaintagCalls.length;
		skills[id].init2(player);
		await mark.content({}, {}, player);
		equal(player.gaintagCalls.length, calls, "重复初始化或刷新不重复添加");
		black.color = "red";
		await mark.content({}, {}, player);
		assert(black.hasGaintag("aohonghei_mark_red") && !black.hasGaintag("aohonghei_mark_black"), "变色替换标记");
		const other = makePlayer({ name: "普通角色", hand: [black] });
		player.hand = [red];
		game.players.push(other);
		await mark.content({}, {}, player);
		assert(!black.hasGaintag("aohonghei_mark_red"), "离手后清理");
		player.skills = [];
		skills[id].onremove(player);
		assert(!red.hasGaintag("aohonghei_mark_red") && red.hasGaintag("other_skill"), "技能移除只清理自有标记");
		player.skills = [id];
		skills[id].init2(player);
		assert(red.hasGaintag("aohonghei_mark_red"), "中途获得技能立即标记");
	}
});
await check("公共手牌标记：多个继承技能共存、持有者之间交换及原日冕隔离", () => {
	const card = makeCard("sha", "heart", 9);
	const first = makePlayer({ skills: ["wlgswl", "rsgsrishi"], hand: [card] });
	const second = makePlayer({ skills: ["yzrmgsyuzhou"] });
	game.players = [first, second];
	skills.wlgswl.init(first);
	first.skills = ["rsgsrishi"];
	skills.wlgswl.onremove(first);
	assert(card.hasGaintag("aohonghei_mark_red"), "移除其中一个基座技能继续保留标记");
	first.hand = [];
	second.hand = [card];
	skills.yzrmgsyuzhou.init(second);
	skills.aohonghei.refreshMarks(first);
	assert(card.hasGaintag("aohonghei_mark_red"), "旧持有者不误清新持有者标记");
	second.skills = ["rmgsrimian"];
	skills.rmgsrimian.init(second);
	skills.yzrmgsyuzhou.onremove(second);
	assert(card.hasGaintag("rmgsrimian_mark_red") && card.hasGaintag("rmgsrimian_mark_heart"), "日冕红黑与花色标记保留");
	assert(!card.hasGaintag("aohonghei_mark_red"), "日冕不获得公共基座标记");
});
await check("公共手牌标记：无关角色得失牌不触发，手牌变动与技能变化照常刷新", () => {
	const player = makePlayer({ skills: ["wlgswl"], hand: [makeCard("shan", "heart", 3)] });
	const other = makePlayer({ name: "别人", hand: [makeCard("sha", "spade", 7)] });
	game.players = [player, other];
	const mark = skills.aohonghei.subSkill.mark;
	assert(!mark.trigger.global.includes("equipAfter"), "装备事件不再全量刷新");
	assert(!mark.trigger.global.includes("addJudgeAfter"), "判定区事件不再全量刷新");
	assert(!mark.trigger.global.includes("addToExpansionAfter"), "扩展区事件不再全量刷新");
	assert(!mark.filter({ name: "gain", player: other, cards: [makeCard("tao", "heart", 1)] }, player), "他人获得牌不刷新");
	assert(mark.filter({ name: "gain", player, cards: [makeCard("tao", "heart", 1)] }, player), "自己获得手牌刷新");
	assert(!mark.filter({ name: "lose", player: other, hs: [makeCard("sha", "spade", 7)] }, player), "他人失去手牌不刷新");
	assert(mark.filter({ name: "lose", player, hs: [makeCard("shan", "heart", 3)] }, player), "自己失去手牌刷新");
	assert(mark.filter({ name: "lose", player, hs: [makeCard("shan", "heart", 3)] }, player), "装备或使用导致离手同样经过 lose.hs 刷新");
	assert(mark.filter({ name: "loseAsync", getl: target => (target === player ? { hs: [makeCard("shan", "heart", 3)] } : { hs: [] }) }, player), "loseAsync 涉及自己手牌刷新");
	assert(!mark.filter({ name: "loseAsync", getl: () => ({ hs: [] }) }, player), "loseAsync 未涉及自己不刷新");
	assert(mark.filter({ name: "changeSkills" }, player), "技能变化始终刷新");
	assert(mark.filter({ name: "die" }, player), "死亡始终清理");
	assert(mark.filter({ name: "phaseBegin" }, player), "回合开始保留兜底刷新");
});
await check("日蚀：摸牌期间自己死亡、目标离场或失去手牌时停止拼点", async () => {
	for (const exit of ["死亡", "离场", "失去手牌"]) {
		const target = opponent();
		const player = eclipse();
		game.players = [player, target];
		player.draw = async () => {
			player.hand.push(makeCard("shan", "diamond", 5));
			if (exit === "死亡") player.dead = true;
			if (exit === "离场") target.dead = true;
			if (exit === "失去手牌") target.hand.length = 0;
		};
		await pindian.content({}, { targets: [target] }, player);
		equal(player.hand.length, 1, "已执行摸牌");
		equal(player.compareCalls.length, 0, exit + "时不再拼点");
	}
});
await check("未来：移除重获不绕过每回合同名限次，缺席回合重置不滞留", async () => {
	resetBoard();
	const player = makePlayer({ name: "未来高斯" });
	const gain = skills.wlgswl.subSkill.gain;
	const first = pileCard("sha", "spade", 3, "d");
	await gain.content({}, { name: "cardsDiscard", getd: () => [first] }, player);
	player.hand = [];
	player.skills = [];
	skills.wlgswl.onremove(player);
	player.skills = ["wlgswl"];
	skills.wlgswl.init2(player);
	const next = pileCard("sha", "club", 4, "d");
	const event = { name: "cardsDiscard", getd: () => [next] };
	assert(!gain.filter(event, player), "同一回合重获仍限制同名");
	game.phaseNumber++;
	assert(gain.filter(event, player), "缺席回合开始也可重新获得");
});
await check("宇宙：获得过程中死亡不再安排额外回合，已经死亡不获得", async () => {
	resetBoard();
	const player = makePlayer();
	const yu = makeCard("sha", "club", 6);
	yu.addGaintag("yzrmgsyuzhou_yu");player.expansions = [yu];
	const gain = player.gain;
	player.gain = async cards => { await gain.call(player, cards); player.dead = true; };
	const match = pileCard("shan", "heart", 6, "d");
	await skills.yzrmgsyuzhou.subSkill.gain.content({}, { name: "cardsDiscard", getd: () => [match] }, player);
	equal(player.gainCalls.length, 1, "获得宇和牌为一次结算");
	equal(player.insertCalls.length, 0, "死亡后不安排回合");
	const dead = makePlayer({ dead: true });dead.expansions = [yu];
	await skills.yzrmgsyuzhou.subSkill.gain.content({}, { name: "cardsDiscard", getd: () => [match] }, dead);
	equal(dead.gainCalls.length, 0, "已经死亡不能获得");
});
await check("未来：更换武将清空 storage 后仍保留当前回合获得历史", () => {
	resetBoard();
	const player = makePlayer({ name: "未来高斯" });
	player.gainHistory.push({ cards: [makeCard("sha", "spade", 3)], getParent: () => ({ name: "wlgswl_gain" }) });
	player.storage = {};
	const next = pileCard("sha", "club", 7, "d");
	assert(!skills.wlgswl.subSkill.gain.filter({ name: "cardsDiscard", getd: () => [next] }, player), "本体换将清空 storage 不得重置同回合次数");
});
await check("宇宙：两个持有者同一次入弃牌堆事件分别获宇与额外回合", async () => {
	resetBoard();
	const first = makePlayer();
	const second = makePlayer();
	game.players = [first, second];
	const yus = game.players.map((player, index) => {
		const yu = makeCard("sha", index === 0 ? "heart" : "club", 6);yu.addGaintag("yzrmgsyuzhou_yu");player.expansions = [yu];return yu;
	});
	const gain = skills.yzrmgsyuzhou.subSkill.gain;
	const match = pileCard("shan", "heart", 6, "d");
	const event = { name: "cardsDiscard", getd: () => [match] };
	await gain.content({}, event, first);
	assert(first.hand.includes(yus[0]) && first.hand.includes(match), "第一名获得自己的宇与匹配牌");
	match.numberMod = 7; match.suitMod = "spade";
	assert(gain.filter(event, second), "事件发生后，即使实体牌被第一名拿走，第二名仍可触发");
	await gain.content({}, event, second);
	assert(second.hand.includes(yus[1]) && !second.hand.includes(match), "第二名只获得自己的宇及仍在牌堆或弃牌堆的匹配牌");
	equal(first.loseCalls.length + second.loseCalls.length, 0, "双方都没有弃宇");
	equal(first.insertCalls.length, 1, "第一名一个额外回合");
	equal(second.insertCalls.length, 1, "第二名一个额外回合");
	assert(!gain.filter(event, first) && !gain.filter(event, second), "原弃牌事件不再重复触发");
});
await check("宇宙：额外回合直接使用本体 insertPhase，不包装事件内容", async () => {
	resetBoard();
	const player = makePlayer({ controlQueue: ["执行额外回合"] });
	const yu = makeCard("sha", "club", 6);
	yu.addGaintag("yzrmgsyuzhou_yu");
	player.expansions = [yu];
	const match = pileCard("shan", "heart", 6, "d");
	await skills.yzrmgsyuzhou.subSkill.gain.content({}, { name: "cardsDiscard", getd: () => [match] }, player);
	equal(player.insertCalls.join(","), "yzrmgsyuzhou", "调用本体 insertPhase");
	const scheduled = player.insertEvents[0];
	assert(scheduled && scheduled.content === undefined, "不覆盖本体 phase 内容");
	assert(scheduled.forceDie === undefined && scheduled.includeOut === undefined, "不改写本体回合的死亡/离场参数");
	player.dead = true;
	player.skills = [];
	assert(scheduled.content === undefined && scheduled.forceDie === undefined, "已安排的额外回合不因死亡或失去技能被改写");
});
await check("宇宙：每轮每点一次额外回合，仍可收牌并以新点数追击", async () => {
	resetBoard();
	const player=makePlayer();game.players=[player];
	const gain=skills.yzrmgsyuzhou.subSkill.gain;
	async function trigger(number,suit="club") {
		const yu=makeCard("sha",suit,number);yu.addGaintag("yzrmgsyuzhou_yu");player.expansions.push(yu);
		const match=pileCard("shan","heart",number,"d"), collectible=pileCard("sha",suit,number);
		await gain.content({}, {name:"cardsDiscard",getd:()=>[match]}, player);
		assert(player.hand.includes(yu)&&player.hand.includes(collectible),"重复点数仍可收牌");
	}
	await trigger(3); equal(player.insertCalls.length,1,"3点第一次可追加");
	game.phaseNumber++;
	await trigger(3,"spade");equal(player.insertCalls.length,1,"额外回合内同点异花色也不能重复追加");
	await trigger(4);equal(player.insertCalls.length,2,"新点数可以继续追加");
	player.storage={};await trigger(3);equal(player.insertCalls.length,2,"清空storage/重获技能不能绕过本轮限制");
	const text=[],cards=[];
	skills.yzrmgsyuzhou.subSkill.yu.intro.mark({addAuto(v){cards.push(...v);},addText(v){text.push(v);}},null,player);
	assert(text.includes("本轮已触发：3，4点"),"无剩余宇仍展示本轮点数");
	equal(player.storage.yzrmgsyuzhou_yu.numbers.join(","), "3,4", "标记同步点数");
	assert(player.markCalls.some(call=>call[0]==="mark"&&call[1]==="yzrmgsyuzhou_yu"&&call[2]===true), "标记内容同步");
	const remote=makePlayer(); const remoteText=[];
	skills.yzrmgsyuzhou.subSkill.yu.intro.mark({addAuto(){},addText(v){remoteText.push(v);}},player.storage.yzrmgsyuzhou_yu,remote);
	assert(remoteText.includes("本轮已触发：3，4点"), "其他客户端仅凭同步标记也可看到点数");
	const remaining=makeCard("tao","heart",8); remaining.addGaintag("yzrmgsyuzhou_yu");player.expansions.push(remaining);
	skills.yzrmgsyuzhou.subSkill.yu.intro.mark({addAuto(v){cards.push(...v);},addText(v){text.push(v);}},null,player);
	assert(cards.includes(remaining),"保留宇的牌面展示");
	game.roundNumber++;
	equal(skills.yzrmgsyuzhou.getUsedNumbers(player).length,0,"新轮重置历史");
	await trigger(3);equal(player.insertCalls.length,3,"3点下一轮可重新追加");
});
await check("宇宙：标记点数使用扑克牌面字符", async () => {
	resetBoard(); const player=makePlayer(); const text=[];
	const numbers=[1,2,10,11,12,13];
	skills.yzrmgsyuzhou.subSkill.yu.intro.mark({addAuto(){},addText(v){text.push(v);}}, {round:game.roundNumber,numbers}, player);
	equal(text[0],"本轮已触发：A，2，10，J，Q，K点","按实际牌面展示");
	equal(numbers.join(","),"1,2,10,11,12,13","不改变内部数值");
});
await check("宇宙：嵌套获得时已预留新点数，不重复安排额外回合", async () => {
	resetBoard();const player=makePlayer();game.players=[player];
	const gain=skills.yzrmgsyuzhou.subSkill.gain;
	const yu=makeCard("jiu","spade",3);yu.addGaintag("yzrmgsyuzhou_yu");player.expansions=[yu];
	const original=player.gain;let nested=false;
	player.gain=async function(cards) {
		await original.call(this,cards);
		if(nested)return;nested=true;
		const nextYu=makeCard("shan","club",3);nextYu.addGaintag("yzrmgsyuzhou_yu");this.expansions.push(nextYu);
		const next=pileCard("sha","diamond",3,"d");
		await gain.content({}, {name:"cardsDiscard",getd:()=>[next]}, this);
		assert(this.hand.includes(nextYu),"嵌套同点仍收牌");
	};
	const match=pileCard("sha","heart",3,"d");
	await gain.content({}, {name:"cardsDiscard",getd:()=>[match]},player);
	equal(player.insertCalls.length,1,"同点嵌套只安排一次");
});
await check("宇宙：AI 优先本轮尚未兑现的同点组合", async () => {
	resetBoard();
	const cards=[makeCard("shan","club",3),makeCard("sha","heart",3),makeCard("shan","club",4),makeCard("sha","heart",4)];
	for(const card of cards) {card.aiUsable=card.name==="sha";card.aiValue=5;}
	const player=makePlayer({hand:cards.slice(),aiChoose:true});game.players=[player];
	player.getHistory("custom").push({yzrmgsyuzhouNumbers:[3]});
	await skills.yzrmgsyuzhou.subSkill.place.content({}, {player}, player);
	assert(player.expansions.includes(cards[2]),"优先未兑现的4点且难使用的闪");
});
await check("宇宙：AI 参考可见的队友手牌，不查看暗牌或敌方已知牌", async () => {
	resetBoard();
	const a=makeCard("shan","spade",3), b=makeCard("sha","club",4), c=makeCard("sha","heart",5);
	a.aiUsable=false;a.aiValue=7;b.aiValue=1;c.aiValue=1;
	const player=makePlayer({side:true,hand:[a,b,c],aiChoose:true});
	const visible=makeCard("shunshou","diamond",3);
	const hidden=makeCard("sha","club",4);
	const ally=makePlayer({side:true,hand:[visible,hidden]});
	let queried=0;ally.getKnownCards=viewer=>{assert(viewer===player,"以高斯的视角查询");queried++;return [visible];};
	ally.getCards=()=>{throw new Error("AI 不能直接读取队友暗牌");};
	const enemy=makePlayer({side:false,hand:[makeCard("sha","heart",5)]});
	enemy.getKnownCards=()=>{throw new Error("不将敌方手牌当作配对");};
	game.players=[player,ally,enemy];
	await skills.yzrmgsyuzhou.subSkill.place.content({}, {player}, player);
	assert(queried>0&&player.expansions.includes(a),"可见队友3点让高价值难用牌优先置宇");
	assert(player.hand.includes(b)&&player.hand.includes(c),"暗牌及敌方牌不提高对应点数");
});
await check("未来：loseAsync 子事件不先拿牌，汇总后按实体去重", async () => {
	resetBoard();
	const player = makePlayer({ name: "未来高斯" });
	const card = pileCard("shan", "heart", 3, "d");
	const gain = skills.wlgswl.subSkill.gain;
	const wrapper = { name: "loseAsync", getd: () => [card, card] };
	const child = { name: "lose", getParent: () => wrapper, getd: () => [card] };
	assert(!gain.filter(child, player), "子事件跳过");
	await gain.content({}, wrapper, player);
	equal(player.gainCalls.length, 1, "汇总只获得一次");
	assert(player.hand.includes(card), "实体牌已获得");
});
await check("未来：长对局历史仅查询伤害历史，已伤害实体命中缓存", () => {
	resetBoard();
	const victims = Array.from({ length: 5 }, (_, index) => makePlayer({ name: `承伤者${index}` }));
	game.players = victims;
	const damagedCards = [];
	const queriedDamaged = [];
	const cleanCards = [];
	for (let i = 0; i < 20000; i++) game.history.push({ name: i % 50 === 0 ? "useCard" : "gain", num: 0 });
	for (let i = 0; i < 300; i++) {
		const card = makeCard(i % 2 ? "sha" : "shan", i % 2 ? "spade" : "heart", (i % 13) + 1);
		card.pos = "d";
		const victim = victims[i % victims.length];
		const damage = { name: "damage", num: 1, card, player: victim };
		victim.damageHistory.push(damage);
		game.history.push(damage);
		damagedCards.push(card);
	}
	for (let i = 0; i < 100; i++) {
		const card = makeCard("tao", "diamond", (i % 13) + 1);
		card.pos = "d";
		cleanCards.push(card);
	}
	const queries = [...cleanCards, ...damagedCards.slice(0, 50), ...damagedCards.slice(0, 50)];
	const legacyHasDamaged = card => {
		let visited = 0;
		const hit = game.getAllGlobalHistory("everything", event => {
			visited++;
			return event.name === "damage" && event.num > 0 && !event.unreal && libTable.skill.wlgswl.getDamageCards(event).includes(card) && event.player.getAllHistory("damage").includes(event);
		}).length > 0;
		legacyVisits += visited;
		return hit;
	};
	let legacyVisits = 0;
	const legacyStart = performance.now();
	const legacyResults = queries.map(legacyHasDamaged);
	const legacyCost = performance.now() - legacyStart;
	for (const victim of victims) {
		victim.historyQueries = 0;
		victim.historyVisits = 0;
	}
	const newStart = performance.now();
	const newResults = queries.map(card => libTable.skill.wlgswl.hasDamaged(card));
	const newCost = performance.now() - newStart;
	const newVisits = victims.reduce((sum, victim) => sum + victim.historyVisits, 0);
	equal(JSON.stringify(newResults), JSON.stringify(legacyResults), "优化前后判定完全一致");
	equal(newResults.filter(Boolean).length, 100, "仅造成过伤害的实体不可获得");
	equal(legacyResults.filter(Boolean).length, 100, "旧实现同样识别 100 张伤害牌");
	assert(newVisits * 20 < legacyVisits, `伤害历史查询量应大幅下降: 旧=${legacyVisits} 新=${newVisits}`);
	const cachedQueries = victims.reduce((sum, victim) => sum + victim.historyQueries, 0);
	const cachedVisits = newVisits;
	libTable.skill.wlgswl.hasDamaged(damagedCards[0]);
	equal(victims.reduce((sum, victim) => sum + victim.historyQueries, 0), cachedQueries, "已伤害实体命中缓存不再查询历史");
	equal(victims.reduce((sum, victim) => sum + victim.historyVisits, 0), cachedVisits, "缓存命中后扫描量为零");
	const late = cleanCards[0];
	assert(!libTable.skill.wlgswl.hasDamaged(late), "未伤害实体首次判定为可获得");
	const lateDamage = { name: "damage", num: 1, card: late, player: victims[0] };
	victims[0].damageHistory.push(lateDamage);
	game.history.push(lateDamage);
	assert(libTable.skill.wlgswl.hasDamaged(late), "之后造成伤害立即更新，不缓存未伤害结论");
	console.log(`  历史扫描: 旧=${legacyVisits} 新=${newVisits}（${(legacyVisits / newVisits).toFixed(1)}x）, 耗时 旧=${legacyCost.toFixed(2)}ms 新=${newCost.toFixed(2)}ms`);
});
await check("公共基座：三技能逐个移除时只为剩余继承技能恢复公共触发器", async () => {
	resetBoard();
	const player = makePlayer({ skills: ["yzrmgsyuzhou", "rsgsrishi", "wlgswl"] });
	const active = new Set();
	let addCalls = 0;
	player.addSkillTrigger = ids => {
		addCalls++;
		ids.forEach(id => active.add(id));
	};
	player.addSkillTrigger(["aohonghei_use", "aohonghei_mark"]);
	addCalls = 0;
	const drainRestores = async () => {
		const events = game.events.splice(0);
		for (const event of events) await event.content(event, undefined, event.player);
	};
	const verifyShared = async (label, expected) => {
		equal(active.has("aohonghei_use"), expected, `${label} use 触发器状态`);
		equal(active.has("aohonghei_mark"), expected, `${label} mark 触发器状态`);
		if (!expected) return;
		const card = makeCard("shan", "heart", 3);
		player.hand = [card];
		await skills.aohonghei.subSkill.mark.content({}, {}, player);
		assert(card.hasGaintag("aohonghei_mark_red"), `${label} 手牌标记正常`);
		const use = { card, effectCount: 1 };
		await skills.aohonghei.subSkill.use.content({}, use, player);
		equal(use.effectCount, 2, `${label} 红牌仍额外结算一次`);
	};
	const remove = async id => {
		player.skills = player.skills.filter(skill => skill !== id);
		skills[id].onremove(player);
		for (const sub of skills[id].group) active.delete(sub);
		await drainRestores();
	};
	await remove("yzrmgsyuzhou");
	await verifyShared("移除宇宙后", true);
	await remove("rsgsrishi");
	await verifyShared("移除日蚀后", true);
	const card = player.hand[0];
	await remove("wlgswl");
	equal(active.has("aohonghei_use"), false, "全部移除后不残留 use 触发器");
	equal(active.has("aohonghei_mark"), false, "全部移除后不残留 mark 触发器");
	assert(!card.hasGaintag("aohonghei_mark_red"), "全部移除后手牌标记清理");
	equal(addCalls, 2, "只在仍有继承技能时恢复，且每次恢复一次");
	equal(game.events.length, 0, "恢复事件均已结算");
});
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
	process.exitCode = 1;
	for (const failure of failures) {
		console.error(`FAIL: ${failure.name}`);
		console.error(failure.error.stack ?? failure.error.message);
	}
}
