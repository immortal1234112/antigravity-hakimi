import { BOSSES } from '../data/bosses';
import { CARDS } from '../data/cards';
import {
  BossCombatState,
  CardDef,
  CardInstance,
  CombatState,
  FloatingText,
  PlayerCombatState,
  RecipeUpgradeKind,
} from '../types/game';

export const MAX_HAND_SIZE = 7;
export const CARDS_PER_TURN = 4;

let uidCounter = 0;

export function createCardInstance(
  defId: string,
  opts?: Partial<CardInstance>,
): CardInstance {
  uidCounter += 1;
  return {
    uid: `card_${Date.now().toString(36)}_${uidCounter}_${defId}`,
    defId,
    isOverclocked: false,
    nurtureTurns: 0,
    devourBonus: 0,
    ...opts,
  };
}

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function decayShield(shield: number): number {
  return Math.floor(shield * 0.5);
}

export function getEffectiveCardCost(
  def: CardDef,
  upgradedRecipes?: Record<string, RecipeUpgradeKind>,
): number {
  if (upgradedRecipes?.[def.id] === 'cost') {
    return Math.max(0, def.cost - 1);
  }
  return def.cost;
}

export function getUpgradeValueBonus(
  defId: string,
  upgradedRecipes?: Record<string, RecipeUpgradeKind>,
): number {
  return upgradedRecipes?.[defId] === 'value' ? 8 : 0;
}

export function calcFinalValue(
  baseValue: number,
  card: CardInstance,
  def: CardDef,
  cardsPlayedThisTurn: number,
  upgradeValueBonus = 0,
): number {
  let val = baseValue + upgradeValueBonus + card.devourBonus;

  if (def.effect.recursiveBonus) {
    val += cardsPlayedThisTurn * def.effect.recursiveBonus;
  }
  if (def.effect.nurtureBonus && card.nurtureTurns > 0) {
    val = Math.floor(val * (1 + card.nurtureTurns * def.effect.nurtureBonus));
  }
  if (card.isOverclocked) {
    val *= 2;
  }
  return val;
}

export interface CardDynamicPreview {
  cost: number;
  isCostUpgraded: boolean;
  isValueUpgraded: boolean;
  damage: { base: number; final: number } | null;
  shield: { base: number; final: number } | null;
  healSan: { base: number; final: number } | null;
  gainMana: number | null;
  nurtureMultiplierPct: number | null;
  recursiveBonusAmount: number | null;
  pendingDevourCount: number;
  pendingDevourBonus: number;
}

export function getCardDynamicPreview(
  card: CardInstance,
  def: CardDef,
  hand: CardInstance[],
  cardsPlayedThisTurn: number,
  upgradedRecipes?: Record<string, RecipeUpgradeKind>,
): CardDynamicPreview {
  const effect = def.effect;
  const cost = getEffectiveCardCost(def, upgradedRecipes);
  const upgradeBonus = getUpgradeValueBonus(def.id, upgradedRecipes);
  const isCostUpgraded = upgradedRecipes?.[def.id] === 'cost';
  const isValueUpgraded = upgradeBonus > 0;

  const pendingDevourCount = effect.devourCurses
    ? hand.filter((c) => c.uid !== card.uid && c.defId === 'curse_404').length
    : 0;
  const pendingDevourBonus = pendingDevourCount * (effect.devourCurses ?? 0);

  const previewCard: CardInstance =
    pendingDevourBonus > 0
      ? { ...card, devourBonus: card.devourBonus + pendingDevourBonus }
      : card;

  const hasDamage = typeof effect.damage === 'number' && effect.damage > 0;
  const hasShield = typeof effect.shield === 'number' && effect.shield > 0;
  const hasHeal = typeof effect.healSan === 'number' && effect.healSan > 0;

  const damage = hasDamage
    ? {
        base: effect.damage!,
        final: calcFinalValue(
          effect.damage!,
          previewCard,
          def,
          cardsPlayedThisTurn,
          upgradeBonus,
        ),
      }
    : null;

  const shield = hasShield
    ? {
        base: effect.shield!,
        final: calcFinalValue(
          effect.shield!,
          previewCard,
          def,
          cardsPlayedThisTurn,
          !hasDamage ? upgradeBonus : 0,
        ),
      }
    : null;

  const healSan = hasHeal
    ? {
        base: effect.healSan!,
        final: calcFinalValue(
          effect.healSan!,
          previewCard,
          def,
          cardsPlayedThisTurn,
          !hasDamage && !hasShield ? upgradeBonus : 0,
        ),
      }
    : null;

  let gainMana: number | null =
    typeof effect.gainMana === 'number' && effect.gainMana > 0 ? effect.gainMana : null;
  if (gainMana !== null && !hasDamage && !hasShield && !hasHeal) {
    if (isValueUpgraded) gainMana += 2;
    if (card.isOverclocked) gainMana *= 2;
  }

  const nurtureMultiplierPct = effect.nurtureBonus
    ? Math.round(effect.nurtureBonus * Math.max(1, card.nurtureTurns) * 100)
    : null;

  const recursiveBonusAmount = effect.recursiveBonus
    ? cardsPlayedThisTurn * effect.recursiveBonus
    : null;

  return {
    cost,
    isCostUpgraded,
    isValueUpgraded,
    damage,
    shield,
    healSan,
    gainMana,
    nurtureMultiplierPct,
    recursiveBonusAmount,
    pendingDevourCount,
    pendingDevourBonus,
  };
}

