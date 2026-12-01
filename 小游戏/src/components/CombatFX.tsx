import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { HakimiBanCutInSvg } from '../assets/CyberSvgs';

export type FloatingTextType = 'normal' | 'crit' | 'true' | 'heal' | 'debt';

interface FloatingItem {
  id: number;
  x: number;
  y: number;
  text: string;
  type: FloatingTextType;
}

interface MissileItem {
  id: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  stacks: number;
}

// 1. 全局触发：伤害/治疗/甩锅飘字
export function spawnFloatingText(
  x: number,
  y: number,
  text: string,
  type: FloatingTextType = 'normal',
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('cyber-fx-float', { detail: { x, y, text, type } }),
  );
}

// 2. 全局触发：哈基米 BAN 盖章大招演出
export function triggerBanCutIn(
  subtitle = 'ERR_OVERTIME_403 · 拔电源协议启动',
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('cyber-fx-ban', { detail: { subtitle } }),
  );
}

// 3. 全局触发：甩锅飞弹轨迹
export function spawnDebtMissile(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  stacks = 1,
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('cyber-fx-missile', {
      detail: { fromX, fromY, toX, toY, stacks },
    }),
  );
}

const FLOAT_STYLES: Record<FloatingTextType, string> = {
  normal: 'text-2xl font-extrabold text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]',
  crit: 'text-4xl font-black text-amber-300 drop-shadow-[0_0_16px_rgba(245,158,11,0.9)]',
  true: 'text-3xl font-black text-fuchsia-300 drop-shadow-[0_0_14px_rgba(217,70,239,0.9)]',
  heal: 'text-2xl font-bold text-emerald-400 drop-shadow-[0_0_10px_rgba(52,211,153,0.8)]',
  debt: 'text-xl font-mono font-bold text-rose-400 drop-shadow-[0_0_10px_rgba(244,63,94,0.9)]',
};

interface CombatFXProps {
  /** 传入掏红牌的 BAN 哈基米立绘路径（未传时自动使用矢量星辰哈基米 BAN 立绘） */
  hakimiBanImg?: string;
}

export const CombatFX: React.FC<CombatFXProps> = ({ hakimiBanImg }) => {
  const [floats, setFloats] = useState<FloatingItem[]>([]);
  const [missiles, setMissiles] = useState<MissileItem[]>([]);
  const [banState, setBanState] = useState<{ active: boolean; subtitle: string }>({
    active: false,
    subtitle: '',
  });

  useEffect(() => {
    const onFloat = (e: Event) => {
      const detail = (e as CustomEvent).detail as {
        x: number;
        y: number;
        text: string;
        type: FloatingTextType;
      };
      const id = Date.now() + Math.random();
      const offsetX = (Math.random() - 0.5) * 44;
      setFloats((prev) => [...prev, { id, ...detail, x: detail.x + offsetX }]);
      setTimeout(() => {
        setFloats((prev) => prev.filter((item) => item.id !== id));
      }, 900);
    };

    const onMissile = (e: Event) => {
      const detail = (e as CustomEvent).detail as Omit<MissileItem, 'id'>;
      const id = Date.now() + Math.random();
      setMissiles((prev) => [...prev, { id, ...detail }]);
      setTimeout(() => {
        setMissiles((prev) => prev.filter((item) => item.id !== id));
      }, 520);
    };

    const onBan = (e: Event) => {
      const { subtitle } = (e as CustomEvent).detail as { subtitle: string };
      setBanState({ active: true, subtitle });
      setTimeout(() => {
        setBanState((prev) => ({ ...prev, active: false }));
      }, 850);
    };

    window.addEventListener('cyber-fx-float', onFloat);
    window.addEventListener('cyber-fx-missile', onMissile);
    window.addEventListener('cyber-fx-ban', onBan);
    return () => {
      window.removeEventListener('cyber-fx-float', onFloat);
      window.removeEventListener('cyber-fx-missile', onMissile);
      window.removeEventListener('cyber-fx-ban', onBan);
    };
  }, []);

  return (
    <div className="fixed inset-0 pointer-events-none z-50 overflow-hidden">
      {/* 甩锅飞弹轨迹层 */}
      <AnimatePresence>
        {missiles.map((m) => (
          <motion.div
            key={m.id}
            initial={{
              x: m.fromX,
              y: m.fromY,
              scale: 0.7,
              opacity: 0.95,
            }}
            animate={{
              x: m.toX,
              y: m.toY,
              scale: [0.8, 1.3, 0.9],
              opacity: [1, 1, 0],
            }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="fixed -translate-x-1/2 -translate-y-1/2 flex items-center gap-1"
          >
            <div className="px-2.5 py-1 rounded-full bg-gradient-to-r from-fuchsia-600 to-rose-500 border border-fuchsia-300 shadow-[0_0_24px_rgba(217,70,239,0.95)] text-xs font-black text-white">
              💣 甩锅 ×{m.stacks}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      {/* 伤害飘字层 */}
      <AnimatePresence>
        {floats.map((item) => (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, x: item.x, y: item.y, scale: 0.6 }}
            animate={{
              opacity: [0, 1, 1, 0],
              y: item.y - 75,
              scale: item.type === 'crit' ? [0.6, 1.35, 1.05] : [0.7, 1.1, 1],
            }}
            transition={{ duration: 0.85, ease: 'easeOut' }}
            className={`fixed -translate-x-1/2 select-none whitespace-nowrap ${FLOAT_STYLES[item.type]}`}
          >
            {item.text}
          </motion.div>
        ))}
      </AnimatePresence>

      {/* 哈基米 BAN 盖章大招演出层 */}
      <AnimatePresence>
        {banState.active && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 bg-rose-950/35 backdrop-blur-[2px] flex items-center justify-center"
          >
            {/* 右下角滑入的 BAN 哈基米立绘 */}
            {hakimiBanImg ? (
              <motion.img
                src={hakimiBanImg}
                alt="Hakimi BAN"
                initial={{ x: 220, y: 120, opacity: 0, rotate: 12 }}
                animate={{ x: 0, y: 0, opacity: 1, rotate: -4 }}
                exit={{ x: 260, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                className="fixed right-6 bottom-6 w-52 h-52 sm:w-56 sm:h-56 object-contain drop-shadow-[0_0_28px_rgba(244,63,94,0.85)]"
              />
            ) : (
              <motion.div
                initial={{ x: 220, y: 120, opacity: 0, rotate: 12 }}
                animate={{ x: 0, y: 0, opacity: 1, rotate: -4 }}
                exit={{ x: 260, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                className="fixed right-6 bottom-6 drop-shadow-[0_0_28px_rgba(244,63,94,0.85)]"
              >
                <HakimiBanCutInSvg className="w-48 h-48 sm:w-56 sm:h-56" />
              </motion.div>
            )}

            {/* 屏幕中央狠狠砸下的红色 BAN 印章 */}
            <motion.div
              initial={{ scale: 3.2, opacity: 0, rotate: -25 }}
              animate={{ scale: 1, opacity: 1, rotate: -10 }}
              exit={{ scale: 1.2, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 450, damping: 18 }}
              className="flex flex-col items-center gap-3"
            >
              <div className="px-10 py-3 border-[6px] border-rose-500 rounded-xl bg-rose-950/85 shadow-[0_0_50px_rgba(244,63,94,0.85)]">
                <span className="text-5xl sm:text-6xl font-black tracking-[0.2em] text-rose-500">
                  BANNED
                </span>
              </div>
              <div className="px-4 py-1 rounded-full bg-black/75 border border-rose-500/50 text-rose-200 font-mono text-xs sm:text-sm">
                {banState.subtitle}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
