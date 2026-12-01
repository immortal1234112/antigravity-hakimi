import React from 'react';
import { AnimatePresence } from 'framer-motion';
import { ArrowRightCircle, BookMarked, Layers, Sparkles, Zap } from 'lucide-react';
import { BOSSES } from '../data/bosses';
import { CARDS } from '../data/cards';
import { RECIPES } from '../data/recipes';
import { useGameStore } from '../store/useGameStore';
import { HoloCard } from './HoloCard';

interface HandAreaProps {
  onDragStateChange: (cat: 'material' | 'gu' | 'curse' | null) => void;
}

export const HandArea: React.FC<HandAreaProps> = ({ onDragStateChange }) => {
  const phase = useGameStore((s) => s.phase);
  const player = useGameStore((s) => s.player);
  const boss = useGameStore((s) => s.boss);
  const relics = useGameStore((s) => s.relics);
  const hand = useGameStore((s) => s.hand);
  const drawPile = useGameStore((s) => s.drawPile);
  const discardPile = useGameStore((s) => s.discardPile);
  const cauldronSlots = useGameStore((s) => s.cauldronSlots);
  const lockedSlotCard = useGameStore((s) => s.lockedSlotCard);
  const upgradedRecipes = useGameStore((s) => s.upgradedRecipes);
  const discoveredRecipes = useGameStore((s) => s.discoveredRecipes);
  const lastRefinedCardUid = useGameStore((s) => s.lastRefinedCardUid);
  const isRefining = useGameStore((s) => s.isRefining);

  const slotCard = useGameStore((s) => s.slotCard);
  const playCard = useGameStore((s) => s.playCard);
  const endTurn = useGameStore((s) => s.endTurn);
  const setPilePreview = useGameStore((s) => s.setPilePreview);
  const setGrimoireOpen = useGameStore((s) => s.setGrimoireOpen);

  const isPlayerTurn = phase === 'PLAYER_TURN' && !isRefining;
  const bossDef = BOSSES.find((b) => b.id === boss.defId);
  const isLeftLocked = Boolean(
    lockedSlotCard && cauldronSlots[0]?.uid === lockedSlotCard.uid,
  );
  const unlockedSlotsCount =
    (cauldronSlots[0] && !isLeftLocked ? 1 : 0) + (cauldronSlots[1] ? 1 : 0);
  const oomCardsLeft = hand.length + unlockedSlotsCount;
  const showOomWarn =
    bossDef?.passiveId === 'oom_hand_burn' && oomCardsLeft > 0 && !player.debuffImmune;
  const willTriggerOffWork = relics.includes('relic_off_work') && player.mana === 0;

  return (
    <section className="relative z-20 flex flex-col justify-end px-3 sm:px-5 pb-2.5 pt-1 bg-gradient-to-t from-[#090713] via-[#120E24]/90 to-transparent border-t border-purple-500/20">
      <div className="flex flex-col lg:flex-row items-center justify-between gap-2.5 w-full">
        {/* Left HUD: Mana Orb & Piles */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-2 rounded-2xl border border-cyan-400/55 bg-[#18142E]/90 px-3 py-2 shadow-[0_0_20px_rgba(34,211,238,0.2)]">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-cyan-400 flex items-center justify-center text-white shadow-inner">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-bold text-cyan-300 leading-none">真元 / Token</div>
              <div className="text-lg font-black tabular-nums text-white leading-tight">
                {player.mana}
                <span className="text-xs text-slate-400 font-bold"> / {player.maxMana}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPilePreview('draw')}
              className="flex items-center gap-1 rounded-xl border border-purple-500/35 bg-[#18142E]/85 hover:bg-purple-500/20 px-2.5 py-2 text-xs font-bold text-slate-200 transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-purple-300" />
              <span>抽牌</span>
              <span className="text-cyan-300">{drawPile.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setPilePreview('discard')}
              className="flex items-center gap-1 rounded-xl border border-purple-500/35 bg-[#18142E]/85 hover:bg-purple-500/20 px-2.5 py-2 text-xs font-bold text-slate-200 transition-colors"
            >
              <span>弃牌</span>
              <span className="text-purple-300">{discardPile.length}</span>
            </button>
          </div>
        </div>

        {/* Center: Hand Cards */}
        <div className="flex-1 flex flex-col items-center justify-center min-w-0 w-full">
          <div className="flex items-center justify-center gap-1.5 sm:gap-2 flex-wrap xl:flex-nowrap py-1">
            <AnimatePresence>
              {hand.map((card) => {
                const def = CARDS[card.defId];
                if (!def) return null;
                return (
                  <HoloCard
                    key={card.uid}
                    instance={card}
                    def={def}
                    hand={hand}
                    mana={player.mana}
                    cardsPlayedThisTurn={player.cardsPlayedThisTurn}
                    upgradedRecipes={upgradedRecipes}
                    disabled={!isPlayerTurn}
                    isNewlyRefined={card.uid === lastRefinedCardUid}
                    compact={hand.length >= 6}
                    onSlotMaterial={slotCard}
                    onPlayCard={playCard}
                    onDragStateChange={onDragStateChange}
                  />
                );
              })}
            </AnimatePresence>

            {hand.length === 0 && (
              <div className="h-[162px] flex items-center justify-center text-xs text-slate-400 italic px-6 border border-dashed border-purple-500/25 rounded-2xl">
                手牌已清空（点击「结束回合」进入天劫结算）
              </div>
            )}
          </div>
        </div>

        {/* Right: End Turn + Persistent Grimoire Counter */}
        <div className="flex lg:flex-col items-center lg:items-end gap-2 shrink-0">
          <button
            type="button"
            disabled={!isPlayerTurn}
            onClick={() => endTurn(false)}
            className={`group relative inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-extrabold transition-all ${
              isPlayerTurn
                ? showOomWarn
                  ? 'border-rose-400 bg-gradient-to-r from-rose-600 to-amber-600 text-white shadow-[0_0_20px_rgba(244,63,94,0.45)] hover:scale-[1.03]'
                  : 'border-cyan-300/70 bg-gradient-to-r from-purple-600 to-cyan-600 text-white shadow-[0_0_20px_rgba(34,211,238,0.35)] hover:scale-[1.03]'
                : 'border-slate-700 bg-slate-900/70 text-slate-500 cursor-not-allowed'
            }`}
          >
            <span>{phase === 'BOSS_TURN' ? '天劫结算中...' : '结束回合'}</span>
            <ArrowRightCircle className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </button>

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {showOomWarn && (
              <span className="text-[10px] font-bold text-rose-300 bg-rose-500/15 border border-rose-500/40 rounded-lg px-2 py-0.5">
                OOM 警告：-{oomCardsLeft * 3} 伤
              </span>
            )}
            {willTriggerOffWork && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-200 bg-amber-500/15 border border-amber-400/50 rounded-lg px-2 py-0.5">
                <Sparkles className="w-3 h-3" />
                准点下班 +6盾
              </span>
            )}
            <button
              type="button"
              onClick={() => setGrimoireOpen(true)}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-200 hover:text-cyan-200 bg-[#18142E]/85 border border-purple-500/30 rounded-lg px-2.5 py-1 transition-colors"
            >
              <BookMarked className="w-3.5 h-3.5 text-amber-300" />
              <span>图鉴收集度：{discoveredRecipes.length}/{RECIPES.length}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
