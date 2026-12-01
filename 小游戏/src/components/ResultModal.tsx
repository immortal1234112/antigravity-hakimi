import React from 'react';
import { motion } from 'framer-motion';
import { BookOpen, Download, RotateCcw, Skull, Trophy } from 'lucide-react';
import { RECIPES } from '../data/recipes';
import { RELICS } from '../data/relics';
import { useGameStore } from '../store/useGameStore';
import { RunStats } from '../types/game';

function getCultivationRank(isVictory: boolean, stats: RunStats): string {
  if (!isVictory) {
    return stats.explosionCount >= 3 ? '炸炉狂魔 · 404 散修' : '发际线失守 · 筑基打工人';
  }
  if (stats.explosionCount === 0) return '零炸炉真君 · 代码一次过';
  if (stats.explosionCount >= 3) return '炼道邪修 · 核爆天尊';
  return '十全渡劫仙尊 · 准点下班之神';
}

function exportBattleReportPng(
  isVictory: boolean,
  rankTitle: string,
  stats: RunStats,
  hp: number,
  maxHp: number,
  discoveredCount: number,
  relicNames: string[],
): void {
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 500;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const grad = ctx.createLinearGradient(0, 0, 800, 500);
  grad.addColorStop(0, '#0D0B1A');
  grad.addColorStop(0.55, '#191334');
  grad.addColorStop(1, '#0F1A2E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 800, 500);

  ctx.strokeStyle = isVictory ? '#F59E0B' : '#F43F5E';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, 760, 460);

  ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(30, 30, 740, 440);

  ctx.fillStyle = '#22D3EE';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('赛博炼蛊模拟器 · CYBER GU ALCHEMY MVP', 52, 68);

  ctx.fillStyle = isVictory ? '#FDE047' : '#FDA4AF';
  ctx.font = '900 38px sans-serif';
  ctx.fillText(isVictory ? '渡劫飞升 · 大版本顺利上线！' : '道心破碎 · 发量清零', 52, 122);

  ctx.fillStyle = '#E9D5FF';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(`道号评定：${rankTitle}`, 52, 166);

  const metrics: [string, string][] = [
    ['击破天劫数', `${stats.bossesDefeated} / 3`],
    ['剩余发量 / SAN', `${hp} / ${maxHp}`],
    ['累计回合数', `${stats.turnsTaken}`],
    ['累计造成算力伤害', `${stats.totalDamageDealt}`],
    ['成功炼成仙蛊', `${stats.refineSuccessCount} 次`],
    ['炸炉产出 404', `${stats.explosionCount} 次`],
    ['图鉴总收集度', `${discoveredCount} / ${RECIPES.length}`],
    ['本局新解锁配方', `${stats.newRecipesThisRun.length} 个`],
  ];

  metrics.forEach(([label, value], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 52 + col * 360;
    const y = 218 + row * 48;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, y - 26, 336, 38);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '16px sans-serif';
    ctx.fillText(label, x + 14, y);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(value, x + 220, y);
  });

  ctx.fillStyle = '#FCD34D';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(
    `尊者传承：${relicNames.length > 0 ? relicNames.join(' · ') : '暂无'}`,
    52,
    438,
  );

  const link = document.createElement('a');
  link.download = `赛博炼蛊战绩_${isVictory ? '飞升' : '道心破碎'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export const ResultModal: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const player = useGameStore((s) => s.player);
  const relics = useGameStore((s) => s.relics);
  const runStats = useGameStore((s) => s.runStats);
  const discoveredRecipes = useGameStore((s) => s.discoveredRecipes);
  const startNewRun = useGameStore((s) => s.startNewRun);
  const setGrimoireOpen = useGameStore((s) => s.setGrimoireOpen);

  if (phase !== 'VICTORY' && phase !== 'GAME_OVER') return null;

  const isVictory = phase === 'VICTORY';
  const rankTitle = getCultivationRank(isVictory, runStats);
  const relicNames = relics.map((id) => RELICS[id]?.name ?? id);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className={`w-full max-w-2xl rounded-3xl border p-6 sm:p-8 shadow-2xl ${
          isVictory
            ? 'border-amber-400/70 bg-[#171230]/95 shadow-[0_0_60px_rgba(245,158,11,0.3)]'
            : 'border-rose-500/70 bg-[#1F1020]/95 shadow-[0_0_60px_rgba(244,63,94,0.3)]'
        }`}
      >
        <div className="flex flex-col items-center text-center mb-6">
          <div
            className={`w-16 h-16 rounded-2xl flex items-center justify-center border mb-3 ${
              isVictory
                ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                : 'bg-rose-500/20 border-rose-400 text-rose-300'
            }`}
          >
            {isVictory ? <Trophy className="w-9 h-9" /> : <Skull className="w-9 h-9" />}
          </div>

          <h2 className="text-2xl sm:text-3xl font-black text-white">
            {isVictory ? '渡劫飞升 · 大版本全量上线成功！' : '道心破碎 · 发量已归零'}
          </h2>
          <p className="text-sm font-bold text-cyan-300 mt-1">道号评定：{rankTitle}</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-5">
          {[
            { label: '击破天劫', value: `${runStats.bossesDefeated} / 3` },
            { label: '总伤害', value: `${runStats.totalDamageDealt}` },
            {
              label: '成蛊 / 超频 / 炸炉',
              value: `${runStats.refineSuccessCount} / ${runStats.overclockCount} / ${runStats.explosionCount}`,
            },
            { label: '图鉴收集', value: `${discoveredRecipes.length} / ${RECIPES.length}` },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-white/10 bg-black/30 p-3 text-center"
            >
              <div className="text-[11px] text-slate-400">{stat.label}</div>
              <div className="text-base font-black text-white mt-0.5 tabular-nums">
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {relicNames.length > 0 && (
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 mb-5">
            <span className="font-bold">本局尊者传承：</span>
            {relicNames.join(' · ')}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={startNewRun}
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-cyan-500 px-6 py-3 text-sm font-extrabold text-white shadow-lg hover:scale-[1.03] transition-transform"
          >
            <RotateCcw className="w-4 h-4" />
            <span>再来一局</span>
          </button>

          <button
            type="button"
            onClick={() => setGrimoireOpen(true)}
            className="inline-flex items-center gap-2 rounded-2xl border border-purple-400/50 bg-purple-500/15 hover:bg-purple-500/25 px-5 py-3 text-sm font-bold text-purple-100 transition-colors"
          >
            <BookOpen className="w-4 h-4 text-cyan-300" />
            <span>查看炼蛊图鉴</span>
          </button>

          <button
            type="button"
            onClick={() =>
              exportBattleReportPng(
                isVictory,
                rankTitle,
                runStats,
                player.hp,
                player.maxHp,
                discoveredRecipes.length,
                relicNames,
              )
            }
            className="inline-flex items-center gap-2 rounded-2xl border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 px-5 py-3 text-sm font-bold text-amber-200 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>生成战绩图</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
};
