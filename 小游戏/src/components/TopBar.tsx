import React from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  BookOpen,
  Home,
  Repeat,
  Shield,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CardIcon } from '../assets/CyberSvgs';
import { BOSSES } from '../data/bosses';
import { RECIPES } from '../data/recipes';
import { RELICS } from '../data/relics';
import { useGameStore } from '../store/useGameStore';

export const TopBar: React.FC = () => {
  const actIndex = useGameStore((s) => s.actIndex);
  const turn = useGameStore((s) => s.turn);
  const player = useGameStore((s) => s.player);
  const relics = useGameStore((s) => s.relics);
  const discoveredRecipes = useGameStore((s) => s.discoveredRecipes);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const playerShakeKey = useGameStore((s) => s.playerShakeKey);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const setGrimoireOpen = useGameStore((s) => s.setGrimoireOpen);
  const returnToTitle = useGameStore((s) => s.returnToTitle);

  const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
  const isLowHp = player.hp <= 30;
  const debtDmgPerLayer = relics.includes('relic_debt_hedge') ? 1 : 2;

  return (
    <header className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2 border-b border-purple-500/25 bg-[#120F26]/85 backdrop-blur-md">
      {/* Left: Act Progress */}
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="flex items-center gap-1 rounded-xl bg-[#18142E]/90 border border-purple-500/30 p-1">
          {BOSSES.map((b, idx) => {
            const active = idx === actIndex;
            const passed = idx < actIndex;
            return (
              <div
                key={b.id}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors ${
                  active
                    ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white shadow'
                    : passed
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-500'
                }`}
              >
                {idx === 0 ? '第一劫' : idx === 1 ? '第二劫' : '第三劫'}
              </div>
            );
          })}
        </div>
        <span className="hidden md:inline-flex items-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-200">
          第 {turn} 回合
        </span>
      </div>

      {/* Center: Player Status Capsule + Relics */}
      <motion.div
        key={playerShakeKey}
        animate={playerShakeKey > 0 ? { x: [0, -6, 6, -4, 4, 0] } : undefined}
        transition={{ duration: 0.3 }}
        className="flex flex-wrap items-center gap-2 sm:gap-2.5"
      >
        {/* HP / SAN Bar */}
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 bg-[#18142E]/90 ${
            isLowHp
              ? 'border-rose-500/80 shadow-[0_0_16px_rgba(244,63,94,0.45)] animate-pulse'
              : 'border-purple-500/35'
          }`}
        >
          <span className="text-[11px] font-bold text-rose-300 whitespace-nowrap">
            发量 / SAN
          </span>
          <div className="w-20 sm:w-28 h-2.5 rounded-full bg-slate-900 overflow-hidden border border-white/10">
            <div
              className={`h-full transition-all duration-300 ${
                isLowHp
                  ? 'bg-gradient-to-r from-rose-600 to-orange-500'
                  : 'bg-gradient-to-r from-purple-500 via-fuchsia-500 to-cyan-400'
              }`}
              style={{ width: `${hpPct}%` }}
            />
          </div>
          <span className="text-xs font-extrabold tabular-nums text-white">
            {player.hp}/{player.maxHp}
          </span>
        </div>

        {/* Shield Capsule */}
        <div
          title="项目稳定性可抵挡天劫伤害，回合结束受击后衰减 50%（而非清零）"
          className="flex items-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/10 px-2.5 py-1.5"
        >
          <Shield className="w-4 h-4 text-cyan-300" />
          <span className="text-[11px] text-cyan-200 font-semibold">稳定性</span>
          <span className="text-xs font-extrabold tabular-nums text-white">{player.shield}</span>
        </div>

        {/* Player Tech Debt Badge */}
        {player.playerDebt > 0 && (
          <div
            title={`回合末每层扣 ${debtDmgPerLayer} 点 SAN；可用【需求推诿蛊】甩锅给 Boss`}
            className="flex items-center gap-1 rounded-xl border border-fuchsia-400/65 bg-fuchsia-500/15 px-2.5 py-1 text-[11px] font-extrabold text-fuchsia-200"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-fuchsia-300" />
            <span>技术债 ×{player.playerDebt}</span>
            <span className="text-[10px] text-fuchsia-300">
              (-{player.playerDebt * debtDmgPerLayer} SAN)
            </span>
          </div>
        )}

        {/* Cards Played This Turn (Recursive Counter) */}
        {player.cardsPlayedThisTurn > 0 && (
          <div
            title="本回合已打出卡牌数，用于计算【递归】词条加成"
            className="flex items-center gap-1 rounded-xl border border-purple-400/50 bg-purple-500/15 px-2 py-1 text-[11px] font-bold text-purple-200"
          >
            <Repeat className="w-3 h-3 text-cyan-300" />
            <span>连击 {player.cardsPlayedThisTurn}</span>
          </div>
        )}

        {/* Debuff Immunity Indicator */}
        {player.debuffImmune && (
          <div className="flex items-center gap-1 rounded-xl border border-amber-400/60 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200">
            <Sparkles className="w-3.5 h-3.5" />
            <span>哈基米护体</span>
          </div>
        )}

        {/* Relics Strip */}
        {relics.length > 0 && (
          <div className="flex items-center gap-1.5">
            {relics.map((relicId) => {
              const relic = RELICS[relicId];
              if (!relic) return null;
              return (
                <div
                  key={relicId}
                  title={`${relic.name}：${relic.description}`}
                  className="flex items-center gap-1 rounded-lg border border-amber-400/55 bg-amber-500/15 px-2 py-1 text-amber-200 cursor-help"
                >
                  <CardIcon iconKey={relic.iconKey} className="w-3.5 h-3.5 text-amber-300" />
                  <span className="hidden xl:inline text-[11px] font-semibold">
                    {relic.name.replace(/[【】]/g, '')}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </motion.div>

      {/* Right: Grimoire, Sound, Home */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setGrimoireOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-purple-400/50 bg-purple-500/15 hover:bg-purple-500/30 px-2.5 py-1.5 text-xs font-bold text-purple-100 transition-colors"
        >
          <BookOpen className="w-3.5 h-3.5 text-cyan-300" />
          <span>炼蛊图鉴</span>
          <span className="rounded bg-black/35 px-1.5 py-0.5 text-[10px] text-cyan-300">
            {discoveredRecipes.length}/{RECIPES.length}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleSound}
          title={soundEnabled ? '关闭音效' : '开启音效'}
          className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-[#18142E]/80 hover:bg-white/10 p-1.5 text-slate-200 transition-colors"
        >
          {soundEnabled ? (
            <Volume2 className="w-4 h-4 text-cyan-300" />
          ) : (
            <VolumeX className="w-4 h-4 text-slate-500" />
          )}
        </button>

        <button
          type="button"
          onClick={returnToTitle}
          title="返回主界面"
          className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-[#18142E]/80 hover:bg-rose-500/20 hover:border-rose-400/50 p-1.5 text-slate-300 transition-colors"
        >
          <Home className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