export function drawCards(
  drawPile: CardInstance[],
  discardPile: CardInstance[],
  hand: CardInstance[],
  count: number,
  prioritizeMaterials: boolean,
  rng: () => number = Math.random,
): { drawPile: CardInstance[]; discardPile: CardInstance[]; hand: CardInstance[]; drawn: number } {
  let nextDraw = [...drawPile];
  let nextDiscard = [...discardPile];
  const nextHand = [...hand];
  let drawn = 0;

  const targetToDraw = Math.min(count, Math.max(0, MAX_HAND_SIZE - nextHand.length));

  for (let i = 0; i < targetToDraw; i += 1) {
    if (nextDraw.length === 0 && nextDiscard.length === 0) {
      break;
    }

    const preferMaterial = prioritizeMaterials && i < 3;
    if (preferMaterial) {
      let matIdx = nextDraw.findIndex((c) => CARDS[c.defId]?.category === 'material');
      if (matIdx === -1 && nextDiscard.some((c) => CARDS[c.defId]?.category === 'material')) {
        nextDraw = [...nextDraw, ...shuffle(nextDiscard, rng)];
        nextDiscard = [];
        matIdx = nextDraw.findIndex((c) => CARDS[c.defId]?.category === 'material');
      }
      if (matIdx !== -1) {
        const [picked] = nextDraw.splice(matIdx, 1);
        nextHand.push(picked);
        drawn += 1;
        continue;
      }
    }

    if (nextDraw.length === 0) {
      if (nextDiscard.length === 0) {
        break;
      }
      nextDraw = shuffle(nextDiscard, rng);
      nextDiscard = [];
    }

    const top = nextDraw.shift();
    if (top) {
      nextHand.push(top);
      drawn += 1;
    }
  }

  return { drawPile: nextDraw, discardPile: nextDiscard, hand: nextHand, drawn };
}

export function applyDamageToBoss(
  boss: BossCombatState,
  amount: number,
  ignoreShield: boolean,
): { boss: BossCombatState; hpDamage: number; shieldBlocked: number } {
  const safeAmount = Math.max(0, amount);
  if (ignoreShield) {
    return {
      boss: {
        ...boss,
        hp: Math.max(0, boss.hp - safeAmount),
      },
      hpDamage: safeAmount,
      shieldBlocked: 0,
    };
  }

  const shieldBlocked = Math.min(boss.shield, safeAmount);
  const hpDamage = safeAmount - shieldBlocked;
  return {
    boss: {
      ...boss,
      shield: boss.shield - shieldBlocked,
      hp: Math.max(0, boss.hp - hpDamage),
    },
    hpDamage,
    shieldBlocked,
  };
}

