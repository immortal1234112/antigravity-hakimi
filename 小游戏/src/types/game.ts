export type CardCategory = 'material' | 'gu' | 'curse';
export type Rarity = 'common' | 'rare' | 'immortal' | 'curse';

export interface CardEffect {
  damage?: number;
  ignoreShield?: boolean;
  shield?: number;
  healSan?: number;
  selfDamage?: number;
  gainMana?: number;
  refillMana?: boolean;
  drawCards?: number;
  heatDelta?: number;           // 炉温变化（正升温，负降温）
  setHeat?: number;             // 精准设定炉温（如 60%）
  stunBoss?: boolean;           // 封禁 Boss 本回合行动
  clearBossShieldAndBuffs?: boolean;
  cleanseCurses?: boolean;      // 移除手牌污染卡
  immuneDebuffsThisTurn?: boolean;
  addCurseToDiscard?: { cardId: string; count: number };
  showBanSticker?: boolean;

  // 四大核心词条
  selfDebt?: number;            // 给自身叠加【技术债】
  transferDebtToBoss?: boolean; // 甩锅：将自身所有技术债转移给 Boss
  nurtureBonus?: number;        // 【温养】：留在手牌每回合数值成长倍率（如 0.5）
  recursiveBonus?: number;      // 【递归】：本回合每打出1张牌，额外增加的数值
  devourCurses?: number;        // 【吞噬】：销毁手牌废蛊，每张永久增加基础数值
}

export interface CardDef {
  id: string;
  name: string;
  category: CardCategory;
  rarity: Rarity;
  cost: number;                 // 基础材设为 0 或 1 即可直接生吃
  exhaust?: boolean;            // 消耗：打出后本场战斗移出牌库
  tag: string;
  description: string;
  flavorText: string;
  iconKey: string;
  effect: CardEffect;
}

export interface CardInstance {
  uid: string;
  defId: string;
  isOverclocked?: boolean;      // 是否在 60%~99% 炉温下超频炼成
  nurtureTurns: number;         // 当前已温养回合数
  devourBonus: number;          // 吞噬废蛊获得的永久加成
}

export interface RecipeDef {
  id: string;
  inputs: [string, string];     // 匹配时排序，支持 A+B === B+A
  outputId: string;
  hint: string;
  archetype: string;
}

export type RecipeUpgradeKind = 'cost' | 'value';

export interface BossIntent {
  type: 'attack' | 'debuff' | 'buff' | 'multi_attack';
  value: number;
  hits?: number;
  attackBuff?: number;
  addCurseId?: string;
  curseCount?: number;
  label: string;
  desc: string;
  isDanger?: boolean;
}

export interface BossDef {
  id: string;
  actNumber: 1 | 2 | 3;
  name: string;
  title: string;
  maxHp: number;
  initialShield: number;
  passiveId?: 'oom_hand_burn' | 'legacy_shield_and_outage';
  passiveDesc: string;
  avatarKey: 'friday' | 'oom' | 'release';
  intents: BossIntent[];
}

export interface RelicDef {
  id: string;
  name: string;
  description: string;
  flavorText: string;
  iconKey: string;
}

export type GamePhase =
  | 'TITLE'
  | 'PLAYER_TURN'
  | 'BOSS_TURN'
  | 'MID_REST'
  | 'VICTORY'
  | 'GAME_OVER';

export interface FloatingText {
  id: string;
  target: 'boss' | 'player' | 'cauldron';
  text: string;
  tone:
    | 'damage'
    | 'trueDamage'
    | 'shield'
    | 'heal'
    | 'mana'
    | 'curse'
    | 'ban'
    | 'info'
    | 'overclock'
    | 'debt';
}

export interface RunStats {
  bossesDefeated: number;
  turnsTaken: number;
  refineSuccessCount: number;
  overclockCount: number;
  explosionCount: number;
  totalDamageDealt: number;
  newRecipesThisRun: string[];
}

export interface PlayerCombatState {
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  shield: number;
  furnaceHeat: number;
  playerDebt: number;
  cardsPlayedThisTurn: number;
  refinesThisTurn: number;
  usedNoTerminalThisRound: boolean;
  debuffImmune: boolean;
}

export interface BossCombatState {
  defId: string;
  hp: number;
  maxHp: number;
  shield: number;
  attackBuff: number;
  bossDebt: number;
  intentIndex: number;
  stunned: boolean;
}

export interface CombatState {
  player: PlayerCombatState;
  boss: BossCombatState;
  drawPile: CardInstance[];
  hand: CardInstance[];
  discardPile: CardInstance[];
  exhaustPile: CardInstance[];
  cauldronSlots: [CardInstance | null, CardInstance | null];
  lockedSlotCard: CardInstance | null;
  upgradedRecipes: Record<string, RecipeUpgradeKind>;
}
