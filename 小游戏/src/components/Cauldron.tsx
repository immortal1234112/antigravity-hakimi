import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Flame, HelpCircle, Lock, Sparkles, Unlock, X, Zap } from 'lucide-react';
import { CardIcon, CauldronRingSvg } from '../assets/CyberSvgs';
import { CARDS } from '../data/cards';
import {
  findRecipe,
  HEAT_PER_REFINE,
  OVERCLOCK_MIN,
  OVERHEAT_LIMIT,
} from '../engine/refine';
import { useGameStore } from '../store/useGameStore';
import { CardInstance } from '../types/game';
import { spawnParticles, triggerScreenShake } from './FXLayer';

interface CauldronProps {
  highlightSlots?: boolean;
}

const SlotBox: React.FC<{
  slotIndex: 0 | 1;
  card: CardInstance | null;
  highlight: boolean;
  isLocked: boolean;
  onUnslot: (idx: 0 | 1) => void;
  onToggleLock?: () => void;
}> = ({ slotIndex, card, highlight, isLocked, onUnslot, onToggleLock }) => {
  const def = card ? CARDS[card.defId] : null;

  return (
    <motion.div
      data-cauldron-slot={slotIndex}
      onClick={() => card && onUnslot(slotIndex)}
      whileHover={card ? { scale: 1.04 } : undefined}
      whileTap={card ? { scale: 0.96 } : undefined}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && card) {
          e.preventDefault();
          onUnslot(slotIndex);
        }
      }}
      className={`relative w-28 sm:w-32 h-24 sm:h-28 rounded-2xl border-2 flex flex-col items-center justify-center p-2 transition-all ${
        card && def
          ? isLocked
            ? 'border-amber-400 bg-gradient-to-b from-purple-900/80 to-[#1B163A]/95 shadow-[0_0_24px_rgba(245,158,11,0.4)] cursor-pointer'
            : 'border-cyan-400/80 bg-[#1B163A]/95 shadow-[0_0_20px_rgba(34,211,238,0.28)] cursor-pointer'
          : highlight
            ? 'border-dashed border-cyan-300 bg-cyan-500/15 animate-pulse'
            : 'border-dashed border-purple-400/45 bg-[#120F26]/70 cursor-default'
      }`}
    >
      {/* Left slot lock toggle button */}
      {slotIndex === 0 && (
        <button
          type="button"
          disabled={!card}
          onClick={(e) => {
            e.stopPropagation();
            onToggleLock?.();
          }}
          title={
            card
              ? isLocked
                ? '点击解锁左槽（当前跨回合保留）'
                : '点击锁定左槽，该蛊材跨回合保留在炉中'
              : '放入蛊材后可锁定左槽跨回合留存'
          }
          className={`absolute top-1.5 left-1.5 z-10 rounded-full p-1 border transition-all ${
            isLocked
              ? 'border-amber-300 bg-amber-500/30 text-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.6)]'
              : card
                ? 'border-purple-400/40 bg-white/10 text-slate-300 hover:text-amber-200 hover:border-amber-400/60'
                : 'border-white/10 bg-white/5 text-slate-600 cursor-not-allowed'
          }`}
        >
          {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
        </button>
      )}

      {card && def ? (
        <>
          <span className="absolute top-1.5 right-1.5 rounded-full bg-white/10 p-0.5 text-slate-300 hover:text-white">
            <X className="w-3 h-3" />
          </span>
          <div className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-400/50 flex items-center justify-center text-cyan-200 mb-1">
            <CardIcon iconKey={def.iconKey} className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-white truncate max-w-full">
            {def.name}
          </span>
          <span className="text-[9.5px] text-purple-300 truncate max-w-full">
            {isLocked ? '🔒 跨回合锁定' : def.tag}
          </span>
        </>
      ) : (
        <div className="flex flex-col items-center gap-1 text-slate-400">
          <Sparkles className="w-5 h-5 text-purple-400/70" />
          <span className="text-[11px] font-semibold">
            {slotIndex === 0 ? '灵槽 · 甲 (可锁)' : '灵槽 · 乙'}
          </span>
          <span className="text-[9.5px] text-slate-500">入炉或拖入蛊材</span>
        </div>
      )}
    </motion.div>
  );
};

