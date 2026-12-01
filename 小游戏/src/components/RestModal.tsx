import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Award, CheckCircle2, Cpu, Sparkles, Trash2, Zap } from 'lucide-react';
import { CardIcon } from '../assets/CyberSvgs';
import { CARDS } from '../data/cards';
import { RECIPES } from '../data/recipes';
import { RELICS } from '../data/relics';
import { useGameStore } from '../store/useGameStore';

type RestTab = 'prune' | 'upgrade' | 'relic';

export const RestModal: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const actIndex = useGameStore((s) => s.actIndex);
  const masterDeck = useGameStore((s) => s.masterDeck);
  const discoveredRecipes = useGameStore((s) => s.discoveredRecipes);
  const upgradedRecipes = useGameStore((s) => s.upgradedRecipes);
  const restRelicChoices = useGameStore((s) => s.restRelicChoices);

  const restRemoveCard = useGameStore((s) => s.restRemoveCard);
  const restUpgradeRecipe = useGameStore((s) => s.restUpgradeRecipe);
  const restPickRelic = useGameStore((s) => s.restPickRelic);
  const restAscendFallback = useGameStore((s) => s.restAscendFallback);

  const [activeTab, setActiveTab] = useState<RestTab>('prune');

  if (phase !== 'MID_REST') return null;

  const canPrune = masterDeck.length > 4;

  // Prioritize discovered recipes that haven't been upgraded yet, then other non-upgraded recipes
  const availableRecipes = [
    ...RECIPES.filter(
      (r) => discoveredRecipes.includes(r.id) && !upgradedRecipes[r.outputId],
    ),
    ...RECIPES.filter(
      (r) => !discoveredRecipes.includes(r.id) && !upgradedRecipes[r.outputId],
    ),
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-5">
      <motion.div
        initial={{ opacity: 0, scale: 0.93, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl border border-amber-400/50 bg-[#15112B]/95 p-5 sm:p-7 shadow-[0_0_60px_rgba(245,158,11,0.28)] overflow-hidden"
      >
        {/* Header */}
        <div className="text-center mb-4 shrink-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/60 bg-amber-500/15 px-4 py-1 text-xs font-extrabold text-amber-200 mb-2">
            <Sparkles className="w-4 h-4" />
            <span>{actIndex === 0 ? '第一劫' : '第二劫'} 渡劫成功 · 中场休整</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-white">
            三选一运营整备（结束后自动恢复 +20 SAN）
          </h2>
        </div>

        {/* 3 Option Switcher Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('prune')}
            className={`text-left rounded-2xl border p-3.5 transition-all ${
              activeTab === 'prune'
                ? 'border-rose-400 bg-rose-500/15 shadow-[0_0_20px_rgba(244,63,94,0.25)]'
                : 'border-white/15 bg-[#1B163A]/70 hover:border-rose-400/50'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-extrabold text-white mb-1">
              <Trash2 className="w-4 h-4 text-rose-300" />
              <span>1. 代码重构</span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              永久移除牌库中的 1 张基础蛊材，提纯核心配方抽牌率。
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('upgrade')}
            className={`text-left rounded-2xl border p-3.5 transition-all ${
              activeTab === 'upgrade'
                ? 'border-cyan-400 bg-cyan-500/15 shadow-[0_0_20px_rgba(34,211,238,0.25)]'
                : 'border-white/15 bg-[#1B163A]/70 hover:border-cyan-400/50'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-extrabold text-white mb-1">
              <Zap className="w-4 h-4 text-cyan-300" />
              <span>2. 版本迭代 v2.0</span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              指定 1 个配方升至 v2.0，选择「费用 -1」或「基础数值 +8」。
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('relic')}
            className={`text-left rounded-2xl border p-3.5 transition-all ${
              activeTab === 'relic'
                ? 'border-amber-400 bg-amber-500/15 shadow-[0_0_20px_rgba(245,158,11,0.25)]'
                : 'border-white/15 bg-[#1B163A]/70 hover:border-amber-400/50'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-extrabold text-white mb-1">
              <Award className="w-4 h-4 text-amber-300" />
              <span>3. 尊者传承</span>
            </div>
            <p className="text-[11px] text-slate-300 leading-snug">
              获取 1 个改变运营规则的永久被动遗物。
            </p>
          </button>
        </div>

        {/* Active Selection Area */}
        <div className="flex-1 overflow-y-auto modal-scroll rounded-2xl border border-white/10 bg-[#0D0B1A]/75 p-4">
          {activeTab === 'prune' && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-slate-200">
                  点击要永久删除的卡牌（当前牌库 {masterDeck.length} 张，最少保留 4 张）
                </span>
                {!canPrune && (
                  <span className="text-xs font-bold text-rose-300">
                    已达最小牌库下限，无法继续删牌
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {masterDeck.map((defId, idx) => {
                  const def = CARDS[defId];
                  if (!def) return null;
                  return (
                    <button
                      key={`${defId}_${idx}`}
                      type="button"
                      disabled={!canPrune}
                      onClick={() => restRemoveCard(idx)}
                      className="group text-left rounded-xl border border-purple-500/35 bg-[#18142E]/90 hover:border-rose-400 hover:bg-rose-950/35 p-2.5 transition-all disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <CardIcon iconKey={def.iconKey} className="w-4 h-4 text-cyan-200 shrink-0" />
                          <span className="text-xs font-bold text-white truncate">{def.name}</span>
                        </div>
                        <Trash2 className="w-3.5 h-3.5 text-slate-500 group-hover:text-rose-400 shrink-0" />
                      </div>
                      <p className="text-[10px] text-slate-400 line-clamp-2">{def.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'upgrade' && (
            <div>
              <div className="text-xs font-bold text-slate-200 mb-3">
                选择要升级至 v2.0 的仙蛊配方（若未解锁图鉴将同步领悟）：
              </div>
              {availableRecipes.length === 0 ? (
                <div className="text-center py-8 text-sm text-slate-400">
                  所有配方均已升级至 v2.0！请选择其他休整项。
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {availableRecipes.map((rec) => {
                    const outDef = CARDS[rec.outputId];
                    if (!outDef) return null;
                    const isKnown = discoveredRecipes.includes(rec.id);
                    const hasNumericPrimary =
                      Boolean(outDef.effect.damage) ||
                      Boolean(outDef.effect.shield) ||
                      Boolean(outDef.effect.healSan) ||
                      Boolean(outDef.effect.gainMana);

                    return (
                      <div
                        key={rec.id}
                        className="rounded-xl border border-cyan-500/35 bg-[#18142E]/90 p-3 flex flex-col justify-between gap-2.5"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <div className="flex items-center gap-2">
                              <CardIcon iconKey={outDef.iconKey} className="w-4 h-4 text-amber-300" />
                              <span className="text-xs font-extrabold text-white">{outDef.name}</span>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200">
                              {isKnown ? rec.archetype : '未解锁 · 顺带领悟'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 leading-snug">{outDef.description}</p>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                          <button
                            type="button"
                            disabled={outDef.cost <= 0}
                            onClick={() => restUpgradeRecipe(rec.outputId, 'cost')}
                            className="flex-1 rounded-lg border border-emerald-400/60 bg-emerald-500/15 hover:bg-emerald-500/30 py-1.5 text-[11px] font-extrabold text-emerald-200 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            {outDef.cost > 0 ? `费用 ${outDef.cost} → ${outDef.cost - 1}` : '已为 0 费'}
                          </button>
                          <button
                            type="button"
                            disabled={!hasNumericPrimary}
                            onClick={() => restUpgradeRecipe(rec.outputId, 'value')}
                            className="flex-1 rounded-lg border border-cyan-400/60 bg-cyan-500/15 hover:bg-cyan-500/30 py-1.5 text-[11px] font-extrabold text-cyan-200 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            {outDef.effect.damage || outDef.effect.shield || outDef.effect.healSan
                              ? '基础数值 +8'
                              : '回费 +2'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'relic' && (
            <div>
              {restRelicChoices.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {restRelicChoices.map((relicId) => {
                    const relic = RELICS[relicId];
                    if (!relic) return null;
                    return (
                      <button
                        key={relic.id}
                        type="button"
                        onClick={() => restPickRelic(relic.id)}
                        className="text-left rounded-2xl border border-amber-400/60 bg-gradient-to-b from-amber-500/15 to-[#18142E] hover:shadow-[0_0_24px_rgba(245,158,11,0.35)] p-4 flex flex-col justify-between gap-3 transition-all"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-400/60 flex items-center justify-center text-amber-300 shrink-0">
                            <CardIcon iconKey={relic.iconKey} className="w-6 h-6" />
                          </div>
                          <div>
                            <h3 className="text-sm font-extrabold text-amber-200">{relic.name}</h3>
                            <p className="text-xs text-slate-200 mt-1 leading-relaxed">
                              {relic.description}
                            </p>
                            <p className="text-[11px] text-slate-400 italic mt-1">
                              {relic.flavorText}
                            </p>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-white/10 text-xs font-extrabold text-amber-300 flex items-center justify-between">
                          <span>接受尊者传承，迎战下一劫</span>
                          <CheckCircle2 className="w-4 h-4" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={restAscendFallback}
                  className="w-full rounded-2xl border border-amber-400/70 bg-gradient-to-r from-amber-500/20 to-purple-500/20 p-5 text-left hover:shadow-[0_0_24px_rgba(245,158,11,0.35)] transition-all"
                >
                  <div className="flex items-center gap-3">
                    <Cpu className="w-8 h-8 text-amber-300" />
                    <div>
                      <div className="text-base font-extrabold text-white">
                        算力飞升（已集齐全部尊者传承）
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5">
                        发量 / SAN 上限 +20 并恢复至满值，直接进入下一重天劫！
                      </p>
                    </div>
                  </div>
                </button>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};
