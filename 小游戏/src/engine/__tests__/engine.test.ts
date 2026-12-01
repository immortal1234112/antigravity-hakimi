import { beforeEach, describe, expect, it } from 'vitest';
import { BOSSES } from '../../data/bosses';
import { BASE_MATERIALS, CARDS } from '../../data/cards';
import { RECIPES } from '../../data/recipes';
import { useGameStore } from '../../store/useGameStore';
import { CombatState } from '../../types/game';
import {
  applyDamageToPlayer,
  calcFinalValue,
  createCardInstance,
  decayShield,
  drawCards,
  resolveBossTurn,
  resolveCardPlay,
  resolveEndOfPlayerTurn,
} from '../combat';
import { executeRefine, findRecipe } from '../refine';

function makeTestCombatState(overrides?: Partial<CombatState>): CombatState {
  return {
    player: {
      hp: 100,
      maxHp: 100,
      mana: 4,
      maxMana: 4,
      shield: 0,
      furnaceHeat: 0,
      playerDebt: 0,
      cardsPlayedThisTurn: 0,
      refinesThisTurn: 0,
      usedNoTerminalThisRound: false,
      debuffImmune: false,
    },
    boss: {
      defId: BOSSES[0].id,
      hp: 90,
      maxHp: 90,
      shield: 0,
      attackBuff: 0,
      bossDebt: 0,
      intentIndex: 0,
      stunned: false,
    },
    drawPile: [],
    hand: [],
    discardPile: [],
    exhaustPile: [],
    cauldronSlots: [null, null],
    lockedSlotCard: null,
    upgradedRecipes: {},
    ...overrides,
  };
}

describe('v2.0 Alchemy Refine, Overclock & Overheat Engine', () => {
  it('matches all 12 recipes symmetrically (A+B === B+A)', () => {
    for (const recipe of RECIPES) {
      if (recipe.inputs[1] === '*') continue;
      const matA = CARDS[recipe.inputs[0]];
      const matB = CARDS[recipe.inputs[1]];
      expect(findRecipe(matA, matB)?.id).toBe(recipe.id);
      expect(findRecipe(matB, matA)?.id).toBe(recipe.id);
    }
  });

  it('matches Claude 风控 wildcard with every base material', () => {
    const banCard = CARDS.mat_ban;
    for (const mat of BASE_MATERIALS) {
      expect(findRecipe(banCard, mat)?.outputId).toBe('gu_permaban');
      expect(findRecipe(mat, banCard)?.outputId).toBe('gu_permaban');
    }
  });

  it('produces normal card when nextHeat < 60 and overclocked card when 60 <= nextHeat < 100', () => {
    const normal = executeRefine(
      CARDS.mat_coffee,
      CARDS.mat_bug,
      0,
      false,
      createCardInstance,
    );
    expect(normal.status).toBe('success');
    expect(normal.newHeat).toBe(30);
    expect(normal.outputCard.isOverclocked).toBe(false);

    const overclock = executeRefine(
      CARDS.mat_coffee,
      CARDS.mat_bug,
      30,
      false,
      createCardInstance,
    );
    expect(overclock.status).toBe('overclock_success');
    expect(overclock.newHeat).toBe(60);
    expect(overclock.outputCard.isOverclocked).toBe(true);
  });

  it('triggers overheat explosion (-10 SAN, heat reset to 0, curse_404) when nextHeat >= 100', () => {
    const res = executeRefine(
      CARDS.mat_coffee,
      CARDS.mat_bug,
      70,
      false,
      createCardInstance,
    );
    expect(res.status).toBe('overheat');
    expect(res.isExplosion).toBe(true);
    expect(res.newHeat).toBe(0);
    expect(res.sanDamage).toBe(10);
    expect(res.outputCard.defId).toBe('curse_404');
  });

  it('triggers fizzle (-5 SAN, +30 heat, curse_404) on unmatched materials', () => {
    const res = executeRefine(
      CARDS.mat_hakimi,
      CARDS.mat_doc,
      10,
      false,
      createCardInstance,
    );
    expect(res.status).toBe('fizzle');
    expect(res.isExplosion).toBe(true);
    expect(res.newHeat).toBe(40);
    expect(res.sanDamage).toBe(5);
    expect(res.outputCard.defId).toBe('curse_404');
  });

  it('prevents SAN loss and grants +1 mana on both fizzle and overheat with 炼道大宗师', () => {
    const fizzle = executeRefine(
      CARDS.mat_hakimi,
      CARDS.mat_doc,
      0,
      true,
      createCardInstance,
    );
    expect(fizzle.sanDamage).toBe(0);
    expect(fizzle.manaDelta).toBe(1);

    const overheat = executeRefine(
      CARDS.mat_coffee,
      CARDS.mat_bug,
      80,
      true,
      createCardInstance,
    );
    expect(overheat.status).toBe('overheat');
    expect(overheat.sanDamage).toBe(0);
    expect(overheat.manaDelta).toBe(1);
    expect(overheat.newHeat).toBe(0);
  });
});