export function applyDamageToPlayer(
  player: PlayerCombatState,
  amount: number,
  opts: { isSelfDamage: boolean; hasNoTerminalRelic: boolean },
): {
  player: PlayerCombatState;
  hpDamage: number;
  shieldBlocked: number;
  relicMitigated: number;
} {
  const raw = Math.max(0, amount);
  if (opts.isSelfDamage) {
    return {
      player: {
        ...player,
        hp: Math.max(0, player.hp - raw),
      },
      hpDamage: raw,
      shieldBlocked: 0,
      relicMitigated: 0,
    };
  }

  let effective = raw;
  let relicMitigated = 0;
  let usedNoTerminalThisRound = player.usedNoTerminalThisRound;

  if (opts.hasNoTerminalRelic && !player.usedNoTerminalThisRound && effective > 0) {
    relicMitigated = Math.min(4, effective);
    effective = Math.max(0, effective - 4);
    usedNoTerminalThisRound = true;
  }

  const shieldBlocked = Math.min(player.shield, effective);
  const hpDamage = effective - shieldBlocked;

  return {
    player: {
      ...player,
      shield: player.shield - shieldBlocked,
      hp: Math.max(0, player.hp - hpDamage),
      usedNoTerminalThisRound,
    },
    hpDamage,
    shieldBlocked,
    relicMitigated,
  };
}

export interface CombatEvents {
  floatingTexts: Omit<FloatingText, 'id'>[];
  damageDealtToBoss: number;
  bossDamageType?: 'normal' | 'crit' | 'true';
  damageTakenByPlayer: number;
  healedAmount: number;
  debtTransferred: number;
  triggeredBanSticker: boolean;
  banSubtitle?: string;
  audioCue: 'attack' | 'shield' | 'heal' | 'ban' | 'curse' | 'bossAttack' | 'none';
}

