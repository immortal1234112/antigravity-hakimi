import React, { forwardRef, useRef } from 'react';
import { motion, PanInfo } from 'framer-motion';
import { CardIcon } from '../assets/CyberSvgs';
import { sfx } from '../engine/audio';
import { getCardDynamicPreview } from '../engine/combat';
import type { CardDef, CardInstance, RecipeUpgradeKind } from '../types/game';

interface HoloCardProps {
  instance: CardInstance;
  def: CardDef;
  hand: CardInstance[];
  mana: number;
  cardsPlayedThisTurn: number;
  upgradedRecipes: Record<string, RecipeUpgradeKind>;
  disabled?: boolean;
  isNewlyRefined?: boolean;
  compact?: boolean;
  onSlotMaterial?: (cardUid: string, slotIdx?: 0 | 1) => void;
  onPlayCard?: (cardUid: string) => void;
  onDragStateChange?: (draggingCategory: 'material' | 'gu' | 'curse' | null) => void;
}

function isPointInsideElement(x: number, y: number, selector: string): Element | null {
  const els = document.querySelectorAll(selector);
  for (const el of els) {
    const rect = el.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
      return el;
    }
  }
  return null;
}

export const HoloCard = forwardRef<HTMLDivElement, HoloCardProps>(
  (
    {
      instance,
      def,
      hand,
      mana,
      cardsPlayedThisTurn,
      upgradedRecipes,
      disabled = false,
      isNewlyRefined = false,
      compact = false,
      onSlotMaterial,
      onPlayCard,
      onDragStateChange,
    },
    ref,
  ) => {
    const cardRef = useRef<HTMLDivElement | null>(null);
    const wasDraggedRef = useRef(false);

    const isMaterial = def.category === 'material';
    const isCurse = def.category === 'curse';
    const isOverclocked = Boolean(instance.isOverclocked);
    const isUpgraded = Boolean(upgradedRecipes[def.id]);

    const preview = getCardDynamicPreview(
      instance,
      def,
      hand,
      cardsPlayedThisTurn,
      upgradedRecipes,
    );

    const canAffordPlay = mana >= preview.cost;
    const isInteractive = !disabled && (isMaterial || canAffordPlay);

    const nurturePercent =
      def.effect.nurtureBonus && instance.nurtureTurns > 0
        ? Math.round(instance.nurtureTurns * def.effect.nurtureBonus * 100)
        : 0;

    // 鼠标移动时直接写 CSS 变量，避免 React 重渲染
    const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
      const el = cardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;

      const rotateY = (px - 0.5) * 24; // 最大倾斜 ±12deg
      const rotateX = (0.5 - py) * 24;

      el.style.setProperty('--rx', `${rotateX.toFixed(2)}deg`);
      el.style.setProperty('--ry', `${rotateY.toFixed(2)}deg`);
      el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    };

    const handleMouseLeave = () => {
      const el = cardRef.current;
      if (!el) return;
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
      el.style.setProperty('--mx', '50%');
      el.style.setProperty('--my', '50%');
    };

    const handleClick = () => {
      if (wasDraggedRef.current) {
        wasDraggedRef.current = false;
        return;
      }
      if (!isInteractive) return;
      if (isMaterial) {
        onSlotMaterial?.(instance.uid);
      } else {
        onPlayCard?.(instance.uid);
      }
    };

    const handleDragStart = () => {
      wasDraggedRef.current = true;
      onDragStateChange?.(def.category);
    };

    const handleDragEnd = (
      _event: MouseEvent | TouchEvent | PointerEvent,
      info: PanInfo,
    ) => {
      onDragStateChange?.(null);
      const { x, y } = info.point;

      if (isMaterial) {
        const slotEl = isPointInsideElement(x, y, '[data-cauldron-slot]');
        if (slotEl) {
          const idxAttr = slotEl.getAttribute('data-cauldron-slot');
          const slotIdx = idxAttr === '0' ? 0 : idxAttr === '1' ? 1 : undefined;
          onSlotMaterial?.(instance.uid, slotIdx);
        } else if (isPointInsideElement(x, y, '[data-drop-zone="cauldron"]')) {
          onSlotMaterial?.(instance.uid);
        } else if (
          canAffordPlay &&
          (isPointInsideElement(x, y, '[data-drop-zone="boss-arena"]') ||
            info.offset.y < -140)
        ) {
          onPlayCard?.(instance.uid);
        }
      } else if (canAffordPlay && !disabled) {
        if (
          isPointInsideElement(x, y, '[data-drop-zone="boss-arena"]') ||
          info.offset.y < -95
        ) {
          onPlayCard?.(instance.uid);
        }
      }

      setTimeout(() => {
        wasDraggedRef.current = false;
      }, 60);
    };

    let displayValueText: string | null = null;
    if (preview.damage) {
      displayValueText = `${preview.damage.final} 伤`;
    } else if (preview.shield) {
      displayValueText = `+${preview.shield.final} 盾`;
    } else if (preview.healSan) {
      displayValueText = `+${preview.healSan.final} SAN`;
    } else if (preview.gainMana) {
      displayValueText = `+${preview.gainMana} 费`;
    }

    return (
      <motion.div
        ref={ref}
        layout
        initial={
          isNewlyRefined
            ? { opacity: 0, y: -80, scale: 0.5, rotate: -6 }
            : { opacity: 0, y: 24, scale: 0.9 }
        }
        animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
        exit={{ opacity: 0, scale: 0.5, rotate: 180 }}
        transition={{ type: 'spring', stiffness: 360, damping: 24 }}
        drag={isInteractive}
        dragSnapToOrigin
        dragElastic={0.18}
        whileHover={isInteractive ? { y: -12, zIndex: 30 } : undefined}
        whileDrag={{ scale: 1.08, zIndex: 60, cursor: 'grabbing' }}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onMouseEnter={() => {
          if (isInteractive) sfx.playCardTick();
        }}
        onClick={handleClick}
        title={def.flavorText}
        className={`group relative select-none ${
          isInteractive ? 'cursor-pointer' : 'opacity-50 grayscale cursor-not-allowed'
        }`}
        style={{ perspective: 900 }}
      >
        {/* 外层 3D 倾斜边框：超频走流光金边，废蛊走暗红虚线，普通走紫青微光 */}
        <div
          ref={cardRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          className={`relative rounded-xl p-[2px] transition-transform duration-150 ease-out will-change-transform ${
            compact ? 'w-[122px] h-[166px]' : 'w-[144px] sm:w-[152px] h-[202px] sm:h-[212px]'
          } ${
            isOverclocked
              ? 'fx-overclock-border shadow-[0_0_22px_rgba(245,158,11,0.5)]'
              : isCurse
                ? 'bg-rose-900/70 border border-dashed border-rose-500/65 shadow-[0_0_16px_rgba(244,63,94,0.28)]'
                : 'bg-gradient-to-br from-purple-500/75 via-indigo-500/45 to-cyan-400/75 shadow-[0_8px_24px_rgba(13,11,26,0.75)]'
          }`}
          style={{
            transform: 'rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))',
            transformStyle: 'preserve-3d',
          }}
        >
          {/* 卡面本体 */}
          <div
            className={`relative w-full h-full rounded-[10px] overflow-hidden flex flex-col justify-between ${
              compact ? 'p-2' : 'p-2.5'
            } ${
              isCurse
                ? 'bg-[#1a1016] text-rose-200/90'
                : 'bg-[#141026]/95 text-slate-100'
            }`}
          >
            {/* 全息镭射反光层（鼠标扫过时触发） */}
            {!isCurse && (
              <div
                className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-200 mix-blend-color-dodge"
                style={{
                  background:
                    'radial-gradient(circle at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,0.45) 0%, rgba(168,85,247,0.22) 35%, rgba(34,211,238,0.12) 60%, transparent 80%)',
                }}
              />
            )}

            {/* 顶部栏：费用球 + 动态角标 */}
            <div className="flex items-center justify-between gap-1 z-10">
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-extrabold border shrink-0 ${
                  !canAffordPlay
                    ? 'bg-rose-950/90 border-rose-500/70 text-rose-300'
                    : preview.isCostUpgraded
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : isOverclocked
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-purple-500/20 border-purple-400/60 text-purple-200'
                }`}
              >
                {preview.cost}
              </span>

              <div className="flex items-center gap-1 min-w-0">
                {isOverclocked && (
                  <span className="px-1.5 py-0.5 text-[10px] font-black rounded bg-amber-500/25 text-amber-300 border border-amber-400/60 leading-none">
                    ⚡x2
                  </span>
                )}
                {def.effect.nurtureBonus && (
                  <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/45 leading-none truncate">
                    温养+{nurturePercent > 0 ? nurturePercent : Math.round(def.effect.nurtureBonus * 100)}%
                  </span>
                )}
                {!isOverclocked && !def.effect.nurtureBonus && (
                  <span className="truncate text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-white/10 text-slate-300">
                    {def.tag}
                  </span>
                )}
              </div>
            </div>

            {/* 中部：图标 + 卡名 + 实时数值高亮 + 效果 */}
            <div className="my-auto text-center z-10 flex flex-col items-center gap-1">
              <div className="flex items-center justify-center gap-1.5">
                <div
                  className={`flex items-center justify-center rounded-lg border shrink-0 ${
                    compact ? 'w-6 h-6' : 'w-7 h-7'
                  } ${
                    isCurse
                      ? 'bg-rose-950/70 border-rose-500/50 text-rose-300'
                      : isOverclocked
                        ? 'bg-amber-500/15 border-amber-400/60 text-amber-200'
                        : 'bg-purple-500/15 border-purple-400/45 text-cyan-200'
                  }`}
                >
                  <CardIcon iconKey={def.iconKey} className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
                </div>

                {displayValueText && (
                  <div
                    className={`font-black tabular-nums leading-none bg-clip-text text-transparent ${
                      compact ? 'text-sm' : 'text-base'
                    } ${
                      isOverclocked
                        ? 'bg-gradient-to-r from-amber-200 via-yellow-300 to-cyan-200'
                        : 'bg-gradient-to-r from-cyan-300 to-purple-300'
                    }`}
                  >
                    {displayValueText}
                  </div>
                )}
              </div>

              <div
                className={`font-bold tracking-tight leading-tight flex items-center justify-center gap-1 max-w-full ${
                  compact ? 'text-[11px]' : 'text-xs'
                } ${
                  isOverclocked
                    ? 'text-amber-200'
                    : isCurse
                      ? 'text-rose-400 font-mono'
                      : 'text-white'
                }`}
              >
                <span className="truncate">{def.name}</span>
                {isUpgraded && (
                  <span className="shrink-0 rounded bg-cyan-400/20 border border-cyan-300/60 px-1 text-[8px] font-black text-cyan-200">
                    v2
                  </span>
                )}
              </div>

              <p
                className={`leading-snug text-slate-300/90 line-clamp-3 ${
                  compact ? 'text-[9px]' : 'text-[10px]'
                }`}
              >
                {def.description}
              </p>
            </div>

            {/* 底部标签/双操作按钮 */}
            {isMaterial ? (
              <div className="z-10 pt-1 border-t border-white/10 flex items-center justify-between gap-1">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!disabled) onSlotMaterial?.(instance.uid);
                  }}
                  className="flex-1 rounded bg-purple-500/25 hover:bg-purple-500/45 border border-purple-400/50 py-0.5 text-[9.5px] font-extrabold text-purple-100 transition-colors disabled:opacity-40"
                >
                  入炉
                </button>
                <button
                  type="button"
                  disabled={disabled || !canAffordPlay}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!disabled && canAffordPlay) onPlayCard?.(instance.uid);
                  }}
                  className="flex-1 rounded bg-cyan-500/20 hover:bg-cyan-500/40 border border-cyan-400/50 py-0.5 text-[9.5px] font-extrabold text-cyan-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  生吃
                </button>
              </div>
            ) : (
              <div className="z-10 pt-1 border-t border-white/10 flex items-center justify-between text-[9.5px] text-slate-400">
                <span>{isCurse ? '污染废蛊' : '点击/上拖打出'}</span>
                <div className="flex items-center gap-1">
                  {instance.devourBonus > 0 && (
                    <span className="text-fuchsia-300 font-bold">
                      吞噬+{instance.devourBonus}
                    </span>
                  )}
                  {def.exhaust && <span className="text-rose-300 font-semibold">消耗</span>}
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    );
  },
);

HoloCard.displayName = 'HoloCard';
