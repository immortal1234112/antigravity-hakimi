import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertOctagon, Flame, Shield, Skull, Swords, Zap } from 'lucide-react';
import { BossAvatarSvg } from '../assets/CyberSvgs';
import { BOSSES } from '../data/bosses';
import { useGameStore } from '../store/useGameStore';
import { spawnDebtMissile, spawnFloatingText, triggerBanCutIn } from './CombatFX';
import { spawnParticles, triggerScreenShake } from './FXLayer';

export const BossArena: React.FC<{ highlightDrop?: boolean }> = ({ highlightDrop = false }) => {
  const boss = useGameStore((s) => s.boss);
  const hand = useGameStore((s) => s.hand);
  const cauldronSlots = useGameStore((s) => s.cauldronSlots);
  const lockedSlotCard = useGameStore((s) => s.lockedSlotCard);
  const bossShakeKey = useGameStore((s) => s.bossShakeKey);
  const combatFxEvent = useGameStore((s) => s.combatFxEvent);
  const floatingTexts = useGameStore((s) => s.floatingTexts);
  const phase = useGameStore((s) => s.phase);

  const bossCardRef = useRef<HTMLDivElement | null>(null);
  const hitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isHitFlash, setIsHitFlash] = useState(false);

  useEffect(() => {
    if (!combatFxEvent) return;
    const rect = bossCardRef.current?.getBoundingClientRect();
    const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const cy = rect ? rect.top + rect.height / 2 : 160;

    if (combatFxEvent.banSubtitle) {
      triggerBanCutIn(combatFxEvent.banSubtitle);
      spawnParticles(cx, cy, 'explode');
      triggerScreenShake();
    }

    if (combatFxEvent.bossDamage > 0) {
      spawnFloatingText(
        cx,
        cy,
        `-${combatFxEvent.bossDamage}`,
        combatFxEvent.bossDamageType,
      );
      setIsHitFlash(true);
      if (hitTimerRef.current) clearTimeout(hitTimerRef.current);
      hitTimerRef.current = setTimeout(() => {
        setIsHitFlash(false);
      }, 220);

      if (!combatFxEvent.banSubtitle && combatFxEvent.bossDamageType !== 'normal') {
        spawnParticles(
          cx,
          cy,
          combatFxEvent.bossDamageType === 'crit' ? 'overclock' : 'refine',
        );
      }
    }

    if (combatFxEvent.debtTransferred > 0) {
      spawnDebtMissile(
        window.innerWidth / 2,
        window.innerHeight - 160,
        cx,
        cy,
        combatFxEvent.debtTransferred,
      );
      spawnFloatingText(
        cx,
        cy - 26,
        `甩锅 +${combatFxEvent.debtTransferred} 债`,
        'debt',
      );
    }

    if (combatFxEvent.healedAmount > 0) {
      spawnFloatingText(
        window.innerWidth / 2,
        74,
        `+${combatFxEvent.healedAmount} SAN`,
        'heal',
      );
    }
  }, [combatFxEvent]);

  useEffect(() => {
    return () => {
      if (hitTimerRef.current) clearTimeout(hitTimerRef.current);
    };
  }, []);

  const bossDef = BOSSES.find((b) => b.id === boss.defId) ?? BOSSES[0];
  const intent = bossDef.intents[boss.intentIndex % bossDef.intents.length];

  const hpPct = Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100));
  const isLeftLocked = Boolean(
    lockedSlotCard && cauldronSlots[0]?.uid === lockedSlotCard.uid,
  );
  const unlockedSlotCount =
    (cauldronSlots[0] && !isLeftLocked ? 1 : 0) + (cauldronSlots[1] ? 1 : 0);
  const projectedOomCards = hand.length + unlockedSlotCount;

  const displayIntentValue =
    intent.type === 'attack' || intent.type === 'multi_attack'
      ? intent.value + boss.attackBuff
      : intent.value;

  const bossFloaters = floatingTexts.filter(
    (f) => f.target === 'boss' && f.tone !== 'damage' && f.tone !== 'trueDamage',
  );

  return (
    <section
      data-drop-zone="boss-arena"
      className={`relative flex items-center justify-center px-3 sm:px-6 py-2 transition-colors ${
        highlightDrop ? 'bg-rose-500/10 ring-1 ring-inset ring-rose-400/50 rounded-2xl mx-3' : ''
      }`}
    >
      {/* Non-damage status floating texts */}
      <div className="pointer-events-none absolute inset-x-0 top-1 z-30 flex flex-col items-center gap-1">
        <AnimatePresence>
          {bossFloaters.map((ft) => (
            <motion.div
              key={ft.id}
              initial={{ opacity: 0, y: 12, scale: 0.85 }}
              animate={{ opacity: 1, y: -14, scale: 1.05 }}
              exit={{ opacity: 0, y: -32 }}
              transition={{ duration: 0.9 }}
              className={`px-3 py-0.5 rounded-full text-sm font-black shadow-lg backdrop-blur-sm ${
                ft.tone === 'ban'
                  ? 'bg-rose-600/35 text-rose-200 border border-rose-400/70'
                  : ft.tone === 'debt'
                    ? 'bg-fuchsia-600/35 text-fuchsia-200 border border-fuchsia-400/70'
                    : ft.tone === 'curse'
                      ? 'bg-purple-600/35 text-purple-200 border border-purple-400/70'
                      : 'bg-cyan-500/30 text-cyan-100 border border-cyan-400/60'
              }`}
            >
              {ft.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Main Boss Card */}
      <motion.div
        ref={bossCardRef}
        key={bossShakeKey}
        animate={bossShakeKey > 0 ? { x: [0, -10, 10, -7, 7, 0] } : undefined}
        transition={{ duration: 0.35 }}
        className={`relative w-full max-w-4xl rounded-2xl border bg-[#18142E]/85 backdrop-blur-md p-3 sm:p-4 shadow-2xl flex flex-col md:flex-row items-center justify-between gap-3 ${
          isHitFlash ? 'fx-boss-hit' : ''
        } ${
          boss.stunned
            ? 'border-rose-500/80 shadow-[0_0_28px_rgba(244,63,94,0.3)]'
            : phase === 'BOSS_TURN'
              ? 'border-amber-400/80 shadow-[0_0_24px_rgba(245,158,11,0.35)]'
              : 'border-purple-500/35'
        }`}
      >
        {/* Left: Avatar + Name + Passive */}
        <div className="flex items-center gap-3 w-full md:w-auto flex-1 min-w-0">
          <div className="relative shrink-0">
            <BossAvatarSvg avatarKey={bossDef.avatarKey} className="w-16 h-16 sm:w-20 sm:h-20" />
            {boss.stunned && (
              <div className="absolute inset-0 flex items-center justify-center rounded-full bg-rose-950/75 border-2 border-rose-500">
                <span className="text-[10px] font-black tracking-widest text-rose-200 -rotate-12">
                  BANNED
                </span>
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40">
                {bossDef.title}
              </span>
              {boss.attackBuff > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/50">
                  伤害 +{boss.attackBuff}
                </span>
              )}
              {boss.bossDebt > 0 && (
                <span
                  title="回合末每层对 Boss 造成 3 点真实伤害"
                  className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/70"
                >
                  <Flame className="w-3 h-3 text-fuchsia-300" />
                  背锅技术债 ×{boss.bossDebt} (-{boss.bossDebt * 3} 真伤/回合)
                </span>
              )}
            </div>

            <h2 className="text-base sm:text-lg font-extrabold text-white truncate mt-0.5">
              {bossDef.name}
            </h2>

            {/* HP & Shield Bar */}
            <div className="mt-1.5 flex items-center gap-2">
              <div className="relative flex-1 h-3.5 rounded-full bg-slate-900/90 border border-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-rose-600 via-rose-500 to-amber-500 transition-all duration-300"
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <span className="text-xs font-black tabular-nums text-rose-100 whitespace-nowrap">
                {boss.hp} / {boss.maxHp}
              </span>
              {boss.shield > 0 && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 border border-cyan-400/60 px-2 py-0.5 text-xs font-black text-cyan-200">
                  <Shield className="w-3.5 h-3.5" />
                  {boss.shield}
                </span>
              )}
            </div>

            {/* Passive Banner */}
            <p className="mt-1.5 text-[11px] text-slate-300/90 leading-snug">
              <span className="font-bold text-purple-300">天劫特性：</span>
              {bossDef.passiveDesc}
              {bossDef.passiveId === 'oom_hand_burn' && (
                <span className="ml-1.5 font-bold text-rose-300">
                  （当前剩余 {projectedOomCards} 张 → 预计 {projectedOomCards * 3} 伤）
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Right: Next Intent Bubble */}
        <div
          className={`shrink-0 w-full md:w-64 rounded-xl border p-2.5 transition-all ${
            boss.stunned
              ? 'border-rose-500/70 bg-rose-950/40'
              : intent.isDanger
                ? 'border-rose-500/80 bg-rose-500/15 shadow-[0_0_18px_rgba(244,63,94,0.28)]'
                : 'border-cyan-500/35 bg-[#0D0B1A]/75'
          }`}
        >
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            <span>下回合天劫意图</span>
            {intent.isDanger && !boss.stunned && (
              <span className="text-rose-300 animate-pulse">高危预警</span>
            )}
          </div>

          {boss.stunned ? (
            <div className="flex items-center gap-2 text-rose-200">
              <Skull className="w-5 h-5 text-rose-400 shrink-0" />
              <div>
                <div className="text-xs font-extrabold">已被风控冻结！</div>
                <div className="text-[11px] text-rose-300/90">本回合无法执行任何行动</div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                  intent.type === 'attack' || intent.type === 'multi_attack'
                    ? 'bg-rose-500/20 border-rose-400/60 text-rose-300'
                    : intent.type === 'buff'
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                      : 'bg-purple-500/20 border-purple-400/60 text-purple-300'
                }`}
              >
                {intent.type === 'attack' || intent.type === 'multi_attack' ? (
                  <Swords className="w-5 h-5" />
                ) : intent.type === 'buff' ? (
                  <Zap className="w-5 h-5" />
                ) : (
                  <AlertOctagon className="w-5 h-5" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-white truncate">
                    {intent.label}
                  </span>
                  {(intent.type === 'attack' || intent.type === 'multi_attack') && (
                    <span className="text-sm font-black text-rose-300 tabular-nums shrink-0">
                      {intent.type === 'multi_attack'
                        ? `${displayIntentValue}×${intent.hits ?? 2}`
                        : displayIntentValue}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-300 leading-tight mt-0.5">
                  {intent.desc}
                </div>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </section>
  );
};
