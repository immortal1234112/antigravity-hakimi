import React from 'react';
import { motion } from 'framer-motion';
import { BookOpen, Flame, Play, Sparkles, Swords } from 'lucide-react';
import { CauldronRingSvg, HakimiEmblem } from '../assets/CyberSvgs';
import { RECIPES } from '../data/recipes';
import { useGameStore } from '../store/useGameStore';

export const TitleScreen: React.FC = () => {
  const discoveredRecipes = useGameStore((s) => s.discoveredRecipes);
  const startNewRun = useGameStore((s) => s.startNewRun);
  const setGrimoireOpen = useGameStore((s) => s.setGrimoireOpen);

  return (
    <div className="relative h-screen w-screen overflow-hidden cyber-starfield flex flex-col items-center justify-center p-4">
      <div className="pointer-events-none absolute inset-0 cyber-grid opacity-60" />

      <motion.div
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 40, ease: 'linear' }}
        className="pointer-events-none absolute opacity-30"
      >
        <CauldronRingSvg state="idle" className="w-[460px] h-[460px]" />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 max-w-2xl w-full rounded-3xl border border-purple-500/35 bg-[#18142E]/85 backdrop-blur-md p-6 sm:p-9 text-center shadow-[0_0_60px_rgba(168,85,247,0.22)]"
      >
        <div className="flex justify-center mb-3">
          <div className="relative">
            <HakimiEmblem className="w-20 h-20 drop-shadow-[0_0_20px_rgba(34,211,238,0.45)]" />
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/45 bg-cyan-500/10 px-3 py-1 text-xs font-bold text-cyan-200 mb-3">
          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          <span>v2.0 策略运营版 · 炉温超频 × 四大流派</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-black tracking-tight bg-gradient-to-r from-purple-300 via-cyan-200 to-amber-200 bg-clip-text text-transparent">
          赛博炼蛊模拟器
        </h1>
        <p className="mt-2.5 text-sm text-slate-300 max-w-lg mx-auto leading-relaxed">
          基础蛊材既可「生吃」救急，也可「入炉」炼成 12 种秘传仙蛊；驾驭炉温超频、左槽跨回合锁定与四大流派，扛过上线三重天劫！
        </p>

        {/* Quick 3-step loop */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-6 text-left">
          {[
            {
              icon: <Sparkles className="w-4 h-4 text-purple-300" />,
              title: '1. 生吃与锁槽',
              desc: '基础材可随时直接生吃；左槽可点击锁定跨回合保留材料',
            },
            {
              icon: <Flame className="w-4 h-4 text-cyan-300" />,
              title: '2. 炉温超频 x2',
              desc: '60%~99% 开炉产出数值翻倍仙蛊；>=100% 过热炸炉掉 10 SAN',
            },
            {
              icon: <Swords className="w-4 h-4 text-amber-300" />,
              title: '3. 四大流派渡劫',
              desc: '技术债甩锅、温养憋大招、递归连击、吞噬404，战后删牌提纯',
            },
          ].map((step) => (
            <div
              key={step.title}
              className="rounded-2xl border border-white/10 bg-[#0D0B1A]/75 p-3"
            >
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-white mb-1">
                {step.icon}
                <span>{step.title}</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">{step.desc}</p>
            </div>
          ))}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-center gap-3 mt-7">
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
            onClick={startNewRun}
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-cyan-500 px-8 py-3.5 text-base font-black text-white shadow-[0_0_30px_rgba(168,85,247,0.55)]"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>开始渡劫</span>
          </motion.button>

          <button
            type="button"
            onClick={() => setGrimoireOpen(true)}
            className="inline-flex items-center gap-2 rounded-2xl border border-purple-400/50 bg-[#141028] hover:bg-purple-500/20 px-5 py-3.5 text-sm font-bold text-purple-100 transition-colors"
          >
            <BookOpen className="w-4 h-4 text-cyan-300" />
            <span>炼蛊图鉴 ({discoveredRecipes.length}/{RECIPES.length})</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
};