export function resolveCardPlay(
  state: CombatState,
  cardUid: string,
  relics: string[],
  rng: () => number = Math.random,
): { state: CombatState; events: CombatEvents } | null {
  const cardIdx = state.hand.findIndex((c) => c.uid === cardUid);
  if (cardIdx === -1) return null;

  const cardInst = state.hand[cardIdx];
  const def = CARDS[cardInst.defId];
  if (!def) return null;

  const effectiveCost = getEffectiveCardCost(def, state.upgradedRecipes);
  if (state.player.mana < effectiveCost) return null;

  let nextHand = state.hand.filter((c) => c.uid !== cardUid);
  let nextDiscard = [...state.discardPile];
  const nextExhaust = [...state.exhaustPile];
  let nextDraw = [...state.drawPile];

  let nextPlayer: PlayerCombatState = {
    ...state.player,
    mana: state.player.mana - effectiveCost,
  };
  let nextBoss: BossCombatState = { ...state.boss };

  const events: CombatEvents = {
    floatingTexts: [],
    damageDealtToBoss: 0,
    damageTakenByPlayer: 0,
    healedAmount: 0,
    debtTransferred: 0,
    triggeredBanSticker: false,
    audioCue: 'none',
  };

  const effect = def.effect;
  const hasNoTerminal = relics.includes('relic_no_terminal');

  // 【吞噬】：先销毁手牌中的所有【404 废蛊】，永久增加本卡基础数值
  let devourGained = 0;
  if (effect.devourCurses && effect.devourCurses > 0) {
    const toConsume = nextHand.filter((c) => c.defId === 'curse_404');
    if (toConsume.length > 0) {
      nextHand = nextHand.filter((c) => c.defId !== 'curse_404');
      nextExhaust.push(...toConsume);
      devourGained = toConsume.length * effect.devourCurses;
      events.floatingTexts.push({
        target: 'boss',
        text: `吞噬 ${toConsume.length} 张 404！基础永久 +${devourGained}`,
        tone: 'curse',
      });
    }
  }

  const cardWithDevour: CardInstance = {
    ...cardInst,
    devourBonus: cardInst.devourBonus + devourGained,
  };
  const cardForPile: CardInstance = {
    ...cardWithDevour,
    nurtureTurns: 0,
  };

  if (def.exhaust) {
    nextExhaust.push(cardForPile);
  } else {
    nextDiscard.push(cardForPile);
  }

  const upgradeBonus = getUpgradeValueBonus(def.id, state.upgradedRecipes);
  const hasDmg = Boolean(effect.damage && effect.damage > 0);
  const hasShield = Boolean(effect.shield && effect.shield > 0);
  const hasHeal = Boolean(effect.healSan && effect.healSan > 0);

  if (effect.selfDamage && effect.selfDamage > 0) {
    const res = applyDamageToPlayer(nextPlayer, effect.selfDamage, {
      isSelfDamage: true,
      hasNoTerminalRelic: hasNoTerminal,
    });
    nextPlayer = res.player;
    events.damageTakenByPlayer += res.hpDamage;
    events.floatingTexts.push({
      target: 'player',
      text: `反噬 -${effect.selfDamage} SAN`,
      tone: 'damage',
    });
  }

  if (hasDmg) {
    const dmg = calcFinalValue(
      effect.damage!,
      cardWithDevour,
      def,
      state.player.cardsPlayedThisTurn,
      upgradeBonus,
    );
    const dmgRes = applyDamageToBoss(nextBoss, dmg, Boolean(effect.ignoreShield));
    nextBoss = dmgRes.boss;
    events.damageDealtToBoss += dmg;
    events.bossDamageType = effect.ignoreShield
      ? 'true'
      : dmg >= 25
        ? 'crit'
        : 'normal';
    events.audioCue = effect.showBanSticker ? 'ban' : 'attack';
    events.floatingTexts.push({
      target: 'boss',
      text: effect.ignoreShield ? `-${dmg} 真伤！` : `-${dmg}`,
      tone: effect.ignoreShield ? 'trueDamage' : 'damage',
    });
  }

  if (hasShield) {
    const shieldVal = calcFinalValue(
      effect.shield!,
      cardWithDevour,
      def,
      state.player.cardsPlayedThisTurn,
      !hasDmg ? upgradeBonus : 0,
    );
    nextPlayer.shield += shieldVal;
    if (events.audioCue === 'none') events.audioCue = 'shield';
    events.floatingTexts.push({
      target: 'player',
      text: `+${shieldVal} 稳定性`,
      tone: 'shield',
    });
  }

  if (hasHeal) {
    const healVal = calcFinalValue(
      effect.healSan!,
      cardWithDevour,
      def,
      state.player.cardsPlayedThisTurn,
      !hasDmg && !hasShield ? upgradeBonus : 0,
    );
    const healed = Math.min(nextPlayer.maxHp - nextPlayer.hp, healVal);
    nextPlayer.hp = Math.min(nextPlayer.maxHp, nextPlayer.hp + healVal);
    events.healedAmount += healed;
    if (events.audioCue === 'none') events.audioCue = 'heal';
    events.floatingTexts.push({
      target: 'player',
      text: `+${healed} SAN`,
      tone: 'heal',
    });
  }

  if (effect.clearBossShieldAndBuffs) {
    nextBoss.shield = 0;
    nextBoss.attackBuff = 0;
    if (events.audioCue === 'none') events.audioCue = 'ban';
    events.floatingTexts.push({
      target: 'boss',
      text: 'Git Reset! 护盾增益清零',
      tone: 'info',
    });
  }

  if (effect.cleanseCurses) {
    const curses = nextHand.filter((c) => CARDS[c.defId]?.category === 'curse');
    if (curses.length > 0) {
      nextHand = nextHand.filter((c) => CARDS[c.defId]?.category !== 'curse');
      nextExhaust.push(...curses);
      events.floatingTexts.push({
        target: 'player',
        text: `回滚净化 ${curses.length} 张污染卡`,
        tone: 'info',
      });
    }
  }

  if (effect.stunBoss) {
    nextBoss.stunned = true;
    events.audioCue = 'ban';
    events.floatingTexts.push({
      target: 'boss',
      text: 'BANNED! 本回合行动冻结',
      tone: 'ban',
    });
  }

  if (effect.immuneDebuffsThisTurn) {
    nextPlayer.debuffImmune = true;
    events.floatingTexts.push({
      target: 'player',
      text: '哈基米守护 · 负面免疫',
      tone: 'shield',
    });
  }

  if (effect.gainMana && effect.gainMana > 0) {
    let manaGain = effect.gainMana;
    if (!hasDmg && !hasShield && !hasHeal) {
      if (upgradeBonus > 0) manaGain += 2;
      if (cardWithDevour.isOverclocked) manaGain *= 2;
    }
    nextPlayer.mana += manaGain;
    if (events.audioCue === 'none') events.audioCue = 'heal';
    events.floatingTexts.push({
      target: 'player',
      text: `+${manaGain} 真元`,
      tone: 'mana',
    });
  }

  if (effect.refillMana) {
    nextPlayer.mana = Math.max(nextPlayer.mana, nextPlayer.maxMana);
    events.floatingTexts.push({
      target: 'player',
      text: '真元回满！',
      tone: 'mana',
    });
  }

  if (typeof effect.setHeat === 'number') {
    nextPlayer.furnaceHeat = Math.max(0, Math.min(100, effect.setHeat));
    events.floatingTexts.push({
      target: 'cauldron',
      text: `炉温锁定 ${nextPlayer.furnaceHeat}% ⚡超频就绪`,
      tone: 'overclock',
    });
  } else if (typeof effect.heatDelta === 'number' && effect.heatDelta !== 0) {
    nextPlayer.furnaceHeat = Math.max(0, Math.min(100, nextPlayer.furnaceHeat + effect.heatDelta));
    events.floatingTexts.push({
      target: 'cauldron',
      text:
        effect.heatDelta > 0
          ? `炉温 +${effect.heatDelta}% → ${nextPlayer.furnaceHeat}%`
          : `炉温 ${effect.heatDelta}% → ${nextPlayer.furnaceHeat}%`,
      tone: effect.heatDelta > 0 ? 'overclock' : 'shield',
    });
  }

  if (effect.selfDebt && effect.selfDebt > 0) {
    nextPlayer.playerDebt += effect.selfDebt;
    events.floatingTexts.push({
      target: 'player',
      text: `技术债 +${effect.selfDebt}`,
      tone: 'debt',
    });
  }

  if (effect.transferDebtToBoss && nextPlayer.playerDebt > 0) {
    const bonusTransfer = relics.includes('relic_debt_hedge') ? 2 : 0;
    const transferred = nextPlayer.playerDebt + bonusTransfer;
    nextBoss.bossDebt += transferred;
    nextPlayer.playerDebt = 0;
    events.debtTransferred = transferred;
    events.floatingTexts.push({
      target: 'boss',
      text: `甩锅成功！转移 ${transferred} 层技术债`,
      tone: 'debt',
    });
  }

  if (effect.addCurseToDiscard) {
    for (let i = 0; i < effect.addCurseToDiscard.count; i += 1) {
      nextDiscard.push(createCardInstance(effect.addCurseToDiscard.cardId));
    }
    events.floatingTexts.push({
      target: 'player',
      text: `弃牌堆 +${effect.addCurseToDiscard.count} 废蛊`,
      tone: 'curse',
    });
  }

  if (effect.drawCards && effect.drawCards > 0) {
    const drawRes = drawCards(nextDraw, nextDiscard, nextHand, effect.drawCards, false, rng);
    nextDraw = drawRes.drawPile;
    nextDiscard = [...drawRes.discardPile];
    nextHand = drawRes.hand;
  }

  if (effect.showBanSticker) {
    events.triggeredBanSticker = true;
    events.banSubtitle =
      def.id === 'gu_permaban'
        ? '星辰哈基米已将 Boss 永久封禁'
        : 'ERR_OVERTIME_403 · 拔电源协议启动';
  }

  if (def.category === 'curse' && events.audioCue === 'none') {
    events.audioCue = 'curse';
  }

  nextPlayer.cardsPlayedThisTurn += 1;

  return {
    state: {
      ...state,
      player: nextPlayer,
      boss: nextBoss,
      drawPile: nextDraw,
      hand: nextHand,
      discardPile: nextDiscard,
      exhaustPile: nextExhaust,
    },
    events,
  };
}