describe('v2.0 Combat Rules, Raw Material Consumption & 4 Core Archetypes', () => {
  it('calculates compound value: devour + recursive + nurture + overclock x2', () => {
    const unplugDef = CARDS.gu_unplug;
    const unplugInst = createCardInstance('gu_unplug', {
      isOverclocked: true,
      nurtureTurns: 2,
      devourBonus: 0,
    });
    // Base 20 * (1 + 2 * 0.5) = 40 -> overclock x2 = 80
    expect(calcFinalValue(20, unplugInst, unplugDef, 3)).toBe(80);

    const hotfixDef = CARDS.gu_hotfix;
    const hotfixInst = createCardInstance('gu_hotfix', { isOverclocked: true });
    // (16 + 8 upgrade + 4 * 3 recursive) * 2 = 36 * 2 = 72
    expect(calcFinalValue(16, hotfixInst, hotfixDef, 4, 8)).toBe(72);
  });

  it('allows raw consumption (生吃) of base materials for shield, mana, heat control, and combo count', () => {
    const coffee = createCardInstance('mat_coffee');
    const slacking = createCardInstance('mat_slacking');
    const legacy = createCardInstance('mat_legacy');
    const state = makeTestCombatState({
      player: {
        ...makeTestCombatState().player,
        furnaceHeat: 40,
      },
      hand: [coffee, slacking, legacy],
    });

    const afterCoffee = resolveCardPlay(state, coffee.uid, [])!;
    expect(afterCoffee.state.player.mana).toBe(5);
    expect(afterCoffee.state.player.furnaceHeat).toBe(55);
    expect(afterCoffee.state.player.cardsPlayedThisTurn).toBe(1);

    const afterSlacking = resolveCardPlay(afterCoffee.state, slacking.uid, [])!;
    expect(afterSlacking.state.player.shield).toBe(4);
    expect(afterSlacking.state.player.furnaceHeat).toBe(25);
    expect(afterSlacking.state.player.cardsPlayedThisTurn).toBe(2);

    const afterLegacy = resolveCardPlay(afterSlacking.state, legacy.uid, [])!;
    expect(afterLegacy.state.player.shield).toBe(9);
    expect(afterLegacy.state.player.playerDebt).toBe(1);
    expect(afterLegacy.state.player.cardsPlayedThisTurn).toBe(3);
  });

  it('resolves 【技术债】 self-burn and transfers debt to Boss via 【需求推诿蛊】 for 3x true damage', () => {
    const legacyDep = createCardInstance('gu_legacy_dep');
    const dodge = createCardInstance('gu_scope_dodge');
    const state = makeTestCombatState({
      boss: {
        ...makeTestCombatState().boss,
        shield: 40,
      },
      hand: [legacyDep, dodge],
    });

    const afterDep = resolveCardPlay(state, legacyDep.uid, [])!;
    expect(afterDep.state.player.playerDebt).toBe(2);
    expect(afterDep.state.player.shield).toBe(18);
    expect(afterDep.state.discardPile.some((c) => c.defId === 'curse_404')).toBe(true);

    const afterDodge = resolveCardPlay(afterDep.state, dodge.uid, [])!;
    expect(afterDodge.state.player.playerDebt).toBe(0);
    expect(afterDodge.state.boss.bossDebt).toBe(2);

    const afterEnd = resolveEndOfPlayerTurn(afterDodge.state, []);
    // Boss takes 2 * 3 = 6 true damage ignoring 40 shield
    expect(afterEnd.state.boss.hp).toBe(90 - 6);
    expect(afterEnd.state.boss.shield).toBe(40);
    expect(afterEnd.state.player.hp).toBe(100);
  });

  it('keeps 【温养】 cards in hand at end of turn, scales value, and resets nurtureTurns after play', () => {
    const unplug = createCardInstance('gu_unplug');
    const coffee = createCardInstance('mat_coffee');
    const state = makeTestCombatState({
      player: {
        ...makeTestCombatState().player,
        furnaceHeat: 50,
      },
      hand: [unplug, coffee],
    });

    const afterEnd = resolveEndOfPlayerTurn(state, []);
    expect(afterEnd.state.player.furnaceHeat).toBe(30); // -20% natural cooling
    expect(afterEnd.state.hand).toHaveLength(1);
    expect(afterEnd.state.hand[0].defId).toBe('gu_unplug');
    expect(afterEnd.state.hand[0].nurtureTurns).toBe(1);
    expect(afterEnd.state.discardPile).toHaveLength(1);

    // Play after 1 turn of nurture: 20 * 1.5 = 30 true damage
    const afterPlay = resolveCardPlay(afterEnd.state, unplug.uid, [])!;
    expect(afterPlay.state.boss.hp).toBe(90 - 30);
    expect(afterPlay.state.discardPile.find((c) => c.uid === unplug.uid)?.nurtureTurns).toBe(0);
  });

  it('scales 【递归】 cards based on cardsPlayedThisTurn', () => {
    const m1 = createCardInstance('mat_coffee');
    const m2 = createCardInstance('mat_slacking');
    const feat = createCardInstance('gu_feature_not_bug');
    const state = makeTestCombatState({ hand: [m1, m2, feat] });

    const s1 = resolveCardPlay(state, m1.uid, [])!.state;
    const s2 = resolveCardPlay(s1, m2.uid, [])!.state;
    const s3 = resolveCardPlay(s2, feat.uid, [])!.state;
    // 10 + 2 * 4 = 18 damage
    expect(s3.boss.hp).toBe(90 - 18);
  });

  it('permanently grows 【线上核爆蛊】 via 【吞噬】 on 404 curses', () => {
    const nuke = createCardInstance('gu_prod_nuke');
    const c1 = createCardInstance('curse_404');
    const c2 = createCardInstance('curse_404');
    const urgent = createCardInstance('curse_urgent_change');
    const state = makeTestCombatState({ hand: [nuke, c1, c2, urgent] });

    const res = resolveCardPlay(state, nuke.uid, [])!;
    // 12 base + 2*10 devour = 32 damage
    expect(res.state.boss.hp).toBe(90 - 32);
    expect(res.state.hand.map((c) => c.defId)).toEqual(['curse_urgent_change']);
    expect(res.state.exhaustPile).toHaveLength(2);
    const recycledNuke = res.state.discardPile.find((c) => c.uid === nuke.uid)!;
    expect(recycledNuke.devourBonus).toBe(20);
  });

  it('locks furnace heat to 60% with 【满血待命蛊】', () => {
    const standby = createCardInstance('gu_standby');
    const state = makeTestCombatState({ hand: [standby] });
    const res = resolveCardPlay(state, standby.uid, [])!;
    expect(res.state.player.shield).toBe(22);
    expect(res.state.player.furnaceHeat).toBe(60);
  });

  it('keeps locked left cauldron slot across turns and excludes it from Boss 2 OOM burn', () => {
    const lockedMat = createCardInstance('mat_cicada');
    const rightMat = createCardInstance('mat_bug');
    const handCard = createCardInstance('mat_coffee');
    const state = makeTestCombatState({
      boss: {
        defId: BOSSES[1].id,
        hp: 160,
        maxHp: 160,
        shield: 0,
        attackBuff: 0,
        bossDebt: 0,
        intentIndex: 0,
        stunned: false,
      },
      hand: [handCard],
      cauldronSlots: [lockedMat, rightMat],
      lockedSlotCard: lockedMat,
    });

    const afterEnd = resolveEndOfPlayerTurn(state, []);
    // Only handCard (1) + unlocked rightMat (1) = 2 cards -> 6 OOM damage (lockedMat excluded)
    expect(afterEnd.state.player.hp).toBe(100 - 6);
    expect(afterEnd.state.cauldronSlots[0]?.uid).toBe(lockedMat.uid);
    expect(afterEnd.state.cauldronSlots[1]).toBeNull();
    expect(afterEnd.state.lockedSlotCard?.uid).toBe(lockedMat.uid);
    expect(afterEnd.state.discardPile).toHaveLength(2);
  });

  it('decays shield by 50% and verifies updated Boss HP/outage values (90 / 160 / 260)', () => {
    expect(decayShield(15)).toBe(7);
    expect(BOSSES[0].maxHp).toBe(90);
    expect(BOSSES[1].maxHp).toBe(160);
    expect(BOSSES[2].maxHp).toBe(260);
    expect(BOSSES[2].initialShield).toBe(40);
    expect(BOSSES[2].intents[2].value).toBe(30);
  });

  it('mitigates first external hit with 【不看终端法则】 and stuns Boss with 【永久封禁仙蛊】', () => {
    const ban = createCardInstance('gu_permaban');
    const state = makeTestCombatState({ hand: [ban] });
    const afterPlay = resolveCardPlay(state, ban.uid, [])!;
    expect(afterPlay.state.boss.stunned).toBe(true);
    const afterBoss = resolveBossTurn(afterPlay.state, []);
    expect(afterBoss.state.boss.stunned).toBe(false);
    expect(afterBoss.state.player.hp).toBe(100);

    const hit1 = applyDamageToPlayer(afterBoss.state.player, 10, {
      isSelfDamage: false,
      hasNoTerminalRelic: true,
    });
    expect(hit1.player.hp).toBe(94);
  });

  it('prioritizes drawing base materials on turn start', () => {
    const drawPile = [
      createCardInstance('curse_404'),
      createCardInstance('curse_urgent_change'),
      createCardInstance('gu_hotfix'),
      createCardInstance('mat_coffee'),
      createCardInstance('mat_bug'),
      createCardInstance('mat_doc'),
    ];
    const drawn = drawCards(drawPile, [], [], 4, true, () => 0.5);
    expect(drawn.hand).toHaveLength(4);
    expect(drawn.hand.filter((c) => CARDS[c.defId].category === 'material')).toHaveLength(3);
  });
});

