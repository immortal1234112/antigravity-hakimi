import { create } from 'zustand';
import { createJSONStorage, persist, StateStorage } from 'zustand/middleware';
import { BOSSES } from '../data/bosses';
import { CARDS, INITIAL_MASTER_DECK } from '../data/cards';
import { RECIPES } from '../data/recipes';
import { RELIC_LIST } from '../data/relics';
import { audioEngine } from '../engine/audio';
import {
  CARDS_PER_TURN,
  CombatEvents,
  createCardInstance,
  decayShield,
  drawCards,
  resolveBossTurn,
  resolveCardPlay,
  resolveEndOfPlayerTurn,
  shuffle,
} from '../engine/combat';
import { executeRefine, pickExplosionQuip } from '../engine/refine';
import {
  BossCombatState,
  CardInstance,
  CombatState,
  FloatingText,
  GamePhase,
  PlayerCombatState,
  RecipeUpgradeKind,
  RunStats,
} from '../types/game';

export interface BarrageMessage {
  id: string;
  text: string;
  tone: 'explode' | 'success' | 'ban' | 'overclock';
}

export interface CombatFxEvent {
  id: number;
  bossDamage: number;
  bossDamageType: 'normal' | 'crit' | 'true';
  healedAmount: number;
  debtTransferred: number;
  banSubtitle?: string;
}

export interface GameStoreState {
  discoveredRecipes: string[];
  soundEnabled: boolean;

  phase: GamePhase;
  actIndex: number;
  turn: number;
  masterDeck: string[];
  relics: string[];
  upgradedRecipes: Record<string, RecipeUpgradeKind>;
  restRelicChoices: string[];

  player: PlayerCombatState;
  boss: BossCombatState;
  drawPile: CardInstance[];
  hand: CardInstance[];
  discardPile: CardInstance[];
  exhaustPile: CardInstance[];
  cauldronSlots: [CardInstance | null, CardInstance | null];
  lockedSlotCard: CardInstance | null;
  runStats: RunStats;

  isRefining: boolean;
  cauldronState: 'idle' | 'charging' | 'success' | 'overclock' | 'explode';
  refineFxEvent: { id: number; type: 'refine' | 'overclock' | 'explode' } | null;
  combatFxEvent: CombatFxEvent | null;
  lastRefinedCardUid: string | null;
  bossShakeKey: number;
  playerShakeKey: number;
  banStickerKey: number;
  barrageMessage: BarrageMessage | null;
  floatingTexts: FloatingText[];
  grimoireOpen: boolean;
  pilePreview: 'draw' | 'discard' | null;

  startNewRun: () => void;
  startBattle: (actIdx: number) => void;
  slotCard: (cardUid: string, preferredSlot?: 0 | 1) => void;
  unslotCard: (slotIndex: 0 | 1) => void;
  toggleLeftSlotLock: () => void;
  refine: (immediate?: boolean) => void;
  playCard: (cardUid: string) => void;
  endTurn: (immediate?: boolean) => void;
  restRemoveCard: (deckIndex: number) => void;
  restUpgradeRecipe: (outputId: string, kind: RecipeUpgradeKind) => void;
  restPickRelic: (relicId: string) => void;
  restAscendFallback: () => void;
  toggleSound: () => void;
  setGrimoireOpen: (open: boolean) => void;
  setPilePreview: (pile: 'draw' | 'discard' | null) => void;
  returnToTitle: () => void;
}

let fxCounter = 0;
let refineTimer: ReturnType<typeof setTimeout> | null = null;
let cauldronResetTimer: ReturnType<typeof setTimeout> | null = null;
let bossTurnTimer: ReturnType<typeof setTimeout> | null = null;
let barrageTimer: ReturnType<typeof setTimeout> | null = null;

function clearPendingTimers(): void {
  if (refineTimer) {
    clearTimeout(refineTimer);
    refineTimer = null;
  }
  if (cauldronResetTimer) {
    clearTimeout(cauldronResetTimer);
    cauldronResetTimer = null;
  }
  if (bossTurnTimer) {
    clearTimeout(bossTurnTimer);
    bossTurnTimer = null;
  }
  if (barrageTimer) {
    clearTimeout(barrageTimer);
    barrageTimer = null;
  }
}

