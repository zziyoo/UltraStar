import { lib, game, ui, get, ai, _status } from "../../../../../../noname.js";

export const skillTranslate = {
	atzfzhenli: "真力",
	atzfzhenli_info: "锁定技，当你手牌数少于体力上限时，你将手牌摸至体力上限。你使用牌无距离限制。",
	atzfchiyuan: "驰援",
	atzfchiyuan_info: "出牌阶段限一次，你可以将任意张手牌交给一名其他角色。",
	sydjqiji: "祈冀",
	sydjqiji_info: "锁定技，任意角色回合结束后，你摸牌至两倍场上存活角色数；当你失去体力时，取消之。",
	sydjhuihuang: "辉煌",
	sydjhuihuang_info: "当你成为其他角色使用牌的目标时，若你未记录此牌名，记录并取消之；否则你可以弃置一张同类型的牌并取消之。回合开始时，你可以：①弃置2X张牌并减少X种记录过的牌名。②弃置两张牌，视为使用一张普通锦囊牌。",
	zggylianshuai: "连摔",
	zggylianshuai_info: "当你使用【杀】后，你可以弃置手牌中一种类型与花色组合的所有牌（需为基本牌或锦囊牌且不能是本轮弃置过的组合），并视为使用一张无次数限制的【杀】。",
	zggyjili: "极力",
	zggyjili_info: "你可以将一张非伤害类牌当普通的【杀】使用。当你使用【杀】指定目标后，你可以与目标同时展示一张手牌，然后你执行一项（若对方无牌则视为展示7点）：1.摸X张牌（X为两张牌点数差值的一半，向下取整）；2.此【杀】伤害+Y（Y为X的一半，向上取整）；3.令此【杀】无法被响应。",
	wlgswl: "未来",
	wlgswl_info: "锁定技，你使用的红色牌额外结算一次，黑色牌无法响应。每回合每种牌名限一次，一张牌进入弃牌堆后，若此牌未造成过伤害且你手牌中没有与此牌名相同的牌，你获得之或令来源摸一张牌。",
	wxmbyschongji: "冲击",
	wxmbyschongji_info: "出牌阶段限两次，你可以弃置两张牌或失去1点体力，视为使用一张无视防具、无距离和次数限制且不计入次数的【杀】。",
	wxmbysranhui: "燃毁",
	wxmbysranhui_tag: "燃毁",
	wxmbysranhui_info: `当你使用牌指定其他角色为目标后，你将任意名目标的一张手牌标记为${get.poptip({
		id: "wxmbysranhui_ranhui",
		name: "燃毁牌",
		info: "使用燃毁牌时需弃置一张牌，否则受到标记来源造成的1点火焰伤害；此牌被弃置时，标记来源获得之。",
		type: "character",
	})}，弃置其一张牌；若选择标记手牌时其没有手牌，你对其造成1点火焰伤害。`,
};