describe('v2.0 Zustand Store & MID_REST Integration', () => {
  beforeEach(() => {
    useGameStore.setState({ discoveredRecipes: [] });
    useGameStore.getState().startNewRun();
  });

  it('supports left slot locking across turns, overclock refining, and MID_REST choices', () => {
    const store = useGameStore.getState();
    expect(store.phase).toBe('PLAYER_TURN');
    expect(store.player.furnaceHeat).toBe(0);

    const mats = store.hand.filter((c) => CARDS[c.defId].category === 'material');
    expect(mats.length).toBeGreaterThanOrEqual(2);

    // Slot & lock left slot
    store.slotCard(mats[0].uid, 0);
    store.toggleLeftSlotLock();
    expect(useGameStore.getState().lockedSlotCard?.uid).toBe(mats[0].uid);

    // End turn: left slot stays locked
    useGameStore.getState().endTurn(true);
    const turn2 = useGameStore.getState();
    expect(turn2.turn).toBe(2);
    expect(turn2.cauldronSlots[0]?.uid).toBe(mats[0].uid);
    expect(turn2.lockedSlotCard?.uid).toBe(mats[0].uid);

    // Slot second material and refine (+30 heat, clears lock)
    const mat2 = turn2.hand.find((c) => CARDS[c.defId].category === 'material')!;
    turn2.slotCard(mat2.uid, 1);
    useGameStore.getState().refine(true);
    const afterRefine = useGameStore.getState();
    expect(afterRefine.player.furnaceHeat).toBe(30);
    expect(afterRefine.lockedSlotCard).toBeNull();
    expect(afterRefine.cauldronSlots).toEqual([null, null]);

    // Simulate killing Boss 1 -> enters MID_REST -> upgrade recipe -> starts Act 2 with +20 SAN
    useGameStore.setState({
      boss: { ...afterRefine.boss, hp: 5 },
      player: { ...afterRefine.player, hp: 60, mana: 4 },
      hand: [createCardInstance('mat_ban')],
    });
    useGameStore.getState().playCard(useGameStore.getState().hand[0].uid);
    expect(useGameStore.getState().phase).toBe('MID_REST');

    useGameStore.getState().restUpgradeRecipe('gu_hotfix', 'value');
    const act2 = useGameStore.getState();
    expect(act2.phase).toBe('PLAYER_TURN');
    expect(act2.actIndex).toBe(1);
    expect(act2.player.hp).toBe(80);
    expect(act2.upgradedRecipes.gu_hotfix).toBe('value');
  });

  it('supports MID_REST deck pruning (代码重构) and relic selection', () => {
    const store = useGameStore.getState();
    const initialLen = store.masterDeck.length;
    useGameStore.setState({
      boss: { ...store.boss, hp: 5 },
      hand: [createCardInstance('mat_bug')],
    });
    useGameStore.getState().playCard(useGameStore.getState().hand[0].uid);
    expect(useGameStore.getState().phase).toBe('MID_REST');

    useGameStore.getState().restRemoveCard(0);
    const act2 = useGameStore.getState();
    expect(act2.masterDeck).toHaveLength(initialLen - 1);
    expect(act2.phase).toBe('PLAYER_TURN');
    expect(act2.actIndex).toBe(1);
  });
});