function nextId(prefix: string): string {
  fxCounter += 1;
  return `${prefix}_${fxCounter}`;
}

function makeInitialPlayer(relics: string[] = []): PlayerCombatState {
  return {
    hp: 100,
    maxHp: 100,
    mana: 4,
    maxMana: 4,
    shield: 0,
    furnaceHeat: relics.includes('relic_preheat') ? 30 : 0,
    playerDebt: 0,
    cardsPlayedThisTurn: 0,
    refinesThisTurn: 0,
    usedNoTerminalThisRound: false,
    debuffImmune: false,
  };
}

function makeInitialBoss(actIdx: number): BossCombatState {
  const def = BOSSES[actIdx] ?? BOSSES[0];
  return {
    defId: def.id,
    hp: def.maxHp,
    maxHp: def.maxHp,
    shield: def.initialShield,
    attackBuff: 0,
    bossDebt: 0,
    intentIndex: 0,
    stunned: false,
  };
}

function makeInitialRunStats(): RunStats {
  return {
    bossesDefeated: 0,
    turnsTaken: 1,
    refineSuccessCount: 0,
    overclockCount: 0,
    explosionCount: 0,
    totalDamageDealt: 0,
    newRecipesThisRun: [],
  };
}

function pickRestRelics(ownedRelics: string[]): string[] {
  const unowned = RELIC_LIST.filter((r) => !ownedRelics.includes(r.id)).map((r) => r.id);
  return shuffle(unowned).slice(0, 2);
}

