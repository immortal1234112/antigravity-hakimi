import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { BookOpen, Lock, Sparkles, X } from 'lucide-react';
import { CardIcon } from '../assets/CyberSvgs';
import { BASE_MATERIALS, CARDS } from '../data/cards';
import { RECIPES } from '../data/recipes';
import { RELIC_LIST } from '../data/relics';
import { useGameStore } from '../store/useGameStore';

type TabKey = 'recipes' | 'materials' | 'relics';

export const GrimoireModal: React.FC = () => {
  const grimoireOpen = useGameStore((s) => s.grimoireOpen);
  const discoveredRecipes = useGameStore((s) => s.discoveredRecipes);
  const upgradedRecipes = useGameStore((s) => s.upgradedRecipes);
  const setGrimoireOpen = useGameStore((s) => s.setGrimoireOpen);
  const [tab, setTab] = useState<TabKey>('recipes');

  if (!grimoireOpen) return null;

  const progressPct = Math.round((discoveredRecipes.length / RECIPES.length) * 100);

  return (
    <div
      onClick={() => setGrimoireOpen(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-3xl border border-purple-400/45 bg-[#141028]/95 shadow-[0_0_50px_rgba(168,85,247,0.35)] overflow-hidden"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-purple-500/25 bg-[#18142E]/90">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500/30 to-cyan-500/30 border border-purple-400/50 flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-cyan-300" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white">赛博炼蛊图鉴</h2>
              <p className="text-xs text-slate-400">
                已发现配方永久保存在本地浏览器 · 收集度 {discoveredRecipes.length}/{RECIPES.length} ({progressPct}%)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:block w-36 h-2.5 rounded-full bg-slate-900 border border-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-purple-500 to-cyan-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <button
              type="button"
              onClick={() => setGrimoireOpen(false)}
              className="rounded-xl border border-white/15 bg-white/5 hover:bg-rose-500/20 p-2 text-slate-300 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 px-5 py-3 border-b border-white/10 bg-[#120E24]">
          {[
            { key: 'recipes' as const, label: `秘传配方 (${discoveredRecipes.length}/${RECIPES.length})` },
            { key: 'materials' as const, label: `基础蛊材 (${BASE_MATERIALS.length})` },
            { key: 'relics' as const, label: `尊者传承 (${RELIC_LIST.length})` },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                tab === item.key
                  ? 'bg-gradient-to-r from-purple-600 to-cyan-600 text-white shadow'
                  : 'bg-white/5 text-slate-400 hover:text-slate-200 hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto modal-scroll p-5">
          {tab === 'recipes' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {RECIPES.map((recipe) => {
                const unlocked = discoveredRecipes.includes(recipe.id);
                const matA = CARDS[recipe.inputs[0]];
                const matB = recipe.inputs[1] === '*' ? null : CARDS[recipe.inputs[1]];
                const output = CARDS[recipe.outputId];

                return (
                  <div
                    key={recipe.id}
                    className={`rounded-2xl border p-3.5 transition-all ${
                      unlocked
                        ? 'border-cyan-400/50 bg-[#1B163A]/85 shadow-[0_0_16px_rgba(34,211,238,0.12)]'
                        : 'border-white/10 bg-[#110D22]/75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 border border-purple-400/35">
                        {recipe.archetype}
                      </span>
                      {unlocked && output ? (
                        <span className="text-xs font-bold text-amber-300">
                          {upgradedRecipes[output.id] === 'cost'
                            ? Math.max(0, output.cost - 1)
                            : output.cost}{' '}
                          费{output.exhaust ? ' · 消耗' : ''}
                          {upgradedRecipes[output.id] ? ' · v2.0' : ''}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <Lock className="w-3 h-3" /> 未推演
                        </span>
                      )}
                    </div>

                    {unlocked && output ? (
                      <>
                        <div className="flex items-center gap-2 text-xs font-bold text-slate-200 mb-2">
                          <span className="rounded-lg bg-white/10 px-2 py-1">{matA?.name}</span>
                          <span className="text-cyan-400">+</span>
                          <span className="rounded-lg bg-white/10 px-2 py-1">
                            {matB ? matB.name : '任意基础蛊材'}
                          </span>
                          <span className="text-amber-300">→</span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-purple-500/30 to-cyan-500/30 border border-cyan-400/50 px-2 py-1 text-white">
                            <Sparkles className="w-3 h-3 text-amber-300" />
                            {output.name}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">{output.description}</p>
                        <p className="text-[11px] text-slate-500 italic mt-1">{output.flavorText}</p>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 text-xs font-bold text-slate-400 mb-2">
                          <span className="rounded-lg bg-white/5 px-2.5 py-1">???</span>
                          <span>+</span>
                          <span className="rounded-lg bg-white/5 px-2.5 py-1">???</span>
                          <span>→</span>
                          <span className="rounded-lg bg-white/5 px-2.5 py-1">【未知仙蛊】</span>
                        </div>
                        <p className="text-xs text-amber-200/80 leading-relaxed">
                          <span className="font-bold">线索：</span>
                          {recipe.hint}
                        </p>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'materials' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {BASE_MATERIALS.map((mat) => (
                <div
                  key={mat.id}
                  className={`rounded-2xl border p-3.5 bg-[#18142E]/85 ${
                    mat.rarity === 'rare' ? 'border-purple-400/60' : 'border-cyan-500/35'
                  }`}
                >
                  <div className="flex items-center gap-2.5 mb-2">
                    <div className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-400/45 flex items-center justify-center text-cyan-200">
                      <CardIcon iconKey={mat.iconKey} className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-white">
                        {mat.name}
                        <span className="ml-1.5 text-[10px] font-bold text-cyan-300">
                          {mat.cost}费
                        </span>
                      </div>
                      <div className="text-[10px] font-semibold text-purple-300">{mat.tag}</div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-300 leading-snug">{mat.description}</p>
                  <p className="text-[11px] text-slate-500 italic mt-1.5">{mat.flavorText}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'relics' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {RELIC_LIST.map((relic) => (
                <div
                  key={relic.id}
                  className="rounded-2xl border border-amber-400/50 bg-[#1B1533]/85 p-4 flex items-start gap-3"
                >
                  <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-400/60 flex items-center justify-center text-amber-300 shrink-0">
                    <CardIcon iconKey={relic.iconKey} className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-amber-200">{relic.name}</div>
                    <p className="text-xs text-slate-200 mt-1">{relic.description}</p>
                    <p className="text-[11px] text-slate-400 italic mt-1">{relic.flavorText}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};