export function resolveEndOfPlayerTurn(
  state: CombatState,
  relics: string[],
): { state: CombatState; events: CombatEvents } {
  let nextPlayer: PlayerCombatState = {
    ...state.player,
    furnaceHeat: Math.max(0, state.player.furnaceHeat - 20),
  };
  let nextBoss: BossCombatState = { ...state.boss };
  const events: CombatEvents = {
    floatingTexts: [],
    damageDealtToBoss: 0,
    damageTakenByPlayer: 0,
    healedAmount: 0,
    debtTransferred: 0,
    triggeredBanSticker: false,
    audioCue: 'none',
  };

  if (relics.includes('relic_off_work') && nextPlayer.mana === 0) {
    nextPlayer.shield += 6;
    events.floatingTexts.push({
      target: 'player',
      text: '准点下班！稳定性 +6',
      tone: 'shield',
    });
  }

  // 结算玩家【技术债】
  if (nextPlayer.playerDebt > 0) {
    const perLayer = relics.includes('relic_debt_hedge') ? 1 : 2;
    const debtDmg = nextPlayer.playerDebt * perLayer;
    const res = applyDamageToPlayer(nextPlayer, debtDmg, {
      isSelfDamage: true,
      hasNoTerminalRelic: false,
    });
    nextPlayer = res.player;
    events.damageTakenByPlayer += res.hpDamage;
    events.floatingTexts.push({
      target: 'player',
      text: `技术债反噬 -${debtDmg} SAN`,
      tone: 'debt',
    });
  }

  // 结算 Boss【技术债】
  if (nextBoss.bossDebt > 0) {
    const bossDebtDmg = nextBoss.bossDebt * 3;
    const res = applyDamageToBoss(nextBoss, bossDebtDmg, true);
    nextBoss = res.boss;
    events.damageDealtToBoss += bossDebtDmg;
    events.bossDamageType = 'true';
    events.audioCue = 'attack';
    events.floatingTexts.push({
      target: 'boss',
      text: `技术债爆发 -${bossDebtDmg} 真伤`,
      tone: 'trueDamage',
    });
  }

  // 炼蛊炉左槽锁定判定
  const isLeftLocked = Boolean(
    state.lockedSlotCard && state.cauldronSlots[0]?.uid === state.lockedSlotCard.uid,
  );
  const returnedFromSlots: CardInstance[] = [];
  if (!isLeftLocked && state.cauldronSlots[0]) {
    returnedFromSlots.push(state.cauldronSlots[0]);
  }
  if (state.cauldronSlots[1]) {
    returnedFromSlots.push(state.cauldronSlots[1]);
  }
  const nextCauldronSlots: [CardInstance | null, CardInstance | null] = [
    isLeftLocked ? state.cauldronSlots[0] : null,
    null,
  ];
  const nextLockedSlotCard = isLeftLocked ? state.lockedSlotCard : null;

  // Boss 2 OOM 溢出判定（剩余手牌 + 未锁定的炉槽卡）
  const bossDef = BOSSES.find((b) => b.id === state.boss.defId);
  const oomCardsCount = state.hand.length + returnedFromSlots.length;
  if (bossDef?.passiveId === 'oom_hand_burn' && oomCardsCount > 0) {
    if (nextPlayer.debuffImmune) {
      events.floatingTexts.push({
        target: 'player',
        text: '哈基米拦截！免疫 OOM 溢出',
        tone: 'shield',
      });
    } else {
      const oomDmg = oomCardsCount * 3;
      const dmgRes = applyDamageToPlayer(nextPlayer, oomDmg, {
        isSelfDamage: false,
        hasNoTerminalRelic: relics.includes('relic_no_terminal'),
      });
      nextPlayer = dmgRes.player;
      events.damageTakenByPlayer += dmgRes.hpDamage;
      events.audioCue = 'bossAttack';
      events.floatingTexts.push({
        target: 'player',
        text: `OOM 溢出 -${oomDmg}${dmgRes.relicMitigated > 0 ? ` (减免${dmgRes.relicMitigated})` : ''}`,
        tone: 'damage',
      });
    }
  }

  // 手牌【温养】保留并层数 +1，其余手牌 + 未锁定炉槽卡进入弃牌堆
  const keptHand: CardInstance[] = [];
  const discardedHand: CardInstance[] = [];
  for (const card of state.hand) {
    const def = CARDS[card.defId];
    if (def?.effect.nurtureBonus) {
      keptHand.push({
        ...card,
        nurtureTurns: card.nurtureTurns + 1,
      });
    } else {
      discardedHand.push(card);
    }
  }

  if (keptHand.length > 0) {
    events.floatingTexts.push({
      target: 'player',
      text: `${keptHand.length} 张卡温养成长！`,
      tone: 'overclock',
    });
  }

  const nextDiscard = [...state.discardPile, ...discardedHand, ...returnedFromSlots];

  return {
    state: {
      ...state,
      player: nextPlayer,
      boss: nextBoss,
      hand: keptHand,
      discardPile: nextDiscard,
      cauldronSlots: nextCauldronSlots,
      lockedSlotCard: nextLockedSlotCard,
    },
    events,
  };
}