export const Cauldron: React.FC<CauldronProps> = ({ highlightSlots = false }) => {
  const phase = useGameStore((s) => s.phase);
  const player = useGameStore((s) => s.player);
  const relics = useGameStore((s) => s.relics);
  const cauldronSlots = useGameStore((s) => s.cauldronSlots);
  const lockedSlotCard = useGameStore((s) => s.lockedSlotCard);
  const discoveredRecipes = useGameStore((s) => s.discoveredRecipes);
  const isRefining = useGameStore((s) => s.isRefining);
  const cauldronState = useGameStore((s) => s.cauldronState);
  const refineFxEvent = useGameStore((s) => s.refineFxEvent);
  const floatingTexts = useGameStore((s) => s.floatingTexts);
  const unslotCard = useGameStore((s) => s.unslotCard);
  const toggleLeftSlotLock = useGameStore((s) => s.toggleLeftSlotLock);
  const refine = useGameStore((s) => s.refine);

  const cauldronRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!refineFxEvent || !cauldronRef.current) return;
    const rect = cauldronRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    spawnParticles(cx, cy, refineFxEvent.type);
    if (refineFxEvent.type === 'explode') {
      triggerScreenShake();
    }
  }, [refineFxEvent]);

  const [slotA, slotB] = cauldronSlots;
  const isLeftLocked = Boolean(lockedSlotCard && slotA?.uid === lockedSlotCard.uid);
  const bothFilled = Boolean(slotA && slotB);
  const hasDualAi = relics.includes('relic_dual_ai');
  const refineCost = hasDualAi && player.refinesThisTurn === 0 ? 0 : 1;
  const canRefine =
    phase === 'PLAYER_TURN' && !isRefining && bothFilled && player.mana >= refineCost;

  const heat = player.furnaceHeat;
  const projectedNextHeat = heat + HEAT_PER_REFINE;
  const isCurrentlyOverclockZone = heat >= OVERCLOCK_MIN && heat < OVERHEAT_LIMIT;
  const isNearOverheat = heat >= 85;
  const willOverclockOnRefine =
    projectedNextHeat >= OVERCLOCK_MIN && projectedNextHeat < OVERHEAT_LIMIT;
  const willOverheatOnRefine = projectedNextHeat >= OVERHEAT_LIMIT;

  let previewLabel: { tone: 'known' | 'unknown' | 'overheat'; text: string } | null = null;
  if (slotA && slotB) {
    if (willOverheatOnRefine) {
      previewLabel = {
        tone: 'overheat',
        text: `🔥 警告：本次开炉炉温将达 ${projectedNextHeat}%，必定过热炸炉！`,
      };
    } else {
      const defA = CARDS[slotA.defId];
      const defB = CARDS[slotB.defId];
      if (defA && defB) {
        const matched = findRecipe(defA, defB);
        if (matched && discoveredRecipes.includes(matched.id)) {
          const outCard = CARDS[matched.outputId];
          previewLabel = {
            tone: 'known',
            text: `${willOverclockOnRefine ? '⚡ 超频预览 x2：' : '已知配方：'}将炼成 ${outCard?.name ?? '仙蛊'}`,
          };
        } else {
          previewLabel = {
            tone: 'unknown',
            text: `${willOverclockOnRefine ? '⚡ 超频区间 · ' : ''}???（未知推演 · 可能成蛊或炸炉）`,
          };
        }
      }
    }
  }

  const cauldronFloaters = floatingTexts.filter((f) => f.target === 'cauldron');

  return (
    <section
      data-drop-zone="cauldron"
      className="relative flex flex-col items-center justify-center px-3 py-1"
    >
      {/* Rotating Arcane Aura Backdrop */}
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 28, ease: 'linear' }}
        className="pointer-events-none absolute opacity-65"
      >
        <CauldronRingSvg state={cauldronState} className="w-52 h-52 sm:w-64 sm:h-64" />
      </motion.div>

      {/* Success / Overclock Burst Particles */}
      <AnimatePresence>
        {(cauldronState === 'success' || cauldronState === 'overclock') && (
          <motion.div
            initial={{ scale: 0.4, opacity: 1 }}
            animate={{ scale: 1.9, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55 }}
            className={`pointer-events-none absolute w-40 h-40 rounded-full border-4 ${
              cauldronState === 'overclock'
                ? 'border-amber-300 shadow-[0_0_50px_rgba(245,158,11,0.95)]'
                : 'border-cyan-300/80 shadow-[0_0_40px_rgba(34,211,238,0.9)]'
            }`}
          />
        )}
      </AnimatePresence>

      {/* Cauldron Floating Feedback */}
      <div className="pointer-events-none absolute -top-2 z-30 flex flex-col items-center">
        <AnimatePresence>
          {cauldronFloaters.map((ft) => (
            <motion.div
              key={ft.id}
              initial={{ opacity: 0, y: 10, scale: 0.9 }}
              animate={{ opacity: 1, y: -12, scale: 1.05 }}
              exit={{ opacity: 0, y: -26 }}
              className={`px-3 py-0.5 rounded-full text-xs font-black border shadow-lg ${
                ft.tone === 'curse'
                  ? 'bg-rose-500/30 border-rose-400 text-rose-100'
                  : ft.tone === 'overclock'
                    ? 'bg-amber-500/35 border-amber-300 text-amber-100'
                    : ft.tone === 'mana'
                      ? 'bg-amber-500/30 border-amber-400 text-amber-100'
                      : 'bg-cyan-500/30 border-cyan-400 text-cyan-100'
              }`}
            >
              {ft.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Furnace Heat Overclock Bar (0% ~ 100%) */}
      <div
        className={`relative z-10 w-full max-w-md mb-2 rounded-2xl border px-3 py-1.5 backdrop-blur-md transition-all ${
          isNearOverheat
            ? 'border-rose-500/90 bg-rose-950/50 overheat-pulse'
            : isCurrentlyOverclockZone
              ? 'border-amber-400/85 bg-[#241B0D]/80 shadow-[0_0_18px_rgba(245,158,11,0.3)]'
              : 'border-purple-500/35 bg-[#18142E]/85'
        }`}
      >
        <div className="flex items-center justify-between text-[11px] font-bold mb-1">
          <div className="flex items-center gap-1.5">
            <Flame
              className={`w-3.5 h-3.5 ${
                isNearOverheat
                  ? 'text-rose-400 animate-pulse'
                  : isCurrentlyOverclockZone
                    ? 'text-amber-300'
                    : 'text-cyan-300'
              }`}
            />
            <span className="text-slate-200">炉温监控</span>
            <span
              className={`tabular-nums font-black ${
                isNearOverheat
                  ? 'text-rose-300'
                  : isCurrentlyOverclockZone
                    ? 'text-amber-300'
                    : 'text-cyan-200'
              }`}
            >
              {heat}%
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {isCurrentlyOverclockZone && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/25 border border-amber-400/80 px-2 py-0.5 text-[10px] font-black text-amber-200 animate-pulse">
                <Zap className="w-3 h-3" />
                ⚡ 超频 x2
              </span>
            )}
            {willOverheatOnRefine ? (
              <span className="text-[10px] font-extrabold text-rose-300">
                下次开炉过热炸炉！
              </span>
            ) : willOverclockOnRefine ? (
              <span className="text-[10px] font-extrabold text-amber-300">
                下次开炉进入 ⚡超频 x2
              </span>
            ) : (
              <span className="text-[10px] text-slate-400">
                开炉 +30% · 回合末 -20%
              </span>
            )}
          </div>
        </div>

        {/* Progress Bar with 60% & 85% Zones */}
        <div className="relative h-2.5 w-full rounded-full bg-slate-950/90 border border-white/10 overflow-hidden">
          {/* Background zone hints */}
          <div
            className="absolute inset-y-0 left-[60%] right-[15%] bg-amber-500/15 border-l border-amber-400/50"
            title="60%~99% 算力超频区间（成蛊数值翻倍）"
          />
          <div
            className="absolute inset-y-0 left-[85%] right-0 bg-rose-500/20 border-l border-rose-400/50"
            title=">=85% 高危过热区，>=100% 炸炉"
          />
          <div
            className={`relative h-full transition-all duration-300 ${
              heat >= 85
                ? 'bg-gradient-to-r from-amber-500 via-rose-500 to-rose-400'
                : heat >= 60
                  ? 'bg-gradient-to-r from-cyan-400 via-amber-400 to-amber-300'
                  : 'bg-gradient-to-r from-purple-600 to-cyan-400'
            }`}
            style={{ width: `${Math.min(100, heat)}%` }}
          />
        </div>
      </div>

      {/* Main Cauldron Core Row */}
      <motion.div
        ref={cauldronRef}
        animate={
          cauldronState === 'explode'
            ? { x: [0, -12, 12, -9, 9, 0], rotate: [0, -2, 2, -1, 0] }
            : cauldronState === 'charging'
              ? { scale: 0.9 }
              : { scale: 1, x: 0, rotate: 0 }
        }
        transition={{ duration: cauldronState === 'charging' ? 0.15 : 0.35 }}
        className={`relative z-10 flex items-center justify-center gap-3 sm:gap-5 px-5 py-3 rounded-3xl border backdrop-blur-md transition-colors ${
          cauldronState === 'explode'
            ? 'border-rose-500 bg-rose-950/55 shadow-[0_0_36px_rgba(244,63,94,0.55)]'
            : cauldronState === 'overclock'
              ? 'border-amber-400 bg-[#23190B]/90 shadow-[0_0_40px_rgba(245,158,11,0.55)]'
              : cauldronState === 'success'
                ? 'border-cyan-400 bg-[#1B163C]/90 shadow-[0_0_34px_rgba(34,211,238,0.45)]'
                : 'border-purple-500/35 bg-[#18142E]/80 shadow-xl'
        }`}
      >
        <SlotBox
          slotIndex={0}
          card={slotA}
          highlight={highlightSlots && !slotA && !isLeftLocked}
          isLocked={isLeftLocked}
          onUnslot={unslotCard}
          onToggleLock={toggleLeftSlotLock}
        />

        {/* Center Open Furnace Button */}
        <div className="flex flex-col items-center gap-1.5">
          <motion.button
            type="button"
            disabled={!canRefine}
            onClick={() => refine(false)}
            whileHover={canRefine ? { scale: 1.07 } : undefined}
            whileTap={canRefine ? { scale: 0.9 } : undefined}
            className={`relative w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 flex flex-col items-center justify-center font-extrabold transition-all ${
              canRefine
                ? willOverheatOnRefine
                  ? 'border-rose-300 bg-gradient-to-br from-rose-600 via-red-600 to-amber-600 text-white shadow-[0_0_26px_rgba(244,63,94,0.7)] cursor-pointer'
                  : willOverclockOnRefine
                    ? 'border-amber-300 bg-gradient-to-br from-amber-500 via-orange-500 to-purple-600 text-white shadow-[0_0_28px_rgba(245,158,11,0.75)] cursor-pointer'
                    : 'border-cyan-300 bg-gradient-to-br from-purple-600 via-fuchsia-600 to-cyan-500 text-white shadow-[0_0_26px_rgba(168,85,247,0.65)] cursor-pointer'
                : 'border-slate-600/60 bg-slate-900/75 text-slate-400 cursor-not-allowed'
            }`}
          >
            {willOverclockOnRefine ? (
              <Zap className={`w-6 h-6 mb-0.5 ${canRefine ? 'animate-pulse text-amber-200' : ''}`} />
            ) : (
              <Flame className={`w-6 h-6 mb-0.5 ${canRefine ? 'animate-pulse text-amber-200' : ''}`} />
            )}
            <span className="text-sm tracking-wide">
              {willOverheatOnRefine ? '过热开炉' : willOverclockOnRefine ? '超频开炉' : '开炉'}
            </span>
            <span className="text-[10px] font-bold opacity-90">
              {refineCost === 0 ? '0 费 · AI免费' : '1 真元'}
            </span>
          </motion.button>
        </div>

        <SlotBox
          slotIndex={1}
          card={slotB}
          highlight={highlightSlots && !slotB}
          isLocked={false}
          onUnslot={unslotCard}
        />
      </motion.div>

      {/* Recipe Preview Pill */}
      <div className="relative z-10 mt-2 h-7 flex items-center justify-center">
        {previewLabel ? (
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold backdrop-blur-md ${
              previewLabel.tone === 'overheat'
                ? 'border-rose-400/80 bg-rose-500/20 text-rose-200'
                : previewLabel.tone === 'known'
                  ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-200 shadow-[0_0_14px_rgba(34,211,238,0.25)]'
                  : 'border-amber-400/60 bg-amber-500/15 text-amber-200'
            }`}
          >
            {previewLabel.tone === 'known' ? (
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            ) : (
              <HelpCircle className="w-3.5 h-3.5 text-amber-300" />
            )}
            <span>{previewLabel.text}</span>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400/90">
            赛博炼蛊炉 · 基础材可「入炉」也可「生吃」，左槽支持跨回合锁定
          </span>
        )}
      </div>
    </section>
  );
};