export const useGameStore = create<GameStoreState>()(
  persist(
    (set, get) => {
      const pushFloatingTexts = (items: Omit<FloatingText, 'id'>[]) => {
        if (items.length === 0) return;
        const tagged: FloatingText[] = items.map((item) => ({
          ...item,
          id: nextId('ft'),
        }));
        set((s) => ({
          floatingTexts: [...s.floatingTexts.slice(-10), ...tagged],
        }));
        const ids = new Set(tagged.map((t) => t.id));
        setTimeout(() => {
          set((s) => ({
            floatingTexts: s.floatingTexts.filter((f) => !ids.has(f.id)),
          }));
        }, 1250);
      };

      const pushBarrage = (text: string, tone: BarrageMessage['tone']) => {
        const msg: BarrageMessage = { id: nextId('barrage'), text, tone };
        set({ barrageMessage: msg });
        if (barrageTimer) clearTimeout(barrageTimer);
        barrageTimer = setTimeout(() => {
          set((s) => (s.barrageMessage?.id === msg.id ? { barrageMessage: null } : {}));
        }, 2300);
      };

      const applyEventsFX = (events: CombatEvents) => {
        if (events.floatingTexts.length > 0) {
          pushFloatingTexts(events.floatingTexts);
        }
        if (events.triggeredBanSticker) {
          set((s) => ({ banStickerKey: s.banStickerKey + 1 }));
          pushBarrage('BANNED！裁决贴纸生效！', 'ban');
        }
        if (events.damageDealtToBoss > 0) {
          set((s) => ({ bossShakeKey: s.bossShakeKey + 1 }));
        }
        if (events.damageTakenByPlayer > 0) {
          set((s) => ({ playerShakeKey: s.playerShakeKey + 1 }));
        }
        if (events.debtTransferred > 0) {
          audioEngine.playDebtTransfer(events.debtTransferred);
        }
        if (
          events.damageDealtToBoss > 0 ||
          events.healedAmount > 0 ||
          events.debtTransferred > 0 ||
          events.triggeredBanSticker
        ) {
          fxCounter += 1;
          set({
            combatFxEvent: {
              id: fxCounter,
              bossDamage: events.damageDealtToBoss,
              bossDamageType: events.bossDamageType ?? 'normal',
              healedAmount: events.healedAmount,
              debtTransferred: events.debtTransferred,
              banSubtitle: events.banSubtitle,
            },
          });
        }
        switch (events.audioCue) {
          case 'attack':
            audioEngine.playHit(
              events.bossDamageType === 'crit' || events.bossDamageType === 'true',
            );
            break;
          case 'shield':
            audioEngine.playShield();
            break;
          case 'heal':
            audioEngine.playHeal();
            break;
          case 'ban':
            audioEngine.playBanStamp();
            break;
          case 'bossAttack':
            audioEngine.playBossAttack();
            break;
          case 'curse':
            audioEngine.playWoodenFish();
            break;
          default:
            break;
        }
      };

      const handleBossDefeated = (nextCombat: CombatState, nextDamageTotal: number) => {
        const state = get();
        const defeatedCount = state.runStats.bossesDefeated + 1;
        if (state.actIndex >= BOSSES.length - 1) {
          set({
            ...nextCombat,
            phase: 'VICTORY',
            runStats: {
              ...state.runStats,
              bossesDefeated: defeatedCount,
              totalDamageDealt: nextDamageTotal,
            },
          });
          audioEngine.playVictory();
          return;
        }

        set({
          ...nextCombat,
          phase: 'MID_REST',
          restRelicChoices: pickRestRelics(state.relics),
          runStats: {
            ...state.runStats,
            bossesDefeated: defeatedCount,
            totalDamageDealt: nextDamageTotal,
          },
        });
        audioEngine.playVictory();
      };

      const commitRefine = () => {
        const state = get();
        const [slotA, slotB] = state.cauldronSlots;
        if (!slotA || !slotB) {
          set({ isRefining: false, cauldronState: 'idle' });
          return;
        }
        const defA = CARDS[slotA.defId];
        const defB = CARDS[slotB.defId];
        if (!defA || !defB) {
          set({ isRefining: false, cauldronState: 'idle' });
          return;
        }

        const hasAlchemyMaster = state.relics.includes('relic_alchemy_master');
        const result = executeRefine(
          defA,
          defB,
          state.player.furnaceHeat,
          hasAlchemyMaster,
          createCardInstance,
        );
        const outputInst = result.outputCard;
        const outputDef = CARDS[outputInst.defId];

        const nextDiscard = [...state.discardPile, slotA, slotB];
        const nextHand = [...state.hand, outputInst];
        const nextHp = Math.max(
          0,
          Math.min(state.player.maxHp, state.player.hp - result.sanDamage),
        );
        const nextMana = Math.max(0, state.player.mana + result.manaDelta);

        let nextDiscovered = state.discoveredRecipes;
        let nextNewRecipes = state.runStats.newRecipesThisRun;
        if (
          result.matched &&
          result.recipe &&
          !state.discoveredRecipes.includes(result.recipe.id)
        ) {
          nextDiscovered = [...state.discoveredRecipes, result.recipe.id];
          nextNewRecipes = [...state.runStats.newRecipesThisRun, result.recipe.id];
        }

        const isDead = nextHp <= 0;
        const nextCauldronState =
          result.status === 'overheat' || result.status === 'fizzle'
            ? 'explode'
            : result.status === 'overclock_success'
              ? 'overclock'
              : 'success';
        const fxType =
          result.status === 'overclock_success'
            ? 'overclock'
            : result.status === 'success'
              ? 'refine'
              : 'explode';
        fxCounter += 1;
        const nextFxEvent = { id: fxCounter, type: fxType } as const;

        set({
          phase: isDead ? 'GAME_OVER' : state.phase,
          player: {
            ...state.player,
            hp: nextHp,
            mana: nextMana,
            furnaceHeat: result.newHeat,
          },
          hand: nextHand,
          discardPile: nextDiscard,
          cauldronSlots: [null, null],
          lockedSlotCard: null,
          discoveredRecipes: nextDiscovered,
          isRefining: false,
          cauldronState: nextCauldronState,
          refineFxEvent: nextFxEvent,
          lastRefinedCardUid: outputInst.uid,
          playerShakeKey:
            result.sanDamage > 0 ? state.playerShakeKey + 1 : state.playerShakeKey,
          runStats: {
            ...state.runStats,
            refineSuccessCount:
              state.runStats.refineSuccessCount + (result.matched ? 1 : 0),
            overclockCount:
              state.runStats.overclockCount + (result.isOverclocked ? 1 : 0),
            explosionCount:
              state.runStats.explosionCount + (result.isExplosion ? 1 : 0),
            newRecipesThisRun: nextNewRecipes,
          },
        });

        if (result.status === 'overheat') {
          audioEngine.playOverheatExplosion();
          pushBarrage(result.log, 'explode');
          pushFloatingTexts([
            {
              target: 'cauldron',
              text: hasAlchemyMaster
                ? '过热免伤！大宗师回元 +1'
                : '过热炸炉！-10 SAN · 炉温归零',
              tone: hasAlchemyMaster ? 'mana' : 'curse',
            },
          ]);
        } else if (result.status === 'fizzle') {
          audioEngine.playExplosion();
          pushBarrage(pickExplosionQuip(), 'explode');
          pushFloatingTexts([
            {
              target: 'cauldron',
              text: hasAlchemyMaster
                ? '炸炉！大宗师回元 +1'
                : '炸炉！-5 SAN · 产出 404',
              tone: hasAlchemyMaster ? 'mana' : 'curse',
            },
          ]);
        } else if (result.status === 'overclock_success') {
          audioEngine.playOverclockSuccess();
          pushBarrage(
            `⚡ 超频炼成【${outputDef?.name ?? '仙蛊'}】数值翻倍！`,
            'overclock',
          );
          pushFloatingTexts([
            {
              target: 'cauldron',
              text: `⚡ 超频 ${outputDef?.name ?? '仙蛊'} x2`,
              tone: 'overclock',
            },
          ]);
        } else {
          audioEngine.playRefineSuccess();
          pushBarrage(`炼成【${outputDef?.name ?? '仙蛊'}】！`, 'success');
          pushFloatingTexts([
            {
              target: 'cauldron',
              text: `炼成 ${outputDef?.name ?? '仙蛊'}`,
              tone: 'heal',
            },
          ]);
        }

        if (isDead) {
          audioEngine.playGameOver();
        }

        if (cauldronResetTimer) clearTimeout(cauldronResetTimer);
        cauldronResetTimer = setTimeout(() => {
          set({ cauldronState: 'idle' });
        }, 620);
      };

      const executeBossTurn = () => {
        const state = get();
        if (state.phase !== 'BOSS_TURN') return;

        const combatState: CombatState = {
          player: state.player,
          boss: state.boss,
          drawPile: state.drawPile,
          hand: state.hand,
          discardPile: state.discardPile,
          exhaustPile: state.exhaustPile,
          cauldronSlots: state.cauldronSlots,
          lockedSlotCard: state.lockedSlotCard,
          upgradedRecipes: state.upgradedRecipes,
        };

        const { state: afterBoss, events } = resolveBossTurn(combatState, state.relics);
        applyEventsFX(events);

        if (afterBoss.player.hp <= 0) {
          set({
            ...afterBoss,
            phase: 'GAME_OVER',
          });
          audioEngine.playGameOver();
          return;
        }

        const decayedShield = decayShield(afterBoss.player.shield);
        const drawn = drawCards(
          afterBoss.drawPile,
          afterBoss.discardPile,
          afterBoss.hand,
          CARDS_PER_TURN,
          true,
        );

        set({
          phase: 'PLAYER_TURN',
          turn: state.turn + 1,
          player: {
            ...afterBoss.player,
            shield: decayedShield,
            mana: afterBoss.player.maxMana,
            cardsPlayedThisTurn: 0,
            refinesThisTurn: 0,
            usedNoTerminalThisRound: false,
            debuffImmune: false,
          },
          boss: afterBoss.boss,
          drawPile: drawn.drawPile,
          discardPile: drawn.discardPile,
          hand: drawn.hand,
          exhaustPile: afterBoss.exhaustPile,
          cauldronSlots: afterBoss.cauldronSlots,
          lockedSlotCard: afterBoss.lockedSlotCard,
          runStats: {
            ...state.runStats,
            turnsTaken: state.runStats.turnsTaken + 1,
          },
        });
      };

      const finishMidRest = (nextAct: number) => {
        const state = get();
        const healedHp = Math.min(state.player.maxHp, state.player.hp + 20);
        set({
          player: {
            ...state.player,
            hp: healedHp,
          },
        });
        get().startBattle(nextAct);
      };

      return {
        discoveredRecipes: [],
        soundEnabled: true,

        phase: 'TITLE',
        actIndex: 0,
        turn: 1,
        masterDeck: [...INITIAL_MASTER_DECK],
        relics: [],
        upgradedRecipes: {},
        restRelicChoices: [],

        player: makeInitialPlayer(),
        boss: makeInitialBoss(0),
        drawPile: [],
        hand: [],
        discardPile: [],
        exhaustPile: [],
        cauldronSlots: [null, null],
        lockedSlotCard: null,
        runStats: makeInitialRunStats(),

        isRefining: false,
        cauldronState: 'idle',
        refineFxEvent: null,
        combatFxEvent: null,
        lastRefinedCardUid: null,
        bossShakeKey: 0,
        playerShakeKey: 0,
        banStickerKey: 0,
        barrageMessage: null,
        floatingTexts: [],
        grimoireOpen: false,
        pilePreview: null,

        startNewRun: () => {
          clearPendingTimers();
          audioEngine.playWoodenFish();
          set({
            actIndex: 0,
            turn: 1,
            masterDeck: [...INITIAL_MASTER_DECK],
            relics: [],
            upgradedRecipes: {},
            restRelicChoices: [],
            player: makeInitialPlayer(),
            lockedSlotCard: null,
            runStats: makeInitialRunStats(),
            floatingTexts: [],
            barrageMessage: null,
            pilePreview: null,
            grimoireOpen: false,
          });
          get().startBattle(0);
        },

        startBattle: (actIdx: number) => {
          clearPendingTimers();
          const state = get();
          const shuffledInstances = shuffle(
            state.masterDeck.map((defId) => createCardInstance(defId)),
          );
          const drawn = drawCards(shuffledInstances, [], [], CARDS_PER_TURN, true);
          const initialHeat = state.relics.includes('relic_preheat') ? 30 : 0;

          set({
            phase: 'PLAYER_TURN',
            actIndex: actIdx,
            turn: 1,
            player: {
              ...state.player,
              mana: state.player.maxMana,
              shield: 0,
              furnaceHeat: initialHeat,
              playerDebt: 0,
              cardsPlayedThisTurn: 0,
              refinesThisTurn: 0,
              usedNoTerminalThisRound: false,
              debuffImmune: false,
            },
            boss: makeInitialBoss(actIdx),
            drawPile: drawn.drawPile,
            hand: drawn.hand,
            discardPile: drawn.discardPile,
            exhaustPile: [],
            cauldronSlots: [null, null],
            lockedSlotCard: null,
            restRelicChoices: [],
            isRefining: false,
            cauldronState: 'idle',
            refineFxEvent: null,
            combatFxEvent: null,
            lastRefinedCardUid: null,
          });
        },

        slotCard: (cardUid: string, preferredSlot?: 0 | 1) => {
          const state = get();
          if (state.phase !== 'PLAYER_TURN' || state.isRefining) return;

          const card = state.hand.find((c) => c.uid === cardUid);
          if (!card) return;
          const def = CARDS[card.defId];
          if (!def || def.category !== 'material') return;

          const isLeftLocked = Boolean(
            state.lockedSlotCard && state.cauldronSlots[0]?.uid === state.lockedSlotCard.uid,
          );
          if (preferredSlot === 0 && isLeftLocked) {
            pushFloatingTexts([
              { target: 'cauldron', text: '左槽已锁定，请先解锁', tone: 'info' },
            ]);
            return;
          }

          const nextSlots: [CardInstance | null, CardInstance | null] = [
            state.cauldronSlots[0],
            state.cauldronSlots[1],
          ];
          let nextHand = state.hand.filter((c) => c.uid !== cardUid);

          let targetSlot: 0 | 1;
          if (preferredSlot !== undefined) {
            targetSlot = preferredSlot;
          } else if (nextSlots[0] === null && !isLeftLocked) {
            targetSlot = 0;
          } else {
            targetSlot = 1;
          }

          if (nextSlots[targetSlot] !== null) {
            nextHand = [...nextHand, nextSlots[targetSlot]!];
          }
          nextSlots[targetSlot] = card;

          audioEngine.playSlotIn();
          set({
            hand: nextHand,
            cauldronSlots: nextSlots,
          });
        },

        unslotCard: (slotIndex: 0 | 1) => {
          const state = get();
          if (state.phase !== 'PLAYER_TURN' || state.isRefining) return;
          const card = state.cauldronSlots[slotIndex];
          if (!card) return;

          const nextSlots: [CardInstance | null, CardInstance | null] = [
            state.cauldronSlots[0],
            state.cauldronSlots[1],
          ];
          nextSlots[slotIndex] = null;

          audioEngine.playSlotOut();
          set({
            hand: [...state.hand, card],
            cauldronSlots: nextSlots,
            lockedSlotCard: slotIndex === 0 ? null : state.lockedSlotCard,
          });
        },

        toggleLeftSlotLock: () => {
          const state = get();
          if (state.phase !== 'PLAYER_TURN' || state.isRefining) return;
          const leftCard = state.cauldronSlots[0];
          if (!leftCard) return;

          const currentlyLocked = state.lockedSlotCard?.uid === leftCard.uid;
          audioEngine.playLockToggle();
          set({
            lockedSlotCard: currentlyLocked ? null : leftCard,
          });
        },

        refine: (immediate = false) => {
          const state = get();
          if (state.phase !== 'PLAYER_TURN' || state.isRefining) return;
          if (!state.cauldronSlots[0] || !state.cauldronSlots[1]) return;

          const hasDualAi = state.relics.includes('relic_dual_ai');
          const refineCost = hasDualAi && state.player.refinesThisTurn === 0 ? 0 : 1;
          if (state.player.mana < refineCost) {
            pushFloatingTexts([
              { target: 'cauldron', text: '真元不足！', tone: 'curse' },
            ]);
            return;
          }

          audioEngine.playRefineCharge();
          set({
            player: {
              ...state.player,
              mana: state.player.mana - refineCost,
              refinesThisTurn: state.player.refinesThisTurn + 1,
            },
            isRefining: true,
            cauldronState: 'charging',
          });

          if (immediate) {
            commitRefine();
          } else {
            refineTimer = setTimeout(commitRefine, 160);
          }
        },

        playCard: (cardUid: string) => {
          const state = get();
          if (state.phase !== 'PLAYER_TURN' || state.isRefining) return;

          const combatState: CombatState = {
            player: state.player,
            boss: state.boss,
            drawPile: state.drawPile,
            hand: state.hand,
            discardPile: state.discardPile,
            exhaustPile: state.exhaustPile,
            cauldronSlots: state.cauldronSlots,
            lockedSlotCard: state.lockedSlotCard,
            upgradedRecipes: state.upgradedRecipes,
          };

          const result = resolveCardPlay(combatState, cardUid, state.relics);
          if (!result) return;

          const { state: nextCombat, events } = result;
          applyEventsFX(events);

          const nextDamageTotal =
            state.runStats.totalDamageDealt + events.damageDealtToBoss;

          if (nextCombat.boss.hp <= 0) {
            handleBossDefeated(nextCombat, nextDamageTotal);
            return;
          }

          if (nextCombat.player.hp <= 0) {
            set({
              ...nextCombat,
              phase: 'GAME_OVER',
              runStats: {
                ...state.runStats,
                totalDamageDealt: nextDamageTotal,
              },
            });
            audioEngine.playGameOver();
            return;
          }

          set({
            ...nextCombat,
            runStats: {
              ...state.runStats,
              totalDamageDealt: nextDamageTotal,
            },
          });
        },

        endTurn: (immediate = false) => {
          const state = get();
          if (state.phase !== 'PLAYER_TURN' || state.isRefining) return;
          audioEngine.playWoodenFish();

          const combatState: CombatState = {
            player: state.player,
            boss: state.boss,
            drawPile: state.drawPile,
            hand: state.hand,
            discardPile: state.discardPile,
            exhaustPile: state.exhaustPile,
            cauldronSlots: state.cauldronSlots,
            lockedSlotCard: state.lockedSlotCard,
            upgradedRecipes: state.upgradedRecipes,
          };

          const { state: afterEnd, events } = resolveEndOfPlayerTurn(
            combatState,
            state.relics,
          );
          applyEventsFX(events);

          const nextDamageTotal =
            state.runStats.totalDamageDealt + events.damageDealtToBoss;

          if (afterEnd.boss.hp <= 0) {
            handleBossDefeated(afterEnd, nextDamageTotal);
            return;
          }

          if (afterEnd.player.hp <= 0) {
            set({
              ...afterEnd,
              phase: 'GAME_OVER',
              runStats: {
                ...state.runStats,
                totalDamageDealt: nextDamageTotal,
              },
            });
            audioEngine.playGameOver();
            return;
          }

          set({
            ...afterEnd,
            phase: 'BOSS_TURN',
            runStats: {
              ...state.runStats,
              totalDamageDealt: nextDamageTotal,
            },
          });

          if (immediate) {
            executeBossTurn();
          } else {
            bossTurnTimer = setTimeout(executeBossTurn, 650);
          }
        },

        restRemoveCard: (deckIndex: number) => {
          const state = get();
          if (state.phase !== 'MID_REST') return;
          if (state.masterDeck.length <= 4) return;
          if (deckIndex < 0 || deckIndex >= state.masterDeck.length) return;

          audioEngine.playWoodenFish();
          const nextDeck = state.masterDeck.filter((_, idx) => idx !== deckIndex);
          set({ masterDeck: nextDeck });

          const nextAct = Math.min(BOSSES.length - 1, state.actIndex + 1);
          finishMidRest(nextAct);
        },

        restUpgradeRecipe: (outputId: string, kind: RecipeUpgradeKind) => {
          const state = get();
          if (state.phase !== 'MID_REST') return;
          const def = CARDS[outputId];
          if (!def) return;
          if (kind === 'cost' && def.cost <= 0) return;

          audioEngine.playRefineSuccess();
          const recipe = RECIPES.find((r) => r.outputId === outputId);
          let nextDiscovered = state.discoveredRecipes;
          let nextNew = state.runStats.newRecipesThisRun;
          if (recipe && !nextDiscovered.includes(recipe.id)) {
            nextDiscovered = [...nextDiscovered, recipe.id];
            nextNew = [...nextNew, recipe.id];
          }

          set({
            upgradedRecipes: {
              ...state.upgradedRecipes,
              [outputId]: kind,
            },
            discoveredRecipes: nextDiscovered,
            runStats: {
              ...state.runStats,
              newRecipesThisRun: nextNew,
            },
          });

          const nextAct = Math.min(BOSSES.length - 1, state.actIndex + 1);
          finishMidRest(nextAct);
        },

        restPickRelic: (relicId: string) => {
          const state = get();
          if (state.phase !== 'MID_REST') return;
          if (state.relics.includes(relicId)) return;

          audioEngine.playWoodenFish();
          set({
            relics: [...state.relics, relicId],
          });

          const nextAct = Math.min(BOSSES.length - 1, state.actIndex + 1);
          finishMidRest(nextAct);
        },

        restAscendFallback: () => {
          const state = get();
          if (state.phase !== 'MID_REST') return;
          audioEngine.playHeal();
          const nextMaxHp = state.player.maxHp + 20;
          set({
            player: {
              ...state.player,
              maxHp: nextMaxHp,
              hp: nextMaxHp,
            },
          });
          const nextAct = Math.min(BOSSES.length - 1, state.actIndex + 1);
          get().startBattle(nextAct);
        },

        toggleSound: () => {
          set((s) => {
            const next = !s.soundEnabled;
            audioEngine.setEnabled(next);
            if (next) audioEngine.playWoodenFish();
            return { soundEnabled: next };
          });
        },

        setGrimoireOpen: (open: boolean) => {
          audioEngine.playWoodenFish();
          set({ grimoireOpen: open });
        },

        setPilePreview: (pile: 'draw' | 'discard' | null) => {
          audioEngine.playWoodenFish();
          set({ pilePreview: pile });
        },

        returnToTitle: () => {
          clearPendingTimers();
          audioEngine.playWoodenFish();
          set({
            phase: 'TITLE',
            grimoireOpen: false,
            pilePreview: null,
          });
        },
      };
    },
    {
      name: 'cyber-gu-alchemy-v2',
      storage: createJSONStorage(() => {
        if (typeof window !== 'undefined' && window.localStorage) {
          return window.localStorage;
        }
        const noopStorage: StateStorage = {
          getItem: () => null,
          setItem: () => {},
          removeItem: () => {},
        };
        return noopStorage;
      }),
      partialize: (state) => ({
        discoveredRecipes: state.discoveredRecipes,
        soundEnabled: state.soundEnabled,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          audioEngine.setEnabled(state.soundEnabled);
        }
      },
    },
  ),
);