export const resolveEndTurn = resolveEndOfPlayerTurn;

export function resolveBossTurn(
  state: CombatState,
  relics: string[],
): { state: CombatState; events: CombatEvents } {
  const bossDef = BOSSES.find((b) => b.id === state.boss.defId) ?? BOSSES[0];
  const intent = bossDef.intents[state.boss.intentIndex % bossDef.intents.length];
  const nextIntentIndex = (state.boss.intentIndex + 1) % bossDef.intents.length;

  let nextPlayer: PlayerCombatState = { ...state.player };
  let nextBoss: BossCombatState = {
    ...state.boss,
    intentIndex: nextIntentIndex,
  };
  const nextDiscard = [...state.discardPile];

  const events: CombatEvents = {
    floatingTexts: [],
    damageDealtToBoss: 0,
    damageTakenByPlayer: 0,
    healedAmount: 0,
    debtTransferred: 0,
    triggeredBanSticker: false,
    audioCue: 'none',
  };

  if (nextBoss.stunned) {
    nextBoss.stunned = false;
    events.triggeredBanSticker = true;
    events.banSubtitle = 'BANNED · 天劫行动已被风控冻结';
    events.audioCue = 'ban';
    events.floatingTexts.push({
      target: 'boss',
      text: 'BANNED！天劫行动被封禁',
      tone: 'ban',
    });
    return {
      state: {
        ...state,
        player: nextPlayer,
        boss: nextBoss,
        discardPile: nextDiscard,
      },
      events,
    };
  }

  const hasNoTerminal = relics.includes('relic_no_terminal');

  if (intent.type === 'attack') {
    const dmg = intent.value + nextBoss.attackBuff;
    const res = applyDamageToPlayer(nextPlayer, dmg, {
      isSelfDamage: false,
      hasNoTerminalRelic: hasNoTerminal,
    });
    nextPlayer = res.player;
    events.damageTakenByPlayer += res.hpDamage;
    events.audioCue = 'bossAttack';
    events.floatingTexts.push({
      target: 'player',
      text:
        res.hpDamage > 0
          ? `受击 -${res.hpDamage} SAN`
          : `稳定性格挡 ${res.shieldBlocked + res.relicMitigated}`,
      tone: res.hpDamage > 0 ? 'damage' : 'shield',
    });
  } else if (intent.type === 'multi_attack') {
    const hits = intent.hits ?? 2;
    const perHit = intent.value + nextBoss.attackBuff;
    let totalHp = 0;
    let totalBlocked = 0;
    for (let i = 0; i < hits; i += 1) {
      const res = applyDamageToPlayer(nextPlayer, perHit, {
        isSelfDamage: false,
        hasNoTerminalRelic: hasNoTerminal,
      });
      nextPlayer = res.player;
      totalHp += res.hpDamage;
      totalBlocked += res.shieldBlocked + res.relicMitigated;
    }
    events.damageTakenByPlayer += totalHp;
    events.audioCue = 'bossAttack';
    events.floatingTexts.push({
      target: 'player',
      text:
        totalHp > 0
          ? `连击 ${hits} 次 · -${totalHp} SAN`
          : `连击全额格挡 (${totalBlocked})`,
      tone: totalHp > 0 ? 'damage' : 'shield',
    });
  } else if (intent.type === 'buff') {
    nextBoss.shield += intent.value;
    if (intent.attackBuff) {
      nextBoss.attackBuff += intent.attackBuff;
    }
    events.audioCue = 'shield';
    events.floatingTexts.push({
      target: 'boss',
      text: `天劫强化 +${intent.value} 盾${intent.attackBuff ? ` / +${intent.attackBuff} 攻` : ''}`,
      tone: 'info',
    });
  }

  if (intent.addCurseId) {
    const curseCount = intent.curseCount ?? intent.value;
    if (nextPlayer.debuffImmune) {
      events.floatingTexts.push({
        target: 'player',
        text: '哈基米拦截！免疫污染牌',
        tone: 'shield',
      });
    } else {
      for (let i = 0; i < curseCount; i += 1) {
        nextDiscard.push(createCardInstance(intent.addCurseId));
      }
      if (events.audioCue === 'none') events.audioCue = 'curse';
      events.floatingTexts.push({
        target: 'player',
        text: `被塞入 ${curseCount} 张污染牌`,
        tone: 'curse',
      });
    }
  }

  return {
    state: {
      ...state,
      player: nextPlayer,
      boss: nextBoss,
      discardPile: nextDiscard,
    },
    events,
  };
}
